require('dotenv').config();
const axios = require('axios');

async function testNvidiaKey() {
  try {
    console.log('Testing NVIDIA API Key:', process.env.NVIDIA_API_KEY ? 'Present' : 'Missing');
    const response = await axios.post('https://integrate.api.nvidia.com/v1/chat/completions', {
      model: "meta/llama-3.1-70b-instruct",
      messages: [{ role: "user", content: "Hello" }],
      max_tokens: 5
    }, {
      headers: {
        'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    console.log('✅ Key is valid! Response:', response.data.choices[0].message.content);
  } catch (err) {
    console.error('❌ Key is invalid or error occurred:', err.response ? err.response.status : err.message);
    if (err.response) console.error('Response data:', err.response.data);
  }
}

testNvidiaKey();
