const BASE_URL = 'http://localhost:5000/api';

async function debugTest() {
  try {
    // Step 1: Register
    console.log('📝 Registering user...');
    const registerRes = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Debug User',
        email: `debug_${Date.now()}@test.com`,
        password: 'Debug123'
      })
    });

    const registerData = await registerRes.json();
    if (registerRes.status !== 201) {
      console.error('❌ Registration failed:', registerData);
      return;
    }

    const token = registerData.data.token;
    const userId = registerData.data.user.id;
    console.log(`✅ Registered: User ${userId}, Token: ${token.substring(0, 30)}...`);

    // Step 2: Try to get profile
    console.log('\n🔍 Testing GET /users/profile...');
    const profileRes = await fetch(`${BASE_URL}/users/profile`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    });

    const profileData = await profileRes.json();
    console.log(`Response status: ${profileRes.status}`);
    console.log('Response body:');
    console.log(JSON.stringify(profileData, null, 2));

    if (profileRes.status !== 200) {
      console.error('\n❌ Profile GET failed');
      
      // Try testing transaction endpoint
      console.log('\n🔍 Testing POST /transactions...');
      const transRes = await fetch(`${BASE_URL}/transactions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          amount: 50,
          category: 'Groceries',
          payment_type: 'Credit Card',
          ip_address: '127.0.0.1',
          device_id: 'test'
        })
      });

      const transData = await transRes.json();
      console.log(`Transaction response status: ${transRes.status}`);
      console.log('Transaction response body:');
      console.log(JSON.stringify(transData, null, 2));
    } else {
      console.log('✅ Profile GET successful');
    }

  } catch (err) {
    console.error('Error:', err);
  }
}

debugTest();
