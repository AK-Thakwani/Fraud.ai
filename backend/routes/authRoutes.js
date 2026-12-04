const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/validationMiddleware');
const authMiddleware = require('../middleware/authMiddleware');
const { 
  registerUser, 
  loginUser, 
  forgotPassword, 
  verifyPasswordOTP, 
  resetPasswordWithOTP, 
  resetPassword, 
  changePassword 
} = require('../controllers/authController');
const {
  loginLimiter,
  registerLimiter,
  otpVerifyLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  changePasswordLimiter
} = require('../middleware/rateLimiter');

// @route   POST api/auth/register
// @desc    Register user
// @access  Public
router.post('/register', registerLimiter, asyncHandler(registerUser));

// @route   POST api/auth/login
// @desc    Login user & get token
// @access  Public
router.post('/login', loginLimiter, asyncHandler(loginUser));

// @route   POST api/auth/forgot-password
// @desc    Request password reset OTP (send email with OTP)
// @access  Public
router.post('/forgot-password', forgotPasswordLimiter, asyncHandler(forgotPassword));

// @route   POST api/auth/verify-otp
// @desc    Verify OTP code from email
// @access  Public
router.post('/verify-otp', otpVerifyLimiter, asyncHandler(verifyPasswordOTP));

// @route   POST api/auth/reset-password-otp
// @desc    Reset password with OTP verification token
// @access  Public
router.post('/reset-password-otp', resetPasswordLimiter, asyncHandler(resetPasswordWithOTP));

// @route   POST api/auth/reset-password
// @desc    Reset password with token (legacy)
// @access  Public
router.post('/reset-password', resetPasswordLimiter, asyncHandler(resetPassword));

// @route   PUT api/auth/change-password
// @desc    Change password (authenticated)
// @access  Private
router.put('/change-password', authMiddleware, changePasswordLimiter, asyncHandler(changePassword));

module.exports = router;
