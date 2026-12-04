/**
 * Error Handler Middleware
 * Centralized error handling for all routes
 */

const logger = require('../utils/logger');
const { sendError } = require('../utils/response');

const errorHandler = (err, req, res, next) => {
  logger.error('Application error', {
    message: err.message,
    stack: err.stack,
    url: req.originalUrl,
    method: req.method,
  });

  // Default error
  let statusCode = 500;
  let message = 'Internal server error';

  // Specific error handling
  if (err.message === 'Invalid credentials') {
    statusCode = 401;
    message = 'Invalid email or password';
  } else if (err.code === 'TARGET_REPORT_RATE_LIMIT') {
    statusCode = 429;
    message = err.message;
  } else if (err.message === 'User already exists') {
    statusCode = 400;
    message = 'Email already registered';
  } else if (err.message === 'Transaction not found') {
    statusCode = 404;
    message = 'Transaction not found';
  } else if (err.message === 'Alert not found') {
    statusCode = 404;
    message = 'Alert not found';
  } else if (err.message && err.message.includes('validation')) {
    statusCode = 400;
    message = err.message;
  }

  sendError(res, message, statusCode);
};

// Catch-all for unhandled rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection', { reason, promise });
});

module.exports = errorHandler;
