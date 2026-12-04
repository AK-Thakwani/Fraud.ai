/**
 * Behavioral Biometrics & Remote Access Tool (RAT) Telemetry Middleware
 * Evaluates passive telemetry (keystroke dynamics, copy-paste flags, remote desktop software indicators)
 */

const logger = require('../utils/logger');

const biometricsMiddleware = (req, res, next) => {
  try {
    const body = req.body || {};
    const telemetry = body.telemetry && typeof body.telemetry === 'object' && !Array.isArray(body.telemetry)
      ? body.telemetry
      : {};
    const flags = [];

    const isMobileChannel =
      body.channel === 'mobile' ||
      String(req.headers['x-client-platform'] || '').toLowerCase() === 'mobile';
    if (isMobileChannel && Object.keys(telemetry).length === 0) {
      flags.push('Missing expected mobile behavioral telemetry');
    }

    if (telemetry.isRemoteAccessActive === true || telemetry.hasRemoteDesktopDriver === true) {
      flags.push('Client reported remote-access activity (unverified)');
      logger.warn('Client reported unverified remote-access telemetry');
    }

    if (telemetry.accountPasteEvent === true || telemetry.amountPasteEvent === true) {
      flags.push('Client reported an unverified paste event');
    }

    if (
      Number.isFinite(telemetry.avgKeystrokeIntervalMs) &&
      telemetry.avgKeystrokeIntervalMs >= 0 &&
      telemetry.avgKeystrokeIntervalMs < 15
    ) {
      flags.push('Client reported unusually fast typing (unverified)');
    }

    if (Number.isFinite(telemetry.gyroscopeVariance) && telemetry.gyroscopeVariance === 0) {
      flags.push('Client reported no device movement (unverified)');
    }

    req.biometricsRisk = {
      score: 0,
      flags,
      hasCoercionRisk: false,
      trusted: false
    };

    next();
  } catch (err) {
    logger.error('Biometrics middleware error:', err.message);
    req.biometricsRisk = { score: 0.0, flags: [], hasCoercionRisk: false, trusted: false };
    next();
  }
};

module.exports = biometricsMiddleware;
