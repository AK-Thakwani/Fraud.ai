require('dotenv').config();
const db = require('./config/db');

async function check() {
  try {
    console.log('Checking tables...\n');

    // Check FraudAlerts
    console.log('1. FraudAlerts table:');
    try {
      const result = await db.query('SELECT COUNT(*) FROM FraudAlerts');
      console.log(`   ✅ Exists - ${result.rows[0].count} records`);
    } catch (err) {
      console.log(`   ❌ Does not exist: ${err.message.substring(0, 50)}`);
    }

    // Check SpendingPatterns
    console.log('\n2. SpendingPatterns table:');
    try {
      const result = await db.query('SELECT COUNT(*) FROM SpendingPatterns');
      console.log(`   ✅ Exists - ${result.rows[0].count} records`);
    } catch (err) {
      console.log(`   ❌ Does not exist: ${err.message.substring(0, 50)}`);
    }

    // Check all tables
    console.log('\nAll tables in database:');
    const tablesRes = await db.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
      ORDER BY table_name;
    `);

    tablesRes.rows.forEach(row => {
      console.log(`   - ${row.table_name}`);
    });

    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

check();

setTimeout(() => {
  console.error('Timeout');
  process.exit(1);
}, 10000);
