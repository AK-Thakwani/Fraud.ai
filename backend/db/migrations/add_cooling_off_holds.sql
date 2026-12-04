ALTER TABLE Transactions
    ADD COLUMN IF NOT EXISTS settlement_status VARCHAR(40);

UPDATE Transactions
SET settlement_status = 'SETTLED'
WHERE settlement_status IS NULL;

ALTER TABLE Transactions
    ALTER COLUMN settlement_status SET DEFAULT 'PROCESSING',
    ALTER COLUMN settlement_status SET NOT NULL;

ALTER TABLE Transactions
    DROP CONSTRAINT IF EXISTS transactions_settlement_status_check;

ALTER TABLE Transactions
    ADD CONSTRAINT transactions_settlement_status_check CHECK (settlement_status IN (
        'PROCESSING',
        'HELD_COOLING_OFF',
        'CANCELLED_BY_USER',
        'CANCELLED_UNANSWERED',
        'CONFIRMED_AFTER_COOLING_OFF',
        'PENDING_REVIEW',
        'BLOCKED',
        'SETTLED'
    ));

CREATE TABLE IF NOT EXISTS CoolingOffHolds (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
    transaction_id INTEGER NOT NULL REFERENCES Transactions(id) ON DELETE CASCADE,
    status VARCHAR(40) NOT NULL DEFAULT 'PENDING_COOLING_OFF',
    typology VARCHAR(64) NOT NULL,
    coercion_score NUMERIC(6, 4) NOT NULL,
    expected_loss NUMERIC(15, 2) NOT NULL,
    hold_seconds INTEGER NOT NULL CHECK (hold_seconds > 0),
    unlock_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    answers JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMPTZ,
    CONSTRAINT cooling_off_holds_user_transaction_unique UNIQUE (user_id, transaction_id),
    CONSTRAINT cooling_off_holds_status_check CHECK (status IN (
        'PENDING_COOLING_OFF',
        'CANCELLED_BY_USER',
        'CANCELLED_UNANSWERED',
        'CONFIRMED_AFTER_COOLING_OFF',
        'EXPIRED'
    ))
);

ALTER TABLE CoolingOffHolds
    DROP CONSTRAINT IF EXISTS coolingoffholds_status_check;

ALTER TABLE CoolingOffHolds
    DROP CONSTRAINT IF EXISTS cooling_off_holds_status_check;

ALTER TABLE CoolingOffHolds
    ADD CONSTRAINT cooling_off_holds_status_check CHECK (status IN (
        'PENDING_COOLING_OFF',
        'CANCELLED_BY_USER',
        'CANCELLED_UNANSWERED',
        'CONFIRMED_AFTER_COOLING_OFF',
        'EXPIRED'
    ));

UPDATE CoolingOffHolds
SET status = 'CANCELLED_UNANSWERED',
    resolved_at = COALESCE(resolved_at, CURRENT_TIMESTAMP)
WHERE status = 'EXPIRED';

UPDATE Transactions t
SET settlement_status = CASE h.status
    WHEN 'PENDING_COOLING_OFF' THEN 'HELD_COOLING_OFF'
    WHEN 'CANCELLED_BY_USER' THEN 'CANCELLED_BY_USER'
    WHEN 'CANCELLED_UNANSWERED' THEN 'CANCELLED_UNANSWERED'
    WHEN 'CONFIRMED_AFTER_COOLING_OFF' THEN 'CONFIRMED_AFTER_COOLING_OFF'
END
FROM CoolingOffHolds h
WHERE h.user_id = t.user_id
  AND h.transaction_id = t.id;

CREATE INDEX IF NOT EXISTS idx_cooling_off_holds_pending_expiry
    ON CoolingOffHolds (expires_at)
    WHERE status = 'PENDING_COOLING_OFF';
