-- ========================================
-- FRAUD.AI - Database Schema
-- ========================================

-- Users Table: Stores user account information and fraud risk profiles
CREATE TABLE Users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'customer'
        CONSTRAINT users_role_check CHECK (role IN ('customer', 'analyst', 'admin')),
    current_risk_score INT DEFAULT 0,
    risk_level VARCHAR(20) DEFAULT 'LOW',
    last_login TIMESTAMP,                           -- Track last login for suspicious pattern detection
    failed_login_attempts INT DEFAULT 0,            -- Count brute force attempts
    is_active BOOLEAN DEFAULT TRUE,                 -- Soft delete / account status
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, -- Track when user data changed
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Transactions Table: Records all financial transactions for fraud detection
CREATE TABLE Transactions (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES Users(id) ON DELETE CASCADE,
    amount DECIMAL(15, 2) NOT NULL,                 -- Increased precision for large amounts ($999,999.99)
    currency VARCHAR(10) DEFAULT 'USD',
    merchant_name VARCHAR(100),
    category VARCHAR(50),
    location VARCHAR(100),
    payment_type VARCHAR(50),
    ip_address VARCHAR(45),                         -- IPv4 or IPv6 for location verification
    device_id VARCHAR(255),                         -- Track device fingerprint
    is_manual_review BOOLEAN DEFAULT FALSE,         -- Flag for manual inspection
    transaction_date TIMESTAMP,
    settlement_status VARCHAR(40) NOT NULL DEFAULT 'PROCESSING'
        CONSTRAINT transactions_settlement_status_check CHECK (settlement_status IN (
            'PROCESSING',
            'HELD_COOLING_OFF',
            'CANCELLED_BY_USER',
            'CANCELLED_UNANSWERED',
            'CONFIRMED_AFTER_COOLING_OFF',
            'PENDING_REVIEW',
            'BLOCKED',
            'SETTLED'
        )),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ,
    deleted_by INTEGER
);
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

CREATE TABLE IF NOT EXISTS TransactionIdempotency (
    user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(128) NOT NULL,
    request_hash VARCHAR(64) NOT NULL
        CONSTRAINT transaction_idempotency_request_hash_check
            CHECK (request_hash ~ '^[0-9a-f]{64}$'),
    status VARCHAR(16) NOT NULL
        CONSTRAINT transaction_idempotency_status_check
            CHECK (status IN ('PROCESSING', 'COMPLETED', 'FAILED')),
    response_status SMALLINT,
    response_body JSONB,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, idempotency_key),
    CONSTRAINT transaction_idempotency_response_check
        CHECK (
            (status = 'PROCESSING' AND response_status IS NULL AND response_body IS NULL AND expires_at IS NULL)
            OR
            (status IN ('COMPLETED', 'FAILED') AND response_status IS NOT NULL AND response_body IS NOT NULL AND expires_at IS NOT NULL)
        )
);

CREATE TABLE IF NOT EXISTS ApiRateLimitBuckets (
    bucket_key TEXT PRIMARY KEY,
    hits INTEGER NOT NULL CHECK (hits >= 0),
    reset_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_rate_limit_buckets_reset_at
    ON ApiRateLimitBuckets (reset_at);

-- FraudAnalysis Table: Stores AI model predictions and fraud scoring
CREATE TABLE FraudAnalysis (
    id SERIAL PRIMARY KEY,
    transaction_id INT REFERENCES Transactions(id) ON DELETE CASCADE,
    model_used VARCHAR(50),
    fraud_probability FLOAT,
    is_fraud BOOLEAN DEFAULT FALSE,
    is_flagged BOOLEAN DEFAULT FALSE,
    flagged_reason VARCHAR(255),                    -- Why it was flagged (e.g., "Unusual location", "High amount")
    shap_explanation TEXT,                          -- AI explainability: which features triggered fraud detection
    analyst_notes TEXT,                             -- Notes from manual review
    analyst_id INT,                                 -- Who reviewed it (if manual)
    analyzed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP                           -- When manual review happened
);

-- LoginAttempts Table: Track login history for brute force detection
CREATE TABLE LoginAttempts (
    id SERIAL PRIMARY KEY,
    user_id INT,
    email VARCHAR(100),
    ip_address VARCHAR(45),
    success BOOLEAN,
    reason VARCHAR(100),                            -- 'Invalid password', 'Account locked', 'Success', etc.
    attempted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- SpendingPatterns Table: User spending baseline for fraud detection
CREATE TABLE SpendingPatterns (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES Users(id) ON DELETE CASCADE,
    category VARCHAR(50),
    avg_transaction_amount DECIMAL(15, 2),         -- Average spent in this category
    max_transaction_amount DECIMAL(15, 2),         -- Highest spent in this category
    min_transaction_amount DECIMAL(15, 2),         -- Lowest spent in this category
    transaction_count INT DEFAULT 0,               -- Total transactions in category
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- FraudAlerts Table: User notifications for suspicious activity
CREATE TABLE FraudAlerts (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES Users(id) ON DELETE CASCADE,
    transaction_id INT REFERENCES Transactions(id) ON DELETE CASCADE,
    alert_type VARCHAR(50),                        -- 'HIGH_PROBABILITY', 'UNUSUAL_LOCATION', 'VELOCITY_CHECK', 'UNUSUAL_AMOUNT'
    severity VARCHAR(20),                          -- 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
    message TEXT,
    is_resolved BOOLEAN DEFAULT FALSE,             -- User acknowledged the alert
    resolved_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ========================================
-- INDEXES: Speed up common queries
-- ========================================
CREATE INDEX idx_transactions_user ON Transactions(user_id);
CREATE INDEX idx_transactions_category ON Transactions(category);
CREATE INDEX idx_transactions_user_date ON Transactions(user_id, transaction_date);
CREATE INDEX idx_fraud_probability ON FraudAnalysis(fraud_probability);
CREATE INDEX idx_fraud_is_flagged ON FraudAnalysis(is_flagged);
CREATE INDEX idx_fraud_transaction ON FraudAnalysis(transaction_id);
CREATE INDEX idx_login_attempts_user ON LoginAttempts(user_id);
CREATE INDEX idx_login_attempts_email ON LoginAttempts(email);
CREATE INDEX idx_login_attempts_attempted ON LoginAttempts(attempted_at);
CREATE INDEX idx_spending_patterns_user_category ON SpendingPatterns(user_id, category);
CREATE INDEX idx_fraud_alerts_user ON FraudAlerts(user_id);
CREATE INDEX idx_fraud_alerts_unresolved ON FraudAlerts(is_resolved);

-- Durable APP scam cooling-off state; Redis is only a cache for these records.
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

CREATE INDEX IF NOT EXISTS idx_cooling_off_holds_pending_expiry
    ON CoolingOffHolds (expires_at)
    WHERE status = 'PENDING_COOLING_OFF';
