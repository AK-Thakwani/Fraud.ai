const BASE_URL = 'http://localhost:5000/api';

async function test() {
  try {
    // Register
    const regRes = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test', email: `test_${Date.now()}@test.com`, password: 'Test1234'
      })
    });
    const regData = await regRes.json();
    const token = regData.data.token;

    console.log('\n🔍 Testing GET /fraud/alerts...');
    const alertsRes = await fetch(`${BASE_URL}/fraud/alerts`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const alertsData = await alertsRes.json();
    console.log(`Status: ${alertsRes.status}`);
    console.log('Body:', JSON.stringify(alertsData, null, 2));

    console.log('\n🔍 Testing GET /patterns...');
    const patternsRes = await fetch(`${BASE_URL}/patterns`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const patternsData = await patternsRes.json();
    console.log(`Status: ${patternsRes.status}`);
    console.log('Body:', JSON.stringify(patternsData, null, 2));

  } catch (err) {
    console.error('Error:', err);
  }
}

test();
