const mockRedis = {
  on: jest.fn(),
  get: jest.fn(),
  setex: jest.fn(),
  del: jest.fn().mockResolvedValue(1),
  scanStream: jest.fn(),
};

jest.mock('ioredis', () => jest.fn().mockImplementation(() => mockRedis));
jest.mock('../utils/logger', () => ({
  debug: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
}));

const cacheService = require('../services/cacheService');

describe('cache namespace safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('flushes only the configured application namespace and never invokes FLUSHALL', async () => {
    mockRedis.scanStream.mockReturnValueOnce([['fraudai:user:profile:1', 'fraudai:cache:key']]);

    await expect(cacheService.flushAll()).resolves.toBe(true);

    expect(mockRedis.scanStream).toHaveBeenCalledWith({ match: 'fraudai:*', count: 100 });
    expect(mockRedis.del).toHaveBeenCalledWith('fraudai:user:profile:1', 'fraudai:cache:key');
    expect(mockRedis.flushall).toBeUndefined();
  });

  test('deletes only an exact prefix key and its delimiter-bounded children', async () => {
    mockRedis.scanStream
      .mockReturnValueOnce([[
        'fraudai:user:profile:1',
        'fraudai:user:profile:1:transactions',
        'fraudai:user:profile:10',
      ]]);

    await expect(cacheService.delPrefix('user:profile:1')).resolves.toBe(true);

    expect(mockRedis.scanStream).toHaveBeenCalledWith({ match: 'fraudai:*', count: 100 });
    expect(mockRedis.del).toHaveBeenCalledTimes(1);
    expect(mockRedis.del).toHaveBeenCalledWith(
      'fraudai:user:profile:1',
      'fraudai:user:profile:1:transactions'
    );
  });
});
