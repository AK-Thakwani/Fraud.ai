require('dotenv').config();
const db = require('../config/db');

async function migrateFraudControl() {
  try {
    console.log('🛡️ Starting Fraud Control Migration...');

    // 1. Add is_blocked to MerchantRegistry
    await db.query(`
      ALTER TABLE MerchantRegistry 
      ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS report_count INT DEFAULT 0
    `);
    console.log('✅ MerchantRegistry updated with blocking columns.');

    // 2. Create BlacklistedAccounts table
    await db.query(`
      CREATE TABLE IF NOT EXISTS BlacklistedAccounts (
        id SERIAL PRIMARY KEY,
        account_number VARCHAR(100) UNIQUE NOT NULL,
        type VARCHAR(20) DEFAULT 'account', -- account, card, crypto
        reason TEXT,
        report_count INT DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✅ BlacklistedAccounts table created.');

    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  }
}

migrateFraudControl();
