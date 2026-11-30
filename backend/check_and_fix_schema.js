require('dotenv').config();
const db = require('./config/db');

async function checkSchema() {
  try {
    console.log('Checking Users table schema...\n');

    const result = await db.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'users'
      ORDER BY ordinal_position;
    `);

    if (result.rows.length === 0) {
      console.log('❌ Users table does not exist!');
      process.exit(1);
    }

    console.log('Existing columns in Users table:');
    console.log('─'.repeat(60));
    result.rows.forEach(col => {
      const nullable = col.is_nullable === 'YES' ? '✓' : '✗';
      console.log(`${col.column_name.padEnd(25)} │ ${col.data_type.padEnd(20)} │ Nullable: ${nullable}`);
    });

    console.log('\nNow checking if missing columns need to be added...\n');

    const requiredColumns = {
      last_login: 'TIMESTAMP',
      failed_login_attempts: 'INT',
      is_active: 'BOOLEAN',
      updated_at: 'TIMESTAMP',
      email_verified: 'BOOLEAN',
      is_logged_in: 'BOOLEAN',
      google_id: 'VARCHAR(255)',
      profile_picture: 'VARCHAR(255)'
    };

    const existingColumns = new Set(result.rows.map(col => col.column_name));
    const missingColumns = [];

    for (const [colName, colType] of Object.entries(requiredColumns)) {
      if (!existingColumns.has(colName)) {
        missingColumns.push({ colName, colType });
        console.log(`❌ Missing: ${colName} (${colType})`);
      } else {
        console.log(`✅ Present: ${colName}`);
      }
    }

    if (missingColumns.length > 0) {
      console.log(`\n⚠️ Found ${missingColumns.length} missing column(s)\n`);

      for (const { colName, colType } of missingColumns) {
        try {
          console.log(`Adding column: ${colName}...`);
          let sql = `ALTER TABLE Users ADD COLUMN ${colName} ${colType}`;

          // Add defaults for commonly needed columns
          if (colName === 'last_login' || colName === 'updated_at') {
            // No default needed for timestamp columns
          } else if (colName === 'failed_login_attempts') {
            sql += ' DEFAULT 0';
          } else if (colName === 'is_active' || colName === 'email_verified' || colName === 'is_logged_in') {
            sql += ' DEFAULT FALSE';
          }

          await db.query(sql);
          console.log(`✅ Column added: ${colName}`);
        } catch (err) {
          if (err.code === '42701') { // Column already exists
            console.log(`⚠️ Column already exists: ${colName}`);
          } else {
            throw err;
          }
        }
      }

      console.log('\n✅ All missing columns have been added!');
    } else {
      console.log('\n✅ All required columns exist!');
    }

    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
}

checkSchema();

setTimeout(() => {
  console.error('Timeout');
  process.exit(1);
}, 15000);
