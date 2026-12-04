/**
 * Auth Controller
 * Handles authentication endpoints
 */

const authService = require('../services/authService');
const userService = require('../services/userService');
const validators = require('../utils/validators');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');
const { generateOTP, getOTPExpiry, isOTPExpired } = require('../utils/otp');
const emailService = require('../utils/emailService');
const db = require('../config/db');
exports.registerUser = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    // Validate input
    const validation = validators.validateRegister({ name, email, password });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    const user = await authService.registerUser(name, email, password);
    const token = await authService.generateToken(user.id, user.role);

    await authService.recordLoginAttempt(email, req.ip, true, 'Registration');

    sendSuccess(res, 'User registered successfully', { token, user }, 201);
  } catch (err) {
    const email = req.body?.email || 'unknown';
    await authService.recordLoginAttempt(email, req.ip, false, err.message);
    next(err);
  }
};

exports.loginUser = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate input
    const validation = validators.validateLogin({ email, password });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    const user = await authService.loginUser(email, password);
    const token = await authService.generateToken(user.id, user.role);

    await authService.recordLoginAttempt(email, req.ip, true, 'Login');

    // Update last login
    const db = require('../config/db');
    await db.query(
      'UPDATE Users SET last_login = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );

    sendSuccess(res, 'Login successful', { token, user });
  } catch (err) {
    await authService.recordLoginAttempt(req.body?.email || 'unknown', req.ip, false, err.message);
    next(err);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    // Validate email
    if (!email || !validators.isValidEmail(email)) {
      return sendError(res, 'Valid email is required', 400);
    }

    // Check if user exists
    const userResult = await db.query('SELECT id FROM Users WHERE email = $1', [email]);
    if (userResult.rows.length === 0) {
      // Don't reveal if email exists (security best practice)
      return sendSuccess(res, 'If email exists, OTP will be sent', null);
    }

    const userId = userResult.rows[0].id;

    // Generate OTP
    const otp = generateOTP();
    const expiryTime = getOTPExpiry();

    // Delete any existing unexpired OTPs for this email
    await db.query(
      'DELETE FROM PasswordResetTokens WHERE email = $1 AND expires_at > NOW()',
      [email]
    );

    // Save OTP to database
    await db.query(
      `INSERT INTO PasswordResetTokens (user_id, email, otp, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [userId, email, otp, expiryTime]
    );

    // Send OTP email
    await emailService.sendOTPEmail(email, otp);

    sendSuccess(res, 'OTP has been sent to your email. Valid for 5 minutes.', {
      email,
      message: 'Use the OTP code to verify your identity'
    });
  } catch (err) {
    next(err);
  }
};

exports.verifyPasswordOTP = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    // Validate inputs
    if (!email || !validators.isValidEmail(email)) {
      return sendError(res, 'Valid email is required', 400);
    }

    if (!otp || otp.length !== 6 || isNaN(otp)) {
      return sendError(res, 'OTP must be 6 digits', 400);
    }

    // Find OTP record
    const result = await db.query(
      `SELECT id, user_id, expires_at, is_verified 
       FROM PasswordResetTokens 
       WHERE email = $1 AND otp = $2 
       ORDER BY created_at DESC LIMIT 1`,
      [email, otp]
    );

    if (result.rows.length === 0) {
      return sendError(res, 'Invalid OTP', 400);
    }

    const tokenRecord = result.rows[0];

    // Check if OTP is expired
    if (isOTPExpired(tokenRecord.expires_at)) {
      return sendError(res, 'OTP has expired. Request a new one.', 400);
    }

    // Check if already verified
    if (tokenRecord.is_verified) {
      return sendError(res, 'OTP already used. Request a new one.', 400);
    }

    // Mark OTP as verified
    await db.query(
      'UPDATE PasswordResetTokens SET is_verified = TRUE WHERE id = $1',
      [tokenRecord.id]
    );

    // Generate temporary verification token (valid for 10 minutes)
    const verificationToken = require('crypto').randomBytes(32).toString('hex');
    const verifyExpiry = new Date();
    verifyExpiry.setMinutes(verifyExpiry.getMinutes() + 10);

    await db.query(
      'UPDATE PasswordResetTokens SET token = $1 WHERE id = $2',
      [verificationToken, tokenRecord.id]
    );

    sendSuccess(res, 'OTP verified successfully. You can now reset your password.', {
      verificationToken,
      email
    });
  } catch (err) {
    next(err);
  }
};

exports.resetPasswordWithOTP = async (req, res, next) => {
  try {
    const { email, verificationToken, newPassword, confirmPassword } = req.body;

    // Validate inputs
    if (!email || !validators.isValidEmail(email)) {
      return sendError(res, 'Valid email is required', 400);
    }

    if (!verificationToken) {
      return sendError(res, 'Verification token is required', 400);
    }

    if (!validators.isStrongPassword(newPassword)) {
      return sendError(
        res,
        'Password must be at least 8 characters with uppercase, lowercase, and number',
        400
      );
    }

    if (newPassword !== confirmPassword) {
      return sendError(res, 'Passwords do not match', 400);
    }

    // Verify the token
    const result = await db.query(
      `SELECT user_id, is_verified, expires_at 
       FROM PasswordResetTokens 
       WHERE email = $1 AND token = $2 AND is_verified = TRUE`,
      [email, verificationToken]
    );

    if (result.rows.length === 0) {
      return sendError(res, 'Invalid or expired verification token', 400);
    }

    const tokenRecord = result.rows[0];

    // Check if token is expired
    if (isOTPExpired(tokenRecord.expires_at)) {
      return sendError(res, 'Verification token has expired. Request a new OTP.', 400);
    }

    const userId = tokenRecord.user_id;

    // Update password using authService
    await authService.resetPasswordForUser(userId, newPassword);

    // Mark token as used
    await db.query(
      'UPDATE PasswordResetTokens SET used_at = NOW() WHERE email = $1 AND token = $2',
      [email, verificationToken]
    );

    // Send confirmation email
    await emailService.sendPasswordResetConfirmation(email);

    sendSuccess(res, 'Password reset successfully. You can now login with your new password.', null);
  } catch (err) {
    next(err);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { email, newPassword } = req.body;

    // Validate input
    const validation = validators.validateResetPassword({ email, newPassword });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    await userService.resetPassword(email, null, newPassword);

    // Send confirmation email
    await emailService.sendPasswordResetConfirmation(email);

    sendSuccess(res, 'Password has been reset successfully');
  } catch (err) {
    next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { oldPassword, newPassword } = req.body;

    // Validate input
    const validation = validators.validateChangePassword({ oldPassword, newPassword });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    await userService.changePassword(userId, oldPassword, newPassword);

    sendSuccess(res, 'Password changed successfully');
  } catch (err) {
    next(err);
  }
};
