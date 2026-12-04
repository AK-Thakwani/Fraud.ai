jest.mock('../config/db');
jest.mock('../utils/logger');

const db = require('../config/db');
const PostgresRateLimitStore = require('../middleware/postgresRateLimitStore');

describe('PostgreSQL shared rate-limit store', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('atomically increments namespaced buckets and returns database state', async () => {
    db.query.mockResolvedValue({
      rows: [{ hits: 3, reset_at: '2026-12-04T20:45:00.000Z' }],
    });
    const store = new PostgresRateLimitStore('login');
    store.init({ windowMs: 900000 });

    const result = await store.increment('ip:127.0.0.1');

    expect(db.query.mock.calls[0][0]).toMatch(/INSERT INTO ApiRateLimitBuckets[\s\S]*ON CONFLICT[\s\S]*RETURNING hits, reset_at/);
    expect(db.query.mock.calls[0][1]).toEqual(['login:ip:127.0.0.1', 900000]);
    expect(result.totalHits).toBe(3);
    expect(result.resetTime).toEqual(new Date('2026-12-04T20:45:00.000Z'));
  });

  test('decrements and resets the same namespaced key', async () => {
    db.query.mockResolvedValue({ rows: [] });
    const store = new PostgresRateLimitStore('reset');

    await store.decrement('user:7');
    await store.resetKey('user:7');

    expect(db.query.mock.calls[0][1]).toEqual(['reset:user:7']);
    expect(db.query.mock.calls[1][1]).toEqual(['reset:user:7']);
  });
});
