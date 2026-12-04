/**
 * Transaction Controller
 * Handles transaction endpoints
 * 
 * Cache Integration:
 * - READ endpoints: Check cache first, fallback to DB
 * - WRITE endpoints: Update DB, then invalidate cache
 */

const transactionService = require('../services/transactionService');
const fraudService = require('../services/fraudService');
const appScamService = require('../services/appScamService');
const cacheService = require('../services/cacheService');
const transactionIdempotencyRepository = require('../repositories/transactionIdempotencyRepository');
const validators = require('../utils/validators');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');
const { hashRequest, validateIdempotencyKey } = require('../utils/idempotency');

const claimIdempotency = async (req, res, userId) => {
  const key = req.get('Idempotency-Key');
  if (key === undefined) return { handled: false, context: null };
  if (!validateIdempotencyKey(key)) {
    sendError(
      res,
      'Idempotency-Key must be 1-128 characters using letters, numbers, ".", "_", ":", or "-".',
      400
    );
    return { handled: true, context: null };
  }

  const requestHash = hashRequest(req.body);
  const claim = await transactionIdempotencyRepository.claim(userId, key, requestHash);
  if (claim.state === 'MISMATCH') {
    sendError(res, 'Idempotency-Key was already used with a different request.', 409, {
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
    return { handled: true, context: null };
  }
  if (claim.state === 'IN_PROGRESS') {
    sendError(res, 'A transaction request with this Idempotency-Key is still processing.', 409, {
      code: 'IDEMPOTENCY_REQUEST_IN_PROGRESS',
    });
    return { handled: true, context: null };
  }
  if (claim.state === 'REPLAY') {
    res.status(claim.statusCode).json(claim.responseBody);
    return { handled: true, context: null };
  }
  return {
    handled: false,
    context: { userId, key, requestHash },
  };
};

const respondWithIdempotency = async (res, context, statusCode, message, data) => {
  const responseBody = {
    success: true,
    message,
    data,
    timestamp: new Date().toISOString(),
  };
  if (context) {
    await transactionIdempotencyRepository.finish(
      context.userId,
      context.key,
      context.requestHash,
      'COMPLETED',
      statusCode,
      responseBody
    );
  }
  res.status(statusCode).json(responseBody);
};

const recordIdempotencyFailure = async (context, error) => {
  if (!context) return null;
  const responseBody = {
    success: false,
    message: 'Transaction processing failed.',
    data: null,
    timestamp: new Date().toISOString(),
  };
  try {
    await transactionIdempotencyRepository.finish(
      context.userId,
      context.key,
      context.requestHash,
      'FAILED',
      500,
      responseBody
    );
    logger.error('Idempotent transaction processing failed', {
      userId: context.userId,
      error: error.message,
    });
    return responseBody;
  } catch (finishError) {
    logger.error('Could not finalize failed transaction idempotency request', {
      userId: context.userId,
      error: finishError.message,
    });
    return null;
  }
};

/**
 * POST /api/transactions
 * Add a new transaction
 * Invalidates transaction and pattern caches
 */
exports.addTransaction = async (req, res, next) => {
  let idempotencyContext = null;
  try {
    const { amount, currency, merchant_name, category, location, payment_type, ip_address, device_id, is_on_call, location_mismatch, contextUrl, contextMessage } = req.body;
    const userId = req.user.id;

    // Validate input
    const validation = validators.validateTransaction({
      amount, currency, merchant_name, category, location, payment_type, ip_address, device_id, is_on_call, location_mismatch
    });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    const idempotency = await claimIdempotency(req, res, userId);
    if (idempotency.handled) return;
    idempotencyContext = idempotency.context;

    // Add transaction to database
    const transaction = await transactionService.addTransaction(userId, {
      amount,
      currency,
      merchant_name,
      category,
      location,
      payment_type,
      ip_address,
      device_id,
    });
    
    // Client telemetry is advisory only; mobile-supplied values are forgeable.
    const biometricsRisk = req.biometricsRisk || { score: 0.0, flags: [] };

    // Step 4: Call Python AI API for real-time risk scoring
    let riskPrediction = { riskScore: 0.15, recommendation: 'APPROVE' };
    try {
      riskPrediction = await fraudService.scoreRisk({
        userId,
        transactionId: transaction.id,
        amount: transaction.amount,
        merchant_name: transaction.merchant_name,
        category: transaction.category,
        location: transaction.location,
        is_new_device: false,
        location_change: false,
        is_on_call: is_on_call || false,
        location_mismatch: location_mismatch || false,
        contextUrl,
        contextMessage
      });
    } catch (aiErr) {
      logger.error('Real-time AI scoring failed:', aiErr.message);
    }

    if (biometricsRisk.flags.length > 0) {
      riskPrediction.explanation = (riskPrediction.explanation || '') +
        `\nUnverified client telemetry (advisory only): ${biometricsRisk.flags.join('; ')}`;
    }

    // Re-evaluate APP Scam coercion with biometrics telemetry included
    const appScamAssessment = appScamService.evaluateAppScamRisk(
      {
        ...transaction,
        is_on_call: is_on_call || false,
        contextMessage,
        contextUrl,
      },
      {
        biometricsRisk,
        mlRiskScore: riskPrediction.riskScore,
      }
    );
    riskPrediction.appScamAssessment = appScamAssessment;

    if (appScamAssessment.coolingOff.required) {
      if (riskPrediction.recommendation === 'APPROVE') {
        riskPrediction.recommendation = 'REVIEW';
      }
      await appScamService.createCoolingOffHold(userId, transaction.id, appScamAssessment);
      if (global.socketManager && global.socketManager.io) {
        global.socketManager.io.to(`user:${userId}:alerts`).emit('alert:app_scam_intervention', {
          transactionId: transaction.id,
          typology: appScamAssessment.typology,
          coercionScore: appScamAssessment.coercionScore,
          coolingOff: appScamAssessment.coolingOff,
          expectedLoss: appScamAssessment.expectedLoss,
        });
      }
    }

    logger.info(`AI scored transaction: ${riskPrediction.recommendation}`);

    const requestedSettlementStatus = riskPrediction.recommendation === 'BLOCK'
      ? 'BLOCKED'
      : riskPrediction.appScamAssessment?.coolingOff?.required
        ? 'HELD_COOLING_OFF'
        : riskPrediction.recommendation === 'REVIEW'
          ? 'PENDING_REVIEW'
          : 'SETTLED';
    const settlementStatus = await transactionService.setSettlementStatus(
      transaction.id,
      userId,
      requestedSettlementStatus
    );

    // Attach risk prediction for real-time UI
    const enrichedTransaction = {
      ...transaction,
      settlementStatus,
      risk: riskPrediction.recommendation,
      riskScore: riskPrediction.riskScore,
      explanation: riskPrediction.explanation,
      appScam: riskPrediction.appScamAssessment || null,
      muleIntelligence: riskPrediction.muleIntelligence || null,
    };

    // Broadcast enriched transaction via WebSocket
    if (global.socketManager) {
       global.socketManager.sendNewTransaction(userId, enrichedTransaction);
    }

    // Invalidate caches broadly to clear all paginated/filtered lists
    await cacheService.invalidateUserCache(userId);

    if (idempotencyContext) {
      return respondWithIdempotency(
        res,
        idempotencyContext,
        201,
        'Transaction added successfully',
        enrichedTransaction
      );
    }

    sendSuccess(res, 'Transaction added successfully', enrichedTransaction, 201);
  } catch (err) {
    const responseBody = await recordIdempotencyFailure(idempotencyContext, err);
    if (responseBody) return res.status(500).json(responseBody);
    next(err);
  }
};

/**
 * GET /api/transactions
 * Get user's transactions with cache
 * Cache TTL: 10 minutes (transactions update frequently)
 */
exports.getTransactions = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { limit = 50, offset = 0, filter = 'All', search = '', sort = 'date_desc' } = req.query;

    // Validate pagination
    const parsedLimit = parseInt(limit);
    const parsedOffset = parseInt(offset);

    if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      return sendError(res, 'Limit must be between 1 and 100', 400);
    }

    if (isNaN(parsedOffset) || parsedOffset < 0) {
      return sendError(res, 'Offset must be 0 or greater', 400);
    }

    // Create cache key with pagination params
    const cacheKey = `${cacheService.CACHE_KEYS.USER_TRANSACTIONS(userId)}:${parsedLimit}:${parsedOffset}:${filter}:${search}:${sort}`;

    // Step 1: Try to get from cache
    let transactions = await cacheService.get(cacheKey);
    
    if (transactions) {
      logger.debug(`💾 Cache HIT: Transactions for user ${userId} (limit ${parsedLimit}, offset ${parsedOffset})`);
      return sendSuccess(res, 'Transactions retrieved (cached)', transactions);
    }

    logger.debug(`💾 Cache MISS: Transactions for user ${userId}`);

    // Step 2: Get from database
    const result = await transactionService.getTransactions(userId, parsedLimit, parsedOffset, filter, search, sort);
    const responseData = {
      transactions: result.transactions,
      totalCount: result.total,
      limit: parsedLimit,
      offset: parsedOffset
    };

    // Step 3: Store in cache for 10 minutes (semi-frequent updates)
    await cacheService.set(
      cacheKey,
      responseData,
      cacheService.CACHE_EXPIRY.USER_TRANSACTIONS
    );

    sendSuccess(res, 'Transactions retrieved successfully', responseData);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/transactions/:id
 * Get a single transaction by ID with cache
 * Cache TTL: 30 minutes (individual transactions don't change)
 */
exports.getTransactionById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    if (!id || isNaN(id)) {
      return sendError(res, 'Invalid transaction ID', 400);
    }

    const cacheKey = `${cacheService.CACHE_KEYS.USER_TRANSACTIONS(userId)}:${id}`;

    // Step 1: Try to get from cache
    let transaction = await cacheService.get(cacheKey);
    
    if (transaction) {
      logger.debug(`💾 Cache HIT: Transaction ${id} for user ${userId}`);
      return sendSuccess(res, 'Transaction retrieved (cached)', transaction);
    }

    logger.debug(`💾 Cache MISS: Transaction ${id} for user ${userId}`);

    // Step 2: Get from database
    transaction = await transactionService.getTransactionById(id, userId);

    // Step 3: Store in cache for 30 minutes (immutable after creation)
    await cacheService.set(
      cacheKey,
      transaction,
      cacheService.CACHE_EXPIRY.USER_TRANSACTIONS
    );

    sendSuccess(res, 'Transaction retrieved successfully', transaction);
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/transactions/:id
 * Delete a transaction (and its fraud analysis)
 * Only the owner of the transaction can delete it
 */
exports.deleteTransaction = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    if (!id || isNaN(id)) {
      return sendError(res, 'Invalid transaction ID', 400);
    }

    // Delete from DB (cascades to FraudAnalysis via FK)
    const deleted = await transactionService.deleteTransaction(id, userId);

    if (!deleted) {
      return sendError(res, 'Transaction not found or not authorized', 404);
    }

    // Invalidate all transaction caches for this user
    await cacheService.del(cacheService.CACHE_KEYS.USER_TRANSACTIONS(userId));
    await cacheService.del(cacheService.CACHE_KEYS.USER_PATTERNS(userId));
    
    // Broadcast deletion live
    if (global.socketManager) {
      global.socketManager.sendTransactionDeletion(userId, id);
    }

    logger.info('Transaction deleted by authenticated user');

    sendSuccess(res, 'Transaction deleted successfully', { id });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/transactions/iso20022
 * Ingest ISO 20022 XML Message (Bank-to-Bank / FedNow Standard)
 */
exports.processISO20022Transaction = async (req, res, next) => {
  let idempotencyContext = null;
  try {
    const { xmlString } = req.body;
    const userId = req.user.id;

    if (!xmlString || typeof xmlString !== 'string') {
      return sendError(res, 'xmlString payload is required and must be XML text', 400);
    }

    const { parseISO20022Pacs008 } = require('../utils/iso20022Adapter');
    const parsedData = await parseISO20022Pacs008(xmlString);

    const idempotency = await claimIdempotency(req, res, userId);
    if (idempotency.handled) return;
    idempotencyContext = idempotency.context;

    const transaction = await transactionService.addTransaction(userId, {
      amount: parsedData.amount,
      currency: parsedData.currency,
      merchant_name: parsedData.merchant_name,
      category: parsedData.category,
      location: 'ISO-20022-FEDNOW',
      payment_type: parsedData.payment_type
    });

    const riskPrediction = await fraudService.scoreRisk({
      userId,
      transactionId: transaction.id,
      amount: transaction.amount,
      merchant_name: transaction.merchant_name,
      category: transaction.category
    });
    const requestedSettlementStatus = riskPrediction.recommendation === 'BLOCK'
      ? 'BLOCKED'
      : riskPrediction.recommendation === 'REVIEW'
        ? 'PENDING_REVIEW'
        : 'SETTLED';
    const settlementStatus = await transactionService.setSettlementStatus(
      transaction.id,
      userId,
      requestedSettlementStatus
    );

    const enriched = {
      ...transaction,
      settlementStatus,
      isoStandard: parsedData.isoStandard,
      risk: riskPrediction.recommendation,
      riskScore: riskPrediction.riskScore,
      explanation: riskPrediction.explanation
    };

    if (idempotencyContext) {
      return respondWithIdempotency(
        res,
        idempotencyContext,
        201,
        'ISO 20022 payment message processed & scored successfully',
        enriched
      );
    }

    sendSuccess(res, 'ISO 20022 payment message processed & scored successfully', enriched, 201);
  } catch (err) {
    const responseBody = await recordIdempotencyFailure(idempotencyContext, err);
    if (responseBody) return res.status(500).json(responseBody);
    next(err);
  }
};
