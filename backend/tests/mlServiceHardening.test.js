jest.mock('../utils/logger');

const mlService = require('../services/mlService');

describe('ML service fallback behavior', () => {
  test('scores unavailable-model transactions for review instead of approving them', () => {
    const result = mlService.fallbackScore({ transactionId: 'tx-1', amount: 25 });

    expect(result.fallback).toBe(true);
    expect(result.riskScore).toBeGreaterThanOrEqual(0.5);
    expect(result.recommendation).toBe('REVIEW');
    expect(result.confidence).toBe(0);
  });
});
