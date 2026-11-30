-- ========================================
-- FRAUD.AI - Database Schema
-- ========================================

-- Users Table: Stores user account information and fraud risk profiles
CREATE TABLE Users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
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
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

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
