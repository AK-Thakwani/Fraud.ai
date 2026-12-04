const db = require('../config/db');

const TERMINAL_STATUSES = {
  CONFIRM: 'CONFIRMED_AFTER_COOLING_OFF',
  CANCEL: 'CANCELLED_BY_USER',
};

const mapHold = (row) => ({
  id: row.id,
  userId: row.user_id,
  transactionId: row.transaction_id,
  status: row.status,
  typology: row.typology,
  coercionScore: Number(row.coercion_score),
  expectedLoss: Number(row.expected_loss),
  holdSeconds: row.hold_seconds,
  unlockAt: new Date(row.unlock_at).toISOString(),
  expiresAt: new Date(row.expires_at).toISOString(),
  answers: row.answers || [],
  createdAt: new Date(row.created_at).toISOString(),
  resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
});

const createError = (message, statusCode, extra = {}) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  Object.assign(error, extra);
  return error;
};

const insertHold = async (hold) => {
  const result = await db.query(
    `INSERT INTO CoolingOffHolds
       (user_id, transaction_id, status, typology, coercion_score, expected_loss,
        hold_seconds, unlock_at, expires_at, answers, created_at)
     VALUES ($1, $2, 'PENDING_COOLING_OFF', $3, $4, $5, $6, $7, $8, '[]'::jsonb, $9)
     ON CONFLICT (user_id, transaction_id) DO NOTHING
     RETURNING *`,
    [
      hold.userId,
      hold.transactionId,
      hold.typology,
      hold.coercionScore,
      hold.expectedLoss,
      hold.holdSeconds,
      hold.unlockAt,
      hold.expiresAt,
      hold.createdAt,
    ]
  );

  if (result.rows.length) return mapHold(result.rows[0]);

  const existing = await db.query(
    'SELECT * FROM CoolingOffHolds WHERE user_id = $1 AND transaction_id = $2',
    [hold.userId, hold.transactionId]
  );
  if (!existing.rows.length) {
    throw new Error('Cooling-off hold insert conflicted but the existing hold could not be loaded');
  }
  return mapHold(existing.rows[0]);
};

const resolveHold = async (userId, transactionId, decision, answers = [], now) => {
  if (!TERMINAL_STATUSES[decision]) {
    throw createError('Decision must be CONFIRM or CANCEL', 400);
  }

  const client = await db.connect();
  let transactionOpen = false;

  try {
    await client.query('BEGIN');
    transactionOpen = true;

    const result = await client.query(
      `SELECT * FROM CoolingOffHolds
       WHERE user_id = $1 AND transaction_id = $2
       FOR UPDATE`,
      [userId, transactionId]
    );

    if (!result.rows.length) {
      throw createError('No cooling-off hold found for this transaction', 404);
    }

    const clockResult = await client.query('SELECT clock_timestamp() AS current_time');
    const decisionTime = now || new Date(clockResult.rows[0].current_time);
    const hold = result.rows[0];
    const expiry = new Date(hold.expires_at);

    if (hold.status === 'PENDING_COOLING_OFF' && expiry <= decisionTime) {
      const cancelledResult = await client.query(
        `UPDATE CoolingOffHolds
         SET status = 'CANCELLED_UNANSWERED', answers = $2::jsonb, resolved_at = $3
         WHERE id = $1 AND status = 'PENDING_COOLING_OFF'
         RETURNING *`,
        [hold.id, JSON.stringify(decision === 'CANCEL' && Array.isArray(answers) ? answers : []), decisionTime]
      );
      await client.query(
        `UPDATE Transactions
         SET settlement_status = 'CANCELLED_UNANSWERED'
         WHERE id = $1`,
        [hold.transaction_id]
      );
      await client.query(
        `UPDATE FraudAnalysis
         SET is_fraud = true,
             flagged_reason = 'APP_SCAM_UNANSWERED_COOLING_OFF'
         WHERE transaction_id = $1`,
        [hold.transaction_id]
      );
      await client.query('COMMIT');
      transactionOpen = false;
      const cancelledHold = mapHold(cancelledResult.rows[0]);
      if (decision === 'CANCEL') return cancelledHold;
      throw createError('Cooling-off hold has expired and was cancelled', 410, {
        resolvedHold: cancelledHold,
      });
    }

    if (hold.status !== 'PENDING_COOLING_OFF') {
      const resolved = mapHold(hold);

      if (hold.status === 'EXPIRED' || hold.status === 'CANCELLED_UNANSWERED') {
        let cancelled = resolved;

        if (hold.status === 'EXPIRED') {
          const cancelledResult = await client.query(
            `UPDATE CoolingOffHolds
             SET status = 'CANCELLED_UNANSWERED', answers = $2::jsonb, resolved_at = $3
             WHERE id = $1 AND status = 'EXPIRED'
             RETURNING *`,
            [hold.id, JSON.stringify(decision === 'CANCEL' && Array.isArray(answers) ? answers : []), decisionTime]
          );
          await client.query(
            `UPDATE Transactions
             SET settlement_status = 'CANCELLED_UNANSWERED'
             WHERE id = $1`,
            [hold.transaction_id]
          );
          await client.query(
            `UPDATE FraudAnalysis
             SET is_fraud = true,
                 flagged_reason = 'APP_SCAM_UNANSWERED_COOLING_OFF'
             WHERE transaction_id = $1`,
            [hold.transaction_id]
          );
          cancelled = mapHold(cancelledResult.rows[0]);
        }

        await client.query('COMMIT');
        transactionOpen = false;
        if (decision === 'CANCEL') return cancelled;
        throw createError('Cooling-off hold has expired and was cancelled', 410, {
          resolvedHold: cancelled,
        });
      }

      if (hold.status === TERMINAL_STATUSES[decision]) {
        await client.query('COMMIT');
        transactionOpen = false;
        return resolved;
      }

      await client.query('COMMIT');
      transactionOpen = false;
      throw createError(`Cooling-off hold already resolved as ${hold.status}`, 409, {
        resolvedHold: resolved,
      });
    }

    if (decision === 'CONFIRM') {
      const remainingMs = new Date(hold.unlock_at).getTime() - decisionTime.getTime();
      if (remainingMs > 0) {
        const remainingSeconds = Math.ceil(remainingMs / 1000);
        throw createError(
          `Cooling-off period active. Please wait ${remainingSeconds}s before confirming.`,
          409,
          { remainingSeconds }
        );
      }
    }

    const updated = await client.query(
      `UPDATE CoolingOffHolds
       SET status = $2, answers = $3::jsonb, resolved_at = $4
       WHERE id = $1 AND status = 'PENDING_COOLING_OFF'
       RETURNING *`,
      [hold.id, TERMINAL_STATUSES[decision], JSON.stringify(Array.isArray(answers) ? answers : []), decisionTime]
    );

    if (!updated.rows.length) {
      throw createError('Cooling-off hold was resolved by another request', 409);
    }

    const transactionStatus = decision === 'CANCEL'
      ? 'CANCELLED_BY_USER'
      : 'CONFIRMED_AFTER_COOLING_OFF';
    const transactionUpdate = await client.query(
      `UPDATE Transactions
       SET settlement_status = $2
       WHERE id = $1
         AND (
           ($2 = 'CONFIRMED_AFTER_COOLING_OFF'
             AND settlement_status IN ('PROCESSING', 'HELD_COOLING_OFF', 'PENDING_REVIEW'))
           OR ($2 = 'CANCELLED_BY_USER'
             AND settlement_status NOT IN (
               'CANCELLED_BY_USER',
               'CANCELLED_UNANSWERED',
               'CONFIRMED_AFTER_COOLING_OFF',
               'SETTLED'
             ))
         )
       RETURNING id`,
      [hold.transaction_id, transactionStatus]
    );
    if (!transactionUpdate.rows.length) {
      throw createError('Transaction is not eligible for this decision', 409);
    }

    if (decision === 'CANCEL') {
      await client.query(
        `UPDATE FraudAnalysis
         SET is_fraud = true,
             flagged_reason = 'APP_SCAM_CANCELLED_IN_COOLING_OFF'
         WHERE transaction_id = $1`,
        [hold.transaction_id]
      );
    }

    await client.query('COMMIT');
    transactionOpen = false;
    return mapHold(updated.rows[0]);
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const expireDueHolds = async (now) => {
  const result = await db.query(
    `WITH sweep_clock AS MATERIALIZED (
       SELECT COALESCE($1::timestamptz, clock_timestamp()) AS current_time
     ),
     due_holds AS (
       SELECT id
       FROM CoolingOffHolds
       WHERE status IN ('PENDING_COOLING_OFF', 'EXPIRED')
         AND expires_at <= (SELECT current_time FROM sweep_clock)
       ORDER BY expires_at, id
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     ),
     cancelled_holds AS (
       UPDATE CoolingOffHolds h
       SET status = 'CANCELLED_UNANSWERED',
           resolved_at = (SELECT current_time FROM sweep_clock)
       FROM due_holds d
       WHERE h.id = d.id AND h.status IN ('PENDING_COOLING_OFF', 'EXPIRED')
       RETURNING h.*
     ),
     cancelled_transactions AS (
       UPDATE Transactions t
       SET settlement_status = 'CANCELLED_UNANSWERED'
       FROM cancelled_holds h
       WHERE t.id = h.transaction_id AND t.user_id = h.user_id
       RETURNING t.id
     ),
     flagged_analysis AS (
       UPDATE FraudAnalysis fa
       SET is_fraud = true,
           flagged_reason = 'APP_SCAM_UNANSWERED_COOLING_OFF'
       FROM cancelled_holds h
       WHERE fa.transaction_id = h.transaction_id
       RETURNING fa.transaction_id
     )
     SELECT * FROM cancelled_holds`,
    [now || null, 100]
  );
  return result.rows.map(mapHold);
};

module.exports = {
  insertHold,
  resolveHold,
  expireDueHolds,
};
