/**
 * Security hardening tests for biometricsMiddleware and blockTarget DoS protection.
 */

const crypto = require('crypto');

jest.mock('../config/db');
jest.mock('../utils/logger');

const db = require('../config/db');
const biometricsMiddleware = require('../middleware/biometricsMiddleware');
const fraudService = require('../services/fraudService');

describe('biometricsMiddleware security hardening', () => {
  const originalSecret = process.env.TELEMETRY_HMAC_SECRET;

  afterEach(() => {
    process.env.TELEMETRY_HMAC_SECRET = originalSecret;
    jest.clearAllMocks();
  });

  test('flags missing telemetry on mobile channel', () => {
    const req = { body: { channel: 'mobile' }, headers: {} };
    const next = jest.fn();

    biometricsMiddleware(req, {}, next);

    expect(next).toHaveBeenCalled();
    expect(req.biometricsRisk.score).toBeGreaterThanOrEqual(0.10);
    expect(req.biometricsRisk.flags).toContain('Missing expected mobile behavioral telemetry');
  });

  test('flags invalid HMAC signature and accepts valid HMAC signature', () => {
    process.env.TELEMETRY_HMAC_SECRET = 'test-hmac-secret';
    const telemetry = { avgKeystrokeIntervalMs: 120 };

    const badReq = { body: { telemetry }, headers: { 'x-telemetry-signature': 'deadbeef' } };
    biometricsMiddleware(badReq, {}, jest.fn());
    expect(badReq.biometricsRisk.score).toBeGreaterThanOrEqual(0.25);

    const validSig = crypto
      .createHmac('sha256', 'test-hmac-secret')
      .update(JSON.stringify(telemetry))
      .digest('hex');
    const goodReq = { body: { telemetry }, headers: { 'x-telemetry-signature': validSig } };
    biometricsMiddleware(goodReq, {}, jest.fn());
    expect(goodReq.biometricsRisk.score).toBe(0);
  });
});

describe('blockTarget consensus protection', () => {
  test('passes isPrivileged=false for normal users and true for admins', async () => {
    db.query.mockResolvedValue({ rows: [] });

    await fraudService.blockTarget('merchant', 'Legit Store', 'User dispute', false);
    expect(db.query).toHaveBeenLastCalledWith(
      expect.stringContaining('MerchantRegistry'),
      ['Legit Store', 'User dispute', false]
    );

    await fraudService.blockTarget('merchant', 'Bad Store', 'Confirmed fraud', true);
    expect(db.query).toHaveBeenLastCalledWith(
      expect.stringContaining('MerchantRegistry'),
      ['Bad Store', 'Confirmed fraud', true]
    );
  });
});
