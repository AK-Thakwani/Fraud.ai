/**
 * Transaction Service
 * Handles business logic for transactions
 */

const db = require('../config/db');
const logger = require('../utils/logger');

const addTransaction = async (userId, transactionData) => {
  try {
    const { amount, currency = 'USD', merchant_name, category, location, payment_type, ip_address, device_id } = transactionData;
    const normalizedCurrency = String(currency).toUpperCase();

    const result = await db.query(
      `INSERT INTO Transactions 
        (user_id, amount, currency, merchant_name, category, location, payment_type, ip_address, device_id) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) 
       RETURNING *`,
      [userId, amount, normalizedCurrency, merchant_name, category, location, payment_type, ip_address, device_id]
    );

    const transaction = result.rows[0];
    logger.info('Transaction added', { transactionId: transaction.id, userId, amount });

    // Update spending pattern
    await updateSpendingPattern(userId, category, amount);

    return transaction;
  } catch (err) {
    logger.error('Error in addTransaction service', err);
    throw err;
  }
};

const setSettlementStatus = async (transactionId, userId, requestedStatus) => {
  const result = await db.query(
    `UPDATE Transactions t
     SET settlement_status = CASE
       WHEN t.settlement_status IN (
         'CANCELLED_BY_USER',
         'CANCELLED_UNANSWERED',
         'CONFIRMED_AFTER_COOLING_OFF',
         'BLOCKED',
         'SETTLED'
       ) THEN t.settlement_status
       WHEN EXISTS (
         SELECT 1
         FROM CoolingOffHolds h
         WHERE h.transaction_id = t.id
           AND h.user_id = t.user_id
           AND h.status IN ('CANCELLED_UNANSWERED', 'EXPIRED')
       ) THEN 'CANCELLED_UNANSWERED'
       WHEN EXISTS (
         SELECT 1
         FROM CoolingOffHolds h
         WHERE h.transaction_id = t.id
           AND h.user_id = t.user_id
           AND h.status = 'CANCELLED_BY_USER'
       ) THEN 'CANCELLED_BY_USER'
       WHEN EXISTS (
         SELECT 1
         FROM CoolingOffHolds h
         WHERE h.transaction_id = t.id
           AND h.user_id = t.user_id
           AND h.status = 'PENDING_COOLING_OFF'
       ) THEN CASE WHEN $3 = 'BLOCKED' THEN 'BLOCKED' ELSE 'HELD_COOLING_OFF' END
       ELSE $3
     END
     WHERE t.id = $1 AND t.user_id = $2 AND t.deleted_at IS NULL
     RETURNING settlement_status`,
    [transactionId, userId, requestedStatus]
  );

  if (!result.rows.length) {
    throw new Error('Transaction not found while updating settlement status');
  }
  return result.rows[0].settlement_status;
};

const getTransactions = async (userId, limit = 50, offset = 0, filter = 'All', search = '', sort = 'date_desc') => {
  try {
    let countQuery = 'SELECT COUNT(*) FROM Transactions t';
    let joinClause = 'LEFT JOIN FraudAnalysis fa ON t.id = fa.transaction_id';
    
    const conditions = ['t.user_id = $1', 't.deleted_at IS NULL'];
    const params = [userId];
    let paramIdx = 2;

    if (filter === 'HIGH') {
      conditions.push('fa.fraud_probability >= 0.7');
    } else if (filter === 'VERIFIED') {
      conditions.push('fa.fraud_probability < 0.3');
    }

    if (search && search.trim() !== '') {
      conditions.push(`(t.id::text ILIKE $${paramIdx} OR t.merchant_name ILIKE $${paramIdx})`);
      params.push(`%${search.trim()}%`);
      paramIdx++;
    }

    const whereClause = 'WHERE ' + conditions.join(' AND ');
    
    // count needs join if filter or search is active (search might need it if we search across tables, but here it's on t only. Better safe)
    if (filter !== 'All' || search) {
      countQuery += ' ' + joinClause;
    }

    // 1. Get total count for pagination w/ filters
    const countResult = await db.query(`${countQuery} ${whereClause}`, params);
    const total = parseInt(countResult.rows[0].count);

    // Sorting logic
    let orderClause = 'ORDER BY t.created_at DESC';
    if (sort === 'date_asc') orderClause = 'ORDER BY t.created_at ASC';
    if (sort === 'amount_desc') orderClause = 'ORDER BY t.amount DESC';
    if (sort === 'amount_asc') orderClause = 'ORDER BY t.amount ASC';
    if (sort === 'risk_desc') orderClause = 'ORDER BY fa.fraud_probability DESC NULLS LAST';
    if (sort === 'risk_asc') orderClause = 'ORDER BY fa.fraud_probability ASC NULLS FIRST';

    // 2. Get paginated rows
    const paginatedParams = [...params, limit, offset];
    const sql = `SELECT 
         t.*, 
         fa.fraud_probability AS "riskScore", 
         fa.is_fraud AS "isFraud", 
         fa.model_used AS "modelUsed",
         fa.risk_factors AS "riskFactors",
         fa.explanation AS "explanation"
       FROM Transactions t
       ${joinClause}
       ${whereClause} 
       ${orderClause} 
       LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;

    logger.debug(`🔍 Executing Transaction Query: ${sql}`);
    logger.debug(`📦 Query Params: ${JSON.stringify(paginatedParams)}`);

    const result = await db.query(sql, paginatedParams);

    return {
      transactions: result.rows,
      total
    };
  } catch (err) {
    logger.error('Error in getTransactions service', { error: err.message, stack: err.stack });
    throw err;
  }
};

const getTransactionById = async (transactionId, userId) => {
  try {
    const result = await db.query(
      `SELECT 
         t.*, 
         fa.fraud_probability AS "riskScore", 
         fa.is_fraud AS "isFraud", 
         fa.model_used AS "modelUsed",
         fa.risk_factors AS "riskFactors",
         fa.explanation AS "explanation"
       FROM Transactions t
       LEFT JOIN FraudAnalysis fa ON t.id = fa.transaction_id
       WHERE t.id = $1 AND t.user_id = $2 AND t.deleted_at IS NULL`,
      [transactionId, userId]
    );

    if (result.rows.length === 0) {
      throw new Error('Transaction not found');
    }

    return result.rows[0];
  } catch (err) {
    logger.error('Error in getTransactionById service', err);
    throw err;
  }
};

const updateSpendingPattern = async (userId, category, amount) => {
  try {
    // Check if pattern exists
    const existingResult = await db.query(
      'SELECT * FROM SpendingPatterns WHERE user_id = $1 AND category = $2',
      [userId, category]
    );

    if (existingResult.rows.length > 0) {
      // Update existing pattern
      const pattern = existingResult.rows[0];
      const newCount = pattern.transaction_count + 1;
      const newAvg = (pattern.avg_transaction_amount * pattern.transaction_count + amount) / newCount;
      const newMax = Math.max(pattern.max_transaction_amount, amount);
      const newMin = Math.min(pattern.min_transaction_amount, amount);

      await db.query(
        `UPDATE SpendingPatterns 
         SET avg_transaction_amount = $1, max_transaction_amount = $2, min_transaction_amount = $3, 
             transaction_count = $4, updated_at = CURRENT_TIMESTAMP 
         WHERE user_id = $5 AND category = $6`,
        [newAvg, newMax, newMin, newCount, userId, category]
      );
    } else {
      // Create new pattern
      await db.query(
        `INSERT INTO SpendingPatterns (user_id, category, avg_transaction_amount, max_transaction_amount, min_transaction_amount, transaction_count)
         VALUES ($1, $2, $3, $4, $5, 1)`,
        [userId, category, amount, amount, amount]
      );
    }

    logger.debug('Spending pattern updated', { userId, category, amount });
  } catch (err) {
    logger.error('Error updating spending pattern', err);
  }
};

const deleteTransaction = async (transactionId, userId) => {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE Transactions
       SET deleted_at = CURRENT_TIMESTAMP, deleted_by = $2
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       RETURNING id, deleted_at`,
      [transactionId, userId]
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    await client.query(
      `INSERT INTO TransactionAuditEvents
         (transaction_id, actor_user_id, event_type, event_data)
       VALUES ($1, $2, 'USER_SOFT_DELETED', $3::jsonb)`,
      [transactionId, userId, JSON.stringify({ deletedAt: result.rows[0].deleted_at })]
    );
    await client.query('COMMIT');
    logger.info('Transaction deleted', { transactionId, userId });
    return result.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error('Error in deleteTransaction service', err);
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  addTransaction,
  setSettlementStatus,
  getTransactions,
  getTransactionById,
  deleteTransaction,
  updateSpendingPattern,
};
