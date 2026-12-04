const {
  createCorsOptions,
  parseAllowedOrigins,
  parseTrustProxy,
} = require('../config/httpSecurity');

describe('HTTP security configuration', () => {
  test('requires explicit browser origins in production', () => {
    expect(() => parseAllowedOrigins({ NODE_ENV: 'production' }))
      .toThrow('CORS_ORIGINS or FRONTEND_URL must configure trusted browser origins');
    expect(parseAllowedOrigins({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.example, https://admin.example',
    })).toEqual(new Set(['https://app.example', 'https://admin.example']));
  });

  test('parses proxy hop counts and explicit proxy lists', () => {
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('10.0.0.1, 10.0.0.2')).toEqual(['10.0.0.1', '10.0.0.2']);
    expect(parseTrustProxy('')).toBe(false);
  });

  test('rejects unconfigured origins and permits requests without Origin', () => {
    const options = createCorsOptions({ CORS_ORIGINS: 'https://app.example' });
    const callback = jest.fn();

    options.origin('https://app.example', callback);
    expect(callback).toHaveBeenLastCalledWith(null, true);

    options.origin('https://attacker.example', callback);
    expect(callback.mock.calls[1][0]).toBeInstanceOf(Error);

    options.origin(undefined, callback);
    expect(callback).toHaveBeenLastCalledWith(null, true);
  });
});
