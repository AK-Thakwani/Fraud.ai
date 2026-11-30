require('dotenv').config();
const authService = require('./services/authService');

async function testAuthService() {
  try {
    console.log('Testing authService functions...\n');
    
    // Test 1: Register user
    console.log('1️⃣ Testing registerUser...');
    const user = await authService.registerUser('Service Test User', 'servicetest@fraud.ai', 'ServiceTest123');
    console.log('✅ User registered:', user);
    
    // Test 2: Generate token
    console.log('\n2️⃣ Testing generateToken...');
    const token = await authService.generateToken(user.id);
    console.log('✅ Token generated:', token.substring(0, 50) + '...');
    
    // Test 3: Login user
    console.log('\n3️⃣ Testing loginUser...');
    const loggedInUser = await authService.loginUser('servicetest@fraud.ai', 'ServiceTest123');
    console.log('✅ User logged in:', loggedInUser);
    
    // Test 4: Generate another token
    console.log('\n4️⃣ Testing generateToken for login...');
    const loginToken = await authService.generateToken(loggedInUser.id);
    console.log('✅ Token generated:', loginToken.substring(0, 50) + '...');
    
    // Test 5: Record login attempt
    console.log('\n5️⃣ Testing recordLoginAttempt...');
    await authService.recordLoginAttempt('servicetest@fraud.ai', '192.168.1.1', true, 'Test');
    console.log('✅ Login attempt recorded');
    
    console.log('\n✅ All authService tests passed!');
    process.exit(0);
    
  } catch (err) {
    console.error('❌ Error:', err.message);
    console.error('Stack:', err.stack);
    process.exit(1);
  }
}

testAuthService();
