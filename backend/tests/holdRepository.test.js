jest.mock('../config/db');

const db = require('../config/db');
const holdRepository = require('../repositories/holdRepository');

const makeRow = (overrides = {}) => ({
  id: 21,
  user_id: 7,
  transaction_id: 99,
  status: 'PENDING_COOLING_OFF',
  typology: 'SOCIAL_ENGINEERING_PRESSURE',
  coercion_score: '0.6500',
  expected_loss: '130.00',
  hold_seconds: 60,
  unlock_at: new Date(Date.now() - 1000),
  expires_at: new Date(Date.now() + 10 * 60 * 1000),
  answers: [],
  created_at: new Date(Date.now() - 60 * 1000),
  resolved_at: null,
  ...overrides,
});

const mockClient = (responses, currentTime = new Date()) => {
  const pendingResponses = [...responses];
  const client = {
    query: jest.fn(async (sql) => {
      if (sql === 'SELECT clock_timestamp() AS current_time') {
        return { rows: [{ current_time: currentTime }] };
      }
      return pendingResponses.shift();
    }),
    release: jest.fn(),
  };
  db.connect.mockResolvedValue(client);
  return client;
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('holdRepository.insertHold', () => {
  test('returns the durable existing hold when a transaction is replayed', async () => {
    const hold = {
      userId: 7,
      transactionId: 99,
      typology: 'SOCIAL_ENGINEERING_PRESSURE',
      coercionScore: 0.65,
      expectedLoss: 130,
      holdSeconds: 60,
      unlockAt: new Date(Date.now() + 60 * 1000).toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    const existing = makeRow();
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [existing] });

    const persisted = await holdRepository.insertHold(hold);

    expect(db.query.mock.calls[0][0]).toMatch(/ON CONFLICT \(user_id, transaction_id\) DO NOTHING/);
    expect(persisted.id).toBe(existing.id);
    expect(persisted.status).toBe('PENDING_COOLING_OFF');
  });
});

describe('holdRepository.resolveHold', () => {
  test('row-locks and rejects CONFIRM before unlock without changing the pending hold', async () => {
    const row = makeRow({ unlock_at: new Date(Date.now() + 60 * 1000) });
    const client = mockClient([{ rows: [] }, { rows: [row] }, { rows: [] }]);

    await expect(holdRepository.resolveHold(7, 99, 'CONFIRM')).rejects.toMatchObject({
      statusCode: 409,
      remainingSeconds: expect.any(Number),
    });

    expect(client.query.mock.calls[1][0]).toMatch(/FOR UPDATE/);
    expect(client.query.mock.calls.some(([sql]) => /UPDATE CoolingOffHolds/.test(sql))).toBe(false);
    expect(client.query.mock.calls[3][0]).toBe('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
  });

  test('confirms after unlock and returns the persisted result', async () => {
    const row = makeRow({ status: 'CONFIRMED_AFTER_COOLING_OFF' });
    const client = mockClient([
      { rows: [] },
      { rows: [makeRow()] },
      { rows: [row] },
      { rows: [{ id: row.transaction_id }] },
      { rows: [] },
    ]);

    const resolved = await holdRepository.resolveHold(7, 99, 'CONFIRM', ['Independent']);

    expect(resolved.status).toBe('CONFIRMED_AFTER_COOLING_OFF');
    expect(client.query.mock.calls[3][0]).toMatch(/WHERE id = \$1 AND status = 'PENDING_COOLING_OFF'/);
    expect(client.query.mock.calls[4][0]).toMatch(/UPDATE Transactions/);
    expect(client.query.mock.calls[5][0]).toBe('COMMIT');
  });

  test('allows immediate cancellation before unlock and stores the answers', async () => {
    const pending = makeRow({ unlock_at: new Date(Date.now() + 60 * 1000) });
    const cancelled = makeRow({
      status: 'CANCELLED_BY_USER',
      answers: ['Caller pressured me'],
      resolved_at: new Date(),
    });
    const client = mockClient([
      { rows: [] },
      { rows: [pending] },
      { rows: [cancelled] },
      { rows: [{ id: cancelled.transaction_id }] },
      { rows: [] },
      { rows: [] },
    ]);

    const resolved = await holdRepository.resolveHold(7, 99, 'CANCEL', ['Caller pressured me']);

    expect(resolved.status).toBe('CANCELLED_BY_USER');
    expect(resolved.answers).toEqual(['Caller pressured me']);
  });

  test('cancels an unanswered hold and rejects confirmation after expiry', async () => {
    const cancelledUnanswered = makeRow({
      status: 'CANCELLED_UNANSWERED',
      expires_at: new Date(Date.now() - 1000),
      resolved_at: new Date(),
    });
    const client = mockClient([
      { rows: [] },
      { rows: [makeRow({ expires_at: new Date(Date.now() - 1000) })] },
      { rows: [cancelledUnanswered] },
      { rows: [{ id: cancelledUnanswered.transaction_id }] },
      { rows: [{ transaction_id: cancelledUnanswered.transaction_id }] },
      { rows: [] },
    ]);

    await expect(holdRepository.resolveHold(7, 99, 'CONFIRM')).rejects.toMatchObject({
      statusCode: 410,
      resolvedHold: expect.objectContaining({ status: 'CANCELLED_UNANSWERED' }),
    });

    expect(client.query.mock.calls[3][0]).toMatch(/SET status = 'CANCELLED_UNANSWERED'/);
    expect(client.query.mock.calls[4][0]).toMatch(/UPDATE Transactions/);
    expect(client.query.mock.calls[5][0]).toMatch(/UPDATE FraudAnalysis/);
    expect(client.query.mock.calls[6][0]).toBe('COMMIT');
  });

  test('uses the database clock after locking before deciding expiry', async () => {
    const expiresAt = new Date(Date.now() + 60 * 1000);
    const databaseNow = new Date(expiresAt.getTime() + 1000);
    const cancelledUnanswered = makeRow({
      status: 'CANCELLED_UNANSWERED',
      expires_at: expiresAt,
      resolved_at: databaseNow,
    });
    const client = mockClient([
      { rows: [] },
      { rows: [makeRow({ expires_at: expiresAt })] },
      { rows: [cancelledUnanswered] },
      { rows: [{ id: cancelledUnanswered.transaction_id }] },
      { rows: [] },
      { rows: [] },
    ], databaseNow);

    await expect(holdRepository.resolveHold(7, 99, 'CONFIRM')).rejects.toMatchObject({
      statusCode: 410,
      resolvedHold: expect.objectContaining({ status: 'CANCELLED_UNANSWERED' }),
    });

    expect(client.query.mock.calls[2][0]).toBe('SELECT clock_timestamp() AS current_time');
    expect(client.query.mock.calls[3][1][2]).toEqual(databaseNow);
  });

  test('returns the unanswered-cancel state for CANCEL after expiry', async () => {
    const expired = makeRow({ status: 'EXPIRED', expires_at: new Date(Date.now() - 1000) });
    const cancelled = makeRow({ status: 'CANCELLED_UNANSWERED', answers: ['Cancel'], resolved_at: new Date() });
    const client = mockClient([
      { rows: [] },
      { rows: [expired] },
      { rows: [cancelled] },
      { rows: [{ id: cancelled.transaction_id }] },
      { rows: [{ transaction_id: cancelled.transaction_id }] },
      { rows: [] },
    ]);

    const resolved = await holdRepository.resolveHold(7, 99, 'CANCEL', ['Cancel']);

    expect(resolved.status).toBe('CANCELLED_UNANSWERED');
    expect(client.query.mock.calls[3][0]).toMatch(/WHERE id = \$1 AND status = 'EXPIRED'/);
  });

  test('returns an existing same-decision result but rejects an opposing replay', async () => {
    const cancelled = makeRow({ status: 'CANCELLED_BY_USER', resolved_at: new Date() });
    const replayClient = mockClient([{ rows: [] }, { rows: [cancelled] }, { rows: [] }]);

    await expect(holdRepository.resolveHold(7, 99, 'CANCEL')).resolves.toMatchObject({
      status: 'CANCELLED_BY_USER',
    });
    expect(replayClient.query.mock.calls.some(([sql]) => /UPDATE CoolingOffHolds/.test(sql))).toBe(false);

    const opposingClient = mockClient([{ rows: [] }, { rows: [cancelled] }, { rows: [] }]);
    await expect(holdRepository.resolveHold(7, 99, 'CONFIRM')).rejects.toMatchObject({
      statusCode: 409,
      resolvedHold: expect.objectContaining({ status: 'CANCELLED_BY_USER' }),
    });
    expect(opposingClient.query.mock.calls[3][0]).toBe('COMMIT');
  });

  test('cannot confirm a hold already cancelled by the expiry sweep', async () => {
    const cancelled = makeRow({ status: 'CANCELLED_UNANSWERED', resolved_at: new Date() });
    const client = mockClient([{ rows: [] }, { rows: [cancelled] }, { rows: [] }]);

    await expect(holdRepository.resolveHold(7, 99, 'CONFIRM')).rejects.toMatchObject({
      statusCode: 410,
      resolvedHold: expect.objectContaining({ status: 'CANCELLED_UNANSWERED' }),
    });

    expect(client.query.mock.calls.some(([sql]) => /UPDATE Transactions/.test(sql))).toBe(false);
    expect(client.query.mock.calls[3][0]).toBe('COMMIT');
  });

  test('serializes simultaneous opposing decisions so only one can win', async () => {
    let row = makeRow();
    let transactionStatus = 'HELD_COOLING_OFF';
    let lockTail = Promise.resolve();

    db.connect.mockImplementation(async () => {
      let releaseLock;
      const client = {
        query: jest.fn(async (sql, params) => {
          if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
            if (sql !== 'BEGIN' && releaseLock) releaseLock();
            return { rows: [] };
          }
          if (sql === 'SELECT clock_timestamp() AS current_time') {
            return { rows: [{ current_time: new Date() }] };
          }
          if (/SELECT \* FROM CoolingOffHolds/.test(sql)) {
            const previousLock = lockTail;
            lockTail = new Promise((resolve) => {
              releaseLock = resolve;
            });
            await previousLock;
            return { rows: [{ ...row }] };
          }
          if (/UPDATE CoolingOffHolds/.test(sql)) {
            if (row.status !== 'PENDING_COOLING_OFF') return { rows: [] };
            row = {
              ...row,
              status: params[1],
              answers: JSON.parse(params[2]),
              resolved_at: params[3],
            };
            return { rows: [{ ...row }] };
          }
          if (/UPDATE Transactions/.test(sql)) {
            if (['CANCELLED_BY_USER', 'CANCELLED_UNANSWERED'].includes(transactionStatus)) {
              return { rows: [] };
            }
            transactionStatus = params[1];
            return { rows: [{ id: row.transaction_id }] };
          }
          if (/UPDATE FraudAnalysis/.test(sql)) return { rows: [] };
          throw new Error(`Unexpected SQL in test: ${sql}`);
        }),
        release: jest.fn(() => {
          if (releaseLock) releaseLock();
        }),
      };
      return client;
    });

    const outcomes = await Promise.allSettled([
      holdRepository.resolveHold(7, 99, 'CANCEL'),
      holdRepository.resolveHold(7, 99, 'CONFIRM'),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
    const rejection = outcomes.find((outcome) => outcome.status === 'rejected');
    expect(rejection.reason.statusCode).toBe(409);
    expect(['CANCELLED_BY_USER', 'CONFIRMED_AFTER_COOLING_OFF']).toContain(row.status);
  });
});

describe('holdRepository.expireDueHolds', () => {
  test('uses skip-locked batching and atomically cancels the hold and transaction', async () => {
    const cancelled = makeRow({ status: 'CANCELLED_UNANSWERED', resolved_at: new Date() });
    db.query.mockResolvedValue({ rows: [cancelled] });

    const result = await holdRepository.expireDueHolds();

    expect(result[0].status).toBe('CANCELLED_UNANSWERED');
    expect(db.query.mock.calls[0][0]).toMatch(/clock_timestamp\(\)/);
    expect(db.query.mock.calls[0][0]).toMatch(/FOR UPDATE SKIP LOCKED/);
    expect(db.query.mock.calls[0][0]).toMatch(/SET settlement_status = 'CANCELLED_UNANSWERED'/);
    expect(db.query.mock.calls[0][0]).toMatch(/APP_SCAM_UNANSWERED_COOLING_OFF/);
  });
});
