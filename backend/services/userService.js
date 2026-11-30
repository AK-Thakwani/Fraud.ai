/**
 * User Service
 * Handles business logic for user management
 */

const db = require('../config/db');
const logger = require('../utils/logger');
const bcrypt = require('bcrypt');
const { PASSWORD_SALT_ROUNDS } = require('../config/constants');

const getUserProfile = async (userId) => {
  try {
    const result = await db.query(
      `SELECT id, name, email, current_risk_score, risk_level, last_login, is_active, created_at 
       FROM Users WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      throw new Error('User not found');
    }

    return result.rows[0];
  } catch (err) {
    logger.error('Error in getUserProfile service', err);
    throw err;
  }
};

const updateUserProfile = async (userId, { name, email }) => {
  try {
    // Check if email already exists (if changing email)
    if (email) {
      const existingResult = await db.query(
        'SELECT id FROM Users WHERE email = $1 AND id != $2',
        [email, userId]
      );
      if (existingResult.rows.length > 0) {
        throw new Error('Email already in use');
      }
    }

    const result = await db.query(
      `UPDATE Users 
       SET name = COALESCE($1, name), email = COALESCE($2, email), updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, name, email, current_risk_score, risk_level, created_at`,
      [name || null, email || null, userId]
    );

    if (result.rows.length === 0) {
      throw new Error('User not found');
    }

    logger.info('User profile updated', { userId });
    return result.rows[0];
  } catch (err) {
    logger.error('Error in updateUserProfile service', err);
    throw err;
  }
};

const getUserById = async (userId) => {
  try {
    const result = await db.query(
      `SELECT id, name, email, current_risk_score, risk_level, created_at 
       FROM Users WHERE id = $1 AND is_active = TRUE`,
      [userId]
    );

    if (result.rows.length === 0) {
      throw new Error('User not found');
    }

    return result.rows[0];
  } catch (err) {
    logger.error('Error in getUserById service', err);
    throw err;
  }
};

const changePassword = async (userId, oldPassword, newPassword) => {
  try {
    const userResult = await db.query('SELECT password_hash FROM Users WHERE id = $1', [userId]);
    
    if (userResult.rows.length === 0) {
      throw new Error('User not found');
    }

    const passwordHash = userResult.rows[0].password_hash;
    
    // Verify old password
    const isMatch = await bcrypt.compare(oldPassword, passwordHash);
    if (!isMatch) {
      throw new Error('Invalid current password');
    }

    // Hash new password
    const salt = await bcrypt.genSalt(PASSWORD_SALT_ROUNDS);
    const newPasswordHash = await bcrypt.hash(newPassword, salt);

    // Update password
    await db.query(
      'UPDATE Users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [newPasswordHash, userId]
    );

    logger.info('User password changed', { userId });
    return { success: true, message: 'Password changed successfully' };
  } catch (err) {
    logger.error('Error in changePassword service', err);
    throw err;
  }
};

const resetPassword = async (email, resetToken, newPassword) => {
  try {
    // TODO: Implement token-based password reset
    // For now, simple email verification
    const userResult = await db.query('SELECT id FROM Users WHERE email = $1', [email]);
    
    if (userResult.rows.length === 0) {
      throw new Error('User not found');
    }

    const userId = userResult.rows[0].id;

    // Hash new password
    const salt = await bcrypt.genSalt(PASSWORD_SALT_ROUNDS);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await db.query(
      'UPDATE Users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [passwordHash, userId]
    );

    logger.info('User password reset', { userId });
    return { success: true, message: 'Password reset successfully' };
  } catch (err) {
    logger.error('Error in resetPassword service', err);
    throw err;
  }
};

module.exports = {
  getUserProfile,
  updateUserProfile,
  getUserById,
  changePassword,
  resetPassword,
};
