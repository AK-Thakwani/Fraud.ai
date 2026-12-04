const crypto = require('crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const PostgresRateLimitStore = require('./postgresRateLimitStore');

const getClientIP = (req) => req.ip || req.socket?.remoteAddress || 'unknown';
const ipKey = (req) => `ip:${ipKeyGenerator(getClientIP(req))}`;

const jsonHandler = (message) => (req, res) => {
  res.status(429).json({ success: false, message, error: message });
};

const createLimiter = ({ name, windowMs, max, message, keyGenerator }) => rateLimit({
  windowMs,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  handler: jsonHandler(message),
  store: new PostgresRateLimitStore(name),
  ...(keyGenerator ? { keyGenerator } : {}),
});

const emailKey = (req) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return ipKey(req);
  return `email:${crypto.createHash('sha256').update(email).digest('hex')}`;
};

const loginLimiter = createLimiter({
  name: 'login',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many login attempts, please try again after 15 minutes',
});

const registerLimiter = createLimiter({
  name: 'register',
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'Too many accounts created from this IP, please try again after an hour',
});

const otpVerifyLimiter = createLimiter({
  name: 'otp-verify',
  windowMs: 10 * 60 * 1000,
  max: 5,
  message: 'Too many OTP verification attempts, please try again after 10 minutes',
  keyGenerator: emailKey,
});

const forgotPasswordLimiter = createLimiter({
  name: 'forgot-password',
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: 'Too many password reset requests, please try again after an hour',
  keyGenerator: emailKey,
});

const resetPasswordLimiter = createLimiter({
  name: 'reset-password',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many password reset attempts, please try again after 15 minutes',
  keyGenerator: emailKey,
});

const changePasswordLimiter = createLimiter({
  name: 'change-password',
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'Too many password change attempts, please try again after an hour',
  keyGenerator: (req) => req.user?.id ? `user:${req.user.id}` : ipKey(req),
});

const googleOAuthLimiter = createLimiter({
  name: 'google-oauth',
  windowMs: 60 * 1000,
  max: 10,
  message: 'Too many OAuth attempts, please slow down',
});

const generalLimiter = createLimiter({
  name: 'general',
  windowMs: 60 * 60 * 1000,
  max: 1000,
  message: 'Too many requests from this IP, please try again after an hour',
});

const targetReportLimiter = createLimiter({
  name: 'target-report',
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Too many target reports. Please try again later.',
  keyGenerator: (req) => req.user?.id ? `reporter:${req.user.id}` : `reporter:${ipKeyGenerator(getClientIP(req))}`,
});

module.exports = {
  loginLimiter,
  registerLimiter,
  otpVerifyLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  changePasswordLimiter,
  googleOAuthLimiter,
  generalLimiter,
  targetReportLimiter,
};
