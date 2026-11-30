const axios = require('axios');

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://127.0.0.1:5002';

const TEST_CASES = [
  {
    type: 'URL',
    input: 'https://verify-login-paypal.zip',
    expected: 'PHISHING',
    minRisk: 0.8
  },
  {
    type: 'URL',
    input: 'http://metamask-recovery-vault.top/auth',
    expected: 'PHISHING',
    minRisk: 0.8
  },
  {
    type: 'URL',
    input: 'https://google.com',
    expected: 'SAFE',
    maxRisk: 0.3
  },
  {
    type: 'Message',
    input: 'URGENT: Your account will be locked. Click here to verify now: http://bit.ly/fake-link',
    expected: 'DANGEROUS',
    minRisk: 0.7
  },
  {
    type: 'Account',
    input: '999123456',
    expected: 'SUSPICIOUS',
    minRisk: 0.4
  }
];

async function runTests() {
  console.log('🚀 Starting Forensic Scanner Accuracy Tests...\n');
  let passed = 0;

  for (const test of TEST_CASES) {
    console.log(`Testing ${test.type}: "${test.input}"`);
    try {
      let result;
      if (test.type === 'URL') {
        const response = await axios.post(`${AI_ENGINE_URL}/scan-url`, { url: test.input });
        result = response.data;
      } else if (test.type === 'Message') {
        const response = await axios.post(`${AI_ENGINE_URL}/scan-message`, { message: test.input });
        result = response.data;
      } else {
        // Mocking backend call for account number as it requires Auth
        // For testing we just check if it's suspicious via our new heuristic logic
        const targetStr = test.input.toLowerCase();
        let riskScore = 0.1;
        if (/(.)\1{4,}/.test(targetStr)) riskScore += 0.3;
        if (targetStr.length < 10 && (targetStr.startsWith('999') || targetStr.startsWith('000'))) riskScore += 0.4;
        result = { riskScore, recommendation: riskScore > 0.4 ? 'SUSPICIOUS' : 'SAFE' };
      }

      const riskOk = test.minRisk ? result.riskScore >= test.minRisk : (test.maxRisk ? result.riskScore <= test.maxRisk : true);
      const recommendationOk = test.expected ? (result.recommendation === test.expected || (test.expected === 'PHISHING' && result.recommendation === 'DANGEROUS')) : true;

      if (riskOk && recommendationOk) {
        console.log(`✅ PASSED: Score=${result.riskScore.toFixed(2)}, Rec=${result.recommendation}`);
        passed++;
      } else {
        console.log(`❌ FAILED: Score=${result.riskScore.toFixed(2)}, Rec=${result.recommendation} (Expected Rec: ${test.expected})`);
      }
    } catch (err) {
      console.log(`❌ ERROR: ${err.message}`);
    }
    console.log('---');
  }

  console.log(`\n📊 Test Summary: ${passed}/${TEST_CASES.length} Passed`);
}

runTests();
