const axios = require('axios');

async function test() {
  try {
    console.log("Testing AI Engine /score...");
    const aiRes = await axios.post('http://127.0.0.1:5001/score', {
      amount: 500,
      merchant_name: "Test Merchant",
      user_avg_amount: 100
    });
    console.log("AI Score:", aiRes.data);
    
    console.log("\nTesting Backend Login...");
    const loginRes = await axios.post('http://localhost:5000/api/auth/login', {
      email: 'test@example.com',
      password: 'Password123!'
    });
    console.log("Login Token:", loginRes.data.data.token.substring(0, 20) + "...");
    
    console.log("\nTesting Backend Transaction Creation...");
    const txRes = await axios.post('http://localhost:5000/api/transactions', {
      amount: 1500,
      currency: 'USD',
      merchant_name: 'Sketchy Electronics',
      category: 'Electronics',
      location: 'Unknown',
      is_new_device: true
    }, {
      headers: { Authorization: `Bearer ${loginRes.data.data.token}` }
    });
    console.log("Transaction Created:", txRes.data);
    
  } catch (err) {
    if (err.response) {
      console.error("Error Response:", err.response.status, err.response.data);
    } else {
      console.error("Error:", err.message);
    }
  }
}

test();
