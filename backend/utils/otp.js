/**
 * OTP Utilities
 * Generate, verify, and manage One-Time Passwords
 */

const crypto = require('crypto');

/**
 * Generate a 6-digit OTP
 * @returns {string} 6-digit OTP
 */
exports.generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

/**
 * Generate OTP expiry time (5 minutes from now)
 * @returns {Date} Expiry timestamp
 */
exports.getOTPExpiry = () => {
  const expiry = new Date();
  expiry.setMinutes(expiry.getMinutes() + 5); // 5 minute window
  return expiry;
};

/**
 * Check if OTP is expired
 * @param {Date} expiryTime - The expiry timestamp to check
 * @returns {boolean} true if expired, false if still valid
 */
exports.isOTPExpired = (expiryTime) => {
  return new Date() > new Date(expiryTime);
};

/**
 * Generate password reset token (for security backup)
 * @returns {string} Random token
 */
exports.generateResetToken = () => {
  return crypto.randomBytes(32).toString('hex');
};
