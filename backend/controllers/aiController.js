const aiService = require('../services/aiService');
const fraudService = require('../services/fraudService');
const logger = require('../utils/logger');
const { sendError, sendSuccess } = require('../utils/response');

/**
 * Handle AI Chat Streaming
 * POST /api/ai/chat
 */
exports.chat = async (req, res, next) => {
  try {
    const { messages, stream: shouldStream = true } = req.body;

    if (!messages || !Array.isArray(messages)) {
      return sendError(res, 'Messages array is required', 400);
    }
    if (
      messages.length === 0 ||
      messages.length > 20 ||
      messages.some((message) =>
        !message ||
        !['user', 'assistant'].includes(message.role) ||
        typeof message.content !== 'string' ||
        message.content.length > 4000
      )
    ) {
      return sendError(res, 'Messages must contain 1-20 user or assistant entries of at most 4000 characters', 400);
    }

    if (!shouldStream) {
      const data = await aiService.streamChatCompletion(messages, { stream: false });
      const fullContent = data.choices[0].message.content;
      return res.status(200).json({ success: true, content: fullContent });
    }

    // Set headers for streaming (SSE)
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const stream = await aiService.streamChatCompletion(messages);

    for await (const chunk of stream) {
      if (chunk.choices && chunk.choices[0]) {
        const delta = chunk.choices[0].delta;
        
        // Handle DeepSeek reasoning_content if present
        if (delta.reasoning_content) {
          res.write(`data: ${JSON.stringify({ reasoning: delta.reasoning_content })}\n\n`);
        }
        
        // Handle standard content
        if (delta.content) {
          res.write(`data: ${JSON.stringify({ content: delta.content })}\n\n`);
        }
      }
      
      if (res.flush) res.flush();
    }

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    logger.error('Chat controller error:', err.message);
    if (!res.headersSent) {
      return sendError(res, err.message, 500);
    }
    res.end();
  }
};

/**
 * Return the merchant lookup's verified-source status
 * GET /api/ai/verify-merchant/:merchantName
 */
exports.verifyMerchant = async (req, res, next) => {
  try {
    const { merchantName } = req.params;

    if (!merchantName) {
      return sendError(res, 'Merchant name is required', 400);
    }

    const { verifyMerchant } = require('../services/aiService');
    const cacheService = require('../services/cacheService');
    
    // Check cache first
    const cacheKey = cacheService.CACHE_KEYS.MERCHANT_AUDIT(merchantName);
    let audit = await cacheService.get(cacheKey);
    
    if (audit) {
      logger.info('Cache hit for manual merchant audit');
      return res.status(200).json({ success: true, data: audit, cached: true });
    }

    logger.info('Performing manual merchant audit');
    audit = await verifyMerchant(merchantName);
    
    // Cache the result
    await cacheService.set(cacheKey, audit, cacheService.CACHE_EXPIRY.MERCHANT_AUDIT);
    
    res.status(200).json({ success: true, data: audit, cached: false });
  } catch (err) {
    logger.error('Verify merchant controller error:', err.message);
    next(err);
  }
};

exports.getMetrics = async (req, res, next) => {
  try {
    const mlService = require('../services/mlService');
    const metrics = await mlService.getModelMetrics();
    
    if (!metrics) {
      return res.status(503).json({ success: false, message: 'Could not retrieve AI metrics' });
    }

    res.status(200).json({ success: true, data: metrics });
  } catch (err) {
    logger.error('Get metrics controller error:', err.message);
    next(err);
  }
};

/**
 * Forensic Audit of Target (Account, Card, Crypto)
 * POST /api/ai/validate-target
 */
exports.validateTarget = async (req, res, next) => {
  try {
    const { target, type } = req.body;
    
    if (!target || !type) {
      return sendError(res, 'Target and type are required', 400);
    }

    logger.info(`Validating target type: ${type}`);
    const result = await aiService.validateForensicTarget(target, type);
    
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error('Validate target controller error:', err.message);
    next(err);
  }
};

/**
 * Scan URL for Phishing
 * POST /api/ai/scan-url
 */
exports.scanUrl = async (req, res, next) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return sendError(res, 'URL is required', 400);
    }

    logger.info('Scanning submitted URL');
    const result = await aiService.scanUrl(url);
    
    // Map for frontend
    result.safetyRating = result.riskScore < 0.3 ? 'SAFE' : result.riskScore < 0.7 ? 'SUSPICIOUS' : 'DANGEROUS';
    result.findings = `Prototype URL analysis returned a ${result.category} risk index of ${Math.round(result.riskScore * 100)}%. This score is not calibrated.`;
    
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error('Scan URL controller error:', err.message);
    next(err);
  }
};

/**
 * Scan raw text message for Scam/Phishing
 * POST /api/ai/scan-message
 */
exports.scanMessage = async (req, res, next) => {
  try {
    const { message } = req.body;
    
    if (!message) {
      return sendError(res, 'Message text is required', 400);
    }

    logger.info('Scanning submitted message');
    const result = await aiService.scanMessage(message);
    
    // Map for frontend
    result.safetyRating = result.riskScore < 0.3 ? 'SAFE' : result.riskScore < 0.7 ? 'SUSPICIOUS' : 'DANGEROUS';
    result.findings = `Prototype message analysis returned a ${result.category} risk index of ${Math.round(result.riskScore * 100)}%. This score is not calibrated.`;
    
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error('Scan Message controller error:', err.message);
    next(err);
  }
};

/**
 * Manually Verify Transaction
 * POST /api/fraud/verify
 */
exports.verifyTransaction = async (req, res, next) => {
  try {
    const { transactionId, reason } = req.body;
    const userId = req.user.id;

    if (!transactionId) {
      return sendError(res, 'Transaction ID is required', 400);
    }

    const result = await fraudService.verifyTransaction(transactionId, userId, reason);
    
    // Broadcast live update
    if (global.socketManager) {
      global.socketManager.sendTransactionUpdate(userId, {
        transactionId,
        isFraud: false,
        riskScore: 0.01,
        risk: 'LOW',
        status: 'VERIFIED'
      });
    }

    sendSuccess(res, 'Transaction marked as verified', result);
  } catch (err) {
    next(err);
  }
};

/**
 * Block Merchant or Account
 * POST /api/fraud/block
 */
exports.blockTarget = async (req, res, next) => {
  try {
    const { type, identifier, reason, transactionId } = req.body;
    const userId = req.user.id;
    const isPrivileged = ['admin', 'analyst'].includes(String(req.user?.role || '').toLowerCase());

    if (
      !['merchant', 'account', 'card', 'crypto'].includes(type) ||
      typeof identifier !== 'string' ||
      !identifier.trim() ||
      identifier.trim().length > 255 ||
      (reason !== undefined && (typeof reason !== 'string' || reason.length > 1000))
    ) {
      return sendError(res, 'Type and identifier are required', 400);
    }

    const result = await fraudService.blockTarget(type, identifier, reason, userId, isPrivileged);
    
    // User reports cannot label transactions; privileged labels are limited to owned transactions.
    if (transactionId && isPrivileged && /^\d+$/.test(String(transactionId))) {
      const db = require('../config/db');
      await db.query(
        `UPDATE fraudanalysis 
         SET is_fraud = true, 
             fraud_probability = 1.0, 
             explanation = $2,
             user_label = 'FRAUD',
             user_feedback = $2,
             feedback_at = CURRENT_TIMESTAMP
         WHERE transaction_id = $1
           AND EXISTS (SELECT 1 FROM transactions WHERE id = $1 AND user_id = $3)`,
        [transactionId, reason || 'Blocked by analyst.', userId]
      );
      
      // Notify user via socket live
      if (global.socketManager) {
        global.socketManager.sendTransactionUpdate(userId, {
          transactionId,
          isFraud: true,
          riskScore: 1.0,
          risk: 'HIGH'
        });
      }
    }

    const message = result.status === 'CONFIRMED'
      ? `${type} blocked successfully`
      : `${type} report submitted for review`;
    sendSuccess(res, message, result);
  } catch (err) {
    next(err);
  }
};

exports.getTargetReports = async (req, res, next) => {
  try {
    if (!['admin', 'analyst'].includes(String(req.user?.role || '').toLowerCase())) {
      return sendError(res, 'Analyst access required', 403);
    }
    const reports = await fraudService.getPendingTargetReports();
    sendSuccess(res, 'Pending target reports retrieved', reports);
  } catch (err) {
    next(err);
  }
};

exports.reviewTargetReport = async (req, res, next) => {
  try {
    if (!['admin', 'analyst'].includes(String(req.user?.role || '').toLowerCase())) {
      return sendError(res, 'Analyst access required', 403);
    }
    const { decision } = req.body;
    if (!['CONFIRMED', 'REJECTED'].includes(decision)) {
      return sendError(res, 'Decision must be CONFIRMED or REJECTED', 400);
    }
    const result = await fraudService.reviewTargetReport(req.params.reportId, req.user.id, decision);
    sendSuccess(res, 'Target report reviewed', result);
  } catch (err) {
    next(err);
  }
};

/**
 * Generate & Export FinCEN SAR Report
 * GET /api/ai/export-sar/:transactionId
 */
exports.exportSAR = async (req, res, next) => {
  try {
    const { transactionId } = req.params;
    const userId = req.user.id;

    const db = require('../config/db');
    const txResult = await db.query(
      'SELECT * FROM transactions WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL',
      [transactionId, userId]
    );
    
    if (txResult.rows.length === 0) {
      return sendError(res, 'Transaction not found or unauthorized', 404);
    }

    const transaction = txResult.rows[0];
    const faResult = await db.query('SELECT * FROM fraudanalysis WHERE transaction_id = $1', [transactionId]);
    const analysis = faResult.rows[0] || null;

    const sarReportMarkdown = await aiService.generateSARReport(transaction, analysis);

    res.setHeader('Content-Type', 'text/markdown');
    res.setHeader('Content-Disposition', `attachment; filename="FinCEN_SAR_${transactionId}.md"`);
    res.status(200).send(sarReportMarkdown);
  } catch (err) {
    logger.error('Export SAR controller error:', err.message);
    next(err);
  }
};
