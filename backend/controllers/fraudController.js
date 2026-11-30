/**
 * Fraud Controller
 * Handles fraud-related endpoints
 */

const fraudService = require('../services/fraudService');
const transactionService = require('../services/transactionService');
const appScamService = require('../services/appScamService');
const mlService = require('../services/mlService');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

exports.getAlerts = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const alerts = await fraudService.getUnresolvedAlerts(userId);

    sendSuccess(res, 'Alerts retrieved successfully', alerts);
  } catch (err) {
    next(err);
  }
};

exports.resolveAlert = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    if (!id || isNaN(id)) {
      return sendError(res, 'Invalid alert ID', 400);
    }

    const alert = await fraudService.resolveAlert(id, userId);

    sendSuccess(res, 'Alert resolved successfully', alert);
  } catch (err) {
    next(err);
  }
};

exports.getTransactionAnalysis = async (req, res, next) => {
  try {
    const { transactionId } = req.params;
    const userId = req.user.id;

    if (!transactionId || isNaN(transactionId)) {
      return sendError(res, 'Invalid transaction ID', 400);
    }

    // Verify transaction belongs to user
    const transaction = await transactionService.getTransactionById(transactionId, userId);
    if (!transaction) {
      return sendError(res, 'Transaction not found', 404);
    }

    // Get fraud analysis for this transaction
    const db = require('../config/db');
    const result = await db.query(
      'SELECT * FROM FraudAnalysis WHERE transaction_id = $1',
      [transactionId]
    );

    if (result.rows.length === 0) {
      return sendSuccess(res, 'No fraud analysis available', null);
    }

    sendSuccess(res, 'Fraud analysis retrieved', result.rows[0]);
  } catch (err) {
    next(err);
  }
};

exports.getUserRiskScore = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const db = require('../config/db');
    const result = await db.query(
      'SELECT current_risk_score, risk_level FROM Users WHERE id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      return sendError(res, 'User not found', 404);
    }

    sendSuccess(res, 'User risk score retrieved', result.rows[0]);
  } catch (err) {
    next(err);
  }
};

exports.getAllAlerts = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { status = 'unresolved', limit = 50, offset = 0 } = req.query;

    // Validate pagination
    const parsedLimit = parseInt(limit);
    const parsedOffset = parseInt(offset);

    if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      return sendError(res, 'Limit must be between 1 and 100', 400);
    }

    if (isNaN(parsedOffset) || parsedOffset < 0) {
      return sendError(res, 'Offset must be 0 or greater', 400);
    }

    if (!['unresolved', 'resolved', 'all'].includes(status)) {
      return sendError(res, 'Status must be unresolved, resolved, or all', 400);
    }

    const db = require('../config/db');
    let query = 'SELECT * FROM FraudAlerts WHERE user_id = $1';
    const params = [userId];

    if (status === 'unresolved') {
      query += ' AND is_resolved = FALSE';
    } else if (status === 'resolved') {
      query += ' AND is_resolved = TRUE';
    }

    query += ' ORDER BY created_at DESC LIMIT $2 OFFSET $3';
    params.push(parsedLimit, parsedOffset);

    const result = await db.query(query, params);

    sendSuccess(res, 'Alerts retrieved', result.rows);
  } catch (err) {
    next(err);
  }
};

exports.getMerchantTrust = async (req, res, next) => {
  try {
    const merchants = await fraudService.getGlobalMerchantTrust();
    sendSuccess(res, 'Global merchant trust index retrieved', merchants);
  } catch (err) {
    next(err);
  }
};

exports.resolveCoolingOff = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { transactionId, decision, answers } = req.body || {};

    if (!transactionId || !decision) {
      return sendError(res, 'transactionId and decision (CONFIRM or CANCEL) are required', 400);
    }

    const resolved = await appScamService.resolveCoolingOffHold(userId, transactionId, decision, answers);

    if (resolved.status === 'CANCELLED_BY_USER') {
      const db = require('../config/db');
      await db.query(
        `UPDATE FraudAnalysis
         SET is_fraud = true,
             flagged_reason = 'APP_SCAM_CANCELLED_IN_COOLING_OFF',
             user_label = 'FRAUD'
         WHERE transaction_id = $1`,
        [transactionId]
      ).catch((e) => logger.warn(`Cooling-off DB update skipped: ${e.message}`));
    }

    sendSuccess(res, 'Cooling-off challenge resolved', resolved);
  } catch (err) {
    if (err.statusCode) {
      return sendError(res, err.message, err.statusCode, err.remainingSeconds ? { remainingSeconds: err.remainingSeconds } : undefined);
    }
    next(err);
  }
};

exports.getIntelligenceSummary = async (req, res, next) => {
  try {
    const mlMetrics = await mlService.getModelMetrics();
    sendSuccess(res, 'Fraud intelligence summary retrieved', {
      thresholds: { review: 0.5, block: 0.7 },
      temporalDrift: mlMetrics?.temporal_drift || null,
      modelPerformance: mlMetrics?.performance || null,
      protectionsActive: [
        'APP_SCAM_COERCION_COOLING_OFF',
        'RECEIVER_FAN_IN_MULE_GRAPH',
        'SMURFING_STRUCTURING_DETECTOR',
        'PSI_TEMPORAL_DRIFT_MONITOR',
      ],
    });
  } catch (err) {
    next(err);
  }
};
