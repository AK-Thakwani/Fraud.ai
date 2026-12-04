CREATE TABLE IF NOT EXISTS TransactionIdempotency (
    user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(128) NOT NULL,
    request_hash VARCHAR(64) NOT NULL
        CONSTRAINT transaction_idempotency_request_hash_check
            CHECK (request_hash ~ '^[0-9a-f]{64}$'),
    status VARCHAR(16) NOT NULL,
    response_status SMALLINT,
    response_body JSONB,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, idempotency_key),
    CONSTRAINT transaction_idempotency_status_check
        CHECK (status IN ('PROCESSING', 'COMPLETED', 'FAILED')),
    CONSTRAINT transaction_idempotency_response_check
        CHECK (
            (status = 'PROCESSING' AND response_status IS NULL AND response_body IS NULL AND expires_at IS NULL)
            OR
            (status IN ('COMPLETED', 'FAILED') AND response_status IS NOT NULL AND response_body IS NOT NULL AND expires_at IS NOT NULL)
        )
);

CREATE INDEX IF NOT EXISTS idx_transaction_idempotency_expiry
    ON TransactionIdempotency (expires_at)
    WHERE expires_at IS NOT NULL;
