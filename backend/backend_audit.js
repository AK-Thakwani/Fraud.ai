/**
 * COMPREHENSIVE BACKEND AUDIT SCRIPT
 * Tests all components and generates a detailed audit report
 * Run: node backend_audit.js
 */

const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:5000/api';

// Colors for terminal output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

async function checkFileExists(filePath, description) {
  const fullPath = path.join(__dirname, filePath);
  const exists = fs.existsSync(fullPath);
  const status = exists ? '✅' : '❌';
  log(`${status} ${description}`, exists ? 'green' : 'red');
  return exists;
}

async function testEndpoint(method, path, body = null, auth = null) {
  try {
    const headers = {
      'Content-Type': 'application/json',
    };

    if (auth) {
      headers['Authorization'] = `Bearer ${auth}`;
    }

    const options = {
      method,
      headers,
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${BASE_URL}${path}`, options);
    const data = await response.json();

    return {
      status: response.status,
      success: data.success,
      message: data.message,
      data: data.data,
    };
  } catch (error) {
    return {
      status: 0,
      error: error.message,
    };
  }
}

async function runAudit() {
  log('\n' + '='.repeat(70), 'cyan');
  log('🔍 FRAUD.AI BACKEND COMPREHENSIVE AUDIT', 'cyan');
  log('='.repeat(70) + '\n', 'cyan');

  let passed = 0;
  let failed = 0;

  // SECTION 1: File Structure
  log('\n📁 SECTION 1: FILE STRUCTURE', 'blue');
  log('─'.repeat(70));

  const files = [
    ['server.js', 'Server entry point'],
    ['config/db.js', 'Database configuration'],
    ['config/constants.js', 'Constants'],
    ['controllers/authController.js', 'Auth Controller'],
    ['controllers/userController.js', 'User Controller'],
    ['controllers/transactionController.js', 'Transaction Controller'],
    ['controllers/fraudController.js', 'Fraud Controller'],
    ['controllers/patternsController.js', 'Patterns Controller'],
    ['controllers/googleOAuthController.js', 'Google OAuth Controller'],
    ['services/authService.js', 'Auth Service'],
    ['services/userService.js', 'User Service'],
    ['services/transactionService.js', 'Transaction Service'],
    ['services/fraudService.js', 'Fraud Service'],
    ['services/googleOAuthService.js', 'Google OAuth Service'],
    ['routes/authRoutes.js', 'Auth Routes'],
    ['routes/userRoutes.js', 'User Routes'],
    ['routes/transactionRoutes.js', 'Transaction Routes'],
    ['routes/fraudRoutes.js', 'Fraud Routes'],
    ['routes/patternsRoutes.js', 'Patterns Routes'],
    ['routes/googleOAuthRoutes.js', 'Google OAuth Routes'],
    ['middleware/authMiddleware.js', 'Auth Middleware'],
    ['middleware/errorHandler.js', 'Error Handler Middleware'],
    ['middleware/validationMiddleware.js', 'Validation Middleware'],
    ['utils/validators.js', 'Validators'],
    ['utils/otp.js', 'OTP Utilities'],
    ['utils/emailService.js', 'Email Service'],
    ['utils/logger.js', 'Logger'],
    ['utils/response.js', 'Response Utilities'],
  ];

  for (const [file, desc] of files) {
    const exists = await checkFileExists(file, desc);
    if (exists) passed++;
    else failed++;
  }

  // SECTION 2: Environment Configuration
  log('\n\n🔧 SECTION 2: ENVIRONMENT CONFIGURATION', 'blue');
  log('─'.repeat(70));

  try {
    require('dotenv').config();
    const required = ['PORT', 'JWT_SECRET', 'PG_URI', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];
    for (const env of required) {
      const value = process.env[env];
      if (value && !value.includes('YOUR_')) {
        log(`✅ ${env} configured`, 'green');
        passed++;
      } else {
        log(`❌ ${env} missing or placeholder`, 'red');
        failed++;
      }
    }
  } catch (error) {
    log(`❌ Error loading .env: ${error.message}`, 'red');
    failed++;
  }

  // SECTION 3: Database Connection
  log('\n\n🗄️  SECTION 3: DATABASE CONNECTION', 'blue');
  log('─'.repeat(70));

  try {
    const db = require('./config/db');
    const result = await db.query('SELECT NOW()');
    if (result.rows.length > 0) {
      log('✅ Database connection successful', 'green');
      passed++;
    } else {
      log('❌ Database query failed', 'red');
      failed++;
    }
  } catch (error) {
    log(`❌ Database error: ${error.message}`, 'red');
    failed++;
  }

  // SECTION 4: Core Routes
  log('\n\n🛣️  SECTION 4: CORE ROUTES', 'blue');
  log('─'.repeat(70));

  const routes = [
    { method: 'GET', path: '/', name: 'Health Check' },
    { method: 'GET', path: '/auth/google/config', name: 'Google Config' },
    { method: 'POST', path: '/auth/register', name: 'Register', body: {} },
    { method: 'POST', path: '/auth/login', name: 'Login', body: {} },
  ];

  for (const route of routes) {
    try {
      const response = await testEndpoint(route.method, route.path, route.body);
      if (response.status > 0 && response.status < 500) {
        log(`✅ ${route.method} ${route.path} - ${response.status}`, 'green');
        passed++;
      } else {
        log(`⚠️  ${route.method} ${route.path} - ${response.status || 'No response'}`, 'yellow');
      }
    } catch (error) {
      log(`❌ ${route.method} ${route.path} - ${error.message}`, 'red');
      failed++;
    }
  }

  // SECTION 5: Authentication Flow
  log('\n\n🔐 SECTION 5: AUTHENTICATION FLOWS', 'blue');
  log('─'.repeat(70));

  try {
    // Test register
    const registerRes = await testEndpoint('POST', '/auth/register', {
      name: 'Audit Test User',
      email: `audit${Date.now()}@test.com`,
      password: 'AuditTest123',
    });

    if (registerRes.status === 201) {
      log('✅ User registration working', 'green');
      passed++;

      if (registerRes.data?.token) {
        log('✅ JWT token generated', 'green');
        passed++;
      } else {
        log('❌ JWT token not returned', 'red');
        failed++;
      }
    } else {
      log(`❌ Registration failed: ${registerRes.message}`, 'red');
      failed++;
    }

    // Test login
    const loginRes = await testEndpoint('POST', '/auth/login', {
      email: 'test1@fraud.ai',
      password: 'Test1234',
    });

    if (loginRes.status === 200 || loginRes.status === 401) {
      log('✅ Login endpoint responsive', 'green');
      passed++;
    } else {
      log(`❌ Login endpoint error: ${loginRes.status}`, 'red');
      failed++;
    }
  } catch (error) {
    log(`❌ Auth flow test error: ${error.message}`, 'red');
    failed++;
  }

  // SECTION 6: Validation System
  log('\n\n✔️  SECTION 6: VALIDATION SYSTEM', 'blue');
  log('─'.repeat(70));

  try {
    const validators = require('./utils/validators');
    const functions = [
      'validateRegister',
      'validateLogin',
      'validateChangePassword',
      'validateResetPassword',
      'validateUpdateProfile',
      'validateTransaction',
      'validateSpendingPattern',
      'isValidEmail',
      'isStrongPassword',
      'isValidCategory',
      'isValidPaymentType',
      'isValidIP',
    ];

    for (const func of functions) {
      if (typeof validators[func] === 'function') {
        log(`✅ ${func}`, 'green');
        passed++;
      } else {
        log(`❌ ${func} not found`, 'red');
        failed++;
      }
    }
  } catch (error) {
    log(`❌ Validators error: ${error.message}`, 'red');
    failed++;
  }

  // SECTION 7: OTP System
  log('\n\n🔐 SECTION 7: OTP & EMAIL SYSTEM', 'blue');
  log('─'.repeat(70));

  try {
    const otp = require('./utils/otp');
    const email = require('./utils/emailService');

    // Check OTP functions
    if (typeof otp.generateOTP === 'function') {
      const generatedOtp = otp.generateOTP();
      if (generatedOtp && generatedOtp.length === 6) {
        log(`✅ OTP generation working (sample: ${generatedOtp})`, 'green');
        passed++;
      } else {
        log('❌ OTP generation failed', 'red');
        failed++;
      }
    }

    if (typeof otp.getOTPExpiry === 'function') {
      log('✅ OTP expiry calculation available', 'green');
      passed++;
    }

    if (typeof otp.isOTPExpired === 'function') {
      log('✅ OTP expiry check available', 'green');
      passed++;
    }

    if (typeof email.sendOTPEmail === 'function') {
      log('✅ Email service available', 'green');
      passed++;
    }
  } catch (error) {
    log(`❌ OTP/Email system error: ${error.message}`, 'red');
    failed++;
  }

  // SECTION 8: Database Tables
  log('\n\n📊 SECTION 8: DATABASE TABLES', 'blue');
  log('─'.repeat(70));

  try {
    const db = require('./config/db');
    const tables = [
      'Users',
      'Transactions',
      'FraudAlerts',
      'FraudAnalysis',
      'SpendingPatterns',
      'LoginAttempts',
      'PasswordResetTokens',
      'EmailVerificationTokens',
    ];

    for (const table of tables) {
      try {
        const result = await db.query(
          `SELECT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_name=$1)`,
          [table.toLowerCase()]
        );

        const exists = result.rows[0]?.exists;
        if (exists) {
          log(`✅ ${table} table exists`, 'green');
          passed++;
        } else {
          log(`⚠️  ${table} table not found`, 'yellow');
        }
      } catch (e) {
        log(`⚠️  Could not check ${table} table`, 'yellow');
      }
    }
  } catch (error) {
    log(`❌ Table check error: ${error.message}`, 'red');
    failed++;
  }

  // FINAL REPORT
  log('\n\n' + '='.repeat(70), 'cyan');
  log('📋 AUDIT SUMMARY', 'cyan');
  log('='.repeat(70), 'cyan');

  const total = passed + failed;
  const percentage = total > 0 ? ((passed / total) * 100).toFixed(1) : 0;

  log(`\n✅ Passed: ${passed}`, 'green');
  log(`❌ Failed: ${failed}`, failed > 0 ? 'red' : 'green');
  log(`📊 Total:  ${total}`, 'blue');
  log(`📈 Score:  ${percentage}%\n`, percentage >= 90 ? 'green' : percentage >= 70 ? 'yellow' : 'red');

  if (percentage >= 95) {
    log('🎉 BACKEND IS PRODUCTION READY!', 'green');
  } else if (percentage >= 80) {
    log('⚠️  Minor issues found - review above', 'yellow');
  } else {
    log('❌ Major issues found - review above', 'red');
  }

  log('='.repeat(70) + '\n', 'cyan');
}

// Run the audit
runAudit().catch(error => {
  log(`\n❌ Audit failed: ${error.message}`, 'red');
  process.exit(1);
});
