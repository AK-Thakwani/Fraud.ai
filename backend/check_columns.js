require('dotenv').config();
const db = require('./config/db');

async function checkAllColumns() {
  try {
    const result = await db.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'users'
      ORDER BY ordinal_position;
    `);

    console.log('All Users table columns:');
    console.log('─'.repeat(60));
    result.rows.forEach(col => {
      console.log(`${col.column_name.padEnd(25)} │ ${col.data_type.padEnd(20)}`);
    });

    console.log('\nChecking for missing columns...\n');

    const requiredInQueries = [
      'id', 'name', 'email', 'password_hash', 'current_risk_score',
      'risk_level', 'last_login', 'is_active', 'created_at', 'updated_at',
      'email_verified', 'is_logged_in', 'google_id', 'profile_picture'
    ];

    const existingColumns = new Set(result.rows.map(col => col.column_name));
    const missing = requiredInQueries.filter(col => !existingColumns.has(col));

    if (missing.length > 0) {
      console.log(`❌ Missing columns: ${missing.join(', ')}`);
    } else {
      console.log('✅ All required columns exist');
    }

    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

checkAllColumns();

setTimeout(() => {
  console.error('Timeout');
  process.exit(1);
}, 10000);
