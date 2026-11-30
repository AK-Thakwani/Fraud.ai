require('dotenv').config();
const db = require('../config/db');

async function migrateMerchantRegistry() {
  try {
    console.log('🚀 Starting Merchant Registry Migration...');

    // 1. Create the table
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
    console.log('✅ MerchantRegistry table ensured.');

    // 2. Seed with trusted merchants
    const trustedMerchants = [
      ['Amazon', 'Shopping', 0.99, true, 'shopping-cart'],
      ['Apple', 'Electronics', 0.99, true, 'apple'],
      ['Google', 'Services', 0.99, true, 'google'],
      ['Netflix', 'Entertainment', 0.98, true, 'movie'],
      ['Spotify', 'Entertainment', 0.98, true, 'music-note'],
      ['Microsoft', 'Software', 0.99, true, 'laptop'],
      ['Walmart', 'Shopping', 0.97, true, 'store'],
      ['Target', 'Shopping', 0.97, true, 'store'],
      ['Starbucks', 'Food', 0.96, true, 'local-cafe'],
      ['Uber', 'Transport', 0.95, true, 'directions-car'],
      ['Steam', 'Gaming', 0.98, true, 'videogame-asset'],
      ['PlayStation', 'Gaming', 0.98, true, 'videogame-asset'],
      ['Airbnb', 'Travel', 0.94, true, 'house'],
      ['PayPal', 'Finance', 0.99, true, 'account-balance-wallet'],
      ['Stripe', 'Finance', 0.99, true, 'payment'],
      ['McDonald\'s', 'Food', 0.95, true, 'fastfood'],
      ['eBay', 'Shopping', 0.92, true, 'shopping-bag'],
      ['Disney+', 'Entertainment', 0.98, true, 'movie-filter'],
      ['Tesla', 'Automotive', 0.99, true, 'electric-car']
    ];

    for (const [name, category, score, verified, icon] of trustedMerchants) {
      await db.query(`
        INSERT INTO MerchantRegistry (name, category, trust_score, is_verified, icon_name)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (name) DO UPDATE SET 
          trust_score = EXCLUDED.trust_score,
          is_verified = EXCLUDED.is_verified,
          icon_name = EXCLUDED.icon_name
      `, [name, category, score, verified, icon]);
    }

    console.log(`✅ Seeded ${trustedMerchants.length} trusted merchants into registry.`);
    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  }
}

migrateMerchantRegistry();
