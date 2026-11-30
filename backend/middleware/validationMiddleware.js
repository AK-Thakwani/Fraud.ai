/**
 * Validation Middleware
 * Wraps route handlers with error handling
 */

const logger = require('../utils/logger');
const { sendError } = require('../utils/response');

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const validateRequest = (validator) => (req, res, next) => {
  const result = validator(req.body);
  if (!result.isValid) {
    return sendError(res, result.errors.join(', '), 400);
  }
  next();
};

module.exports = {
  asyncHandler,
  validateRequest,
};
