/**
 * Health Check Service
 * Monitors system health and readiness
 */

const db = require('../config/db');
const cache = require('../services/cacheService');
const { breakers, getAllStatuses } = require('../utils/circuitBreaker');
const logger = require('../utils/logger');

/**
 * Detailed health check
 */
const getHealthStatus = async () => {
  const startTime = Date.now();
  const status = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    checks: {
      database: { status: 'unknown' },
      cache: { status: 'unknown' },
      circuitBreakers: {}
    }
  };

  // Database health check
  try {
    const dbResult = await Promise.race([
      db.query('SELECT NOW()'),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Database timeout')), 5000)
      )
    ]);

    status.checks.database = {
      status: 'healthy',
      responseTime: Date.now() - startTime
    };
  } catch (err) {
    status.checks.database = {
      status: 'unhealthy',
      error: err.message
    };
    status.status = 'degraded';
  }

  // Cache health check
  try {
    const cacheHealthy = await cache.healthCheck();
    status.checks.cache = {
      status: cacheHealthy ? 'healthy' : 'unhealthy',
      responseTime: Date.now() - startTime
    };
  } catch (err) {
    status.checks.cache = {
      status: 'unhealthy',
      error: err.message
    };
    status.status = 'degraded';
  }

  // Circuit breakers status
  status.checks.circuitBreakers = getAllStatuses();

  // Check if any critical circuit breaker is open
  for (const [name, breaker] of Object.entries(breakers)) {
    if (breaker.state === 'OPEN' && name !== 'emailService') {
      status.status = 'degraded';
    }
  }

  status.responseTime = Date.now() - startTime;
  return status;
};

/**
 * Liveness probe (is server running?)
 */
const getLiveness = () => {
  return {
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  };
};

/**
 * Readiness probe (is server ready to accept traffic?)
 */
const getReadiness = async () => {
  try {
    // Quick database check
    await db.query('SELECT 1');

    // Quick cache check
    const cacheHealthy = await cache.healthCheck();

    return {
      status: cacheHealthy ? 'ready' : 'not_ready',
      database: 'connected',
      cache: cacheHealthy ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString()
    };
  } catch (err) {
    logger.error('Readiness check failed', err);
    return {
      status: 'not_ready',
      error: err.message,
      timestamp: new Date().toISOString()
    };
  }
};

module.exports = {
  getHealthStatus,
  getLiveness,
  getReadiness
};
