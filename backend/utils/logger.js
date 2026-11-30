/**
 * Logger Utility
 * Provides centralized logging for the application
 */

const logger = {
  info: (message, data = {}) => {
    console.log(`[INFO] ${new Date().toISOString()}: ${message}`, data);
  },
  
  error: (message, error = {}) => {
    console.error(`[ERROR] ${new Date().toISOString()}: ${message}`, error);
  },
  
  warn: (message, data = {}) => {
    console.warn(`[WARN] ${new Date().toISOString()}: ${message}`, data);
  },
  
  debug: (message, data = {}) => {
    if (process.env.DEBUG_MODE === 'true') {
      console.log(`[DEBUG] ${new Date().toISOString()}: ${message}`, data);
    }
  },
};

module.exports = logger;
