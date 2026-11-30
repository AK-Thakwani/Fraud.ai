const axios = require('axios');
const ML_API_URL = 'http://127.0.0.1:5001';

async function test() {
  try {
    const response = await axios.get(`${ML_API_URL}/metrics`);
    console.log('Success:', response.data);
  } catch (err) {
    console.log('Error:', err.message);
    if (err.response) console.log('Data:', err.response.data);
  }
}

test();
