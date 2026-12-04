/**
 * ML Service Integration
 * Bridge between Node.js Express and Python ML API
 * 
 * Handles:
 * - Transaction scoring via HTTP
 * - Model metrics retrieval
 * - Health checks
 */

const axios = require('axios');
const logger = require('../utils/logger');

// backend/ml_service. The research ai-engine is on AI_ENGINE_URL port 5002.
const ML_API_URL = process.env.ML_API_URL || 'http://127.0.0.1:5001';
const ML_API_TIMEOUT = 10000; // 10 second timeout

const isProduction = () => (
  (process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase() === 'production'
);

const internalHeaders = () => {
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.INTERNAL_API_KEY) {
    headers['X-Internal-API-Key'] = process.env.INTERNAL_API_KEY;
  } else if (isProduction()) {
    throw new Error('INTERNAL_API_KEY is required in production');
  }
  return headers;
};

/**
 * Score a single transaction for fraud risk
 * Calls Python ML API
 * 
 * @param {Object} transactionData - Transaction details
 * @returns {Promise<Object>} Risk prediction
 */
exports.scoreTransaction = async (transactionData) => {
  try {
    logger.debug(`🤖 Calling ML API: ${ML_API_URL}/score`);
    console.log(`[ML-DEBUG] Sending data to ${ML_API_URL}/score:`, JSON.stringify(transactionData, null, 2));

    const response = await axios.post(`${ML_API_URL}/score`, transactionData, {
      timeout: ML_API_TIMEOUT,
      headers: internalHeaders()
    });

    const prediction = response.data;
    console.log(`[ML-DEBUG] Response from AI Engine:`, JSON.stringify(prediction, null, 2));

    logger.info(
      `✅ Transaction ${transactionData.transactionId} scored: ` +
      `Risk=${prediction.riskScore.toFixed(3)}, ` +
      `Recommendation=${prediction.recommendation}`
    );

    return prediction;
  } catch (err) {
    console.error(`[ML-DEBUG] AI Engine Error:`, err.message);
    if (err.response) {
      console.error(`[ML-DEBUG] AI Engine Response Error:`, err.response.data);
    }
    logger.error(`❌ ML API error (score):`, err.message);

    // Fallback to rule-based scoring if ML is down
    return fallbackScore(transactionData);
  }
};

/**
 * Score multiple transactions in batch
 * More efficient than individual calls
 * 
 * @param {Array} transactions - Array of transaction objects
 * @returns {Promise<Array>} Batch predictions
 */
exports.scoreBatch = async (transactions) => {
  try {
    logger.debug(`🤖 Calling ML API: /score/batch (${transactions.length} transactions)`);

    const response = await axios.post(`${ML_API_URL}/score/batch`,
      { transactions },
      { timeout: ML_API_TIMEOUT, headers: internalHeaders() }
    );

    logger.info(`✅ Batch scored ${response.data.count} transactions`);
    return response.data.results;
  } catch (err) {
    logger.error(`❌ ML API error (batch):`, err.message);

    // Fallback: score each individually
    return Promise.all(transactions.map(tx => exports.scoreTransaction(tx)));
  }
};

/**
 * Get model performance metrics
 * 
 * @returns {Promise<Object>} Model metrics
 */
exports.getModelMetrics = async () => {
  try {
    const response = await axios.get(`${ML_API_URL}/metrics`, {
      timeout: 5000,
      headers: internalHeaders()
    });

    logger.info(`✅ Retrieved model metrics`);
    return response.data;
  } catch (err) {
    logger.error(`❌ ML API error (metrics):`, err.message);
    return null;
  }
};

/**
 * Check ML API health
 * 
 * @returns {Promise<Boolean>} True if API is healthy
 */
exports.checkHealth = async () => {
  try {
    const response = await axios.get(`${ML_API_URL}/health`, {
      timeout: 5000
    });

    return response.status === 200;
  } catch (err) {
    logger.warn(`⚠️  ML API health check failed:`, err.message);
    return false;
  }
};

/**
 * Fallback rule-based scoring (when ML API is down)
 * Uses simple heuristics to score transactions
 * 
 * @param {Object} tx - Transaction data
 * @returns {Object} Risk prediction
 */
function fallbackScore(tx) {
  logger.warn(`⚠️  Using fallback rule-based scoring for TX ${tx.transactionId}`);

  let riskScore = 0.5; // An unavailable model must not silently approve a transaction.

  // Amount deviation (weight: 0.3)
  const userAvg = tx.user_avg_amount || tx.amount;
  if (userAvg > 0) {
    const deviation = Math.abs(tx.amount - userAvg) / userAvg;
    if (deviation > 2) riskScore += 0.3; // 200% above average
    else if (deviation > 1.5) riskScore += 0.2; // 150% above average
    else if (deviation > 1) riskScore += 0.1; // 100% above average
  }

  // New merchant (weight: 0.2)
  if (tx.is_new_merchant) riskScore += 0.2;

  // New device (weight: 0.15)
  if (tx.is_new_device) riskScore += 0.15;

  // Failed attempts (weight: 0.15)
  if (tx.user_failed_attempts > 2) riskScore += 0.15;

  // Location change (weight: 0.1)
  if (tx.location_change) riskScore += 0.1;

  // Velocity score (weight: 0.1)
  if (tx.velocity_score > 0.8) riskScore += 0.1;

  // Clamp score to [0, 1]
  riskScore = Math.min(Math.max(riskScore, 0), 1);

  // Determine recommendation (aligned with fraud_ml_core 0.5 REVIEW / 0.7 BLOCK)
  let recommendation = 'APPROVE';
  if (riskScore >= 0.7) recommendation = 'BLOCK';
  else if (riskScore >= 0.5) recommendation = 'REVIEW';

  return {
    transactionId: tx.transactionId,
    riskScore,
    isFraud: recommendation === 'BLOCK',
    confidence: 0.0,
    explanation: '⚠️ Fallback scoring (ML API unavailable)',
    recommendation,
    processingTime: 10,
    fallback: true
  };
}
exports.fallbackScore = fallbackScore;
/**
 * Train model with labeled data
 * Calls Python training script
 * 
 * @param {Array} trainingData - Labeled transactions
 * @returns {Promise<Object>} Training results
 */
exports.trainModel = async (trainingData) => {
  try {
    logger.info(`🔄 Initiating model training with ${trainingData.length} samples...`);

    const response = await axios.post(`${ML_API_URL}/train`, {
      samples: trainingData
    }, { timeout: 30000 });

    logger.info(`✅ Model training complete:`, response.data);
    return response.data;
  } catch (err) {
    logger.error(`❌ Training error:`, err.message);
    return { success: false, error: err.message };
  }
};

/**
 * Get model version info
 * 
 * @returns {Promise<Object>} Version information
 */
exports.getModelVersion = async () => {
  const metrics = await exports.getModelMetrics();

  if (metrics && metrics.model) {
    return {
      name: metrics.model.name,
      version: metrics.model.version,
      features: metrics.model.features,
      performance: metrics.performance
    };
  }

  return {
    name: 'XGBoost Fraud Detector',
    version: 'fallback',
    features: 15,
    performance: null
  };
};

/**
 * Score receiver/account graph features against the trained Pakistan Mule Network model
 *
 * @param {Object} graphFeatures
 * @returns {Promise<Object|null>}
 */
exports.scoreMule = async (graphFeatures) => {
  try {
    const response = await axios.post(`${ML_API_URL}/score-mule`, graphFeatures, {
      timeout: 3000,
      headers: internalHeaders()
    });
    return response.data;
  } catch (err) {
    logger.debug(`Mule ML scoring unavailable, using rule fallback: ${err.message}`);
    return null;
  }
};

module.exports = exports;
