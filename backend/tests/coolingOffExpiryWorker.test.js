jest.mock('../repositories/holdRepository');
jest.mock('../utils/logger');

const holdRepository = require('../repositories/holdRepository');
const { startCoolingOffExpiryWorker } = require('../workers/coolingOffExpiryWorker');

describe('coolingOffExpiryWorker', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    holdRepository.expireDueHolds.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('sweeps immediately and continues on its interval', async () => {
    const worker = startCoolingOffExpiryWorker({ intervalMs: 1000 });

    await worker.runOnce();
    expect(holdRepository.expireDueHolds).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1000);
    expect(holdRepository.expireDueHolds).toHaveBeenCalledTimes(2);

    await worker.stop();
    await expect(worker.runOnce()).resolves.toEqual([]);
    expect(holdRepository.expireDueHolds).toHaveBeenCalledTimes(2);
  });
});
