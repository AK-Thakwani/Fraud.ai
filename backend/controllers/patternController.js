const forensicDiscoveryService = require('../services/forensicDiscoveryService');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * Trigger a Deep Forensic Scan
 * Uses Data Parallelism to analyze historical patterns
 */
exports.triggerDeepScan = async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    // Run scan (This might take a moment, but parallelism makes it faster)
    const results = await forensicDiscoveryService.runDeepScan(userId);
    
    sendSuccess(res, 'Deep forensic scan completed successfully', results);
  } catch (err) {
    logger.error('Controller error in triggerDeepScan:', err.message);
    next(err);
  }
};
