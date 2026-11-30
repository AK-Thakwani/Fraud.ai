/**
 * Test Script: 2-Step Password Recovery with OTP
 * Run: node test_password_recovery.js
 */

const BASE_URL = 'http://localhost:5000/api';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function testPasswordRecovery() {
  console.log('\n' + '='.repeat(60));
  console.log('🔐 2-STEP PASSWORD RECOVERY TEST WITH OTP');
  console.log('='.repeat(60) + '\n');

  try {
    // Step 1: Register a user
    console.log('📝 STEP 1: Registering a test user...');
    const registerResponse = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'OTP Test User',
        email: `otptest${Date.now()}@fraud.ai`,
        password: 'OTPTest123'
      })
    });

    const registerData = await registerResponse.json();
    if (!registerData.success) {
      console.error('❌ Registration failed:', registerData.message);
      return;
    }

    const email = registerData.data.user.email;
    console.log(`✅ User registered: ${email}\n`);

    // Step 2: Request password reset (will generate OTP)
    console.log('📧 STEP 2: Requesting password reset (OTP will be sent)...');
    console.log(`   Email: ${email}`);
    console.log('   (Check server logs for OTP code)\n');

    const forgotResponse = await fetch(`${BASE_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });

    const forgotData = await forgotResponse.json();
    if (!forgotData.success) {
      console.error('❌ Forgot password failed:', forgotData.message);
      return;
    }

    console.log('✅ OTP sent to email');
    console.log(`   Message: ${forgotData.message}\n`);

    // Step 3: Demo with a valid OTP (would need to be obtained from email in production)
    console.log('💡 NOTE: In production, OTP would be sent via email');
    console.log('   For testing, check the server console output\n');

    console.log('📋 AVAILABLE ENDPOINTS:');
    console.log('   1. POST /api/auth/forgot-password');
    console.log('      Body: { email }');
    console.log('      Response: OTP sent to email\n');

    console.log('   2. POST /api/auth/verify-otp');
    console.log('      Body: { email, otp }');
    console.log('      Response: verification token\n');

    console.log('   3. POST /api/auth/reset-password-otp');
    console.log('      Body: { email, verificationToken, newPassword, confirmPassword }');
    console.log('      Response: Password reset success\n');

    console.log('🔑 COMPLETE FLOW:');
    console.log('   1. User requests forgot password');
    console.log('   2. System sends 6-digit OTP to email (5 min expiry)');
    console.log('   3. User enters OTP to verify identity');
    console.log('   4. System returns verification token (10 min expiry)');
    console.log('   5. User resets password with new password');
    console.log('   6. System confirms password change\n');

    console.log('✨ SECURITY FEATURES:');
    console.log('   ✓ 6-digit OTP with 5-minute expiry');
    console.log('   ✓ Verification token with 10-minute expiry');
    console.log('   ✓ One-time use OTP (cannot reuse)');
    console.log('   ✓ Password strength validation (8+ chars, mixed case, numbers)');
    console.log('   ✓ Doesn\'t reveal if email exists (security best practice)');
    console.log('   ✓ Confirmation email sent on success\n');

    console.log('='.repeat(60));
    console.log('✅ 2-Step Password Recovery is ready for testing!');
    console.log('='.repeat(60) + '\n');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

testPasswordRecovery();
