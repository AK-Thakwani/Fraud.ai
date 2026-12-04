/**
 * Caching Service
 * Uses Redis for caching frequently accessed data
 * Improves performance and reduces database load
 */

const Redis = require('ioredis');
const logger = require('../utils/logger');

// In-memory fallback if Redis is unavailable
const memoryCache = new Map();
let useMemoryCache = false;
const configuredNamespace = String(process.env.CACHE_NAMESPACE || 'fraudai').replace(/:+$/, '');
if (!/^[A-Za-z0-9_-]+$/.test(configuredNamespace)) {
  throw new Error('CACHE_NAMESPACE must contain only letters, numbers, underscores, and hyphens');
}
const CACHE_NAMESPACE = `${configuredNamespace}:`;
const namespacedKey = (key) => `${CACHE_NAMESPACE}${key}`;

// Create Redis client with error handling
const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  retryStrategy: (times) => {
    if (times >= 3 && !useMemoryCache) {
      useMemoryCache = true;
      logger.warn('Redis remains unavailable. Using process-local cache until Redis reconnects.');
    }
    if (times > 3) {
      if (!useMemoryCache) {
        useMemoryCache = true;
      }
    }
    return Math.min(times * 250, 10000);
  },
  enableReadyCheck: false,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 3
});

redis.on('connect', () => {
  logger.info('Redis cache connected successfully');
  useMemoryCache = false;
});

redis.on('error', (err) => {
  if (!useMemoryCache) {
    logger.error('Redis cache error', { message: err.message });
  }
});

redis.on('close', () => {
  if (!useMemoryCache) {
    logger.warn('Redis cache connection closed');
  }
});

// Cache TTLs (Time To Live in seconds)
const CACHE_KEYS = {
  USER_PROFILE: (userId) => `user:profile:${userId}`,
  USER_TRANSACTIONS: (userId) => `user:transactions:${userId}`,
  USER_PATTERNS: (userId) => `user:patterns:${userId}`,
  USER_ALERTS: (userId) => `user:alerts:${userId}`,
  USER_RISK_SCORE: (userId) => `user:risk:${userId}`,
  FRAUD_STATS: 'fraud:stats',
  SYSTEM_HEALTH: 'system:health',
  MERCHANT_AUDIT: (name) => `merchant:audit:v2:${name.toLowerCase().replace(/\s+/g, '_')}`,
  COOLING_OFF: (userId, transactionId) => `cooling_off:${userId}:${transactionId}`
};

const CACHE_EXPIRY = {
  USER_PROFILE: 3600, // 1 hour
  TRANSACTIONS: 300, // 5 minutes (fast refresh)
  PATTERNS: 7200, // 2 hours
  ALERTS: 60, // 1 minute (very fast for security)
  RISK_SCORE: 600, // 10 minutes
  FRAUD_STATS: 1800, // 30 minutes
  SYSTEM_HEALTH: 10, // 10 seconds
  MERCHANT_AUDIT: 172800, // 48 hours (mostly static)
  COOLING_OFF: 900 // 15 minutes
};

/**
 * Get value from cache
 */
const get = async (key) => {
  try {
    if (useMemoryCache) {
      const data = memoryCache.get(key);
      if (data && data.expiry > Date.now()) {
        logger.debug('Memory cache hit', { key });
        return data.value;
      }
      if (data && data.expiry <= Date.now()) {
        memoryCache.delete(key);
      }
      return null;
    }

    const value = await redis.get(namespacedKey(key));
    if (value) {
      logger.debug('Cache hit', { key });
      return JSON.parse(value);
    }
    logger.debug('Cache miss', { key });
    return null;
  } catch (err) {
    logger.error('Cache get error', { key, error: err.message });
    return null;
  }
};

/**
 * Set value in cache with TTL
 */
const set = async (key, value, ttl = 600) => {
  try {
    if (useMemoryCache) {
      memoryCache.set(key, {
        value,
        expiry: Date.now() + (ttl * 1000)
      });
      logger.debug('Memory cache set', { key, ttl });
      return true;
    }

    await redis.setex(namespacedKey(key), ttl, JSON.stringify(value));
    logger.debug('Cache set', { key, ttl });
    return true;
  } catch (err) {
    logger.error('Cache set error', { key, error: err.message });
    return false;
  }
};

/**
 * Delete cache key
 */
/**
 * Delete cache keys by prefix
 */
const delPrefix = async (prefix) => {
  try {
    if (useMemoryCache) {
      for (const key of memoryCache.keys()) {
        if (key === prefix || key.startsWith(`${prefix}:`)) {
          memoryCache.delete(key);
        }
      }
      logger.debug('Memory cache deleted by prefix', { prefix });
      return true;
    }

    let deletedCount = 0;
    const targetKey = namespacedKey(prefix);
    const stream = redis.scanStream({ match: `${CACHE_NAMESPACE}*`, count: 100 });
    for await (const keys of stream) {
      const matchingKeys = keys.filter((key) => key === targetKey || key.startsWith(`${targetKey}:`));
      if (matchingKeys.length > 0) {
        await redis.del(...matchingKeys);
        deletedCount += matchingKeys.length;
      }
    }
    
    logger.debug('Cache deleted by prefix', { prefix, deletedCount });
    return true;
  } catch (err) {
    logger.error('Cache delete by prefix error', { prefix, error: err.message });
    return false;
  }
};

const del = async (key) => {
  try {
    if (useMemoryCache) {
      memoryCache.delete(key);
      logger.debug('Memory cache deleted', { key });
      return true;
    }

    await redis.del(namespacedKey(key));
    logger.debug('Cache deleted', { key });
    return true;
  } catch (err) {
    logger.error('Cache delete error', { key, error: err.message });
    return false;
  }
};

/**
 * Invalidate user-related caches
 */
const invalidateUserCache = async (userId) => {
  try {
    const keys = [
      CACHE_KEYS.USER_PROFILE(userId),
      CACHE_KEYS.USER_TRANSACTIONS(userId),
      CACHE_KEYS.USER_PATTERNS(userId),
      CACHE_KEYS.USER_ALERTS(userId),
      CACHE_KEYS.USER_RISK_SCORE(userId)
    ];

    await Promise.all(keys.map((key) => del(key)));
    
    logger.info('User cache invalidated with prefixes', { userId });
    return true;
  } catch (err) {
    logger.error('Cache invalidation error', { userId, error: err.message });
    return false;
  }
};

/**
 * Clear all caches
 */
const flushAll = async () => {
  try {
    if (useMemoryCache) {
      memoryCache.clear();
      logger.warn('All memory caches cleared');
      return true;
    }

    let deletedCount = 0;
    const stream = redis.scanStream({ match: `${CACHE_NAMESPACE}*`, count: 100 });
    for await (const keys of stream) {
      if (keys.length > 0) {
        await redis.del(...keys);
        deletedCount += keys.length;
      }
    }
    logger.warn('Fraud.ai cache namespace cleared', { deletedCount, namespace: CACHE_NAMESPACE });
    return true;
  } catch (err) {
    logger.error('Flush all error', { error: err.message });
    return false;
  }
};

/**
 * Get cache statistics
 */
const getStats = async () => {
  try {
    const info = await redis.info('stats');
    return info;
  } catch (err) {
    logger.error('Cache stats error', err);
    return null;
  }
};

/**
 * Health check for Redis
 */
const healthCheck = async () => {
  try {
    const pong = await redis.ping();
    return pong === 'PONG';
  } catch (err) {
    logger.error('Redis health check failed', err);
    return false;
  }
};

module.exports = {
  redis,
  get,
  set,
  del,
  delPrefix,
  CACHE_KEYS,
  CACHE_EXPIRY,
  invalidateUserCache,
  flushAll,
  getStats,
  healthCheck
};
