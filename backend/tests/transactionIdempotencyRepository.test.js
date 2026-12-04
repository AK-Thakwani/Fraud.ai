jest.mock('../config/db');

const db = require('../config/db');
const repository = require('../repositories/transactionIdempotencyRepository');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('transactionIdempotencyRepository', () => {
  test('atomically claims a new key', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ status: 'PROCESSING' }] });

    await expect(repository.claim(5, 'key-1', 'a'.repeat(64)))
      .resolves.toEqual({ state: 'ACQUIRED' });
    expect(db.query.mock.calls[0][0]).toMatch(/FOR UPDATE SKIP LOCKED/);
    expect(db.query.mock.calls[1][0]).toMatch(/ON CONFLICT \(user_id, idempotency_key\) DO UPDATE/);
  });

  test('returns a completed response for a matching replay', async () => {
    const responseBody = { success: true };
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{
          request_hash: 'a'.repeat(64),
          status: 'COMPLETED',
          response_status: 201,
          response_body: responseBody,
        }],
      });

    await expect(repository.claim(5, 'key-1', 'a'.repeat(64)))
      .resolves.toEqual({
        state: 'REPLAY',
        statusCode: 201,
        responseBody,
      });
  });

  test('distinguishes conflicting body and in-progress requests', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ request_hash: 'b'.repeat(64), status: 'PROCESSING' }],
      });
    await expect(repository.claim(5, 'key-1', 'a'.repeat(64)))
      .resolves.toEqual({ state: 'MISMATCH' });

    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ request_hash: 'a'.repeat(64), status: 'PROCESSING' }],
      });
    await expect(repository.claim(5, 'key-1', 'a'.repeat(64)))
      .resolves.toEqual({ state: 'IN_PROGRESS' });
  });

  test('finalizes a request only while its durable record is processing', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ idempotency_key: 'key-1' }] });
    await repository.finish(5, 'key-1', 'a'.repeat(64), 'COMPLETED', 201, { success: true });

    expect(db.query.mock.calls[0][0]).toMatch(/status = 'PROCESSING'/);
    expect(db.query.mock.calls[0][1][5]).toBe(JSON.stringify({ success: true }));
    expect(db.query.mock.calls[0][0]).toMatch(/INTERVAL '24 hours'/);
  });
});
