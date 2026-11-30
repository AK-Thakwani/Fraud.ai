CREATE TABLE IF NOT EXISTS merchant_reputation (
    merchant_name       TEXT PRIMARY KEY,
    is_verified         BOOLEAN DEFAULT FALSE,
    risk_score          FLOAT DEFAULT 0.5,
    transaction_count   INT DEFAULT 0,
    fraud_count         INT DEFAULT 0,
    last_updated        TIMESTAMP DEFAULT NOW()
);

-- Index for fast lookups on every transaction
CREATE INDEX IF NOT EXISTS idx_merchant_name ON merchant_reputation (LOWER(merchant_name));
