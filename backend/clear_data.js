const db = require('./config/db');
const logger = require('./utils/logger');

async function clearAllTransactions() {
  try {
    logger.info('🚀 Starting global transaction cleanup...');

    // 1. Clear Fraud Analysis (Dependencies)
    await db.query('TRUNCATE TABLE FraudAnalysis RESTART IDENTITY CASCADE');
    logger.info('✅ Cleared FraudAnalysis table');

    // 2. Clear Transactions
    await db.query('TRUNCATE TABLE Transactions RESTART IDENTITY CASCADE');
    logger.info('✅ Cleared Transactions table');

    // 3. Clear Spending Patterns (Aggregates)
    await db.query('TRUNCATE TABLE SpendingPatterns RESTART IDENTITY CASCADE');
    logger.info('✅ Cleared SpendingPatterns table');

    // 4. Clear Alerts
    await db.query('TRUNCATE TABLE FraudAlerts RESTART IDENTITY CASCADE');
    logger.info('✅ Cleared FraudAlerts table');

    logger.info('🎉 DATABASE CLEANUP COMPLETE. Every user now has 0 transactions.');
    process.exit(0);
  } catch (err) {
    logger.error('❌ Failed to clear transactions:', err.message);
    process.exit(1);
  }
}

clearAllTransactions();
