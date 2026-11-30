/**
 * Behavioral Biometrics & Remote Access Tool (RAT) Telemetry Middleware
 * Evaluates passive telemetry (keystroke dynamics, copy-paste flags, remote desktop software indicators)
 */

const crypto = require('crypto');
const logger = require('../utils/logger');

const biometricsMiddleware = (req, res, next) => {
  try {
    const telemetry = req.body.telemetry || {};

    let biometricsRiskScore = 0.0;
    const flags = [];

    // 0. Guard against bots stripping telemetry on mobile channels or forging signed telemetry
    const isMobileChannel =
      req.body.channel === 'mobile' ||
      String(req.headers['x-client-platform'] || '').toLowerCase() === 'mobile';
    if (isMobileChannel && Object.keys(telemetry).length === 0) {
      biometricsRiskScore += 0.10;
      flags.push('Missing expected mobile behavioral telemetry');
    }

    if (process.env.TELEMETRY_HMAC_SECRET && Object.keys(telemetry).length > 0) {
      const sig = String(req.headers['x-telemetry-signature'] || '');
      const expected = crypto
        .createHmac('sha256', process.env.TELEMETRY_HMAC_SECRET)
        .update(JSON.stringify(telemetry))
        .digest('hex');
      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        biometricsRiskScore += 0.25;
        flags.push('Invalid or missing behavioral telemetry HMAC signature');
      }
    }

    // 1. Remote Access Software Detection (AnyDesk, TeamViewer, QuickAssist)
    if (telemetry.isRemoteAccessActive || telemetry.hasRemoteDesktopDriver) {
      biometricsRiskScore += 0.45;
      flags.push('Active Remote Access Tool (RAT/TeamViewer/AnyDesk) detected on client device');
      logger.warn('⚠️ Biometrics Warning: Remote Access Software active during transaction!');
    }

    // 2. Coercion / Copy-Paste Paste Detection
    if (telemetry.accountPasteEvent || telemetry.amountPasteEvent) {
      biometricsRiskScore += 0.20;
      flags.push('Direct paste event detected in recipient account/amount input fields (Possible phone scam instruction)');
    }

    // 3. Robotic Keystroke Dynamics (Too fast or uniform interval)
    if (telemetry.avgKeystrokeIntervalMs && telemetry.avgKeystrokeIntervalMs < 15) {
      biometricsRiskScore += 0.35;
      flags.push('Unnatural robotic keystroke velocity detected (<15ms per key)');
    }

    // 4. Device Gyroscope Motion Stability (Phone held still vs static on desk)
    if (telemetry.gyroscopeVariance !== undefined && telemetry.gyroscopeVariance === 0) {
      biometricsRiskScore += 0.15;
      flags.push('Static device orientation detected (Headless browser / Script automated bot)');
    }

    // Attach biometrics risk assessment to request object
    req.biometricsRisk = {
      score: Math.min(biometricsRiskScore, 0.99),
      flags,
      hasCoercionRisk: biometricsRiskScore > 0.30
    };

    next();
  } catch (err) {
    logger.error('Biometrics middleware error:', err.message);
    req.biometricsRisk = { score: 0.0, flags: [] };
    next();
  }
};

module.exports = biometricsMiddleware;
