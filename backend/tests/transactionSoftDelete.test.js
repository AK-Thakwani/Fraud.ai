jest.mock('../config/db');
jest.mock('../utils/logger');

const db = require('../config/db');
const transactionService = require('../services/transactionService');

describe('transaction evidence soft deletion', () => {
  let client;

  beforeEach(() => {
    jest.clearAllMocks();
    client = {
      query: jest.fn()
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: [{ id: 42, deleted_at: '2026-12-04T00:00:00Z' }] })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({}),
      release: jest.fn(),
    };
    db.connect.mockResolvedValue(client);
  });

  test('soft-deletes the transaction and appends an audit event in one transaction', async () => {
    const deleted = await transactionService.deleteTransaction(42, 7);

    expect(deleted.id).toBe(42);
    expect(client.query.mock.calls[0][0]).toBe('BEGIN');
    expect(client.query.mock.calls[1][0]).toMatch(/UPDATE Transactions[\s\S]*SET deleted_at = CURRENT_TIMESTAMP, deleted_by = \$2/);
    expect(client.query.mock.calls[1][0]).not.toMatch(/DELETE FROM Transactions/i);
    expect(client.query.mock.calls[2][0]).toMatch(/INSERT INTO TransactionAuditEvents/);
    expect(client.query.mock.calls[3][0]).toBe('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });
});
