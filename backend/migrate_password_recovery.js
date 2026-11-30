/**
 * Database Migration - Add Password Reset and Email Verification Tables
 * Run: node migrate_password_recovery.js
 */

const db = require('./config/db');

async function migrate() {
  try {
    console.log('Starting migration: Add password recovery tables...');

    // 1. Add email_verified column to Users table (if not exists)
    await db.query(`
      ALTER TABLE Users 
      ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE;
    `);
    console.log('✅ Added email_verified column to Users table');

    // 2. Add is_logged_in column to Users for tracking
    await db.query(`
      ALTER TABLE Users 
      ADD COLUMN IF NOT EXISTS is_logged_in BOOLEAN DEFAULT FALSE;
    `);
    console.log('✅ Added is_logged_in column to Users table');

    // 3. Create PasswordResetTokens table
    await db.query(`
      CREATE TABLE IF NOT EXISTS PasswordResetTokens (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        email VARCHAR(255) NOT NULL,
        otp VARCHAR(6) NOT NULL,
        token VARCHAR(255),
        is_verified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP NOT NULL,
        used_at TIMESTAMP,
        UNIQUE(email, otp)
      );
    `);
    console.log('✅ Created PasswordResetTokens table');

    // 4. Create EmailVerificationTokens table
    await db.query(`
      CREATE TABLE IF NOT EXISTS EmailVerificationTokens (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        email VARCHAR(255) NOT NULL,
        token VARCHAR(255) NOT NULL UNIQUE,
        is_used BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP NOT NULL,
        verified_at TIMESTAMP
      );
    `);
    console.log('✅ Created EmailVerificationTokens table');

    // 5. Create indexes for faster lookups
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_reset_tokens_user_id 
      ON PasswordResetTokens(user_id);
    `);
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_reset_tokens_email 
      ON PasswordResetTokens(email);
    `);
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_verify_tokens_user_id 
      ON EmailVerificationTokens(user_id);
    `);
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_verify_tokens_token 
      ON EmailVerificationTokens(token);
    `);
    console.log('✅ Created indexes for performance');

    console.log('\n🎉 Migration completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

migrate();
