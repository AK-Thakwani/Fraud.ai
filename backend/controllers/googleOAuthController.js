/**
 * Google OAuth Controller
 * Handles Google authentication endpoints
 */

const googleOAuthService = require('../services/googleOAuthService');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * Google OAuth Sign-in/Sign-up
 * Frontend sends Google ID token
 * Backend verifies and creates/updates user
 */
exports.googleAuth = async (req, res, next) => {
  try {
    const { token } = req.body;

    if (!token) {
      return sendError(res, 'Google token is required', 400);
    }

    // Handle Google OAuth
    const result = await googleOAuthService.handleGoogleOAuth(token);

    sendSuccess(
      res,
      'Google authentication successful',
      {
        user: result.user,
        token: result.token,
      },
      200
    );
  } catch (error) {
    logger.error('Google auth error', error);
    
    if (error.message.includes('Invalid')) {
      return sendError(res, 'Invalid Google token', 401);
    }
    
    next(error);
  }
};

/**
 * Google OAuth Callback (for server-side auth flow)
 * This is used when frontend redirects to Google and back
 */
exports.googleCallback = async (req, res, next) => {
  try {
    const { code } = req.query;

    if (!code) {
      return sendError(res, 'Authorization code is required', 400);
    }

    // TODO: Exchange code for token using Google OAuth2Client
    // This requires server-side token exchange
    // For now, we recommend using frontend token approach

    sendError(res, 'Server-side flow not implemented. Use frontend token flow.', 501);
  } catch (error) {
    logger.error('Google callback error', error);
    next(error);
  }
};

/**
 * Get Google login configuration
 * Frontend uses this to initialize Google sign-in
 */
exports.getGoogleConfig = async (req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;

    if (!clientId || clientId.includes('YOUR_CLIENT_ID')) {
      return sendError(
        res,
        'Google OAuth not configured. Please set GOOGLE_CLIENT_ID in .env',
        503
      );
    }

    sendSuccess(res, 'Google OAuth configuration', {
      clientId,
      redirectUri: process.env.GOOGLE_CALLBACK_URL,
    });
  } catch (error) {
    next(error);
  }
};
