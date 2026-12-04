jest.mock('../controllers/aiController', () => {
  const respond = (req, res) => res.status(200).json({ role: req.user.role });
  return {
    chat: respond,
    verifyMerchant: respond,
    getMetrics: jest.fn(respond),
    validateTarget: respond,
    scanUrl: respond,
    scanMessage: respond,
    verifyTransaction: jest.fn(respond),
    blockTarget: jest.fn(respond),
    getTargetReports: jest.fn(respond),
    reviewTargetReport: jest.fn(respond),
    exportSAR: jest.fn(respond),
  };
});

jest.mock('../controllers/fraudController', () => {
  const respond = async (req, res) => res.status(200).json({ role: req.user.role });
  return {
    getAlerts: respond,
    getAllAlerts: respond,
    resolveAlert: respond,
    getTransactionAnalysis: respond,
    getUserRiskScore: respond,
    getMerchantTrust: respond,
    resolveCoolingOff: respond,
    getIntelligenceSummary: jest.fn(respond),
  };
});

jest.mock('../config/db', () => ({ query: jest.fn() }));
jest.mock('../middleware/rateLimiter', () => ({
  targetReportLimiter: (req, res, next) => next(),
}));
jest.mock('../utils/logger', () => ({ debug: jest.fn(), error: jest.fn() }));

const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const authService = require('../services/authService');
const aiController = require('../controllers/aiController');
const aiRoutes = require('../routes/aiRoutes');
const fraudRoutes = require('../routes/fraudRoutes');

const TEST_SECRET = 'role-authorization-test-secret';

const tokenFor = (role) => jwt.sign({ user: { id: 7, role } }, TEST_SECRET);

describe('analyst route authorization', () => {
  const originalSecret = process.env.JWT_SECRET;
  const app = express();
  const fraudApp = express();

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    app.use('/api/ai', aiRoutes);
    fraudApp.use('/api/fraud', fraudRoutes);
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('server-issued role claims are signed and default to customer', async () => {
    const token = await authService.generateToken(7, 'analyst');
    expect(jwt.verify(token, TEST_SECRET).user).toEqual({ id: 7, role: 'analyst' });

    const defaultToken = await authService.generateToken(7);
    expect(jwt.verify(defaultToken, TEST_SECRET).user).toEqual({ id: 7, role: 'customer' });
  });

  test('customer cannot access analyst/admin AI operations', async () => {
    const token = tokenFor('customer');
    const privilegedRequests = [
      () => request(app).get('/api/ai/metrics'),
      () => request(app).post('/api/ai/verify-transaction'),
      () => request(app).get('/api/ai/target-reports'),
      () => request(app).patch('/api/ai/target-reports/1'),
      () => request(app).get('/api/ai/export-sar/1'),
    ];
    for (const makeRequest of privilegedRequests) {
      await makeRequest().set('Authorization', `Bearer ${token}`).expect(403);
    }

    expect(aiController.getMetrics).not.toHaveBeenCalled();
    expect(aiController.getTargetReports).not.toHaveBeenCalled();
    expect(aiController.verifyTransaction).not.toHaveBeenCalled();
    expect(aiController.reviewTargetReport).not.toHaveBeenCalled();
    expect(aiController.exportSAR).not.toHaveBeenCalled();
  });

  test('analyst and admin can access the protected AI operations', async () => {
    const privilegedRequests = [
      () => request(app).get('/api/ai/metrics'),
      () => request(app).post('/api/ai/verify-transaction'),
      () => request(app).get('/api/ai/target-reports'),
      () => request(app).patch('/api/ai/target-reports/1'),
      () => request(app).get('/api/ai/export-sar/1'),
    ];
    for (const role of ['analyst', 'admin']) {
      for (const makeRequest of privilegedRequests) {
        const response = await makeRequest()
          .set('Authorization', `Bearer ${tokenFor(role)}`)
          .expect(200);
        expect(response.body.role).toBe(role);
      }
    }
  });

  test('customers can still submit target reports for analyst review', async () => {
    await request(app)
      .post('/api/ai/block-target')
      .set('Authorization', `Bearer ${tokenFor('customer')}`)
      .send({ targetType: 'merchant', targetIdentifier: 'reported.example' })
      .expect(200);

    expect(aiController.blockTarget).toHaveBeenCalledTimes(1);
  });

  test('customer cannot view the global fraud intelligence summary', async () => {
    await request(fraudApp)
      .get('/api/fraud/intelligence-summary')
      .set('Authorization', `Bearer ${tokenFor('customer')}`)
      .expect(403);
  });

  test('missing or unknown roles fail closed', async () => {
    for (const role of [undefined, 'superuser']) {
      const token = jwt.sign(
        { user: role ? { id: 7, role } : { id: 7 } },
        TEST_SECRET
      );
      await request(app)
        .get('/api/ai/metrics')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }
  });
});
