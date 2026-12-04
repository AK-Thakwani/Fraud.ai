jest.mock('../config/db');
jest.mock('../services/transactionService');
jest.mock('../services/fraudService');
jest.mock('../services/appScamService');
jest.mock('../services/cacheService');
jest.mock('../utils/validators');
jest.mock('../utils/logger');
jest.mock('../utils/iso20022Adapter', () => ({
  parseISO20022Pacs008: jest.fn(),
}));
jest.mock('../repositories/transactionIdempotencyRepository');

const transactionService = require('../services/transactionService');
const fraudService = require('../services/fraudService');
const appScamService = require('../services/appScamService');
const cacheService = require('../services/cacheService');
const validators = require('../utils/validators');
const idempotencyRepository = require('../repositories/transactionIdempotencyRepository');
const { parseISO20022Pacs008 } = require('../utils/iso20022Adapter');
const transactionController = require('../controllers/transactionController');

const makeRequest = (key = 'request-1', body = { amount: 25, currency: 'USD' }) => ({
  body,
  user: { id: 7 },
  biometricsRisk: { score: 0, flags: [] },
  get: (header) => (header === 'Idempotency-Key' ? key : undefined),
});

const makeResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

beforeEach(() => {
  jest.clearAllMocks();
  validators.validateTransaction.mockReturnValue({ isValid: true, errors: [] });
  idempotencyRepository.claim.mockResolvedValue({ state: 'ACQUIRED' });
  parseISO20022Pacs008.mockResolvedValue({
    amount: 25,
    currency: 'USD',
    merchant_name: 'Shop',
    category: 'Retail',
    payment_type: 'TRANSFER',
    isoStandard: 'ISO 20022',
  });
  transactionService.addTransaction.mockResolvedValue({
    id: 99,
    amount: 25,
    merchant_name: 'Shop',
    category: 'Retail',
    location: 'Local',
  });
  fraudService.scoreRisk.mockResolvedValue({
    riskScore: 0.1,
    recommendation: 'APPROVE',
  });
  appScamService.evaluateAppScamRisk.mockReturnValue({
    typology: 'NONE',
    coercionScore: 0,
    expectedLoss: 0,
    coolingOff: { required: false },
  });
  transactionService.setSettlementStatus.mockResolvedValue('SETTLED');
  cacheService.invalidateUserCache.mockResolvedValue(true);
});

describe('transaction submission idempotency', () => {
  test('replays a completed response without creating or scoring another transaction', async () => {
    const savedResponse = {
      success: true,
      message: 'Transaction added successfully',
      data: { id: 99 },
      timestamp: '2026-01-01T00:00:00.000Z',
    };
    idempotencyRepository.claim.mockResolvedValue({
      state: 'REPLAY',
      statusCode: 201,
      responseBody: savedResponse,
    });
    const res = makeResponse();

    await transactionController.addTransaction(makeRequest(), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(savedResponse);
    expect(transactionService.addTransaction).not.toHaveBeenCalled();
    expect(fraudService.scoreRisk).not.toHaveBeenCalled();
  });

  test('rejects reuse of a key with a different request body', async () => {
    idempotencyRepository.claim.mockResolvedValue({ state: 'MISMATCH' });
    const res = makeResponse();

    await transactionController.addTransaction(makeRequest(), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(transactionService.addTransaction).not.toHaveBeenCalled();
  });

  test('does not duplicate a request that is still processing', async () => {
    idempotencyRepository.claim.mockResolvedValue({ state: 'IN_PROGRESS' });
    const res = makeResponse();

    await transactionController.addTransaction(makeRequest(), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(transactionService.addTransaction).not.toHaveBeenCalled();
  });

  test('stores the completed response before returning a successful submission', async () => {
    const res = makeResponse();

    await transactionController.addTransaction(makeRequest(), res, jest.fn());

    expect(transactionService.addTransaction).toHaveBeenCalledTimes(1);
    expect(idempotencyRepository.finish).toHaveBeenCalledWith(
      7,
      'request-1',
      expect.any(String),
      'COMPLETED',
      201,
      expect.objectContaining({ success: true, data: expect.objectContaining({ id: 99 }) })
    );
    expect(res.status).toHaveBeenCalledWith(201);
  });

  test('rejects malformed idempotency keys before creating a transaction', async () => {
    const res = makeResponse();

    await transactionController.addTransaction(makeRequest('has spaces'), res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(idempotencyRepository.claim).not.toHaveBeenCalled();
    expect(transactionService.addTransaction).not.toHaveBeenCalled();
  });

  test('protects the ISO 20022 transaction submission route from replay duplicates', async () => {
    const savedResponse = { success: true, data: { id: 99 } };
    idempotencyRepository.claim.mockResolvedValue({
      state: 'REPLAY',
      statusCode: 201,
      responseBody: savedResponse,
    });
    const req = makeRequest('iso-key', { xmlString: '<Document />' });
    const res = makeResponse();

    await transactionController.processISO20022Transaction(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(savedResponse);
    expect(transactionService.addTransaction).not.toHaveBeenCalled();
  });
});
