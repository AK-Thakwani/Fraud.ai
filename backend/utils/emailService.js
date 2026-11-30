/**
 * Email Service
 * Handles sending emails for OTP, verification, etc.
 */

const nodemailer = require('nodemailer');
const logger = require('./logger');

let transporter = null;

/**
 * Initialize email transporter
 * Uses environment variables if set, otherwise creates a test account with Ethereal Email
 */
const initializeTransporter = async () => {
  if (transporter) return transporter;

  try {
    // Check if custom SMTP config provided via environment variables
    if (process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.SMTP_USER && process.env.SMTP_PASS) {
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT),
        secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      });
      logger.info('Email service initialized with custom SMTP');
    } else {
      // Use Ethereal Email service for testing (free, no registration needed)
      const testAccount = await nodemailer.createTestAccount();
      
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass
        }
      });
      
      logger.info(`Email service initialized with Ethereal test account: ${testAccount.user}`);
      console.log(`\n${'='.repeat(60)}`);
      console.log(`📧 TEST EMAIL SERVICE ACTIVATED`);
      console.log(`Account: ${testAccount.user}`);
      console.log(`Password: ${testAccount.pass}`);
      console.log(`Note: Emails can be viewed at: https://ethereal.email`);
      console.log(`${'='.repeat(60)}\n`);
    }

    return transporter;
  } catch (error) {
    logger.error(`Failed to initialize email service: ${error.message}`);
    throw error;
  }
};

/**
 * Send OTP email
 * @param {string} email - Recipient email
 * @param {string} otp - One-time password
 * @returns {Promise<boolean>}
 */
exports.sendOTPEmail = async (email, otp) => {
  try {
    const transport = await initializeTransporter();

    const mailOptions = {
      from: process.env.EMAIL_FROM || '"Fraud.ai" <noreply@fraud.ai>',
      to: email,
      subject: 'Your Password Reset OTP Code',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #00d9ff;">Password Reset Request</h2>
          <p>Hello,</p>
          <p>You requested to reset your password. Your OTP code is:</p>
          <div style="background-color: #1e293b; padding: 20px; border-radius: 8px; text-align: center; margin: 20px 0;">
            <h1 style="color: #00d9ff; margin: 0; letter-spacing: 4px; font-size: 32px;">${otp}</h1>
          </div>
          <p><strong>This code will expire in 5 minutes.</strong></p>
          <p>If you didn't request this, please ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #334155; margin: 20px 0;">
          <p style="color: #94a3b8; font-size: 12px;">Fraud.ai Security Team</p>
        </div>
      `
    };

    const info = await transport.sendMail(mailOptions);
    
    // Log for debugging
    console.log(`\n${'='.repeat(60)}`);
    console.log(`✅ OTP EMAIL SENT SUCCESSFULLY`);
    console.log(`To: ${email}`);
    console.log(`OTP: ${otp}`);
    console.log(`Valid for: 5 minutes`);
    if (info.response && info.response.includes('Queued')) {
      console.log(`Preview URL: ${nodemailer.getTestMessageUrl(info)}`);
    }
    console.log(`${'='.repeat(60)}\n`);

    logger.info(`[EMAIL] OTP sent successfully to ${email}`);
    return true;
  } catch (error) {
    logger.error(`Failed to send OTP email: ${error.message}`);
    console.error(`❌ Email send failed:`, error.message);
    throw error;
  }
};


/**
 * Send verification email
 * @param {string} email - Recipient email
 * @param {string} verificationLink - Verification link/code
 * @returns {Promise<boolean>}
 */
exports.sendVerificationEmail = async (email, verificationLink) => {
  try {
    const transport = await initializeTransporter();

    const mailOptions = {
      from: process.env.EMAIL_FROM || '"Fraud.ai" <noreply@fraud.ai>',
      to: email,
      subject: 'Verify Your Email Address',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #00d9ff;">Email Verification</h2>
          <p>Hello,</p>
          <p>Thank you for signing up. Please verify your email address by using the code below:</p>
          <div style="background-color: #1e293b; padding: 20px; border-radius: 8px; text-align: center; margin: 20px 0;">
            <h1 style="color: #00d9ff; margin: 0; letter-spacing: 4px; font-size: 28px;">${verificationLink}</h1>
          </div>
          <p>Or click the link: <a href="${verificationLink}" style="color: #00d9ff;">${verificationLink}</a></p>
          <hr style="border: none; border-top: 1px solid #334155; margin: 20px 0;">
          <p style="color: #94a3b8; font-size: 12px;">Fraud.ai Security Team</p>
        </div>
      `
    };

    await transport.sendMail(mailOptions);

    console.log(`\n${'='.repeat(60)}`);
    console.log(`✅ VERIFICATION EMAIL SENT`);
    console.log(`To: ${email}`);
    console.log(`Code/Link: ${verificationLink}`);
    console.log(`${'='.repeat(60)}\n`);

    logger.info(`[EMAIL] Verification email sent to ${email}`);
    return true;
  } catch (error) {
    logger.error(`Failed to send verification email: ${error.message}`);
    throw error;
  }
};

/**
 * Send password reset confirmation
 * @param {string} email - Recipient email
 * @returns {Promise<boolean>}
 */
exports.sendPasswordResetConfirmation = async (email) => {
  try {
    const transport = await initializeTransporter();

    const mailOptions = {
      from: process.env.EMAIL_FROM || '"Fraud.ai" <noreply@fraud.ai>',
      to: email,
      subject: 'Password Reset Successful',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #00d9ff;">Password Reset Successful</h2>
          <p>Hello,</p>
          <p>Your password has been reset successfully. You can now log in with your new password.</p>
          <p style="margin-top: 20px;"><strong>If you didn't request this change, please contact support immediately.</strong></p>
          <hr style="border: none; border-top: 1px solid #334155; margin: 20px 0;">
          <p style="color: #94a3b8; font-size: 12px;">Fraud.ai Security Team</p>
        </div>
      `
    };

    await transport.sendMail(mailOptions);

    console.log(`\n${'='.repeat(60)}`);
    console.log(`✅ PASSWORD RESET CONFIRMATION SENT`);
    console.log(`To: ${email}`);
    console.log(`${'='.repeat(60)}\n`);

    logger.info(`[EMAIL] Password reset confirmation sent to ${email}`);
    return true;
  } catch (error) {
    logger.error(`Failed to send reset confirmation: ${error.message}`);
    throw error;
  }
};
