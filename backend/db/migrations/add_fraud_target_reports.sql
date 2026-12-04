CREATE TABLE IF NOT EXISTS FraudTargetReports (
    id BIGSERIAL PRIMARY KEY,
    target_type VARCHAR(20) NOT NULL CHECK (target_type IN ('merchant', 'account', 'card', 'crypto')),
    target_identifier VARCHAR(255) NOT NULL,
    reason TEXT NOT NULL DEFAULT 'Reported by user',
    reporter_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING_REVIEW'
        CHECK (status IN ('PENDING_REVIEW', 'CONFIRMED', 'REJECTED')),
    reviewed_by INTEGER REFERENCES Users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMPTZ,
    UNIQUE (reporter_id, target_type, target_identifier)
);

CREATE INDEX IF NOT EXISTS idx_fraud_target_reports_status_created
    ON FraudTargetReports (status, created_at);

CREATE TABLE IF NOT EXISTS FraudTargetReportAttempts (
    id BIGSERIAL PRIMARY KEY,
    reporter_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fraud_target_report_attempts_reporter_created
    ON FraudTargetReportAttempts (reporter_id, created_at);
