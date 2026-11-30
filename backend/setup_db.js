const fs = require('fs');
const path = require('path');
const db = require('./config/db');

async function runSchema() {
  try {
    const schemaPath = path.join(__dirname, 'db', 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    
    console.log('Executing schema.sql...');
    await db.query(sql);
    console.log('Database tables created successfully!');
    
  } catch (error) {
    console.error('Failed to execute schema:', error);
  } finally {
    process.exit(0);
  }
}

runSchema();
