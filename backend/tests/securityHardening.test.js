/**
 * Security hardening tests for biometricsMiddleware and blockTarget DoS protection.
 */

jest.mock('../config/db');
jest.mock('../utils/logger');

const db = require('../config/db');
const biometricsMiddleware = require('../middleware/biometricsMiddleware');
const errorHandler = require('../middleware/errorHandler');
const fraudService = require('../services/fraudService');

describe('biometricsMiddleware security hardening', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('missing mobile telemetry is advisory and does not increase risk', () => {
    const req = { body: { channel: 'mobile' }, headers: {} };
    const next = jest.fn();

    biometricsMiddleware(req, {}, next);

    expect(next).toHaveBeenCalled();
    expect(req.biometricsRisk.score).toBe(0);
    expect(req.biometricsRisk.trusted).toBe(false);
    expect(req.biometricsRisk.flags).toContain('Missing expected mobile behavioral telemetry');
  });

  test('forged remote-access signals remain advisory and cannot trigger coercion risk', () => {
    const req = {
      body: { telemetry: { isRemoteAccessActive: true, accountPasteEvent: true } },
      headers: { 'x-telemetry-signature': 'forged' }
    };
    biometricsMiddleware(req, {}, jest.fn());

    expect(req.biometricsRisk.score).toBe(0);
    expect(req.biometricsRisk.hasCoercionRisk).toBe(false);
    expect(req.biometricsRisk.flags.every((flag) => flag.includes('unverified'))).toBe(true);
  });
});

describe('blockTarget report review controls', () => {
  let client;

  beforeEach(() => {
    jest.clearAllMocks();
    client = { query: jest.fn(), release: jest.fn() };
    db.connect.mockResolvedValue(client);
    client.query.mockResolvedValue({ rowCount: 1, rows: [{ id: 1 }] });
  });

  test('ordinary users create a review report without applying a global block', async () => {
    await fraudService.blockTarget('merchant', 'Legit Store', 'User dispute', 17, false);

    expect(client.query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO FraudTargetReports'))).toEqual([
      expect.stringContaining('INSERT INTO FraudTargetReports'),
      ['merchant', 'legit store', 'User dispute', 17, 'PENDING_REVIEW', null],
    ]);
    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('MerchantRegistry'))).toBe(false);
    expect(client.query).toHaveBeenLastCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  test('only privileged reports immediately apply the global block', async () => {
    await fraudService.blockTarget('merchant', 'Bad Store', 'Confirmed fraud', 2, true);

    expect(client.query.mock.calls.some(([sql]) => String(sql).includes('UPDATE MerchantRegistry'))).toBe(true);
    expect(client.query).toHaveBeenLastCalledWith('COMMIT');
  });

  test('rejects invalid target types before writing', async () => {
    await expect(fraudService.blockTarget('unknown', 'X', 'reason', 1, false)).rejects.toThrow('Invalid target report');
    expect(db.connect).not.toHaveBeenCalled();
  });

  test('returns HTTP 429 for the shared target-report cap', () => {
    const req = {};
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();
    const error = new Error('Too many target reports. Please try again later.');
    error.code = 'TARGET_REPORT_RATE_LIMIT';

    errorHandler(error, req, res, next);

    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      message: error.message,
    }));
    expect(next).not.toHaveBeenCalled();
  });
});
