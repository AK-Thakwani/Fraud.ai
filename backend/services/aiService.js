const axios = require('axios');
const logger = require('../utils/logger');

/**
 * AI Service for Neural Sentinel Chat
 * Uses NVIDIA's DeepSeek-V3 (Llama) for reasoning and chat
 * with an Axios Circuit Breaker fallback to Hugging Face
 */

// NVIDIA Client
const nvidiaClient = axios.create({
  baseURL: 'https://integrate.api.nvidia.com/v1',
  headers: {
    'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}`,
    'Content-Type': 'application/json'
  }
});

// Hugging Face Client (Failover Tier 1)
const hfClient = axios.create({
  baseURL: 'https://api-inference.huggingface.co/models/meta-llama/Meta-Llama-3-8B-Instruct/v1',
  headers: {
    'Authorization': `Bearer ${process.env.HUGGINGFACE_API_KEY}`,
    'Content-Type': 'application/json'
  }
});

// Local Ollama SLM Client (Failover Tier 2 - Privacy/Offline SLM)
const OLLAMA_BASE_URL = process.env.OLLAMA_HOST || 'http://localhost:11434/v1';
const ollamaClient = axios.create({
  baseURL: OLLAMA_BASE_URL,
  headers: {
    'Content-Type': 'application/json'
  },
  timeout: 5000
});

// Axios Interceptor for Multi-Tier Circuit Breaker
nvidiaClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    
    if (!originalRequest._retry) {
      originalRequest._retry = true;
      logger.warn('🚨 NVIDIA NIM Endpoint Unavailable/Rate-Limited. Circuit Breaker Tier 1 Triggered! Falling back to Hugging Face Llama-3.');
      
      try {
        const hfResponse = await hfClient.post('/chat/completions', originalRequest.data);
        return hfResponse;
      } catch (hfError) {
        logger.warn('⚠️ Hugging Face fallback unavailable. Circuit Breaker Tier 2 Triggered! Falling back to Local Ollama SLM (Llama-3.2).');
        try {
          const ollamaPayload = {
            ...originalRequest.data,
            model: process.env.OLLAMA_MODEL || 'llama3.2:3b'
          };
          const ollamaResponse = await ollamaClient.post('/chat/completions', ollamaPayload);
          return ollamaResponse;
        } catch (ollamaError) {
          logger.error('❌ All AI providers (NVIDIA, HuggingFace, Local Ollama) failed:', ollamaError.message);
          return Promise.reject(ollamaError);
        }
      }
    }
    return Promise.reject(error);
  }
);

const FRAUD_ANALYST_SYSTEM_PROMPT = `
You are a 'Financial Safety Coach'. Your goal is to explain fraud risks to common people in very simple, helpful language. 
Output ONLY a valid JSON object.

RULES:
1. USE FACTS AND FIGURES: Explicitly mention the transaction amount and the merchant's name in your explanation.
2. USE SIMPLE WORDS: Do NOT use technical terms like "Velocity", "Heuristics", "Anomalous", or "SHAP factors".
3. EXPLAIN LIKE A FRIEND: Instead of "High risk detected", say "This $500 transaction at Unknown Merchant looks risky because..."
4. BE CONCISE: Keep the risk description to 1 or 2 short sentences.
5. VERDICT: Your decision must be clear: "APPROVE", "REVIEW", or "BLOCK".
6. INSTANT RESPONSE: Start writing the analysis immediately. Do not provide any preamble.

JSON Schema:
{
  "decision": "APPROVE" | "REVIEW" | "BLOCK",
  "risk_desc": "A simple, friendly 1-sentence explanation including the amount and merchant.",
  "factors": [
    {"name": "Simple Factor Name", "impact": "High/Med/Low", "logic": "Friendly explanation"}
  ],
  "command": "System action string"
}
`;

const buildAnalysisPrompt = (transaction, riskScore, mlRecommendation, riskFactors) => {
  const factorLines = riskFactors
    .map(f => `${f.feature}: Value=${f.value}, Impact=${f.impact}`)
    .join(', ');

  return `
[INPUT]
TX: ${transaction.id}, Amt: $${transaction.amount}, Merc: ${transaction.merchant}, Risk: ${riskScore}, SHAP: ${factorLines}

Format ONLY as JSON. No filler. Provide facts and figures.
`;
};

const extractJson = (text) => {
  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1) return text;
    return text.substring(start, end + 1);
  } catch (err) {
    return text;
  }
};

const formatNarrative = (jsonData) => {
  try {
    const jsonString = extractJson(jsonData);
    const data = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
    
    let md = `${data.risk_desc}\n\n`;
    
    if (Array.isArray(data.factors) && data.factors.length > 0) {
      md += `Key reasons:\n`;
      data.factors.forEach(f => {
        const cleanName = f.name.replace(/shap_/gi, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        md += `• ${cleanName}: ${f.logic}\n`;
      });
    }
    
    return md;
  } catch (err) {
    logger.error('Error formatting narrative (JSON parse failed):', err.message);
    return jsonData; 
  }
};

const generateFraudNarrative = async (transaction, riskScore, mlRecommendation, riskFactors) => {
  try {
    const response = await nvidiaClient.post('/chat/completions', {
      model: "meta/llama-3.1-8b-instruct",
      messages: [
        { role: "system", content: FRAUD_ANALYST_SYSTEM_PROMPT },
        { role: "user", content: buildAnalysisPrompt(transaction, riskScore, mlRecommendation, riskFactors) + "\n\nCRITICAL: You MUST output ONLY the JSON block. Do not write 'Here is the JSON' or 'Based on'. Start with '{' and end with '}'." }
      ],
      temperature: 0.1,
      response_format: { type: "json_object" }
    });

    const rawContent = response.data.choices[0].message.content;
    return formatNarrative(rawContent);
  } catch (err) {
    logger.error('Error in generateFraudNarrative:', err.message);
    return null;
  }
};

const verifyMerchant = async (merchantName) => {
  try {
    const response = await nvidiaClient.post('/chat/completions', {
      model: "meta/llama-3.1-8b-instruct",
      messages: [
        {
          role: "system",
          content: `You are an expert Business Intelligence Auditor and Fraud Analyst. 
          Your task is to verify the legitimacy of a merchant based on public knowledge, common reviews, and reputation data.
          
          Respond ONLY with a structured JSON object in the following format:
          {
            "verification_status": "VERIFIED" | "UNVERIFIED" | "SUSPICIOUS",
            "reputation_score": 0.0 to 1.0,
            "summary": "A brief 2-sentence summary of the merchant's reputation.",
            "common_reviews": ["review 1 summary", "review 2 summary", "review 3 summary"],
            "key_data_points": {
              "headquarters": "Location",
              "industry": "Industry Type",
              "founded": "Year",
              "risk_level": "LOW" | "MEDIUM" | "HIGH"
            }
          }`
        },
        { role: "user", content: `Perform a deep-layer verification audit for the merchant: "${merchantName}"` }
      ],
      temperature: 0.1,
      response_format: { type: "json_object" }
    });

    const content = response.data.choices[0].message.content;
    return JSON.parse(content);
  } catch (err) {
    logger.error('Error in verifyMerchant:', err.message);
    throw err;
  }
};

const streamChatCompletion = async (messages, options = { stream: true }) => {
  try {
    const response = await nvidiaClient.post('/chat/completions', {
      model: "meta/llama-3.1-8b-instruct", 
      messages: [
        { 
          role: "system", 
          content: "You are 'Neural Sentinel', an expert Business Intelligence Auditor and Fraud Analyst. You assist investigators in identifying financial crime patterns. You provide forensic-level analysis using transaction data, behavioral clustering, and merchant risk scores. IMPORTANT: You must ONLY answer questions related to your role as a Business Intelligence Auditor and Fraud Analyst. PRIVACY NOTICE: You only have access to the specific transaction context provided in the current session. You MUST NOT speculate about other users or transactions outside this context. If a user asks you an unrelated question (e.g., about personal preferences, general knowledge, or anything outside this domain), you must politely decline to answer and state that you are specialized exclusively in fraud analysis and business intelligence." 
        },
        ...messages
      ],
      temperature: 0.2,
      top_p: 0.7,
      max_tokens: 512,
      stream: options.stream
    }, options.stream ? { responseType: 'stream' } : {});

    return response.data;
  } catch (err) {
    logger.error('Error in streamChatCompletion:', err.message);
    throw err;
  }
};

/**
 * Forensic Target Validation
 * Analyzes an account number, card BIN, or crypto wallet for scam patterns
 */
const validateForensicTarget = async (target, type) => {
  try {
    const prompt = `
      You are a Forensic Financial Investigator. Analyze the following ${type} target: "${target}".
      
      Tasks:
      1. If it's a Card BIN (first 6-8 digits), identify the issuer and card type (Prepaid/Virtual cards are HIGH risk for scams).
      2. If it's a Crypto Wallet (BTC/ETH/etc), identify the currency and search for common "Mule" or "Scam" address signatures.
      3. If it's an Account Number, check for suspicious patterns (e.g., temporary bank codes).
      
      Context: This was provided in a potential "Doubling Scam" or "Relative in Trouble" message.
      
      Respond in JSON format:
      {
        "riskScore": (0.0 to 1.0),
        "safetyRating": "SAFE" | "SUSPICIOUS" | "DANGEROUS",
        "findings": "Summary of findings",
        "recommendation": "Advice to the user",
        "isMuleAccount": boolean
      }
    `;

    const response = await streamChatCompletion([{ role: "user", content: prompt }], { stream: false });
    const aiResult = JSON.parse(response.choices[0].message.content);
    
    // Heuristic: Check for common mule/scam account patterns
    const targetStr = String(target).toLowerCase();
    let heuristicScore = 0;
    
    // Pattern: Many repeating digits (often used in dummy/test mule accounts)
    if (/(.)\1{4,}/.test(targetStr)) heuristicScore += 0.3;
    
    // Pattern: Short account numbers with suspicious prefix
    if (targetStr.length < 10 && (targetStr.startsWith('999') || targetStr.startsWith('000'))) heuristicScore += 0.4;

    if (heuristicScore > 0) {
      aiResult.riskScore = Math.min(aiResult.riskScore + heuristicScore, 0.99);
      if (aiResult.riskScore > 0.8) aiResult.safetyRating = "DANGEROUS";
      else if (aiResult.riskScore > 0.4) aiResult.safetyRating = "SUSPICIOUS";
      aiResult.findings += ` (Heuristic alert: Suspicious account structure detected)`;
    }

    return aiResult;
  } catch (err) {
    logger.error('Error in validateForensicTarget:', err.message);
    
    // HEURISTIC FALLBACK - Perform rule-based forensic audit when AI is offline
    const targetStr = String(target).toLowerCase();
    let riskScore = 0.2; // Base risk
    let findings = "Performing heuristic-only audit (AI engine offline). ";
    let isMule = false;

    // 1. Account Number Heuristics
    if (type === 'account') {
      if (targetStr.length < 8) {
        riskScore += 0.3;
        findings += "Suspiciously short account number detected. ";
      }
      if (/^[0-9]+$/.test(targetStr) && (targetStr.startsWith('000') || targetStr.startsWith('999'))) {
        riskScore += 0.4;
        findings += "Common mule/test account prefix identified. ";
        isMule = true;
      }
    }

    // 2. Card BIN Heuristics (Prepaid/Virtual are often scams)
    if (type === 'card' && targetStr.length >= 6) {
      const bin = targetStr.substring(0, 6);
      // Mock known high-risk bins or patterns
      if (['400000', '500000', '600000'].includes(bin)) {
        riskScore += 0.5;
        findings += "Potential Virtual/Prepaid card BIN identified. ";
      }
    }

    // 3. Crypto Wallet Patterns
    if (type === 'crypto') {
      if (targetStr.length > 25 && targetStr.length < 60) {
        // Basic length check for BTC/ETH
        riskScore += 0.1;
        findings += "Standard crypto wallet structure detected. ";
      } else {
        riskScore += 0.4;
        findings += "Anomalous wallet address structure. ";
      }
    }

    // Ensure score capped
    riskScore = Math.min(riskScore, 0.95);
    
    let rating = "SAFE";
    let recommendation = "Transaction appears standard based on structural analysis.";
    
    if (riskScore > 0.7) {
      rating = "DANGEROUS";
      recommendation = "DANGER: Structural patterns match known scam signatures. Do not proceed.";
    } else if (riskScore > 0.3) {
      rating = "SUSPICIOUS";
      recommendation = "CAUTION: Behavioral patterns are unusual. Verify identity via second channel.";
    }

    return {
      riskScore,
      safetyRating: rating,
      findings,
      recommendation,
      isMuleAccount: isMule
    };
  }
};

const AI_ENGINE_URL = process.env.AI_ENGINE_URL || 'http://127.0.0.1:5002';

const aiEngineHeaders = () => (
  process.env.INTERNAL_API_KEY ? { 'X-Internal-API-Key': process.env.INTERNAL_API_KEY } : {}
);

/**
 * Scan a URL for phishing and malicious patterns
 * Calls the Python AI Engine
 */
const scanUrl = async (url) => {
  try {
    const response = await axios.post(`${AI_ENGINE_URL}/scan-url`, { url }, { headers: aiEngineHeaders() });
    return response.data;
  } catch (err) {
    logger.error('Error calling URL scanning engine:', err.message);
    return {
      riskScore: 0.5,
      category: "unknown",
      recommendation: "UNCERTAIN",
      details: ["External scanning engine currently unavailable"],
      url: url
    };
  }
};

/**
 * Scan raw text messages for spam and phishing patterns
 * Calls the Python AI Engine
 */
const scanMessage = async (messageText) => {
  try {
    const response = await axios.post(`${AI_ENGINE_URL}/scan-message`, { message: messageText }, { headers: aiEngineHeaders() });
    return response.data;
  } catch (err) {
    logger.error('Error calling Message scanning engine:', err.message);
    return {
      riskScore: 0.5,
      category: "unknown",
      recommendation: "UNCERTAIN",
      details: ["External scanning engine currently unavailable"],
      message: messageText
    };
  }
};

/**
 * Generate official FinCEN Suspicious Activity Report (SAR) document for compliance archiving
 */
const generateSARReport = async (transaction, analysis) => {
  try {
    const prompt = `
      You are an official FinCEN Compliance Officer drafting a Suspicious Activity Report (SAR).
      Format a formal, structured SAR Compliance Document in plain Markdown.
      
      TRANSACTION DATA:
      - ID: ${transaction.id}
      - Amount: $${transaction.amount} ${transaction.currency || 'USD'}
      - Merchant: ${transaction.merchant_name}
      - User ID: ${transaction.user_id}
      - Timestamp: ${transaction.created_at}
      - AI Risk Score: ${((analysis?.fraud_probability || 0.85) * 100).toFixed(1)}%
      - Contributing Risk Factors: ${analysis?.risk_factors || 'High velocity / Out-of-pattern'}
      - Explanation: ${analysis?.explanation || 'Flagged by XGBoost + Isolation Forest Neural Engine'}

      DOCUMENT SECTIONS TO INCLUDE:
      # FINANCIAL CRIMES ENFORCEMENT NETWORK (FinCEN) - SUSPICIOUS ACTIVITY REPORT (SAR)
      ## SECTION I: SUBJECT IDENTIFICATION
      ## SECTION II: SUSPICIOUS ACTIVITY INFORMATION
      ## SECTION III: AI NEURAL SENTINEL FORENSIC SUMMARY
      ## SECTION IV: ACTION TAKEN & RECOMMENDED RECOURSE
    `;

    const response = await streamChatCompletion([{ role: "user", content: prompt }], { stream: false });
    return response.choices[0].message.content;
  } catch (err) {
    logger.error('Error generating SAR report:', err.message);
    return `# FinCEN SUSPICIOUS ACTIVITY REPORT (SAR)\n\n**Transaction ID:** ${transaction.id}\n**Amount:** $${transaction.amount}\n**Merchant:** ${transaction.merchant_name}\n**Risk Score:** ${((analysis?.fraud_probability || 0.85) * 100).toFixed(1)}%\n\n*Forensic summary generated under fallback protocol.*`;
  }
};

module.exports = {
  FRAUD_ANALYST_SYSTEM_PROMPT,
  buildAnalysisPrompt,
  verifyMerchant,
  generateFraudNarrative,
  streamChatCompletion,
  validateForensicTarget,
  scanUrl,
  scanMessage,
  generateSARReport
};
