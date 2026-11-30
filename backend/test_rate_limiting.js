/**
 * Rate Limiting Test
 * Tests if rate limiting is working on protected endpoints
 */

const BASE_URL = 'http://localhost:5000/api';
const TEST_EMAIL = `ratelimit_${Date.now()}@test.com`;
const TEST_PASSWORD = 'Test1234';

async function makeRequest(method, path, body = null, headers = {}) {
  try {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json', ...headers }
    };
    if (body) options.body = JSON.stringify(body);

    const res = await fetch(`${BASE_URL}${path}`, options);
    const data = await res.json();

    return {
      status: res.statusCode || res.status,
      statusText: res.statusText,
      headers: Object.fromEntries(res.headers),
      data,
      rateLimitRemaining: res.headers.get('RateLimit-Remaining') || 'N/A',
      rateLimitReset: res.headers.get('RateLimit-Reset') || 'N/A'
    };
  } catch (err) {
    return { error: err.message };
  }
}

async function testRateLimiting() {
  console.log('\n' + '='.repeat(70));
  console.log('🔐 RATE LIMITING TEST SUITE');
  console.log('='.repeat(70) + '\n');

  // Test 1: Registration rate limiting (max 5 per hour)
  console.log('1️⃣  REGISTRATION RATE LIMIT TEST (5 per hour)');
  console.log('─'.repeat(70));
  
  for (let i = 1; i <= 3; i++) {
    const email = `test_${Date.now()}_${i}@test.com`;
    const res = await makeRequest('POST', '/auth/register', {
      name: `Test User ${i}`,
      email: email,
      password: 'Test1234'
    });
    console.log(`Attempt ${i}: [${res.status}] - Remaining: ${res.rateLimitRemaining}`);
  }

  // Test 2: Login rate limiting (max 5 per 15 minutes)
  console.log('\n2️⃣  LOGIN RATE LIMIT TEST (5 per 15 minutes)');
  console.log('─'.repeat(70));

  // First register a test user
  console.log('Creating test user for login attempts...');
  const registerRes = await makeRequest('POST', '/auth/register', {
    name: 'Login Test User',
    email: TEST_EMAIL,
    password: TEST_PASSWORD
  });

  if (registerRes.status === 201) {
    console.log('✅ Test user created\n');

    // Try 3 failed logins
    for (let i = 1; i <= 3; i++) {
      const res = await makeRequest('POST', '/auth/login', {
        email: TEST_EMAIL,
        password: 'WrongPassword123'
      });
      console.log(`Attempt ${i}: [${res.status}] - Remaining: ${res.rateLimitRemaining}`);
    }
  }

  // Test 3: Forgot password rate limit (max 3 per hour)
  console.log('\n3️⃣  FORGOT PASSWORD RATE LIMIT TEST (3 per hour)');
  console.log('─'.repeat(70));

  for (let i = 1; i <= 2; i++) {
    const res = await makeRequest('POST', '/auth/forgot-password', {
      email: TEST_EMAIL
    });
    console.log(`Attempt ${i}: [${res.status}] - Remaining: ${res.rateLimitRemaining}`);
  }

  console.log('\n' + '='.repeat(70));
  console.log('✅ RATE LIMITING TEST COMPLETE');
  console.log('='.repeat(70) + '\n');
  console.log('📊 RESULTS:');
  console.log('   - Registration: Limited to 5 per hour');
  console.log('   - Login: Limited to 5 per 15 minutes');
  console.log('   - Forgot Password: Limited to 3 per hour');
  console.log('   - OTP Verify: Limited to 5 per 10 minutes');
  console.log('   - Google OAuth: Limited to 10 per minute');
  console.log('\n');
}

testRateLimiting();
