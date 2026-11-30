const db = require('./config/db');

async function fixSchema() {
  try {
    console.log('--- ADDING MISSING COLUMNS ---');
    await db.query("ALTER TABLE FraudAnalysis ADD COLUMN IF NOT EXISTS model_used VARCHAR(50)");
    await db.query("ALTER TABLE FraudAnalysis ADD COLUMN IF NOT EXISTS fraud_probability FLOAT");
    await db.query("ALTER TABLE FraudAnalysis ADD COLUMN IF NOT EXISTS is_fraud BOOLEAN DEFAULT FALSE");
    
    console.log('Schema update attempted.');

    const columns = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'fraudanalysis'");
    console.log('Current Columns:', columns.rows.map(r => r.column_name).join(', '));
    
  } catch (err) {
    console.error('Error fixing schema:', err);
  } finally {
    process.exit();
  }
}

fixSchema();
