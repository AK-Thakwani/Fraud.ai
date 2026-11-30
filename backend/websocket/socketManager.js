/**
 * WebSocket Manager
 * Handles real-time fraud alerts and user interactions
 * 
 * Usage: Initialize in server.js with socket.io
 */

const logger = require('../utils/logger');

class SocketManager {
  constructor(io) {
    this.io = io;
    this.userSockets = new Map(); // Map: userId -> socketId
    this.setupEventHandlers();
  }

  /**
   * Setup all WebSocket event handlers
   */
  setupEventHandlers() {
    this.io.on('connection', (socket) => {
      logger.info(`📱 User connected: ${socket.id}`);

      // ============================================
      // CONNECTION EVENTS
      // ============================================

      socket.on('user:authenticate', async (data) => {
        const { token } = data;
        
        if (!token) {
          logger.warn(`⚠️ Socket ${socket.id} attempted to authenticate without token`);
          socket.emit('auth:error', { message: 'Authentication token missing' });
          return;
        }

        try {
          if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not configured');
          }
          const jwt = require('jsonwebtoken');
          const decoded = jwt.verify(token, process.env.JWT_SECRET);

          const userId = decoded.user?.id || decoded.id;
          if (!userId) {
            throw new Error('Token missing user identifier');
          }
          this.userSockets.set(userId, socket.id);
          socket.userId = userId;
          
          logger.info(`✅ User ${userId} authenticated on socket ${socket.id}`);
          socket.emit('auth:success', { message: 'Authenticated' });
        } catch (err) {
          logger.error(`❌ Socket Auth failed for ${socket.id}:`, err.message);
          socket.emit('auth:error', { message: 'Authentication failed' });
          socket.disconnect();
        }
      });

      // ============================================
      // FRAUD ALERT HANDLING
      // ============================================

      /**
       * User receives fraud alert + must approve/reject
       * Frontend listens: socket.on('alert:fraud', (data) => {...})
       */
      socket.on('transaction:verify', async (transactionData) => {
        try {
          if (!socket.userId) {
            socket.emit('auth:error', { message: 'Authentication required before verifying transactions' });
            return;
          }
          const userId = socket.userId;
          const { transactionId, amount, merchant, category } = transactionData || {};
          
          logger.info(`🔍 User ${userId} requesting transaction verification for TX ${transactionId}`);

          // Call fraud detection service
          const fraudService = require('../services/fraudService');
          const prediction = await fraudService.scoreRisk({
            userId,
            transactionId,
            amount,
            merchant_name: merchant,
            category
          });
          const score = typeof prediction === 'number' ? prediction : (prediction?.riskScore ?? 0);

          // Emit alert back to user
          socket.emit('alert:fraud', {
            transactionId,
            riskScore: score,
            status: score >= 0.7 ? 'BLOCK' : score >= 0.5 ? 'SUSPICIOUS' : 'LOW_RISK',
            recommendation: prediction?.recommendation || (score >= 0.7 ? 'BLOCK' : score >= 0.5 ? 'REVIEW' : 'APPROVE'),
            timestamp: new Date().toISOString()
          });

          logger.info(`📊 Risk score for TX ${transactionId}: ${score}`);
        } catch (err) {
          logger.error('Error in transaction verification', err);
          socket.emit('error:verification', { message: 'Failed to verify transaction' });
        }
      });

      // ============================================
      // USER APPROVAL/REJECTION
      // ============================================

      /**
       * User approves or rejects transaction
       * Data goes to training pipeline
       */
      socket.on('transaction:approve', async (data) => {
        try {
          await this.handleUserFeedback(data.transactionId, 'APPROVED', socket.userId);
          socket.emit('transaction:confirmed', { transactionId: data.transactionId });
        } catch (err) {
          logger.error('Error approving transaction', err);
          socket.emit('error:approval', { message: 'Failed to approve' });
        }
      });

      socket.on('transaction:reject', async (data) => {
        try {
          await this.handleUserFeedback(data.transactionId, 'REJECTED', socket.userId);
          socket.emit('transaction:denied', { transactionId: data.transactionId });
        } catch (err) {
          logger.error('Error rejecting transaction', err);
          socket.emit('error:rejection', { message: 'Failed to reject' });
        }
      });

      // ============================================
      // REAL-TIME DASHBOARD
      // ============================================

      /**
       * User subscribes to real-time fraud alerts
       */
      socket.on('subscribe:fraudAlerts', () => {
        socket.join(`user:${socket.userId}:alerts`);
        logger.info(`📡 User ${socket.userId} subscribed to fraud alerts`);
        socket.emit('subscription:confirmed', { type: 'fraudAlerts' });
      });

      /**
       * User subscribes to transaction updates
       */
      socket.on('subscribe:transactions', () => {
        socket.join(`user:${socket.userId}:transactions`);
        logger.info(`📡 User ${socket.userId} subscribed to transactions`);
        socket.emit('subscription:confirmed', { type: 'transactions' });
      });

      // ============================================
      // DISCONNECT EVENT
      // ============================================

      socket.on('disconnect', () => {
        if (socket.userId) {
          this.userSockets.delete(socket.userId);
        }
        logger.info(`❌ User disconnected: ${socket.id}`);
      });

      // ============================================
      // ERROR HANDLING
      // ============================================

      socket.on('error', (err) => {
        logger.error(`Socket error for ${socket.id}:`, err);
      });
    });
  }

  /**
   * Emit fraud alert to specific user
   * Called from backend when suspicious transaction detected
   */
  async sendFraudAlert(userId, alertData) {
    const socketId = this.userSockets.get(userId);
    
    if (socketId) {
      this.io.to(`user:${userId}:alerts`).emit('fraud:alert', {
        transactionId: alertData.transactionId,
        riskScore: alertData.riskScore,
        status: alertData.status,
        message: `⚠️ Unusual activity: ${alertData.description}`,
        requiresApproval: alertData.riskScore > 0.6,
        timestamp: new Date().toISOString(),
        transaction: alertData.transaction
      });
      
      logger.info(`🚨 Fraud alert sent to user ${userId} for TX ${alertData.transactionId}`);
      return true;
    } else {
      logger.warn(`⚠️ User ${userId} not connected, alert queued`);
      return false;
    }
  }
  
  /**
   * Emit detailed forensic analysis update
   * Used for Progressive Loading (narrative finishes later)
   */
  async sendAnalysisUpdate(userId, analysisData) {
    this.io.to(`user:${userId}:transactions`).emit('transaction:analysis_update', {
      transactionId: analysisData.transactionId,
      explanation: analysisData.explanation,
      riskScore: analysisData.riskScore,
      riskFactors: analysisData.riskFactors
    });
    logger.info(`🧠 Forensic analysis update sent to user ${userId} for TX ${analysisData.transactionId}`);
  }

  /**
   * Emit partial forensic analysis chunk (Streaming)
   * Used for real-time word-by-word narrative display
   */
  async sendAnalysisChunk(userId, chunkData) {
    this.io.to(`user:${userId}:transactions`).emit('transaction:analysis_chunk', {
      transactionId: chunkData.transactionId,
      chunk: chunkData.chunk,
      isDone: chunkData.isDone || false
    });
  }

  /**
   * Emit new transaction to specific user
   * Real-time dashboard update
   */
  async sendNewTransaction(userId, transaction) {
    this.io.to(`user:${userId}:transactions`).emit('transaction:new', transaction);
    logger.info(`📝 New transaction broadcasted to user ${userId}: TX ${transaction.id}`);
  }

  /**
   * Emit transaction deletion to specific user
   */
  async sendTransactionDeletion(userId, transactionId) {
    this.io.to(`user:${userId}:transactions`).emit('transaction:deleted', {
      transactionId
    });
    logger.info(`🗑️ Transaction deletion broadcasted to user ${userId}: TX ${transactionId}`);
  }

  /**
   * Emit transaction status update to specific user
   */
  async sendTransactionUpdate(userId, updateData) {
    this.io.to(`user:${userId}:transactions`).emit('transaction:updated', updateData);
    logger.info(`🔄 Transaction update broadcasted to user ${userId}: TX ${updateData.transactionId}`);
  }

  /**
   * Broadcast new model deployment to all connected users
   */
  broadcastModelUpdate(modelInfo) {
    this.io.emit('model:updated', {
      version: modelInfo.version,
      accuracy: modelInfo.accuracy,
      deployedAt: new Date().toISOString(),
      message: `🤖 Fraud detection model updated. Accuracy: ${(modelInfo.accuracy * 100).toFixed(2)}%`
    });
    
    logger.info(`📢 Model update broadcasted: v${modelInfo.version}`);
  }

  /**
   * Send real-time metrics to connected users
   */
  broadcastMetrics(metrics) {
    this.io.emit('metrics:update', {
      activeUsers: this.userSockets.size,
      transactionsAnalyzed: metrics.totalTransactions,
      fraudDetected: metrics.fraudCount,
      accuracy: metrics.accuracy,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * Get number of connected users
   */
  getConnectedUsers() {
    return this.userSockets.size;
  }

  /**
   * Handle user feedback (approve/reject)
   * This data is used to train the ML model
   */
  async handleUserFeedback(transactionId, decision, userId) {
    try {
      const db = require('../config/db');
      
      // Store as training sample
      await db.query(
        `INSERT INTO TrainingData (transaction_id, user_id, user_decision, created_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (transaction_id) DO UPDATE SET user_decision = $3`,
        [transactionId, userId, decision]
      );

      logger.info(`💾 Training data recorded: TX ${transactionId} - User ${userId} - ${decision}`);

      // Update FraudAnalysis table to reflect user decision in UI
      const isFraud = decision === 'REJECTED';
      const prob = isFraud ? 0.99 : 0.01;
      
      await db.query(
        `UPDATE fraudanalysis 
         SET is_fraud = $1, fraud_probability = $2, explanation = $3
         WHERE transaction_id = $4`,
        [isFraud, prob, `User-verified as ${decision === 'REJECTED' ? 'FRAUD' : 'SAFE'}`, transactionId]
      );

      // Notify user to refresh dashboard/transactions
      this.io.to(`user:${userId}:transactions`).emit('transaction:updated', {
        transactionId,
        isFraud,
        riskScore: prob,
        risk: isFraud ? 'HIGH' : 'VERIFIED'
      });

      // Check if we should trigger retraining
      const result = await db.query(
        'SELECT COUNT(*) as count FROM TrainingData WHERE retrained = false AND created_at > NOW() - INTERVAL \'1 day\''
      );

      const untrainedCount = parseInt(result.rows[0].count);
      
      // Trigger retraining every 100 new labeled samples
      if (untrainedCount % 100 === 0 && untrainedCount > 0) {
        logger.info(`🔄 Triggering model retraining (${untrainedCount} new labeled samples)`);
        
        // Queue the retraining job
        const queue = require('../workers/queueWorker');
        await queue.queuePatternAnalysis({ type: 'MODEL_RETRAIN' });
      }
    } catch (err) {
      logger.error('Error handling user feedback', err);
      throw err;
    }
  }
}

module.exports = SocketManager;
