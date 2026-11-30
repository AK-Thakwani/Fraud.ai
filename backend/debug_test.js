const db = require('./config/db');
const bcrypt = require('bcrypt');

async function testDB() {
  try {
    console.log('Testing database connection...');
    
    // Test query
    const result = await db.query('SELECT NOW()');
    console.log('Database connected:', result.rows[0]);
    
    // Test users table
    const users = await db.query('SELECT COUNT(*) FROM Users');
    console.log('Users in database:', users.rows[0]);
    
    // Test bcrypt
    console.log('Testing bcrypt...');
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash('test123', salt);
    console.log('Bcrypt working:', hash.substring(0, 20) + '...');
    
    // Test registration logic
    console.log('\nTesting register logic...');
    const email = 'debug@test.com';
    const name = 'Debug User';
    const password = 'Debug123';
    
    // Check if user exists
    const checkUser = await db.query('SELECT id FROM Users WHERE email = $1', [email]);
    console.log('User exists check:', checkUser.rows.length === 0 ? 'User does not exist (good)' : 'User already exists');
    
    // Hash password
    const salt2 = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt2);
    console.log('Password hashed successfully');
    
    // Try insert
    const insert = await db.query(
      'INSERT INTO Users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name, email, password_hash]
    );
    console.log('User inserted:', insert.rows[0]);
    
    console.log('\n✅ All tests passed!');
    process.exit(0);
    
  } catch (err) {
    console.error('❌ Error:', err.message);
    console.error('Stack:', err.stack);
    process.exit(1);
  }
}

testDB();
