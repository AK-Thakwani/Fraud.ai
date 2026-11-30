require('dotenv').config();
const db = require('../config/db');

async function migrateUserFeedback() {
  try {
    console.log('🧠 Starting User Feedback Migration...');

    // 1. Add feedback columns to FraudAnalysis
    await db.query(`
      ALTER TABLE FraudAnalysis 
      ADD COLUMN IF NOT EXISTS user_label VARCHAR(20), -- 'SAFE', 'FRAUD'
      ADD COLUMN IF NOT EXISTS user_feedback TEXT,
      ADD COLUMN IF NOT EXISTS feedback_at TIMESTAMP
    `);
    console.log('✅ FraudAnalysis updated with feedback columns.');

    // 2. Add reason to MerchantRegistry
    await db.query(`
      ALTER TABLE MerchantRegistry 
      ADD COLUMN IF NOT EXISTS last_block_reason TEXT
    `);
    console.log('✅ MerchantRegistry updated with reason column.');

    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  }
}

migrateUserFeedback();
