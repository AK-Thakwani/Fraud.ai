/**
 * Google OAuth Routes
 */

const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/validationMiddleware');
const {
  googleAuth,
  googleCallback,
  getGoogleConfig,
} = require('../controllers/googleOAuthController');
const { googleOAuthLimiter } = require('../middleware/rateLimiter');

/**
 * @route   POST /api/auth/google
 * @desc    Google OAuth authentication (token-based)
 * @access  Public
 * @body    { token: "google_id_token" }
 * @returns { user, token (JWT) }
 */
router.post('/google', googleOAuthLimiter, asyncHandler(googleAuth));

/**
 * @route   GET /api/auth/google/config
 * @desc    Get Google OAuth configuration for frontend
 * @access  Public
 * @returns { clientId, redirectUri }
 */
router.get('/google/config', asyncHandler(getGoogleConfig));

/**
 * @route   GET /api/auth/google/callback
 * @desc    Google OAuth callback (redirect-based)
 * @access  Public
 * @query   { code: "authorization_code" }
 */
router.get('/google/callback', asyncHandler(googleCallback));

module.exports = router;
