/**
 * Database Migration - Add Google OAuth columns to Users table
 * Run: node migrate_google_oauth.js
 */

const db = require('./config/db');

async function migrate() {
  try {
    console.log('Starting migration: Add Google OAuth columns...');

    // Add google_id column
    await db.query(`
      ALTER TABLE Users 
      ADD COLUMN IF NOT EXISTS google_id VARCHAR(255) UNIQUE;
    `);
    console.log('✅ Added google_id column to Users table');

    // Add profile_picture column
    await db.query(`
      ALTER TABLE Users 
      ADD COLUMN IF NOT EXISTS profile_picture VARCHAR(500);
    `);
    console.log('✅ Added profile_picture column to Users table');

    // Create index for faster lookups
    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_users_google_id 
      ON Users(google_id);
    `);
    console.log('✅ Created index on google_id');

    console.log('\n🎉 Migration completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

migrate();
