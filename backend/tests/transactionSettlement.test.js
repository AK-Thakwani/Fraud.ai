jest.mock('../config/db');
jest.mock('../utils/logger');

const db = require('../config/db');
const transactionService = require('../services/transactionService');

describe('transactionService.setSettlementStatus', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('does not overwrite a transaction cancelled by the expiry sweep', async () => {
    db.query.mockResolvedValue({ rows: [{ settlement_status: 'CANCELLED_UNANSWERED' }] });

    const status = await transactionService.setSettlementStatus(99, 7, 'SETTLED');

    expect(status).toBe('CANCELLED_UNANSWERED');
    expect(db.query.mock.calls[0][0]).toMatch(/CANCELLED_UNANSWERED/);
    expect(db.query.mock.calls[0][0]).toMatch(/CoolingOffHolds/);
  });

  test('keeps a transaction held while its cooling-off decision is pending', async () => {
    db.query.mockResolvedValue({ rows: [{ settlement_status: 'HELD_COOLING_OFF' }] });

    const status = await transactionService.setSettlementStatus(99, 7, 'SETTLED');

    expect(status).toBe('HELD_COOLING_OFF');
    expect(db.query.mock.calls[0][0]).toMatch(/h\.status = 'PENDING_COOLING_OFF'/);
  });
});
