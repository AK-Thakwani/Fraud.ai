const holdRepository = require('../repositories/holdRepository');
const logger = require('../utils/logger');

const EXPIRY_SWEEP_INTERVAL_MS = 15000;

const startCoolingOffExpiryWorker = ({
  intervalMs = EXPIRY_SWEEP_INTERVAL_MS,
  runImmediately = true,
} = {}) => {
  if (!Number.isInteger(intervalMs) || intervalMs <= 0) {
    throw new RangeError('Cooling-off expiry interval must be a positive integer');
  }

  let stopped = false;
  let inFlight = null;

  const runOnce = () => {
    if (stopped) return Promise.resolve([]);
    if (inFlight) return inFlight;

    inFlight = holdRepository.expireDueHolds()
      .then((cancelledHolds) => {
        if (cancelledHolds.length) {
          logger.info('Unanswered cooling-off holds cancelled', { count: cancelledHolds.length });
        }
        return cancelledHolds;
      })
      .catch((error) => {
        logger.error('Cooling-off expiry sweep failed', { message: error.message });
        return [];
      })
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  };

  const timer = setInterval(() => {
    void runOnce();
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  if (runImmediately) void runOnce();

  return {
    runOnce,
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      if (inFlight) await inFlight;
    },
  };
};

module.exports = {
  startCoolingOffExpiryWorker,
  EXPIRY_SWEEP_INTERVAL_MS,
};
