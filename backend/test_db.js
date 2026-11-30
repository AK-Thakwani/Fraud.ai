require('dotenv').config();
const { Pool } = require('pg');

console.log('Testing database connection...');
console.log('PG_URI:', process.env.PG_URI.substring(0, 50) + '...');

const pool = new Pool({
  connectionString: process.env.PG_URI,
});

pool.on('error', (err) => {
  console.error('Pool error:', err);
  process.exit(1);
});

pool.query('SELECT NOW()', (err, result) => {
  if (err) {
    console.error('Query error:', err);
    process.exit(1);
  } else {
    console.log('✅ Database connection successful');
    console.log('Current time:', result.rows[0].now);
    pool.end();
  }
});

setTimeout(() => {
  console.error('Connection timeout');
  process.exit(1);
}, 5000);
