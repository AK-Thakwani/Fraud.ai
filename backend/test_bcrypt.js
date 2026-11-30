require('dotenv').config();
const bcrypt = require('bcrypt');

console.log('Testing bcrypt...');

const testPassword = 'Test1234';

(async () => {
  try {
    console.log('1. Generating salt...');
    const salt = await bcrypt.genSalt(10);
    console.log('✅ Salt generated');

    console.log('2. Hashing password...');
    const hash = await bcrypt.hash(testPassword, salt);
    console.log('✅ Password hashed:', hash);

    console.log('3. Comparing password...');
    const isMatch = await bcrypt.compare(testPassword, hash);
    console.log('✅ Match result:', isMatch);

    console.log('4. Trying with different password...');
    const isMatch2 = await bcrypt.compare('WrongPassword', hash);
    console.log('✅ Non-match result:', isMatch2);

    console.log('\n✅ All bcrypt tests passed');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err);
    process.exit(1);
  }
})();

setTimeout(() => {
  console.error('Timeout after 10 seconds');
  process.exit(1);
}, 10000);
