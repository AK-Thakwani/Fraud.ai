/**
 * Circuit Breaker
 * Prevents cascading failures by temporarily blocking requests
 * to a service that is down or slow
 * 
 * States: CLOSED (normal) → OPEN (failing) → HALF_OPEN (testing) → CLOSED
 */

const logger = require('../utils/logger');

class CircuitBreaker {
  constructor(name, options = {}) {
    this.name = name;
    this.failureThreshold = options.failureThreshold || 5; // Failed requests before opening
    this.successThreshold = options.successThreshold || 2; // Successful requests before closing from half-open
    this.timeout = options.timeout || 60000; // Time in ms before trying again
    this.resetTimeout = options.resetTimeout || 30000; // Time in ms before closing completely

    this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.nextAttemptTime = null;

    logger.info(`Circuit breaker "${name}" initialized`, {
      failureThreshold: this.failureThreshold,
      successThreshold: this.successThreshold,
      timeout: this.timeout
    });
  }

  /**
   * Execute function with circuit breaker protection
   */
  async execute(fn) {
    if (this.state === 'OPEN') {
      // Check if timeout has passed
      if (Date.now() >= this.nextAttemptTime) {
        this.state = 'HALF_OPEN';
        this.successCount = 0;
        logger.warn(`Circuit breaker "${this.name}" entering HALF_OPEN state`);
      } else {
        const err = new Error(`Circuit breaker "${this.name}" is OPEN`);
        err.code = 'CIRCUIT_BREAKER_OPEN';
        throw err;
      }
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }

  /**
   * Record successful execution
   */
  recordSuccess() {
    this.failureCount = 0;

    if (this.state === 'HALF_OPEN') {
      this.successCount++;
      if (this.successCount >= this.successThreshold) {
        this.state = 'CLOSED';
        this.successCount = 0;
        logger.info(`Circuit breaker "${this.name}" is now CLOSED`);
      }
    }

    logger.debug(`Circuit breaker "${this.name}" success`, {
      state: this.state,
      successCount: this.successCount
    });
  }

  /**
   * Record failure
   */
  recordFailure() {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === 'CLOSED' && this.failureCount >= this.failureThreshold) {
      this.state = 'OPEN';
      this.nextAttemptTime = Date.now() + this.timeout;
      logger.error(`Circuit breaker "${this.name}" is now OPEN`, {
        failureCount: this.failureCount,
        nextAttempt: new Date(this.nextAttemptTime).toISOString()
      });
    }

    if (this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.nextAttemptTime = Date.now() + this.timeout;
      logger.warn(`Circuit breaker "${this.name}" back to OPEN state`);
    }

    logger.debug(`Circuit breaker "${this.name}" failure`, {
      state: this.state,
      failureCount: this.failureCount
    });
  }

  /**
   * Get circuit breaker status
   */
  getStatus() {
    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastFailureTime: this.lastFailureTime,
      nextAttemptTime: this.nextAttemptTime
    };
  }

  /**
   * Reset circuit breaker manually
   */
  reset() {
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    logger.info(`Circuit breaker "${this.name}" manually reset`);
  }
}

// Create circuit breakers for critical services
const breakers = {
  database: new CircuitBreaker('database', {
    failureThreshold: 5,
    successThreshold: 2,
    timeout: 30000
  }),
  googleOAuth: new CircuitBreaker('googleOAuth', {
    failureThreshold: 3,
    successThreshold: 2,
    timeout: 20000
  }),
  emailService: new CircuitBreaker('emailService', {
    failureThreshold: 5,
    successThreshold: 2,
    timeout: 60000
  }),
  fraudDetection: new CircuitBreaker('fraudDetection', {
    failureThreshold: 10,
    successThreshold: 3,
    timeout: 45000
  })
};

/**
 * Get all circuit breaker statuses
 */
const getAllStatuses = () => {
  const statuses = {};
  for (const [name, breaker] of Object.entries(breakers)) {
    statuses[name] = breaker.getStatus();
  }
  return statuses;
};

module.exports = {
  CircuitBreaker,
  breakers,
  getAllStatuses
};
