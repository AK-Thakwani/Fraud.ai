/**
 * Health Check Routes
 * For monitoring, load balancers, and deployment orchestration
 */

const express = require('express');
const router = express.Router();
const healthCheckService = require('../services/healthCheckService');
const logger = require('../utils/logger');

/**
 * @route   GET /health
 * @desc    Comprehensive health check for monitoring
 * @access  Public
 * @returns { status, checks: { database, cache, circuitBreakers } }
 */
router.get('/health', async (req, res) => {
  try {
    const health = await healthCheckService.getHealthStatus();
    
    // HTTP status code based on health status
    const statusCode = health.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(health);
  } catch (err) {
    logger.error('Health check failed', err);
    res.status(503).json({
      status: 'unhealthy',
      error: err.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * @route   GET /health/live
 * @desc    Liveness probe (is the server running?)
 * @access  Public
 * @returns { status: 'alive', uptime }
 * 
 * Used by: Kubernetes, Docker, Load Balancers to detect if process is alive
 */
router.get('/health/live', (req, res) => {
  res.status(200).json(healthCheckService.getLiveness());
});

/**
 * @route   GET /health/ready
 * @desc    Readiness probe (is the server ready for traffic?)
 * @access  Public
 * @returns { status: 'ready'|'not_ready', database, cache }
 * 
 * Used by: Kubernetes to determine if server should receive requests
 */
router.get('/health/ready', async (req, res) => {
  try {
    const readiness = await healthCheckService.getReadiness();
    const statusCode = readiness.status === 'ready' ? 200 : 503;
    res.status(statusCode).json(readiness);
  } catch (err) {
    logger.error('Readiness probe failed', err);
    res.status(503).json({
      status: 'not_ready',
      error: err.message
    });
  }
});

/**
 * @route   GET /health/metrics
 * @desc    Performance metrics
 * @access  Public
 * @returns { memory, uptime, processId, platform }
 */
router.get('/health/metrics', (req, res) => {
  res.status(200).json({
    memory: process.memoryUsage(),
    uptime: process.uptime(),
    pid: process.pid,
    platform: process.platform,
    nodeVersion: process.version,
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
