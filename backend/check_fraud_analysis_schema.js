require('dotenv').config();
const db = require('./config/db');

async function checkFraudAnalysisSchema() {
  try {
    console.log('Checking FraudAnalysis table schema...\n');

    const result = await db.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'fraudanalysis'
      ORDER BY ordinal_position;
    `);

    if (result.rows.length === 0) {
      console.log('❌ FraudAnalysis table does not exist!');
      // Create it if missing
      console.log('Creating FraudAnalysis table...');
      await db.query(`
        CREATE TABLE FraudAnalysis (
          id SERIAL PRIMARY KEY,
          transaction_id INTEGER REFERENCES Transactions(id) ON DELETE CASCADE,
          fraud_probability DECIMAL(5,2),
          is_fraud BOOLEAN DEFAULT FALSE,
          risk_factors JSONB,
          explanation TEXT,
          model_used VARCHAR(50),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      console.log('✅ FraudAnalysis table created!');
      process.exit(0);
    }

    const existingColumns = new Set(result.rows.map(col => col.column_name.toLowerCase()));
    const requiredColumns = {
      risk_factors: 'JSONB',
      explanation: 'TEXT',
      model_used: 'VARCHAR(50)'
    };

    for (const [colName, colType] of Object.entries(requiredColumns)) {
      if (!existingColumns.has(colName.toLowerCase())) {
        console.log(`❌ Missing: ${colName} (${colType})`);
        console.log(`Adding column: ${colName}...`);
        await db.query(`ALTER TABLE FraudAnalysis ADD COLUMN ${colName} ${colType}`);
        console.log(`✅ Column added: ${colName}`);
      } else {
        console.log(`✅ Present: ${colName}`);
      }
    }

    console.log('\n✅ FraudAnalysis schema is up to date!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
}

checkFraudAnalysisSchema();
