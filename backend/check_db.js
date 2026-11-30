const db = require('./config/db');

async function checkSchema() {
  try {
    console.log('--- TABLES ---');
    const tables = await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
    console.log(tables.rows.map(r => r.table_name).join(', '));

    console.log('\n--- FRAUDANALYSIS COLUMNS ---');
    const columns = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'fraudanalysis'");
    console.log(columns.rows.map(r => r.column_name).join(', '));
    
  } catch (err) {
    console.error(err);
  } finally {
    process.exit();
  }
}

checkSchema();
