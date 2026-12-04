const { hashRequest, validateIdempotencyKey } = require('../utils/idempotency');

describe('transaction idempotency utilities', () => {
  test('canonical request hashing ignores object property order but preserves values', () => {
    expect(hashRequest({ amount: 25, details: { b: 2, a: 1 } }))
      .toBe(hashRequest({ details: { a: 1, b: 2 }, amount: 25 }));
    expect(hashRequest({ amount: 25 })).not.toBe(hashRequest({ amount: 26 }));
  });

  test('accepts bounded printable keys and rejects malformed values', () => {
    expect(validateIdempotencyKey('client:transaction_1-abc.2')).toBe(true);
    expect(validateIdempotencyKey('')).toBe(false);
    expect(validateIdempotencyKey('key with spaces')).toBe(false);
    expect(validateIdempotencyKey('x'.repeat(129))).toBe(false);
    expect(validateIdempotencyKey(undefined)).toBe(false);
  });
});
