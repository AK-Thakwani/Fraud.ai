ALTER TABLE Transactions
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deleted_by INTEGER;

CREATE INDEX IF NOT EXISTS idx_transactions_active_user_created
    ON Transactions (user_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS TransactionAuditEvents (
    id BIGSERIAL PRIMARY KEY,
    transaction_id INTEGER NOT NULL,
    actor_user_id INTEGER,
    event_type VARCHAR(64) NOT NULL,
    event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_transaction_audit_events_transaction_created
    ON TransactionAuditEvents (transaction_id, created_at);

CREATE OR REPLACE FUNCTION prevent_transaction_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'TransactionAuditEvents is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transaction_audit_events_append_only ON TransactionAuditEvents;
CREATE TRIGGER transaction_audit_events_append_only
    BEFORE UPDATE OR DELETE ON TransactionAuditEvents
    FOR EACH ROW EXECUTE FUNCTION prevent_transaction_audit_mutation();
