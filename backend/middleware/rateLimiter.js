/**
 * Rate Limiting Middleware
 * Protects critical endpoints from brute force and abuse
 */

const rateLimit = require('express-rate-limit');

// Helper function to get client IP (handles IPv4 and IPv6)
const getClientIP = (req) => {
  return req.ip || req.connection.remoteAddress || req.socket.remoteAddress || '127.0.0.1';
};

// Custom handler that returns JSON instead of plain text
const jsonHandler = (message) => (req, res) => {
  res.status(429).json({
    success: false,
    message: message,
    error: message
  });
};

// CRITICAL: Login endpoint - 5 attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts
  message: 'Too many login attempts, please try again after 15 minutes',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many login attempts, please try again after 15 minutes'),
  keyGenerator: (req, res) => {
    return getClientIP(req);
  }
});

// CRITICAL: Register endpoint - 5 registration attempts per hour per IP
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 registration attempts
  message: 'Too many accounts created from this IP, please try again after an hour',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many accounts created from this IP, please try again after an hour'),
  keyGenerator: (req, res) => {
    return getClientIP(req);
  }
});

// CRITICAL: OTP verification - 5 attempts per 10 minutes per email
const otpVerifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 5, // 5 OTP guesses
  message: 'Too many OTP verification attempts, please try again after 10 minutes',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many OTP verification attempts, please try again after 10 minutes'),
  keyGenerator: (req, res) => {
    // Rate limit by email address (from request body) or IP
    return req.body?.email || getClientIP(req);
  }
});

// HIGH: Forgot password - 3 requests per hour per email
const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 OTP requests
  message: 'Too many password reset requests, please try again after an hour',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many password reset requests, please try again after an hour'),
  keyGenerator: (req, res) => {
    // Rate limit by email address or IP
    return req.body?.email || getClientIP(req);
  }
});

// MEDIUM: Change password - 5 attempts per hour per user
const changePasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 attempts
  message: 'Too many password change attempts, please try again after an hour',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many password change attempts, please try again after an hour'),
  keyGenerator: (req, res) => {
    // Rate limit by user ID (from JWT) or IP
    return `user_${req.user?.id}` || getClientIP(req);
  }
});

// MEDIUM: Google OAuth - 10 attempts per minute per IP
const googleOAuthLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 OAuth attempts
  message: 'Too many OAuth attempts, please slow down',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many OAuth attempts, please slow down'),
  keyGenerator: (req, res) => {
    return getClientIP(req);
  }
});

// LOW: General API rate limit - 1000 requests per hour per IP
const generalLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 1000, // 1000 requests
  message: 'Too many requests from this IP, please try again after an hour',
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler('Too many requests from this IP, please try again after an hour'),
  keyGenerator: (req, res) => {
    return getClientIP(req);
  }
});

module.exports = {
  loginLimiter,
  registerLimiter,
  otpVerifyLimiter,
  forgotPasswordLimiter,
  changePasswordLimiter,
  googleOAuthLimiter,
  generalLimiter
};
