const { Pool } = require('pg');
const bcrypt = require('bcrypt');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.PG_URI,
  ssl: { rejectUnauthorized: false }
});

async function seed() {
  try {
    console.log('🌱 Seeding database...');

    // 1. Create test user
    const email = 'test@example.com';
    const password = 'Password123!';
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const userResult = await pool.query(
      `INSERT INTO Users (name, email, password_hash, current_risk_score, risk_level) 
       VALUES ($1, $2, $3, $4, $5) 
       ON CONFLICT (email) DO UPDATE SET password_hash = $3 
       RETURNING id`,
      ['Test User', email, hashedPassword, 24, 'SAFE']
    );
    const userId = userResult.rows[0].id;
    console.log(`✅ Test user created: ${email}`);

    // 2. Create test transactions
    const transactions = [
      { merchant_name: 'Apple Store', amount: 999.99, category: 'Technology', risk: 'SAFE' },
      { merchant_name: 'Unusual ATM', amount: 500.00, category: 'Finance', risk: 'HIGH' },
      { merchant_name: 'Netflix', amount: 15.99, category: 'Entertainment', risk: 'SAFE' },
      { merchant_name: 'Unknown Luxury', amount: 4500.00, category: 'Shopping', risk: 'REVIEW' },
    ];

    for (const tx of transactions) {
      const txResult = await pool.query(
        `INSERT INTO Transactions (user_id, merchant_name, amount, currency, category) 
         VALUES ($1, $2, $3, $4, $5) 
         RETURNING id`,
        [userId, tx.merchant_name, tx.amount, 'USD', tx.category]
      );
      const txId = txResult.rows[0].id;

      // 3. Create fraud analysis for risky ones
      if (tx.risk !== 'SAFE') {
        const prob = tx.risk === 'HIGH' ? 0.85 : 0.45;
        await pool.query(
          `INSERT INTO FraudAnalysis (transaction_id, fraud_probability, is_fraud, model_used, explanation) 
           VALUES ($1, $2, $3, $4, $5)`,
          [txId, prob, tx.risk === 'HIGH', 'xgboost_v2', `Simulated ${tx.risk} risk analysis`]
        );

        if (tx.risk === 'HIGH') {
          await pool.query(
            `INSERT INTO FraudAlerts (transaction_id, user_id, alert_type, severity, is_resolved, message) 
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [txId, userId, 'FRAUD_SCORE', 'HIGH', false, 'High risk transaction detected']
          );
        }
      }
    }

    console.log('✅ Test transactions and analysis seeded.');
    console.log('🚀 Database ready for mobile connection!');
    console.log('\n--- LOGIN CREDENTIALS ---');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log('------------------------');
    
  } catch (err) {
    console.error('❌ Error seeding database:', err);
  } finally {
    await pool.end();
  }
}

seed();
