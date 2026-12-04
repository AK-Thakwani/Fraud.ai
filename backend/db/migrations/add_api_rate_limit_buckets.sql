CREATE TABLE IF NOT EXISTS ApiRateLimitBuckets (
    bucket_key TEXT PRIMARY KEY,
    hits INTEGER NOT NULL CHECK (hits >= 0),
    reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limit_buckets_reset_at
    ON ApiRateLimitBuckets (reset_at);
