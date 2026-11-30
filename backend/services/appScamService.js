/**
 * APP Scam Coercion & Pre-Settlement Cooling-Off Service
 *
 * Addresses 2026 Authorized Push Payment (APP) scams where victims are
 * psychologically coached into authorizing transfers from their own trusted device.
 */

const cacheService = require('./cacheService');
const logger = require('../utils/logger');

const VISHING_KEYWORDS = [
  'safe account',
  'fraud department',
  'verify otp',
  'security code',
  'urgent',
  'police',
  'irs',
  'hmrc',
  'suspended',
  'immediately',
  'do not tell',
];

const LURE_KEYWORDS = [
  'guaranteed return',
  'double your',
  'crypto',
  'task fee',
  'commission',
  'job offer',
  'whatsapp',
  'telegram',
  'gift card',
  'investment',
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

const containsAny = (text, keywords) => keywords.some((kw) => text.includes(kw));

/**
 * Evaluate APP social-engineering coercion risk & PSR 50:50 expected loss.
 *
 * @param {Object} tx - Transaction payload
 * @param {Object} context - Optional signals: biometricsRisk, urlResult, msgResult, mlRiskScore, hour
 * @returns {Object} Structured APP scam risk & cooling-off directive
 */
const evaluateAppScamRisk = (tx = {}, context = {}) => {
  const amount = Math.max(0, parseFloat(tx.amount) || 0);
  const biometricsRisk = context.biometricsRisk || { score: 0, flags: [], hasCoercionRisk: false };
  const msgText = String(tx.contextMessage || '').toLowerCase();
  const merchantText = String(tx.merchant_name || '').toLowerCase();
  const combinedText = `${msgText} ${merchantText}`.trim();

  let coercionScore = 0;
  const signals = [];

  if (tx.is_on_call) {
    coercionScore += 0.28;
    signals.push('Active phone call detected during transfer initiation');
  }

  if ((biometricsRisk.score || 0) > 0) {
    const bioContribution = Math.min(0.45, Number(biometricsRisk.score));
    coercionScore += bioContribution;
    signals.push(...(biometricsRisk.flags || ['Behavioral coercion telemetry flagged']));
  }

  if (tx.is_in_contacts === false && tx.is_new_merchant !== false) {
    coercionScore += 0.12;
    signals.push('Recipient is outside user trusted contacts');
  }

  if (tx.is_vpn) {
    coercionScore += 0.10;
    signals.push('Anonymized VPN/proxy network active during payment');
  }

  const hour = typeof context.hour === 'number' ? context.hour : new Date().getHours();
  if (hour >= 1 && hour <= 5) {
    coercionScore += 0.08;
    signals.push('High-risk overnight transfer window (01:00-05:00)');
  }

  const hasRatKeyword = containsAny(combinedText, RAT_KEYWORDS);
  const hasVishingKeyword = containsAny(combinedText, VISHING_KEYWORDS);
  const hasLureKeyword = containsAny(combinedText, LURE_KEYWORDS);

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
  if (hasRatKeyword || (biometricsRisk.flags || []).some((f) => f.toLowerCase().includes('remote access'))) {
    typology = 'REMOTE_ACCESS_COERCION';
  } else if (tx.is_on_call || hasVishingKeyword) {
    typology = coercionScore >= 0.28 ? 'BANK_IMPERSONATION_VISHING' : 'NONE';
  } else if (hasLureKeyword || (context.urlResult && context.urlResult.riskScore > 0.5)) {
    typology = 'INVESTMENT_OR_JOB_LURE';
  } else if (coercionScore >= 0.35) {
    typology = 'SOCIAL_ENGINEERING_PRESSURE';
  }

  const effectiveProbability = Math.max(coercionScore, Number(context.mlRiskScore || 0));
  const expectedLoss = Number((amount * effectiveProbability).toFixed(2));
  const psr5050LiabilityShare = Number((expectedLoss * 0.5).toFixed(2));

  const requiresCoolingOff =
    coercionScore >= 0.45 ||
    Boolean(biometricsRisk.hasCoercionRisk) ||
    (Boolean(tx.is_on_call) && amount >= 200);

  const holdSeconds = requiresCoolingOff ? (coercionScore >= 0.70 || amount >= 1000 ? 180 : 60) : 0;
  const unlockAt = requiresCoolingOff ? new Date(Date.now() + holdSeconds * 1000).toISOString() : null;

  return {
    coercionScore,
    typology,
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

  const holdRecord = {
    userId,
    transactionId,
    status: 'PENDING_COOLING_OFF',
    typology: assessment.typology,
    coercionScore: assessment.coercionScore,
    expectedLoss: assessment.expectedLoss,
    holdSeconds: assessment.coolingOff.holdSeconds,
    unlockAt: assessment.coolingOff.unlockAt,
    createdAt: new Date().toISOString(),
  };

  try {
    await cacheService.set(
      cacheService.CACHE_KEYS.COOLING_OFF(userId, transactionId),
      holdRecord,
      cacheService.CACHE_EXPIRY.COOLING_OFF
    );
  } catch (err) {
    logger.warn(`Failed to cache cooling-off hold for TX ${transactionId}: ${err.message}`);
  }

  return holdRecord;
};

/**
 * Resolve an active cooling-off challenge after timer expiration or user cancellation.
 */
const resolveCoolingOffHold = async (userId, transactionId, decision, answers = []) => {
  const normalizedDecision = String(decision || '').toUpperCase();
  if (!['CONFIRM', 'CANCEL'].includes(normalizedDecision)) {
    const err = new Error('Decision must be CONFIRM or CANCEL');
    err.statusCode = 400;
    throw err;
  }

  const key = cacheService.CACHE_KEYS.COOLING_OFF(userId, transactionId);
  const hold = await cacheService.get(key);

  if (!hold) {
    const err = new Error('No active cooling-off hold found for this transaction');
    err.statusCode = 404;
    throw err;
  }

  if (normalizedDecision === 'CONFIRM') {
    const remainingMs = new Date(hold.unlockAt).getTime() - Date.now();
    if (remainingMs > 0) {
      const remainingSeconds = Math.ceil(remainingMs / 1000);
      const err = new Error(`Cooling-off period active. Please wait ${remainingSeconds}s before confirming.`);
      err.statusCode = 409;
      err.remainingSeconds = remainingSeconds;
      throw err;
    }
  }

  const resolvedRecord = {
    ...hold,
    status: normalizedDecision === 'CANCEL' ? 'CANCELLED_BY_USER' : 'CONFIRMED_AFTER_COOLING_OFF',
    answers: Array.isArray(answers) ? answers : [],
    resolvedAt: new Date().toISOString(),
  };

  await cacheService.set(key, resolvedRecord, cacheService.CACHE_EXPIRY.COOLING_OFF);
  return resolvedRecord;
};

module.exports = {
  evaluateAppScamRisk,
  createCoolingOffHold,
  resolveCoolingOffHold,
};
