require('dotenv').config();
const db = require('../config/db');
const fs = require('fs');
const path = require('path');

async function importLargeRegistry() {
  try {
    const csvPath = path.join(__dirname, '../../verified_merchants_large.csv');
    console.log(`📂 Reading CSV from ${csvPath}...`);
    
    if (!fs.existsSync(csvPath)) {
      throw new Error('CSV file not found!');
    }

    const data = fs.readFileSync(csvPath, 'utf8');
    const lines = data.split('\n');
    console.log(`📊 Processing ${lines.length - 1} records...`);

    await db.query(`
      CREATE TABLE IF NOT EXISTS MerchantRegistry (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) UNIQUE NOT NULL,
        category VARCHAR(50),
        trust_score DECIMAL(3, 2) DEFAULT 0.95,
        is_verified BOOLEAN DEFAULT TRUE,
        icon_name VARCHAR(50) DEFAULT 'verified',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const batchSize = 100;
    let importedCount = 0;
    let skippedCount = 0;

    for (let i = 1; i < lines.length; i += batchSize) {
      const batchLines = lines.slice(i, i + batchSize);
      const values = [];
      const placeholders = [];
      let pIdx = 1;

      for (const line of batchLines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        const parts = trimmedLine.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
        if (parts.length < 9) continue;

        const name = parts[1]?.replace(/^"|"$/g, '').trim();
        const category = parts[3]?.replace(/^"|"$/g, '').trim();
        const score = parseFloat(parts[8]) || 0.95;
        const status = parts[7]?.replace(/^"|"$/g, '').trim();

        if (name) {
          values.push(name, category, score, status === 'Verified');
          placeholders.push(`($${pIdx}, $${pIdx+1}, $${pIdx+2}, $${pIdx+3})`);
          pIdx += 4;
        }
      }

      if (values.length > 0) {
        const query = `
          INSERT INTO MerchantRegistry (name, category, trust_score, is_verified)
          VALUES ${placeholders.join(', ')}
          ON CONFLICT (name) DO UPDATE SET 
            trust_score = EXCLUDED.trust_score,
            is_verified = EXCLUDED.is_verified
        `;
        await db.query(query, values);
        importedCount += values.length / 4;
        console.log(`⏳ Progress: ${importedCount} records imported...`);
      }
    }

    console.log(`\n✅ Import Complete!`);
    console.log(`🚀 Total Imported: ${importedCount}`);
    
    process.exit(0);
  } catch (err) {
    console.error('❌ Critical Import Error:', err.message);
    process.exit(1);
  }
}

importLargeRegistry();
