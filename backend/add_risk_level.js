require('dotenv').config();
const db = require('./config/db');

(async () => {
  try {
    console.log('Adding risk_level column...');
    await db.query("ALTER TABLE Users ADD COLUMN risk_level VARCHAR(20) DEFAULT 'LOW'");
    console.log('✅ Column added');
    process.exit(0);
  } catch (err) {
    if (err.code === '42701') {
      console.log('⚠️ Column already exists');
      process.exit(0);
    }
    console.error('Error:', err.message);
    process.exit(1);
  }
})();

setTimeout(() => { process.exit(1); }, 5000);
