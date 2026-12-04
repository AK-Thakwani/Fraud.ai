/**
 * APP Scam Coercion & Pre-Settlement Cooling-Off Service
 *
 * Addresses 2026 Authorized Push Payment (APP) scams where victims are
 * psychologically coached into authorizing transfers from their own trusted device.
 */

const cacheService = require('./cacheService');
const holdRepository = require('../repositories/holdRepository');
const logger = require('../utils/logger');

const HOLD_EXPIRY_SECONDS = 15 * 60;

const VISHING_KEYWORDS = [
  'safe account',
  'fraud department',
  'verify otp',
  'security code',
  'do not tell',
  'urgent transfer',
  'police investigation',
  'account suspended',
  'transfer immediately',
  'otp share karo',
  'code batao',
  'kisi ko mat batana',
  'foran transfer karo',
];

const LURE_KEYWORDS = [
  'guaranteed return',
  'double your money',
  'crypto investment',
  'crypto trading fee',
  'task fee',
  'pay commission',
  'job offer fee',
  'gift card payment',
  'investment scheme',
  'investment fee',
  'profit guarantee',
  'paisa double',
  'job ke liye fee',
  'pehle fee jama karo',
];

const RAT_KEYWORDS = ['anydesk', 'teamviewer', 'quickassist', 'screen share', 'remote support'];

const QUESTIONS_BY_TYPOLOGY = {
  REMOTE_ACCESS_COERCION: [
    'Did someone ask you to install or open AnyDesk, TeamViewer, or screen-sharing software?',
    'Is anyone watching your screen or dictating the account number and amount?',
    'Have you independently verified this recipient using an official number you looked up yourself?',
  ],
  BANK_IMPERSONATION_VISHING: [
    'Are you currently on a phone call with someone claiming to be your bank, police, or regulator?',
    'Did they tell you to move funds to a "safe account" or keep this transfer secret?',
    'Hang up and call the number on the back of your card before releasing this payment.',
  ],
  INVESTMENT_OR_JOB_LURE: [
    'Was this payment requested via Telegram, WhatsApp, or social media for a job task or investment?',
    'Were you promised guaranteed returns or asked to pay a fee to unlock larger earnings?',
    'Have you verified the merchant outside the chat or link that sent you here?',
  ],
  SOCIAL_ENGINEERING_PRESSURE: [
    'Are you feeling rushed or pressured to send this payment immediately?',
    'Is this recipient a brand-new payee you have never met or paid before?',
    'Confirm you are acting independently and not following live instructions from a caller.',
  ],
};

const normalizePhrase = (text) => String(text || '')
  .toLocaleLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

const containsAny = (text, keywords) => {
  const normalized = ` ${normalizePhrase(text)} `;
  return keywords.some((keyword) => {
    const phrase = normalizePhrase(keyword);
    return phrase && normalized.includes(` ${phrase} `);
  });
};

const getKarachiHour = (date = new Date()) => Number(
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date)
);

/**
 * Evaluate APP social-engineering coercion risk & PSR 50:50 expected loss.
 *
 * @param {Object} tx - Transaction payload
 * @param {Object} context - Optional signals: biometricsRisk, urlResult, msgResult, mlRiskScore, hour
 * @returns {Object} Structured APP scam risk & cooling-off directive
 */
const evaluateAppScamRisk = (tx = {}, context = {}) => {
  const amount = Math.max(0, parseFloat(tx.amount) || 0);
  const currency = String(tx.currency || 'USD').toUpperCase();
  const biometricsRisk = context.biometricsRisk || { score: 0, flags: [], hasCoercionRisk: false };
  const msgText = String(tx.contextMessage || '').toLowerCase();

  let coercionScore = 0;
  const signals = [];

  const clientSignalSupplied = ['is_on_call', 'is_in_contacts', 'is_vpn']
    .some((key) => Object.prototype.hasOwnProperty.call(tx, key));
  if (clientSignalSupplied || (biometricsRisk.flags || []).length > 0) {
    signals.push('Client-reported device/call context is unverified and was not used as a scoring signal');
  }

  const hour = typeof context.hour === 'number' ? context.hour : getKarachiHour();
  if (hour >= 1 && hour <= 5) {
    coercionScore += 0.08;
    signals.push('High-risk overnight transfer window (01:00-05:00)');
  }

  const hasRatKeyword = containsAny(msgText, RAT_KEYWORDS);
  const hasVishingKeyword = containsAny(msgText, VISHING_KEYWORDS);
  const hasLureKeyword = containsAny(msgText, LURE_KEYWORDS);

  if (context.msgResult && context.msgResult.riskScore > 0.45) {
    coercionScore += 0.25;
    signals.push('Associated message matches scam/social-engineering patterns');
  } else if (hasRatKeyword || hasVishingKeyword || hasLureKeyword) {
    coercionScore += 0.20;
    signals.push('Context text contains high-pressure APP scam phrasing');
  }

  if (context.urlResult && context.urlResult.riskScore > 0.5) {
    coercionScore += 0.20;
    signals.push(`Associated URL flagged (${context.urlResult.category || 'phishing'})`);
  }

  coercionScore = Number(Math.min(0.99, coercionScore).toFixed(4));

  let typology = 'NONE';
  if (hasRatKeyword) {
    typology = 'REMOTE_ACCESS_COERCION';
  } else if (hasVishingKeyword) {
    typology = 'BANK_IMPERSONATION_VISHING';
  } else if (hasLureKeyword || (context.urlResult && context.urlResult.riskScore > 0.5)) {
    typology = 'INVESTMENT_OR_JOB_LURE';
  } else if (coercionScore >= 0.35) {
    typology = 'SOCIAL_ENGINEERING_PRESSURE';
  }

  const effectiveProbability = Math.max(coercionScore, Number(context.mlRiskScore || 0));
  const expectedLoss = Number((amount * effectiveProbability).toFixed(2));
  const psr5050LiabilityShare = Number((expectedLoss * 0.5).toFixed(2));

  const requiresCoolingOff = coercionScore >= 0.45;

  const holdSeconds = requiresCoolingOff ? (coercionScore >= 0.50 ? 180 : 60) : 0;
  const unlockAt = requiresCoolingOff ? new Date(Date.now() + holdSeconds * 1000).toISOString() : null;

  return {
    coercionScore,
    typology,
    currency,
    signals,
    expectedLoss,
    psr5050LiabilityShare,
    coolingOff: {
      required: requiresCoolingOff,
      holdSeconds,
      unlockAt,
      questions: requiresCoolingOff ? (QUESTIONS_BY_TYPOLOGY[typology] || QUESTIONS_BY_TYPOLOGY.SOCIAL_ENGINEERING_PRESSURE) : [],
    },
  };
};

/**
 * Persist an active cooling-off hold for a flagged APP transfer.
 */
const createCoolingOffHold = async (userId, transactionId, assessment) => {
  if (!assessment?.coolingOff?.required || !userId || !transactionId) return null;

  const createdAt = new Date();
  const holdRecord = {
    userId,
    transactionId,
    status: 'PENDING_COOLING_OFF',
    typology: assessment.typology,
    coercionScore: assessment.coercionScore,
    expectedLoss: assessment.expectedLoss,
    holdSeconds: assessment.coolingOff.holdSeconds,
    unlockAt: assessment.coolingOff.unlockAt,
    expiresAt: new Date(createdAt.getTime() + HOLD_EXPIRY_SECONDS * 1000).toISOString(),
    createdAt: createdAt.toISOString(),
  };

  const persistedHold = await holdRepository.insertHold(holdRecord);
  await updateHoldCache(userId, transactionId, persistedHold);

  return persistedHold;
};

/**
 * Resolve a cooling-off challenge; cancellation remains available after expiry.
 */
const resolveCoolingOffHold = async (userId, transactionId, decision, answers = []) => {
  const normalizedDecision = String(decision || '').toUpperCase();
  if (!['CONFIRM', 'CANCEL'].includes(normalizedDecision)) {
    const err = new Error('Decision must be CONFIRM or CANCEL');
    err.statusCode = 400;
    throw err;
  }

  try {
    const resolvedRecord = await holdRepository.resolveHold(
      userId,
      transactionId,
      normalizedDecision,
      answers
    );
    await updateHoldCache(userId, transactionId, resolvedRecord);
    return resolvedRecord;
  } catch (error) {
    if (error.resolvedHold) {
      await updateHoldCache(userId, transactionId, error.resolvedHold);
    }
    throw error;
  }
};

const updateHoldCache = async (userId, transactionId, hold) => {
  try {
    await cacheService.set(
      cacheService.CACHE_KEYS.COOLING_OFF(userId, transactionId),
      hold,
      cacheService.CACHE_EXPIRY.COOLING_OFF
    );
  } catch (err) {
    logger.warn(`Failed to cache cooling-off hold for TX ${transactionId}: ${err.message}`);
  }
};

module.exports = {
  evaluateAppScamRisk,
  createCoolingOffHold,
  resolveCoolingOffHold,
};
