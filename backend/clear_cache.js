const cacheService = require('./services/cacheService');
const logger = require('./utils/logger');

async function clearCache() {
  try {
    logger.info('🧹 Clearing global cache...');
    await cacheService.flushAll(); 
    logger.info('✅ Cache cleared successfully');
    process.exit(0);
  } catch (err) {
    logger.error('❌ Failed to clear cache:', err.message);
    process.exit(1);
  }
}

clearCache();
