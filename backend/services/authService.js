/**
 * Auth Service
 * Handles business logic for authentication
 */

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const logger = require('../utils/logger');
const { PASSWORD_SALT_ROUNDS, JWT_EXPIRY } = require('../config/constants');
const USER_ROLES = new Set(['customer', 'analyst', 'admin']);

const normalizeRole = (role) => {
  const normalizedRole = String(role || 'customer').toLowerCase();
  return USER_ROLES.has(normalizedRole) ? normalizedRole : 'customer';
};

const registerUser = async (name, email, password) => {
  try {
    // Check if user exists
    const userResult = await db.query('SELECT id FROM Users WHERE email = $1', [email]);
    if (userResult.rows.length > 0) {
      throw new Error('User already exists');
    }

    // Hash password
    const salt = await bcrypt.genSalt(PASSWORD_SALT_ROUNDS);
    const password_hash = await bcrypt.hash(password, salt);

    // Insert user
    const newUserResult = await db.query(
      'INSERT INTO Users (name, email, password_hash, is_active) VALUES ($1, $2, $3, true) RETURNING id, name, email',
      [name, email, password_hash]
    );

    const user = newUserResult.rows[0];
    logger.info('User registered successfully', { userId: user.id, email });

    return { ...user, role: 'customer' };
  } catch (err) {
    logger.error('Error in registerUser service', err);
    throw err;
  }
};

const loginUser = async (email, password) => {
  try {
    const userResult = await db.query('SELECT * FROM Users WHERE email = $1', [email]);
    if (userResult.rows.length === 0) {
      throw new Error('Invalid credentials');
    }

    const user = userResult.rows[0];

    // Check password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw new Error('Invalid credentials');
    }

    logger.info('User logged in successfully', { userId: user.id });

    // Return user WITHOUT password
    const { password_hash, ...userWithoutPassword } = user;
    return { ...userWithoutPassword, role: normalizeRole(user.role) };
  } catch (err) {
    logger.error('Error in loginUser service', err);
    throw err;
  }
};

const generateToken = (userId, role = 'customer') => {
  const payload = {
    user: {
      id: userId,
      role: normalizeRole(role),
    },
  };

  return new Promise((resolve, reject) => {
    jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: JWT_EXPIRY }, (err, token) => {
      if (err) {
        reject(err);
      } else {
        resolve(token);
      }
    });
  });
};

const recordLoginAttempt = async (email, ipAddress, success, reason = null) => {
  try {
    let userId = null;
    if (success) {
      const userResult = await db.query('SELECT id FROM Users WHERE email = $1', [email]);
      if (userResult.rows.length > 0) {
        userId = userResult.rows[0].id;
      }
    }

    // Try to record login attempt, but don't fail if LoginAttempts table doesn't exist
    try {
      await db.query(
        'INSERT INTO LoginAttempts (user_id, email, ip_address, success, reason) VALUES ($1, $2, $3, $4, $5)',
        [userId, email, ipAddress, success, reason]
      );
      logger.info('Login attempt recorded', { email, success });
    } catch (tableErr) {
      if (tableErr.code === '42P01') {
        // Table doesn't exist - log but don't fail
        logger.warn('LoginAttempts table does not exist', { email });
      } else {
        throw tableErr;
      }
    }
  } catch (err) {
    logger.error('Error recording login attempt', err);
  }
};

const resetPasswordForUser = async (userId, newPassword) => {
  try {
    // Validate user exists
    const userResult = await db.query('SELECT id FROM Users WHERE id = $1', [userId]);
    if (userResult.rows.length === 0) {
      throw new Error('User not found');
    }

    // Hash new password
    const salt = await bcrypt.genSalt(PASSWORD_SALT_ROUNDS);
    const password_hash = await bcrypt.hash(newPassword, salt);

    // Update password
    await db.query(
      'UPDATE Users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [password_hash, userId]
    );

    logger.info('Password reset successfully', { userId });
    return { success: true };
  } catch (err) {
    logger.error('Error in resetPasswordForUser service', err);
    throw err;
  }
};

module.exports = {
  registerUser,
  loginUser,
  generateToken,
  recordLoginAttempt,
  resetPasswordForUser,
};
