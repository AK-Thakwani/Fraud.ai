const db = require('../config/db');
const logger = require('../utils/logger');

class PostgresRateLimitStore {
  constructor(namespace) {
    this.namespace = namespace;
    this.windowMs = 60 * 60 * 1000;
    this.cleanupCounter = 0;
  }

  init(options) {
    this.windowMs = options.windowMs;
  }

  async increment(key) {
    const bucketKey = `${this.namespace}:${key}`;
    const result = await db.query(
      `INSERT INTO ApiRateLimitBuckets (bucket_key, hits, reset_at)
       VALUES ($1, 1, CURRENT_TIMESTAMP + ($2 * INTERVAL '1 millisecond'))
       ON CONFLICT (bucket_key) DO UPDATE
       SET hits = CASE
             WHEN ApiRateLimitBuckets.reset_at <= CURRENT_TIMESTAMP THEN 1
             ELSE ApiRateLimitBuckets.hits + 1
           END,
           reset_at = CASE
             WHEN ApiRateLimitBuckets.reset_at <= CURRENT_TIMESTAMP
               THEN CURRENT_TIMESTAMP + ($2 * INTERVAL '1 millisecond')
             ELSE ApiRateLimitBuckets.reset_at
           END
       RETURNING hits, reset_at`,
      [bucketKey, this.windowMs]
    );

    this.cleanupCounter += 1;
    if (this.cleanupCounter >= 1000) {
      this.cleanupCounter = 0;
      void db.query('DELETE FROM ApiRateLimitBuckets WHERE reset_at < CURRENT_TIMESTAMP')
        .catch((error) => {
          logger.error('Rate-limit bucket cleanup failed', { message: error.message });
        });
    }

    return {
      totalHits: Number(result.rows[0].hits),
      resetTime: new Date(result.rows[0].reset_at),
    };
  }

  async decrement(key) {
    await db.query(
      `UPDATE ApiRateLimitBuckets
       SET hits = GREATEST(0, hits - 1)
       WHERE bucket_key = $1 AND reset_at > CURRENT_TIMESTAMP`,
      [`${this.namespace}:${key}`]
    );
  }

  async resetKey(key) {
    await db.query(
      'DELETE FROM ApiRateLimitBuckets WHERE bucket_key = $1',
      [`${this.namespace}:${key}`]
    );
  }

  async shutdown() {}
}

module.exports = PostgresRateLimitStore;
