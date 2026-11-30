const fs = require('fs');
const path = require('path');
const db = require('./config/db');

async function run() {
  try {
    const sql = fs.readFileSync(path.join(__dirname, 'db', 'migrations', 'add_merchant_reputation.sql'), 'utf8');
    await db.query(sql);
    console.log('Migration completed successfully.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

run();
