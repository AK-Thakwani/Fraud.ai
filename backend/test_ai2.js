require('dotenv').config();
const aiService = require('./services/aiService');
const OpenAI = require('openai');

const client = new OpenAI({
  apiKey: process.env.NVIDIA_API_KEY,
  baseURL: 'https://integrate.api.nvidia.com/v1',
});

async function testFastModel() {
  console.time('FastModel');
  try {
    const stream = await client.chat.completions.create({
      model: "meta/llama-3.1-8b-instruct",
      messages: [{ role: "user", content: "Say hello quickly" }],
      stream: true,
      max_tokens: 50
    });
    for await (const chunk of stream) {
      if (chunk.choices[0] && chunk.choices[0].delta.content) {
        process.stdout.write(chunk.choices[0].delta.content);
      }
    }
  } catch (e) {
    console.error("Fast model error:", e.message);
  }
  console.timeEnd('FastModel');
}

async function testDeepSeek() {
  console.time('DeepSeekModel');
  try {
    const stream = await client.chat.completions.create({
      model: "deepseek-ai/deepseek-r1",
      messages: [{ role: "user", content: "Say hello!" }],
      stream: true,
      max_tokens: 50
    });
    for await (const chunk of stream) {
      if (chunk.choices[0] && chunk.choices[0].delta.content) {
        process.stdout.write(chunk.choices[0].delta.content);
      }
    }
  } catch (e) {
    console.error("DeepSeek error:", e.message);
  }
  console.timeEnd('DeepSeekModel');
}

// Check current model
async function testTerminus() {
  console.time('TerminusModel');
  try {
    const stream = await client.chat.completions.create({
      model: "deepseek-ai/deepseek-v3.1-terminus",
      messages: [{ role: "system", content: "You are an assistant." }, { role: "user", content: "Say hello" }],
      temperature: 0.2,
      top_p: 0.7,
      max_tokens: 100, // Reduced from 8192
      stream: true
    });
    for await (const chunk of stream) {
      if (chunk.choices[0] && chunk.choices[0].delta.content) {
        process.stdout.write(chunk.choices[0].delta.content);
      }
    }
  } catch (e) {
    console.error("Terminus error:", e.message);
  }
  console.timeEnd('TerminusModel');
}

async function runAll() {
  await testFastModel();
  console.log("\n---");
  await testDeepSeek();
  console.log("\n---");
  await testTerminus();
}

runAll();
