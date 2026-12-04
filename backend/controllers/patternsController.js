/**
 * Spending Patterns Controller
 * Handles user spending patterns and analytics
 */

const validators = require('../utils/validators');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

exports.getSpendingPatterns = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const db = require('../config/db');

    const result = await db.query(
      `SELECT * FROM SpendingPatterns 
       WHERE user_id = $1 
       ORDER BY category ASC`,
      [userId]
    );

    sendSuccess(res, 'Spending patterns retrieved', result.rows);
  } catch (err) {
    next(err);
  }
};

exports.getPatternByCategory = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { category } = req.params;
    const db = require('../config/db');

    if (!category || category.length === 0) {
      return sendError(res, 'Category is required', 400);
    }

    const result = await db.query(
      `SELECT * FROM SpendingPatterns 
       WHERE user_id = $1 AND category = $2`,
      [userId, category]
    );

    if (result.rows.length === 0) {
      return sendSuccess(res, 'No pattern found for this category', null);
    }

    sendSuccess(res, 'Spending pattern retrieved', result.rows[0]);
  } catch (err) {
    next(err);
  }
};

exports.getSpendingAnalytics = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { timeframe = '30' } = req.query; // Days
    const db = require('../config/db');

    const parsedTimeframe = parseInt(timeframe);
    if (isNaN(parsedTimeframe) || parsedTimeframe < 1 || parsedTimeframe > 365) {
      return sendError(res, 'Timeframe must be between 1 and 365 days', 400);
    }

    // Get transactions for timeframe
    const txResult = await db.query(
      `SELECT 
        category,
        COUNT(*) as transaction_count,
        SUM(amount::numeric) as total_amount,
        AVG(amount::numeric) as avg_amount,
        MAX(amount::numeric) as max_amount,
        MIN(amount::numeric) as min_amount
       FROM Transactions
       WHERE user_id = $1 AND deleted_at IS NULL
       AND created_at >= NOW() - INTERVAL '1 day' * $2
       GROUP BY category
       ORDER BY total_amount DESC`,
      [userId, parsedTimeframe]
    );

    sendSuccess(res, 'Spending analytics retrieved', {
      timeframe: `${parsedTimeframe} days`,
      categories: txResult.rows,
      total: txResult.rows.reduce((sum, cat) => sum + parseFloat(cat.total_amount || 0), 0)
    });
  } catch (err) {
    next(err);
  }
};

exports.getTopCategories = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { limit = 5 } = req.query;
    const db = require('../config/db');

    const parsedLimit = parseInt(limit);
    if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 20) {
      return sendError(res, 'Limit must be between 1 and 20', 400);
    }

    const result = await db.query(
      `SELECT 
        category,
        transaction_count,
        avg_transaction_amount,
        max_transaction_amount,
        min_transaction_amount
       FROM SpendingPatterns
       WHERE user_id = $1
       ORDER BY avg_transaction_amount DESC
       LIMIT $2`,
      [userId, parsedLimit]
    );

    sendSuccess(res, 'Top spending categories retrieved', result.rows);
  } catch (err) {
    next(err);
  }
};

exports.createPattern = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { category, target_amount } = req.body;
    const db = require('../config/db');

    // Validate input
    const validation = validators.validateSpendingPattern({ category, target_amount });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    // Check if pattern exists
    const existingResult = await db.query(
      'SELECT id FROM SpendingPatterns WHERE user_id = $1 AND category = $2',
      [userId, category]
    );

    if (existingResult.rows.length > 0) {
      return sendError(res, 'Pattern already exists for this category', 400);
    }

    // Create new pattern
    const result = await db.query(
      `INSERT INTO SpendingPatterns (user_id, category, avg_transaction_amount, max_transaction_amount, min_transaction_amount, transaction_count)
       VALUES ($1, $2, $3, $4, $5, 0)
       RETURNING *`,
      [userId, category, target_amount || 0, target_amount || 0, target_amount || 0]
    );

    logger.info('Spending pattern created', { userId, category });
    sendSuccess(res, 'Spending pattern created', result.rows[0], 201);
  } catch (err) {
    next(err);
  }
};
