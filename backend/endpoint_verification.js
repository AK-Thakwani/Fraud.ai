/**
 * ENDPOINT VERIFICATION TEST
 * Tests all backend endpoints with real data
 * Run: node endpoint_verification.js
 */

const BASE_URL = 'http://localhost:5000/api';

// Test data
let testEmail = `verify_${Date.now()}@test.com`;
let testToken = null;
let testUserId = null;
let testTransactionId = null;

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(msg, color = 'reset') {
  console.log(`${colors[color]}${msg}${colors.reset}`);
}

async function test(method, path, body = null, auth = null, description) {
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) headers['Authorization'] = `Bearer ${auth}`;

    const options = { method, headers };
    if (body) options.body = JSON.stringify(body);

    const res = await fetch(`${BASE_URL}${path}`, options);
    const data = await res.json();

    const success = res.status >= 200 && res.status < 300;
    const status = success ? '✅' : '❌';

    log(`${status} [${res.status}] ${method} ${path}`, success ? 'green' : 'red');
    if (description) log(`   ${description}`, 'cyan');

    return { success, status: res.status, data };
  } catch (error) {
    log(`❌ ${method} ${path} - ${error.message}`, 'red');
    return { success: false, error: error.message };
  }
}

async function runTests() {
  log('\n' + '='.repeat(70), 'cyan');
  log('🧪 ENDPOINT VERIFICATION TEST SUITE', 'cyan');
  log('='.repeat(70) + '\n', 'cyan');

  let passed = 0;
  let failed = 0;

  // 1. REGISTER
  log('\n1️⃣  REGISTRATION TEST', 'blue');
  log('─'.repeat(70));
  let res = await test('POST', '/auth/register', {
    name: 'Verification User',
    email: testEmail,
    password: 'Verify123'
  }, null, 'Creating new user account');
  
  if (res.success) {
    testToken = res.data.data.token;
    testUserId = res.data.data.user.id;
    passed++;
    log(`   User ID: ${testUserId}`, 'cyan');
    log(`   Token received: ${testToken.substring(0, 20)}...`, 'cyan');
  } else {
    failed++;
  }

  // 2. LOGIN
  log('\n2️⃣  LOGIN TEST', 'blue');
  log('─'.repeat(70));
  res = await test('POST', '/auth/login', {
    email: testEmail,
    password: 'Verify123'
  }, null, 'Logging in with registered user');
  
  if (res.success) {
    testToken = res.data.data.token;
    passed++;
  } else {
    failed++;
  }

  // 3. GET PROFILE
  log('\n3️⃣  USER PROFILE TEST', 'blue');
  log('─'.repeat(70));
  res = await test('GET', '/users/profile', null, testToken, 'Retrieving user profile');
  if (res.success) {
    passed++;
    log(`   Email: ${res.data.data.email}`, 'cyan');
  } else {
    failed++;
  }

  // 4. UPDATE PROFILE
  log('\n4️⃣  UPDATE PROFILE TEST', 'blue');
  log('─'.repeat(70));
  res = await test('PUT', '/users/profile', {
    name: 'Updated Name'
  }, testToken, 'Updating user profile');
  if (res.success) {
    passed++;
  } else {
    failed++;
  }

  // 5. ADD TRANSACTION
  log('\n5️⃣  ADD TRANSACTION TEST', 'blue');
  log('─'.repeat(70));
  res = await test('POST', '/transactions', {
    amount: 50.00,
    category: 'Groceries',
    payment_type: 'Credit Card',
    ip_address: '192.168.1.1',
    device_id: 'device_123'
  }, testToken, 'Creating new transaction');
  
  if (res.success) {
    testTransactionId = res.data.data.id;
    passed++;
    log(`   Transaction ID: ${testTransactionId}`, 'cyan');
  } else {
    failed++;
  }

  // 6. GET TRANSACTIONS
  log('\n6️⃣  GET TRANSACTIONS TEST', 'blue');
  log('─'.repeat(70));
  res = await test('GET', '/transactions?limit=10&offset=0', null, testToken, 'Retrieving transactions list');
  if (res.success) {
    passed++;
    log(`   Found ${res.data.data.length} transactions`, 'cyan');
  } else {
    failed++;
  }

  // 7. GET TRANSACTION BY ID
  log('\n7️⃣  GET TRANSACTION BY ID TEST', 'blue');
  log('─'.repeat(70));
  if (testTransactionId) {
    res = await test('GET', `/transactions/${testTransactionId}`, null, testToken, 'Retrieving specific transaction');
    if (res.success) {
      passed++;
    } else {
      failed++;
    }
  }

  // 8. GET FRAUD ALERTS
  log('\n8️⃣  FRAUD ALERTS TEST', 'blue');
  log('─'.repeat(70));
  res = await test('GET', '/fraud/alerts', null, testToken, 'Retrieving fraud alerts');
  if (res.success) {
    passed++;
  } else {
    failed++;
  }

  // 9. GET RISK SCORE
  log('\n9️⃣  RISK SCORE TEST', 'blue');
  log('─'.repeat(70));
  res = await test('GET', '/fraud/risk-score', null, testToken, 'Getting user risk score');
  if (res.success) {
    passed++;
  } else {
    failed++;
  }

  // 10. GET SPENDING PATTERNS
  log('\n🔟 SPENDING PATTERNS TEST', 'blue');
  log('─'.repeat(70));
  res = await test('GET', '/patterns', null, testToken, 'Retrieving spending patterns');
  if (res.success) {
    passed++;
  } else {
    failed++;
  }

  // 11. GET GOOGLE CONFIG
  log('\n1️⃣1️⃣  GOOGLE OAUTH CONFIG TEST', 'blue');
  log('─'.repeat(70));
  res = await test('GET', '/auth/google/config', null, null, 'Getting Google OAuth configuration');
  if (res.success) {
    passed++;
    log(`   Client ID: ${res.data.data.clientId.substring(0, 20)}...`, 'cyan');
  } else {
    failed++;
  }

  // 12. FORGOT PASSWORD
  log('\n1️⃣2️⃣  FORGOT PASSWORD TEST', 'blue');
  log('─'.repeat(70));
  res = await test('POST', '/auth/forgot-password', {
    email: testEmail
  }, null, 'Requesting password reset');
  if (res.success) {
    passed++;
  } else {
    failed++;
  }

  // 13. CHANGE PASSWORD (requires old password)
  log('\n1️⃣3️⃣  CHANGE PASSWORD TEST', 'blue');
  log('─'.repeat(70));
  res = await test('PUT', '/auth/change-password', {
    oldPassword: 'Verify123',
    newPassword: 'NewVerify123'
  }, testToken, 'Changing password');
  if (res.success) {
    passed++;
  } else {
    failed++;
  }

  // SUMMARY
  log('\n' + '='.repeat(70), 'cyan');
  log('📋 TEST SUMMARY', 'cyan');
  log('='.repeat(70), 'cyan');

  const total = passed + failed;
  const percentage = total > 0 ? ((passed / total) * 100).toFixed(1) : 0;

  log(`\n✅ Passed: ${passed}/${total}`, 'green');
  log(`❌ Failed: ${failed}/${total}`, failed > 0 ? 'red' : 'green');
  log(`📈 Score: ${percentage}%\n`, percentage >= 90 ? 'green' : 'yellow');

  if (percentage >= 90) {
    log('🎉 ALL ENDPOINTS WORKING!', 'green');
  } else if (percentage >= 70) {
    log('⚠️  Most endpoints working', 'yellow');
  } else {
    log('❌ Multiple issues found', 'red');
  }

  log('='.repeat(70) + '\n', 'cyan');
}

runTests().catch(err => {
  log(`\nFatal error: ${err.message}`, 'red');
  process.exit(1);
});
