/**
 * Task Queue Worker
 * 
 * Handles asynchronous background jobs using BullMQ
 * - Email notifications
 * - Fraud alerts
 * - Pattern analysis
 * - Risk scoring
 * 
 * Start with: node workers/queueWorker.js
 */

const Queue = require('bullmq');
const Redis = require('ioredis');
const logger = require('../utils/logger');

// Redis connection for BullMQ
const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD,
  retryStrategy: (times) => {
    if (times > 3) {
      // In dev, if Redis is down, we don't want to spam errors
      // Note: BullMQ jobs will not work without Redis
      return null; 
    }
    return Math.min(times * 100, 2000);
  },
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  enableOfflineQueue: false
});

redis.on('error', (err) => {
  // Only log the first few errors to avoid spamming
  if (redis.status !== 'end') {
    logger.error('Redis Queue error', { message: err.message });
  }
});

// ==================================================
// DEFINE QUEUES
// ==================================================

const emailQueue = new Queue('email', { connection: redis });
const fraudAlertQueue = new Queue('fraudAlert', { connection: redis });
const patternAnalysisQueue = new Queue('patternAnalysis', { connection: redis });
const riskScoringQueue = new Queue('riskScoring', { connection: redis });

// ==================================================
// PROCESS EMAIL JOBS
// ==================================================
emailQueue.process(10, async (job) => {
  const { to, subject, body, type } = job.data;
  
  try {
    logger.info(`📧 Processing email job ${job.id}: ${subject}`);

    // TODO: Integrate with email service (nodemailer, SendGrid, etc.)
    // For now, just log
    const emailService = require('../services/emailService');
    
    if (emailService && emailService.sendEmail) {
      await emailService.sendEmail({ to, subject, body, type });
    } else {
      logger.debug(`Email would be sent to ${to}: ${subject}`);
    }

    logger.info(`✅ Email job ${job.id} completed`);
    return { success: true, messageId: job.id };
  } catch (err) {
    logger.error(`❌ Email job ${job.id} failed`, err);
    throw err;
  }
});

// ==================================================
// PROCESS FRAUD ALERT JOBS
// ==================================================
fraudAlertQueue.process(5, async (job) => {
  const { userId, transactionId, riskLevel, details } = job.data;
  
  try {
    logger.info(`🚨 Processing fraud alert job ${job.id}: User ${userId}, Risk ${riskLevel}`);

    // TODO: Call fraud service to send alerts
    const fraudService = require('../services/fraudService');
    
    if (fraudService && fraudService.sendAlert) {
      await fraudService.sendAlert({
        userId,
        transactionId,
        riskLevel,
        details
      });
    } else {
      logger.debug(`Fraud alert for user ${userId}: ${JSON.stringify(details)}`);
    }

    logger.info(`✅ Fraud alert job ${job.id} completed`);
    return { success: true, alertId: job.id };
  } catch (err) {
    logger.error(`❌ Fraud alert job ${job.id} failed`, err);
    throw err;
  }
});

// ==================================================
// PROCESS PATTERN ANALYSIS JOBS
// ==================================================
patternAnalysisQueue.process(3, async (job) => {
  const { userId } = job.data;
  
  try {
    logger.info(`📊 Processing pattern analysis job ${job.id}: User ${userId}`);

    // TODO: Call pattern service for analysis
    const patternService = require('../services/patternService');
    
    if (patternService && patternService.analyzePatterns) {
      await patternService.analyzePatterns(userId);
    } else {
      logger.debug(`Pattern analysis for user ${userId}`);
    }

    logger.info(`✅ Pattern analysis job ${job.id} completed`);
    return { success: true };
  } catch (err) {
    logger.error(`❌ Pattern analysis job ${job.id} failed`, err);
    throw err;
  }
});

// ==================================================
// PROCESS RISK SCORING JOBS
// ==================================================
riskScoringQueue.process(5, async (job) => {
  const { userId, transactionId } = job.data;
  
  try {
    logger.info(`⚖️  Processing risk scoring job ${job.id}: Transaction ${transactionId}`);

    // TODO: Call fraud service for risk scoring
    const fraudService = require('../services/fraudService');
    
    if (fraudService && fraudService.scoreRisk) {
      const score = await fraudService.scoreRisk({
        userId,
        transactionId
      });
      return { success: true, riskScore: score };
    }

    logger.debug(`Risk scoring for transaction ${transactionId}`);
    return { success: true };
  } catch (err) {
    logger.error(`❌ Risk scoring job ${job.id} failed`, err);
    throw err;
  }
});

// ==================================================
// EVENT LISTENERS
// ==================================================

// Listen for completed jobs
emailQueue.on('completed', (job) => {
  logger.debug(`📧 Email job ${job.id} completed successfully`);
});

fraudAlertQueue.on('completed', (job) => {
  logger.debug(`🚨 Fraud alert job ${job.id} completed successfully`);
});

// Listen for failed jobs
emailQueue.on('failed', (job, err) => {
  logger.error(`📧 Email job ${job.id} failed:`, err.message);
});

fraudAlertQueue.on('failed', (job, err) => {
  logger.error(`🚨 Fraud alert job ${job.id} failed:`, err.message);
});

patternAnalysisQueue.on('failed', (job, err) => {
  logger.error(`📊 Pattern analysis job ${job.id} failed:`, err.message);
});

riskScoringQueue.on('failed', (job, err) => {
  logger.error(`⚖️  Risk scoring job ${job.id} failed:`, err.message);
});

// ==================================================
// GRACEFUL SHUTDOWN
// ==================================================

async function gracefulShutdown() {
  logger.warn('QueueWorker shutting down gracefully...');
  
  try {
    // Close all queues
    await emailQueue.close();
    await fraudAlertQueue.close();
    await patternAnalysisQueue.close();
    await riskScoringQueue.close();
    
    // Close Redis connection
    await redis.quit();
    
    logger.info('QueueWorker shut down successfully');
    process.exit(0);
  } catch (err) {
    logger.error('Error during queue worker shutdown', err);
    process.exit(1);
  }
}

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

// ==================================================
// EXPORT FOR QUEUING JOBS
// ==================================================

module.exports = {
  emailQueue,
  fraudAlertQueue,
  patternAnalysisQueue,
  riskScoringQueue,
  
  /**
   * Queue an email job
   * @param {Object} data - { to, subject, body, type }
   * @param {Object} options - Job options (delay, attempts, etc.)
   */
  queueEmail: async (data, options = {}) => {
    const job = await emailQueue.add('send', data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: false,
      ...options
    });
    return job;
  },

  /**
   * Queue a fraud alert job
   * @param {Object} data - { userId, transactionId, riskLevel, details }
   * @param {Object} options - Job options
   */
  queueFraudAlert: async (data, options = {}) => {
    const job = await fraudAlertQueue.add('alert', data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      priority: 10, // High priority
      removeOnComplete: true,
      removeOnFail: false,
      ...options
    });
    return job;
  },

  /**
   * Queue a pattern analysis job
   * @param {Object} data - { userId }
   * @param {Object} options - Job options
   */
  queuePatternAnalysis: async (data, options = {}) => {
    const job = await patternAnalysisQueue.add('analyze', data, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: true,
      removeOnFail: false,
      ...options
    });
    return job;
  },

  /**
   * Queue a risk scoring job
   * @param {Object} data - { userId, transactionId }
   * @param {Object} options - Job options
   */
  queueRiskScoring: async (data, options = {}) => {
    const job = await riskScoringQueue.add('score', data, {
      attempts: 2,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: false,
      ...options
    });
    return job;
  }
};

logger.info('🔄 Task Queue Worker started and listening for jobs...');
logger.info('Queues: email, fraudAlert, patternAnalysis, riskScoring');
