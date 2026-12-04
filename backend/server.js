const express = require('express');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const http = require('http');
const socketIO = require('socket.io');
require('dotenv').config();
const db = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const logger = require('./utils/logger');
const { startCoolingOffExpiryWorker } = require('./workers/coolingOffExpiryWorker');
const { createCorsOptions, parseTrustProxy } = require('./config/httpSecurity');
const { generalLimiter } = require('./middleware/rateLimiter');

const app = express();
const corsOptions = createCorsOptions(process.env);
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

// ============================================
// WEBSOCKET SETUP
// ============================================

const server = http.createServer(app);
const io = socketIO(server, {
  cors: corsOptions,
  transports: ['websocket', 'polling']
});

// Initialize WebSocket manager
const SocketManager = require('./websocket/socketManager');
const socketManager = new SocketManager(io);

// Make socketManager globally accessible for fraud detection
global.socketManager = socketManager;

// ============================================
// SECURITY & PERFORMANCE MIDDLEWARE
// ============================================

// Helmet: Set HTTP security headers
app.use(helmet());

// Compression: Compress all responses
app.use(compression());

// CORS: Only configured browser origins are allowed.
app.use(cors(corsOptions));

// Body Parser: Parse JSON/URL-encoded
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/api', generalLimiter);

// ============================================
// API ROUTES
// ============================================

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/auth', require('./routes/googleOAuthRoutes')); // Google OAuth routes
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/transactions', require('./routes/transactionRoutes'));
app.use('/api/fraud', require('./routes/fraudRoutes'));
app.use('/api/patterns', require('./routes/patternsRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));

// ============================================
// HEALTH CHECK ROUTES (for monitoring/orchestration)
// ============================================
app.use('/health', require('./routes/healthRoutes'));

// ============================================
// BASIC HEALTH ENDPOINT
// ============================================
app.get('/', (req, res) => {
  res.status(200).json({ 
    message: 'Backend running successfully',
    timestamp: new Date().toISOString()
  });
});

// ============================================
// 404 HANDLER
// ============================================
app.use((req, res) => {
  res.status(404).json({ 
    success: false, 
    message: 'Route not found',
    path: req.originalUrl
  });
});

// ============================================
// GLOBAL ERROR HANDLER (must be last)
// ============================================
app.use(errorHandler);

// ============================================
// SERVER STARTUP
// ============================================

const PORT = process.env.PORT || 5000;
let coolingOffExpiryWorker;

server.listen(PORT, '0.0.0.0', () => {
  coolingOffExpiryWorker = startCoolingOffExpiryWorker();
  logger.info(`Server running on port ${PORT}`);
  logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
  logger.info(`Health endpoints: /health, /health/live, /health/ready, /health/metrics`);
  logger.info(`WebSocket enabled on port ${PORT}`);
  logger.info(`Connected users: 0`);
});

// ============================================
// GRACEFUL SHUTDOWN HANDLERS
// ============================================

// Handle SIGTERM (containerized/orchestration kill signal)
process.on('SIGTERM', async () => {
  logger.warn('SIGTERM received: Starting graceful shutdown...');
  gracefulShutdown();
});

// Handle SIGINT (Ctrl+C)
process.on('SIGINT', async () => {
  logger.warn('SIGINT received: Starting graceful shutdown...');
  gracefulShutdown();
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception', err);
  gracefulShutdown(); // Exit on uncaught exceptions
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  // Continue running but log the error
});

/**
 * Graceful Shutdown Sequence
 * 1. Stop accepting new connections
 * 2. Wait for existing connections to close (30 second timeout)
 * 3. Close database connection
 * 4. Close Redis connection
 * 5. Exit process
 */
async function gracefulShutdown() {
  logger.info('Graceful shutdown in progress...');

  if (coolingOffExpiryWorker) {
    await coolingOffExpiryWorker.stop();
  }

  // Step 1: Stop accepting new connections
  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      // Step 2: Close database connection
      if (db && db.end) {
        await db.end();
        logger.info('Database connection closed');
      }

      // Step 3: Close Redis connection (if cache is initialized)
      try {
        const cacheService = require('./services/cacheService');
        if (cacheService && cacheService.redis && cacheService.redis.disconnect) {
          await cacheService.redis.disconnect();
          logger.info('Redis connection closed');
        }
      } catch (e) {
        logger.warn('Redis not initialized, skipping disconnect');
      }

      logger.info('Graceful shutdown completed');
      process.exit(0);
    } catch (err) {
      logger.error('Error during graceful shutdown', err);
      process.exit(1);
    }
  });

  // Force shutdown after 30 seconds
  setTimeout(() => {
    logger.error('Graceful shutdown timeout - forcing exit');
    process.exit(1);
  }, 30000);
}

module.exports = app;
