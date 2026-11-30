/**
 * Google OAuth Service
 * Handles Google authentication and user creation/update
 */

const { OAuth2Client } = require('google-auth-library');
const db = require('../config/db');
const authService = require('./authService');
const logger = require('../utils/logger');
const bcrypt = require('bcrypt');

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

/**
 * Verify Google ID Token
 * @param {string} token - Google ID token from frontend
 * @returns {Promise<Object>} Ticket object with user info
 */
exports.verifyGoogleToken = async (token) => {
  try {
    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    return payload;
  } catch (error) {
    logger.error('Google token verification failed', error);
    throw new Error('Invalid Google token');
  }
};

/**
 * Get or create user from Google profile
 * @param {Object} googleProfile - Google profile data
 * @returns {Promise<Object>} User object
 */
exports.getOrCreateGoogleUser = async (googleProfile) => {
  try {
    const { email, name, picture, sub } = googleProfile;

    if (!email) {
      throw new Error('Email not provided by Google');
    }

    // Check if user exists
    const existingUser = await db.query(
      'SELECT id, name, email, profile_picture, google_id FROM Users WHERE email = $1',
      [email]
    );

    if (existingUser.rows.length > 0) {
      const user = existingUser.rows[0];

      // Update Google ID if not already set
      if (!user.google_id) {
        await db.query(
          'UPDATE Users SET google_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
          [sub, user.id]
        );
      }

      logger.info('Existing user found for Google login', { email });
      return user;
    }

    // Create new user from Google profile
    const displayName = name || email.split('@')[0];
    
    // Generate a random password for Google sign-ups (they won't use password login)
    const randomPassword = require('crypto').randomBytes(32).toString('hex');
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(randomPassword, salt);

    const newUserResult = await db.query(
      `INSERT INTO Users (name, email, password_hash, profile_picture, google_id, email_verified)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, email, profile_picture, google_id`,
      [displayName, email, password_hash, picture, sub, true]
    );

    const newUser = newUserResult.rows[0];
    logger.info('New user created from Google login', { email, userId: newUser.id });

    return newUser;
  } catch (error) {
    logger.error('Error in getOrCreateGoogleUser', error);
    throw error;
  }
};

/**
 * Handle Google OAuth callback
 * @param {string} token - Google ID token
 * @returns {Promise<Object>} { user, jwtToken }
 */
exports.handleGoogleOAuth = async (token) => {
  try {
    // Verify token
    const googleProfile = await exports.verifyGoogleToken(token);

    // Get or create user
    const user = await exports.getOrCreateGoogleUser(googleProfile);

    // Generate JWT token
    const jwtToken = await authService.generateToken(user.id);

    // Update last login
    await db.query(
      'UPDATE Users SET last_login = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    logger.info('Google OAuth successful', { userId: user.id, email: user.email });

    return {
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        profile_picture: user.profile_picture,
      },
      token: jwtToken,
    };
  } catch (error) {
    logger.error('Google OAuth failed', error);
    throw error;
  }
};
