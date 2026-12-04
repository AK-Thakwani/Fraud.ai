const db = require('../config/db');

const claim = async (userId, key, requestHash) => {
  await db.query(
    `WITH expired AS (
       SELECT user_id, idempotency_key
       FROM TransactionIdempotency
       WHERE expires_at <= CURRENT_TIMESTAMP
       ORDER BY expires_at
       LIMIT 1000
       FOR UPDATE SKIP LOCKED
     )
     DELETE FROM TransactionIdempotency record
     USING expired
     WHERE record.user_id = expired.user_id
       AND record.idempotency_key = expired.idempotency_key`
  );

  const inserted = await db.query(
    `INSERT INTO TransactionIdempotency
       (user_id, idempotency_key, request_hash, status)
     VALUES ($1, $2, $3, 'PROCESSING')
     ON CONFLICT (user_id, idempotency_key) DO UPDATE
     SET request_hash = EXCLUDED.request_hash,
         status = 'PROCESSING',
         response_status = NULL,
         response_body = NULL,
         expires_at = NULL,
         updated_at = CURRENT_TIMESTAMP
     WHERE TransactionIdempotency.status IN ('COMPLETED', 'FAILED')
       AND TransactionIdempotency.expires_at <= CURRENT_TIMESTAMP
     RETURNING status`,
    [userId, key, requestHash]
  );
  if (inserted.rows.length) return { state: 'ACQUIRED' };

  const existing = await db.query(
    `SELECT request_hash, status, response_status, response_body
     FROM TransactionIdempotency
     WHERE user_id = $1 AND idempotency_key = $2`,
    [userId, key]
  );
  if (!existing.rows.length) {
    throw new Error('Idempotency record disappeared after a conflicting insert.');
  }

  const record = existing.rows[0];
  if (record.request_hash !== requestHash) return { state: 'MISMATCH' };
  if (record.status === 'COMPLETED' || record.status === 'FAILED') {
    return {
      state: 'REPLAY',
      statusCode: record.response_status,
      responseBody: record.response_body,
    };
  }
  return { state: 'IN_PROGRESS' };
};

const finish = async (userId, key, requestHash, status, statusCode, responseBody) => {
  const result = await db.query(
    `UPDATE TransactionIdempotency
     SET status = $4,
         response_status = $5,
         response_body = $6::jsonb,
         expires_at = CURRENT_TIMESTAMP + INTERVAL '24 hours',
         updated_at = CURRENT_TIMESTAMP
     WHERE user_id = $1
       AND idempotency_key = $2
       AND request_hash = $3
       AND status = 'PROCESSING'
     RETURNING idempotency_key`,
    [userId, key, requestHash, status, statusCode, JSON.stringify(responseBody)]
  );
  if (!result.rows.length) {
    throw new Error('Could not finalize the transaction idempotency record.');
  }
};

module.exports = {
  claim,
  finish,
};
