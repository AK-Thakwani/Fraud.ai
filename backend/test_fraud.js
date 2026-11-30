require('dotenv').config();
const fraudService = require('./services/fraudService');

async function runTest() {
  console.log("Running Holistic Risk Test...");
  try {
    const tx = {
      userId: 1,
      transactionId: "test_123",
      amount: 450,
      merchant_name: "Amazon",
      category: "Shopping",
      contextMessage: "URGENT: Your Amazon account has been locked. Click here to verify your identity: http://fake-amazon.com"
    };
    
    const result = await fraudService.scoreRisk(tx);
    console.log("FINAL HOLISTIC SCORE:");
    console.log(JSON.stringify(result, null, 2));
    process.exit(0);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

runTest();
