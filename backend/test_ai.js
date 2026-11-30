require('dotenv').config();
const aiService = require('./services/aiService');

async function test() {
  console.time('ChatRequest');
  try {
    const stream = await aiService.streamChatCompletion([{role: 'user', content: 'hello'}]);
    
    for await (const chunk of stream) {
      if (chunk.choices && chunk.choices[0]) {
        const delta = chunk.choices[0].delta;
        if (delta.reasoning_content) {
          process.stdout.write(delta.reasoning_content);
        }
        if (delta.content) {
          process.stdout.write(delta.content);
        }
      }
    }
  } catch (err) {
    console.error("Error:", err.message);
  }
  console.timeEnd('ChatRequest');
}

test();
