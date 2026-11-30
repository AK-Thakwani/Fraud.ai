require('dotenv').config();
const db = require('./config/db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

async function testLoginFlow() {
  try {
    // Step 1: Create a test user
    console.log('💾 Step 1: Creating test user...');
    const testEmail = `debug_${Date.now()}@fraud.ai`;
    const testPassword = 'Test1234';
    const testName = 'Debug User';

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(testPassword, salt);

    const insertResult = await db.query(
      'INSERT INTO Users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [testName, testEmail, passwordHash]
    );

    if (!insertResult || !insertResult.rows || insertResult.rows.length === 0) {
      console.error('❌ Failed to create user');
      process.exit(1);
    }

    const userId = insertResult.rows[0].id;
    console.log(`✅ User created: ${userId}`);

    // Step 2: Try to login
    console.log('\n🔑 Step 2: Attempting login...');
    console.log(`   Email: ${testEmail}`);
    console.log(`   Password: ${testPassword}`);

    console.log('   2a. Querying database...');
    const queryStart = Date.now();
    const userResult = await db.query('SELECT * FROM Users WHERE email = $1', [testEmail]);
    console.log(`   ✅ Query returned in ${Date.now() - queryStart}ms`);

    if (userResult.rows.length === 0) {
      console.error('   ❌ User not found');
      process.exit(1);
    }

    const user = userResult.rows[0];
    console.log(`   ✅ User found: ${user.id}`);

    console.log('   2b. Comparing password...');
    const compareStart = Date.now();
    const isMatch = await bcrypt.compare(testPassword, user.password_hash);
    console.log(`   ✅ Comparison returned in ${Date.now() - compareStart}ms: ${isMatch}`);

    if (!isMatch) {
      console.error('   ❌ Password does not match');
      process.exit(1);
    }

    // Step 3: Generate token
    console.log('\n🎯 Step 3: Generating token...');
    const tokenStart = Date.now();
    const payload = { user: { id: user.id } };
    const token = await new Promise((resolve, reject) => {
      jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7 days' }, (err, tok) => {
        if (err) reject(err);
        else resolve(tok);
      });
    });
    console.log(`✅ Token generated in ${Date.now() - tokenStart}ms`);

    // Step 4: Update last login
    console.log('\n📝 Step 4: Updating last login...');
    const updateStart = Date.now();
    const updateResult = await db.query(
      'UPDATE Users SET last_login = CURRENT_TIMESTAMP WHERE id = $1',
      [user.id]
    );
    console.log(`✅ Last login updated in ${Date.now() - updateStart}ms`);

    console.log('\n✅ All steps completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    console.error('Stack:', err.stack);
    process.exit(1);
  }
}

// Start test
testLoginFlow();

// Timeout after 30 seconds
setTimeout(() => {
  console.error('\n⏱️ Test timeout after 30 seconds');
  process.exit(1);
}, 30000);
