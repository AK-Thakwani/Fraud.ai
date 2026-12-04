/**
 * Fraud Service
 * Handles business logic for fraud detection
 * Integrates with ML API for scoring
 */

const db = require('../config/db');
const logger = require('../utils/logger');
const mlService = require('./mlService');
const aiService = require('./aiService');
const cacheService = require('./cacheService');
const appScamService = require('./appScamService');
const muleGraphService = require('./muleGraphService');
const { ALERT_TYPES, ALERT_SEVERITY } = require('../config/constants');

// Merchant trust cache to avoid DB hits on every transaction
let merchantTrustCache = new Map();
let lastCacheUpdate = 0;

/**
 * Sync trusted merchants from DB to memory/Redis for performance
 */
const syncMerchantRegistry = async () => {
  if (Date.now() - lastCacheUpdate < 300000) return; // 5 min TTL
  try {
    const cachedMap = await cacheService.get('system:merchant_trust_registry');
    if (cachedMap) {
      merchantTrustCache = new Map(Object.entries(cachedMap));
      lastCacheUpdate = Date.now();
      return;
    }

    const result = await db.query('SELECT name, trust_score, is_verified FROM MerchantRegistry');
    const registryObj = {};
    result.rows.forEach(m => {
      registryObj[m.name.toLowerCase()] = m;
    });
    merchantTrustCache = new Map(Object.entries(registryObj));
    lastCacheUpdate = Date.now();

    await cacheService.set('system:merchant_trust_registry', registryObj, 300);
    logger.info(`✅ Synchronized ${result.rows.length} trusted merchants from registry.`);
  } catch (err) {
    logger.error('Failed to sync merchant registry:', err.message);
  }
};

/**
 * Score a transaction for fraud risk using ML model
 * Gets features from transaction data, calls ML API
 * 
 * @param {Object} transactionData - Transaction with user history
 * @returns {Promise<Object>} Risk score and recommendation
 */
const scoreRisk = async (transactionData) => {
  try {
    const { userId, transactionId, amount, merchant_name, category } = transactionData;
    logger.info(`🤖 Starting scoring for TX ${transactionId}...`);

    const now = new Date();
    const hour = Number(new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Karachi',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now));
    // Match Python datetime.weekday(): Monday is 0 and Sunday is 6.
    const weekday = (now.getDay() + 6) % 7;

    // PHASE 1: Parallel Data Gathering
    // We launch all independent async tasks at once to minimize latency
    logger.info(`⚡ Launching Parallel Data Gathering for TX ${transactionId}...`);

    const [userStatsResult, merchantRisk, webTrust, urlResult, msgResult, cachedAudit, muleRingResult] = await Promise.allSettled([
      getUserSpendingStats(userId),
      getMerchantRiskScore(merchant_name || 'Unknown'),
      getMerchantWebReputation(merchant_name || 'Unknown'),
      transactionData.contextUrl ? aiService.scanUrl(transactionData.contextUrl) : Promise.resolve(null),
      transactionData.contextMessage ? aiService.scanMessage(transactionData.contextMessage) : Promise.resolve(null),
      cacheService.get(cacheService.CACHE_KEYS.MERCHANT_AUDIT(merchant_name)),
      detectGraphMuleRing(userId, transactionData.ip_address, transactionData.device_id)
    ]);

    // Extract results (handle fallbacks for any failed tasks)
    const userStats = userStatsResult.status === 'fulfilled' ? userStatsResult.value : { averageAmount: 0, transactionCount: 1, daysActive: 1, merchantNames: [], failedAttempts: 0 };
    const mRisk = merchantRisk.status === 'fulfilled' ? merchantRisk.value : 0.2;
    const mWebTrust = webTrust.status === 'fulfilled' ? webTrust.value : 0.6;
    const mAuditCached = cachedAudit.status === 'fulfilled' ? cachedAudit.value : null;

    const features = {
      transactionId,
      userId,
      amount: parseFloat(amount) || 0,
      merchant_name: merchant_name || 'Unknown',
      category: category || 'Other',
      created_at: now.toISOString(),
      hour_of_day: hour,
      day_of_week: weekday,
      is_weekend: weekday >= 5 ? 1 : 0,
      user_avg_amount: userStats.averageAmount || 0,
      user_transaction_count: userStats.transactionCount || 1,
      user_days_active: userStats.daysActive || 1,
      user_failed_attempts: userStats.failedAttempts || 0,
      merchant_risk_score: mRisk,
      merchant_web_trust: mWebTrust,
      category_risk: getCategoryRiskScore(category || 'Other'),
      is_new_merchant: merchant_name ? !userStats.merchantNames.includes(merchant_name) : true,
      is_new_device: transactionData.is_new_device || false,
      location_change: transactionData.location_change || false,
      velocity_score: calculateVelocityScore(userStats),
      is_on_call: false,
      is_night_transaction: (hour >= 1 && hour <= 5),
      device_battery_level: 100,
      is_vpn: false,
      social_proximity: 0.5
    };

    // PHASE 2: Parallel Model Execution, Merchant Audit & Mule Topology Analysis
    logger.info(`🧬 Parallel Execution: ML Scoring + AI Merchant Audit + Mule Topology...`);

    // We run the ML model, Merchant Audit, Receiver-Side Mule Topology, and Ring Clustering in parallel
    const [prediction, merchantAudit, muleTopology, muleCluster] = await Promise.all([
      mlService.scoreTransaction(features),
      (async () => {
        // If high trust, skip AI audit entirely
        if (mWebTrust >= 0.9) return {
          name: merchant_name, isVerified: true, safetyRating: 'Verified Merchant',
          trustScore: mWebTrust, auditSummary: "Verified global network merchant."
        };
        // If cached, use it
        if (mAuditCached) return mAuditCached;
        // Otherwise, perform fresh audit
        const freshAudit = await aiService.verifyMerchant(merchant_name);
        if (freshAudit) await cacheService.set(cacheService.CACHE_KEYS.MERCHANT_AUDIT(merchant_name), freshAudit, cacheService.CACHE_EXPIRY.MERCHANT_AUDIT);
        return freshAudit;
      })(),
      muleGraphService.detectFanInAndSmurfing({
        userId,
        merchantName: merchant_name || 'Unknown',
        amount: features.amount,
        currency: transactionData.currency || 'USD',
        merchantWebTrust: mWebTrust,
      }),
      muleGraphService.clusterMuleRing({
        userId,
        ipAddress: transactionData.ip_address,
        deviceId: transactionData.device_id,
        merchantName: merchant_name || 'Unknown',
      }),
    ]);

    // Same 0.5 review / 0.7 block contract as backend/ml_service.
    const REVIEW_THRESHOLD = 0.5;
    const BLOCK_THRESHOLD = 0.7;

    if (muleRingResult.status === 'fulfilled' && muleRingResult.value && muleRingResult.value.riskBoost > 0) {
      prediction.riskScore = Math.min(0.99, prediction.riskScore + muleRingResult.value.riskBoost);
      prediction.explanation = (prediction.explanation || '') + `\n🕸️ ${muleRingResult.value.ringDetails}`;
    }

    if (muleTopology && muleTopology.riskBoost > 0) {
      prediction.riskScore = Math.min(0.99, prediction.riskScore + muleTopology.riskBoost);
      prediction.explanation = (prediction.explanation || '') + `\n🕸️ ${muleTopology.details}`;
    }

    if (urlResult.status === 'fulfilled' && urlResult.value && urlResult.value.riskScore > 0.5) {
      prediction.riskScore = Math.min(0.99, prediction.riskScore + 0.35);
      prediction.explanation = (prediction.explanation || '') + `\n⚠️ URL flagged: ${urlResult.value.category}`;
    }

    if (msgResult.status === 'fulfilled' && msgResult.value && msgResult.value.riskScore > 0.45) {
      prediction.riskScore = Math.min(0.99, prediction.riskScore + 0.30);
      prediction.explanation = (prediction.explanation || '') + `\n⚠️ Message contains scam patterns.`;
    }

    const appScamAssessment = appScamService.evaluateAppScamRisk(transactionData, {
      urlResult: urlResult.status === 'fulfilled' ? urlResult.value : null,
      msgResult: msgResult.status === 'fulfilled' ? msgResult.value : null,
      mlRiskScore: prediction.riskScore,
      hour,
    });

    prediction.appScamAssessment = appScamAssessment;
    prediction.muleIntelligence = {
      ...(muleRingResult.status === 'fulfilled' ? muleRingResult.value : {}),
      ...muleTopology,
      cluster: muleCluster || null,
    };

    if (prediction.riskScore >= BLOCK_THRESHOLD) prediction.recommendation = 'BLOCK';
    else if (prediction.riskScore >= REVIEW_THRESHOLD) prediction.recommendation = 'REVIEW';
    else prediction.recommendation = 'APPROVE';
    prediction.isFraud = prediction.recommendation === 'BLOCK';

    // Start background narrative streaming
    generateAndSaveNarrative(transactionData, prediction, merchantAudit).catch(e => logger.error('BG Narrative Error:', e));

    return prediction;

    // Start the slow narrative generation in the background (Progressive Loading)
  } catch (err) {
    logger.error(`❌ CRITICAL Error in scoreRisk for TX ${transactionData.transactionId}:`, err);

    // NO HARDCODING: Use the ML Fallback engine to calculate a real score based on rules
    const mlService = require('./mlService');
    const fallback = mlService.fallbackScore({
      amount: transactionData.amount,
      merchant_name: transactionData.merchant_name,
      is_new_merchant: true,
      user_avg_amount: 0
    });

    return {
      transactionId: transactionData.transactionId,
      riskScore: fallback.riskScore,
      isFraud: fallback.isFraud,
      recommendation: fallback.recommendation,
      explanation: "Our primary neural engine is busy, but our security guards are checking this manually using spend patterns.",
      error: err.message
    };
  }
};

/**
 * Get user spending statistics for feature engineering
 */
const getUserSpendingStats = async (userId) => {
  try {
    const result = await db.query(
      `SELECT 
        COUNT(*) as transaction_count,
        AVG(amount) as average_amount,
        ARRAY_AGG(DISTINCT merchant_name) as current_merchants
       FROM transactions 
       WHERE user_id = $1 AND deleted_at IS NULL`,
      [userId]
    );

    const stats = result.rows[0];
    return {
      transactionCount: parseInt(stats.transaction_count) || 1,
      averageAmount: parseFloat(stats.average_amount) || 0,
      daysActive: 30,
      merchantNames: stats.current_merchants || [],
      failedAttempts: 0
    };
  } catch (err) {
    logger.error(`⚠️ Error getting user stats for ${userId}:`, err.message);
    return {
      transactionCount: 1,
      averageAmount: 0,
      daysActive: 1,
      merchantNames: [],
      failedAttempts: 0
    };
  }
};

/**
 * Detect Graph / Network Mule Ring indicators (Shared IP / Device across multiple accounts)
 */
const detectGraphMuleRing = async (userId, ipAddress, deviceId) => {
  try {
    if (!ipAddress && !deviceId) return { riskBoost: 0.0, ringDetails: null };

    const result = await db.query(
      `SELECT 
        COUNT(DISTINCT user_id) as linked_users,
        COUNT(id) as total_txns
       FROM transactions
       WHERE (ip_address = $1 OR device_id = $2)
         AND user_id != $3
         AND deleted_at IS NULL
         AND created_at > NOW() - INTERVAL '7 days'`,
      [ipAddress || '0.0.0.0', deviceId || 'unknown', userId]
    );

    const row = result.rows[0];
    const linkedUsers = parseInt(row.linked_users) || 0;
    
    if (linkedUsers > 2) {
      logger.warn(`🕸️ Graph Mule Ring Detected! IP/Device linked to ${linkedUsers} distinct user accounts.`);
      return {
        riskBoost: 0.40,
        isMuleRing: true,
        linkedUsers,
        ringDetails: `Shared network hardware detected across ${linkedUsers} distinct user accounts (Mule Ring Signature)`
      };
    } else if (linkedUsers > 0) {
      return {
        riskBoost: 0.15,
        isMuleRing: false,
        linkedUsers,
        ringDetails: `Hardware associated with ${linkedUsers} other user profile`
      };
    }
    return { riskBoost: 0.0, isMuleRing: false, linkedUsers: 0, ringDetails: null };
  } catch (err) {
    logger.warn('Error in detectGraphMuleRing:', err.message);
    return { riskBoost: 0.0, ringDetails: null };
  }
};
const getMerchantRiskScore = async (merchantName) => {
  try {
    const result = await db.query(
      `SELECT 
        AVG(fa.fraud_probability) as avg_risk,
        COUNT(fa.id) as tx_count
       FROM fraudanalysis fa
       JOIN transactions t ON fa.transaction_id = t.id
       WHERE t.merchant_name = $1 AND t.deleted_at IS NULL
         AND t.created_at > NOW() - INTERVAL '30 days'`,
      [merchantName]
    );

    const stats = result.rows[0];
    if (!stats || parseInt(stats.tx_count) < 5) return 0.15; // Base risk for low data

    return parseFloat(stats.avg_risk) || 0.15;
  } catch (err) {
    logger.warn('Error getting merchant risk:', err.message);
    return 0.15;
  }
};

/**
 * Get merchant reputation/verification from Registry or web/keywords
 * @param {string} merchantName 
 * @returns {Promise<number>} Trust score 0.0 to 1.0 (higher = more trusted)
 */
const getMerchantWebReputation = async (merchantName) => {
  if (!merchantName) return 0.5;

  const normalized = merchantName.toString().toLowerCase();

  // 1. Check Registry (In-memory sync)
  await syncMerchantRegistry();

  // Check exact or partial match in our trusted database
  for (const [name, data] of merchantTrustCache.entries()) {
    if (normalized.includes(name)) {
      logger.debug(`🛡️ Merchant "${merchantName}" found in Trusted Registry: ${data.trust_score}`);
      return parseFloat(data.trust_score);
    }
  }

  // 2. Simulated web reputation (scam check keywords)
  const suspiciousKeywords = ['scam', 'fraud', 'cheap', 'luxury', 'free', 'win', 'prize', 'giftcard', 'crypto'];
  if (suspiciousKeywords.some(kw => normalized.includes(kw))) {
    return 0.15; // Low trust
  }

  // 3. Default for unknown but clean-sounding merchants
  return 0.6;
};

/**
 * Get category risk score from predefined mappings
 */
const getCategoryRiskScore = (category) => {
  const risks = {
    'Groceries': 0.05,
    'Gas': 0.1,
    'Entertainment': 0.2,
    'Health': 0.05,
    'Shopping': 0.3,
    'Utilities': 0.02,
    'Restaurant': 0.15,
    'Other': 0.2,
    'Jewelry': 0.8,
    'Electronics': 0.6,
    'Travel': 0.7,
    'Cash Withdrawal': 0.9
  };

  // Handle case-insensitive and underscores
  const normalized = category
    ? category.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
    : 'Other';
  return risks[normalized] || risks['Other'];
};

/**
 * Calculate velocity score based on recent frequency
 */
const calculateVelocityScore = (userStats) => {
  const { transactionCount, daysActive } = userStats;
  const velocity = transactionCount / (daysActive || 1);

  if (velocity > 10) return 0.9;
  if (velocity > 5) return 0.6;
  if (velocity > 2) return 0.3;
  return 0.1;
};

/**
 * Create fraud analysis record in database
 */
const createFraudAnalysis = async (transactionId, fraudProbability, modelUsed, riskFactors = [], explanation = '', merchantAudit = null, recommendation = null) => {
  try {
    const blockThreshold = 0.7;
    const isFraud = recommendation
      ? recommendation === 'BLOCK' || recommendation === 'DECLINE'
      : fraudProbability >= blockThreshold;

    // Include web trust in the analysis record if available
    const result = await db.query(
      `INSERT INTO fraudanalysis (transaction_id, fraud_probability, is_fraud, model_used, risk_factors, explanation, merchant_audit)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [transactionId, fraudProbability, isFraud, modelUsed, JSON.stringify(riskFactors), explanation, merchantAudit ? JSON.stringify(merchantAudit) : null]
    );

    const analysis = result.rows[0];
    logger.info('Fraud analysis created', { transactionId, fraudProbability, isFraud });

    // If fraud detected, create alert
    if (isFraud) {
      await createFraudAlert(transactionId, fraudProbability, explanation);
    }

    return analysis;
  } catch (err) {
    logger.error('Error creating fraud analysis:', err);
    throw err;
  }
};

/**
 * Create a fraud alert for risky transactions
 */
const createFraudAlert = async (transactionId, riskScore, explanation) => {
  try {
    const severity = riskScore > 0.9 ? ALERT_SEVERITY.CRITICAL : ALERT_SEVERITY.HIGH;

    await db.query(
      `INSERT INTO Alerts (transaction_id, type, severity, status, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [transactionId, ALERT_TYPES.FRAUD_SCORE, severity, 'PENDING', explanation || 'High risk transaction detected by AI model']
    );

    logger.info('Fraud alert created', { transactionId, severity });
  } catch (err) {
    logger.error('Error creating fraud alert:', err);
    // Don't throw, just log
  }
};

/**
 * Get all unresolved fraud alerts for a user with SHAP risk factors
 */
const getUnresolvedAlerts = async (userId) => {
  try {
    const result = await db.query(
      `SELECT 
         a.id, 
         a.transaction_id as "transactionId", 
         a.severity, 
         a.status, 
         a.message, 
         a.created_at as "createdAt",
         t.amount,
         t.currency,
         t.merchant_name as merchant,
         fa.risk_factors as "riskFactors",
         fa.fraud_probability as "riskScore",
         fa.merchant_audit as "merchantAudit"
       FROM Alerts a
       JOIN Transactions t ON a.transaction_id = t.id
       LEFT JOIN FraudAnalysis fa ON a.transaction_id = fa.transaction_id
       WHERE t.user_id = $1 AND t.deleted_at IS NULL AND a.status = 'PENDING'
       ORDER BY a.created_at DESC`,
      [userId]
    );
    return result.rows;
  } catch (err) {
    logger.error('Error getting unresolved alerts:', err);
    throw err;
  }
};

/**
 * Resolve a fraud alert
 */
const resolveAlert = async (alertId, userId) => {
  try {
    const check = await db.query(
      `SELECT a.id FROM Alerts a
       JOIN Transactions t ON a.transaction_id = t.id
       WHERE a.id = $1 AND t.user_id = $2 AND t.deleted_at IS NULL`,
      [alertId, userId]
    );

    if (check.rows.length === 0) {
      throw new Error('Alert not found or unauthorized');
    }

    const result = await db.query(
      `UPDATE Alerts 
       SET status = 'RESOLVED', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [alertId]
    );
    return result.rows[0];
  } catch (err) {
    logger.error('Error resolving alert:', err);
    throw err;
  }
};

/**
 * Calculate Global Merchant Trust Index
 * Evaluates merchants based on platform-wide transaction history and AI risk scores
 */
const getGlobalMerchantTrust = async () => {
  try {
    const realResult = await db.query(`
      SELECT 
        t.merchant_name as merchant,
        COUNT(t.id) as total_transactions,
        SUM(case when fa.is_fraud = true then 1 else 0 end) as fraud_incidents,
        AVG(fa.fraud_probability) as avg_risk_score
      FROM transactions t
      LEFT JOIN fraudanalysis fa ON t.id = fa.transaction_id
      WHERE t.merchant_name IS NOT NULL AND t.merchant_name != ''
        AND t.deleted_at IS NULL
      GROUP BY t.merchant_name
      ORDER BY total_transactions DESC
      LIMIT 100
    `);

    const merchants = realResult.rows.map(row => {
      const txCount = parseInt(row.total_transactions);
      const risk = parseFloat(row.avg_risk_score || 0);
      const incidents = parseInt(row.fraud_incidents || 0);

      let status = 'PENDING';
      let trustScore = 100 - (risk * 100);

      if (txCount >= 5 && risk < 0.3 && incidents === 0) {
        status = 'VERIFIED';
      } else if (risk > 0.6 || incidents > 2) {
        status = 'HIGH_RISK';
        trustScore = Math.max(0, trustScore - 20);
      } else {
        status = 'EVALUATING';
      }

      return {
        merchant: row.merchant,
        totalTransactions: txCount,
        fraudIncidents: incidents,
        averageRisk: risk,
        trustScore: Math.round(trustScore),
        status
      };
    });

    return merchants;
  } catch (err) {
    logger.error('Error getting global merchant trust:', err);
    throw err;
  }
};

/**
 * Background task to generate forensic narrative and update database/UI with Streaming
 */
const generateAndSaveNarrative = async (transactionData, prediction, merchantAudit) => {
  const { userId, transactionId, amount, merchant_name } = transactionData;
  let finalExplanation = '';

  try {
    logger.info(`🧠 Background: Starting STREAMING forensic narrative for TX ${transactionId}...`);

    const messages = [
      { role: "system", content: aiService.FRAUD_ANALYST_SYSTEM_PROMPT },
      {
        role: "user", content: aiService.buildAnalysisPrompt(
          { id: transactionId, amount, merchant: merchant_name },
          prediction.riskScore,
          prediction.recommendation,
          prediction.riskFactors || []
        ) + "\n\nCRITICAL: Respond in simple markdown. Start directly with the analysis."
      }
    ];

    const stream = await aiService.streamChatCompletion(messages, { stream: true });

    // Process stream chunks
    for await (const chunk of stream) {
      if (chunk.choices && chunk.choices[0]) {
        const delta = chunk.choices[0].delta;
        if (delta.content) {
          const textChunk = delta.content;
          finalExplanation += textChunk;

          // Push chunk to frontend
          if (global.socketManager) {
            global.socketManager.sendAnalysisChunk(userId, {
              transactionId,
              chunk: textChunk,
              isDone: false
            });
          }
        }
      }
    }

    // Signal completion
    if (global.socketManager) {
      global.socketManager.sendAnalysisChunk(userId, {
        transactionId,
        chunk: '',
        isDone: true
      });
    }

  } catch (err) {
    logger.error(`⚠️ Background: Failed to stream narrative: ${err.message}`);
    finalExplanation = prediction.explanation || "Audit details are processing in the background.";
  }

  // Save final state to DB
  await createFraudAnalysis(
    transactionId,
    prediction.riskScore,
    prediction.model_version || 'xgboost_v2_shap',
    prediction.riskFactors || [],
    finalExplanation || prediction.explanation,
    merchantAudit,
    prediction.recommendation
  );

  logger.info(`💾 Background: Final forensic analysis saved for TX ${transactionId}`);
};

/**
 * Manually verify a transaction (User override)
 */
const verifyTransaction = async (transactionId, userId, reason = 'Manually verified') => {
  try {
    const result = await db.query(
      `UPDATE fraudanalysis 
       SET is_fraud = false, 
           fraud_probability = 0.0, 
           explanation = $1,
           user_label = 'SAFE',
           user_feedback = $1,
           feedback_at = CURRENT_TIMESTAMP
       WHERE transaction_id = $2
         AND transaction_id IN (SELECT id FROM transactions WHERE user_id = $3)
         AND NOT EXISTS (
           SELECT 1 FROM CoolingOffHolds
           WHERE transaction_id = $2 AND user_id = $3 AND status = 'PENDING_COOLING_OFF'
         )
       RETURNING *`,
      [reason, transactionId, userId]
    );

    if (result.rows.length === 0) {
      throw new Error('Transaction not found or not authorized');
    }

    // Invalidate cache
    await cacheService.invalidateUserCache(userId);

    // Broadcast update
    if (global.socketManager) {
      global.socketManager.io.to(`user:${userId}:transactions`).emit('transaction:updated', {
        transactionId,
        isFraud: false,
        riskScore: 0.0,
        risk: 'VERIFIED'
      });
    }

    return result.rows[0];
  } catch (err) {
    logger.error('Error verifying transaction:', err.message);
    throw err;
  }
};

const applyGlobalTargetBlock = async (client, type, identifier, reason) => {
  if (type === 'merchant') {
    const updated = await client.query(
      `UPDATE MerchantRegistry
       SET trust_score = 0, is_verified = false, is_blocked = true,
           report_count = COALESCE(report_count, 0) + 1, last_block_reason = $2
       WHERE lower(name) = lower($1)`,
      [identifier, reason]
    );
    if (updated.rowCount === 0) {
      await client.query(
        `INSERT INTO MerchantRegistry (name, trust_score, is_verified, is_blocked, report_count, last_block_reason)
         VALUES ($1, 0, false, true, 1, $2)`,
        [identifier, reason]
      );
    }
    lastCacheUpdate = 0;
    return;
  }

  await client.query(
    `INSERT INTO BlacklistedAccounts (account_number, type, reason, report_count)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (account_number) DO UPDATE SET
       type = EXCLUDED.type,
       reason = EXCLUDED.reason,
       report_count = BlacklistedAccounts.report_count + 1,
       updated_at = CURRENT_TIMESTAMP`,
    [identifier, type, reason]
  );
};

/**
 * Record user reports for analyst review. Only privileged reviewers may apply a global block.
 */
const blockTarget = async (type, identifier, reason = 'Reported by user', reporterId, isPrivileged = false) => {
  const allowedTypes = new Set(['merchant', 'account', 'card', 'crypto']);
  const normalizedReporterId = Number(reporterId);
  if (!allowedTypes.has(type) || !Number.isSafeInteger(normalizedReporterId) || normalizedReporterId < 1 ||
      typeof identifier !== 'string' || !identifier.trim()) {
    throw new Error('Invalid target report');
  }
  const normalizedIdentifier = (type === 'merchant' ? identifier.trim().toLowerCase() : identifier.trim()).slice(0, 255);
  const safeReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 1000) : 'Reported by user';
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    if (!isPrivileged) {
      // Serialize this reporter's sliding-window check across all Node workers.
      await client.query('SELECT pg_advisory_xact_lock(104389, $1::integer)', [normalizedReporterId]);
      await client.query(
        `DELETE FROM FraudTargetReportAttempts
         WHERE reporter_id = $1
           AND created_at < CURRENT_TIMESTAMP - INTERVAL '1 hour'`,
        [normalizedReporterId]
      );
      const limitResult = await client.query(
        `SELECT COUNT(*)::integer AS request_count
         FROM FraudTargetReportAttempts
         WHERE reporter_id = $1
           AND created_at >= CURRENT_TIMESTAMP - INTERVAL '1 hour'`,
        [normalizedReporterId]
      );
      if (Number(limitResult.rows[0]?.request_count) >= 10) {
        const error = new Error('Too many target reports. Please try again later.');
        error.code = 'TARGET_REPORT_RATE_LIMIT';
        throw error;
      }
      await client.query(
        'INSERT INTO FraudTargetReportAttempts (reporter_id) VALUES ($1)',
        [normalizedReporterId]
      );
    }

    const status = isPrivileged ? 'CONFIRMED' : 'PENDING_REVIEW';
    const result = await client.query(
      `INSERT INTO FraudTargetReports
         (target_type, target_identifier, reason, reporter_id, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $5 = 'CONFIRMED' THEN CURRENT_TIMESTAMP ELSE NULL END)
       ON CONFLICT (reporter_id, target_type, target_identifier) DO NOTHING
       RETURNING id`,
      [type, normalizedIdentifier, safeReason, normalizedReporterId, status, isPrivileged ? normalizedReporterId : null]
    );
    if (isPrivileged) {
      await applyGlobalTargetBlock(client, type, normalizedIdentifier, safeReason);
    }
    await client.query('COMMIT');
    logger.info(`Target report recorded (${status}, new=${result.rowCount > 0}): ${type}`);
    return { status, duplicate: result.rowCount === 0 };
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error('Error recording target report:', err.message);
    throw err;
  } finally {
    client.release();
  }
};

const getPendingTargetReports = async () => {
  const result = await db.query(
    `SELECT id, target_type, target_identifier, reason, reporter_id, created_at
     FROM FraudTargetReports
     WHERE status = 'PENDING_REVIEW'
     ORDER BY created_at ASC
     LIMIT 100`
  );
  return result.rows;
};

const reviewTargetReport = async (reportId, reviewerId, decision) => {
  if (!Number.isInteger(Number(reportId)) || Number(reportId) < 1 ||
      !reviewerId || !['CONFIRMED', 'REJECTED'].includes(decision)) {
    throw new Error('Invalid target report review');
  }
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, target_type, target_identifier, reason
       FROM FraudTargetReports
       WHERE id = $1 AND status = 'PENDING_REVIEW'
       FOR UPDATE`,
      [reportId]
    );
    if (result.rowCount === 0) {
      throw new Error('Pending target report not found');
    }
    const report = result.rows[0];
    if (decision === 'CONFIRMED') {
      await applyGlobalTargetBlock(client, report.target_type, report.target_identifier, report.reason);
    }
    await client.query(
      `UPDATE FraudTargetReports
       SET status = $2, reviewed_by = $3, reviewed_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [reportId, decision, reviewerId]
    );
    await client.query('COMMIT');
    return { id: Number(reportId), status: decision };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  scoreRisk,
  getUserSpendingStats,
  getMerchantRiskScore,
  calculateVelocityScore,
  getMerchantWebReputation,
  getCategoryRiskScore,
  detectGraphMuleRing,
  createFraudAnalysis,
  getUnresolvedAlerts,
  resolveAlert,
  getGlobalMerchantTrust,
  generateAndSaveNarrative,
  verifyTransaction,
  blockTarget,
  getPendingTargetReports,
  reviewTargetReport
};
