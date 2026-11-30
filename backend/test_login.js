const http = require('http');

const API_URL = 'http://localhost:5000';

async function makeRequest(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_URL);
    const options = {
      method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(url, options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          body: data,
          headers: res.headers,
        });
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function test() {
  try {
    console.log('📝 Step 1: Register user...');
    const testEmail = `test_${Date.now()}@fraud.ai`;
    const testPassword = 'Test1234';
    console.log(`Email: ${testEmail}`);
    console.log(`Password: ${testPassword}`);

    const registerRes = await makeRequest('POST', '/api/auth/register', {
      name: 'Test User',
      email: testEmail,
      password: testPassword,
    });
    console.log(`Response: ${registerRes.status}`);
    console.log(`Body: ${registerRes.body.substring(0, 200)}`);

    if (registerRes.status === 201) {
      const registerData = JSON.parse(registerRes.body);
      console.log(`✅ Registration successful`);
      console.log(`User ID: ${registerData.data.user.id}`);
    }

    console.log('\n🔑 Step 2: Try login with same credentials...');
    console.log(`Email: ${testEmail}`);
    console.log(`Password: ${testPassword}`);

    const loginRes = await makeRequest('POST', '/api/auth/login', {
      email: testEmail,
      password: testPassword,
    });
    console.log(`Response: ${loginRes.status}`);
    console.log(`Full response body:`);
    console.log(loginRes.body);

    if (loginRes.status === 200) {
      console.log(`✅ Login successful`);
    } else {
      console.log(`❌ Login failed`);
    }
  } catch (err) {
    console.error('Error:', err.message);
  }
}

test();
