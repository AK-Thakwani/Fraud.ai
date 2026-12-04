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
      const requireAuthenticatedUser = () => {
        if (socket.userId) return true;
        socket.emit('auth:error', { message: 'Authentication required' });
        return false;
      };

      // ============================================
      // CONNECTION EVENTS
      // ============================================

      socket.on('user:authenticate', async (data) => {
        const { token } = data || {};
        
        if (typeof token !== 'string' || token.length === 0) {
          logger.warn(`⚠️ Socket ${socket.id} attempted to authenticate without token`);
          socket.emit('auth:error', { message: 'Authentication token missing' });
          return;
        }

        try {
          if (!process.env.JWT_SECRET) {
            throw new Error('JWT_SECRET is not configured');
          }
          const jwt = require('jsonwebtoken');
          const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

          const userId = decoded.user?.id || decoded.id;
          if (!['string', 'number'].includes(typeof userId) || String(userId).length === 0) {
            throw new Error('Token missing user identifier');
          }
          if (socket.userId && this.userSockets.get(socket.userId) === socket.id) {
            this.userSockets.delete(socket.userId);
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
          if (!requireAuthenticatedUser()) return;
          if (!data || !/^\d+$/.test(String(data.transactionId))) {
            socket.emit('error:approval', { message: 'A valid transaction ID is required' });
            return;
          }
          await this.handleUserFeedback(data.transactionId, 'APPROVED', socket.userId);
          socket.emit('transaction:confirmed', { transactionId: data.transactionId });
        } catch (err) {
          logger.error('Error approving transaction', err);
          socket.emit('error:approval', { message: 'Failed to approve' });
        }
      });

      socket.on('transaction:reject', async (data) => {
        try {
          if (!requireAuthenticatedUser()) return;
          if (!data || !/^\d+$/.test(String(data.transactionId))) {
            socket.emit('error:rejection', { message: 'A valid transaction ID is required' });
            return;
          }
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
        if (!requireAuthenticatedUser()) return;
        socket.join(`user:${socket.userId}:alerts`);
        logger.info(`📡 User ${socket.userId} subscribed to fraud alerts`);
        socket.emit('subscription:confirmed', { type: 'fraudAlerts' });
      });

      /**
       * User subscribes to transaction updates
       */
      socket.on('subscribe:transactions', () => {
        if (!requireAuthenticatedUser()) return;
        socket.join(`user:${socket.userId}:transactions`);
        logger.info(`📡 User ${socket.userId} subscribed to transactions`);
        socket.emit('subscription:confirmed', { type: 'transactions' });
      });

      // ============================================
      // DISCONNECT EVENT
      // ============================================

      socket.on('disconnect', () => {
        if (socket.userId && this.userSockets.get(socket.userId) === socket.id) {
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
   * Record a customer's transaction decision as feedback, not as a fraud label.
   */
  async handleUserFeedback(transactionId, decision, userId) {
    if (!userId || !['APPROVED', 'REJECTED'].includes(decision) || !/^\d+$/.test(String(transactionId))) {
      throw new Error('Invalid transaction feedback request');
    }

    const db = require('../config/db');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const transaction = await client.query(
        `SELECT id FROM Transactions WHERE id = $1 AND user_id = $2
         AND deleted_at IS NULL FOR UPDATE`,
        [transactionId, userId]
      );
      if (transaction.rowCount === 0) {
        throw new Error('Transaction not found or unauthorized');
      }

      const activeHold = await client.query(
        `SELECT id FROM CoolingOffHolds
         WHERE transaction_id = $1 AND user_id = $2 AND status = 'PENDING_COOLING_OFF'
         FOR UPDATE`,
        [transactionId, userId]
      );
      if (activeHold.rowCount > 0) {
        throw new Error('Resolve the cooling-off hold before submitting transaction feedback');
      }

      // Customer approval or rejection is not independently verified ground truth.
      await client.query(
        `UPDATE fraudanalysis 
         SET user_feedback = $1, feedback_at = CURRENT_TIMESTAMP
         WHERE transaction_id = $2
           AND EXISTS (
             SELECT 1 FROM Transactions
             WHERE id = $2 AND user_id = $3 AND deleted_at IS NULL
           )`,
        [`Customer marked transaction ${decision.toLowerCase()}`, transactionId, userId]
      );
      await client.query('COMMIT');

      this.io.to(`user:${userId}:transactions`).emit('transaction:updated', {
        transactionId,
        userDecision: decision
      });
      logger.info(`Customer transaction feedback recorded: ${decision}`);
    } catch (err) {
      await client.query('ROLLBACK');
      logger.error('Error handling user feedback', err);
      throw err;
    } finally {
      client.release();
    }
  }
}

module.exports = SocketManager;
