require('dotenv').config();
const db = require('./config/db');

async function createTables() {
  try {
    console.log('Creating missing tables...\n');

    // Create FraudAlerts table
    console.log('1. Creating FraudAlerts table...');
    await db.query(`
      CREATE TABLE IF NOT EXISTS FraudAlerts (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES Users(id) ON DELETE CASCADE,
        transaction_id INT REFERENCES Transactions(id) ON DELETE CASCADE,
        alert_type VARCHAR(50),
        severity VARCHAR(20),
        message TEXT,
        is_resolved BOOLEAN DEFAULT FALSE,
        resolved_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('   ✅ Created');

    // Create SpendingPatterns table
    console.log('2. Creating SpendingPatterns table...');
    await db.query(`
      CREATE TABLE IF NOT EXISTS SpendingPatterns (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES Users(id) ON DELETE CASCADE,
        category VARCHAR(50),
        avg_transaction_amount DECIMAL(15, 2),
        max_transaction_amount DECIMAL(15, 2),
        min_transaction_amount DECIMAL(15, 2),
        transaction_count INT DEFAULT 0,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('   ✅ Created');

    // Create LoginAttempts table
    console.log('3. Creating LoginAttempts table...');
    await db.query(`
      CREATE TABLE IF NOT EXISTS LoginAttempts (
        id SERIAL PRIMARY KEY,
        user_id INT,
        email VARCHAR(100),
        ip_address VARCHAR(45),
        success BOOLEAN,
        reason VARCHAR(100),
        attempted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('   ✅ Created');

    console.log('\n✅ All tables created successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

createTables();

setTimeout(() => {
  console.error('Timeout');
  process.exit(1);
}, 10000);
