/**
 * Cluster Mode Server - Load Balancing Across CPU Cores
 * 
 * This module implements Node.js clustering to:
 * - Use all available CPU cores
 * - Distribute load across worker processes
 * - Auto-restart failed workers
 * - Graceful shutdown of all workers
 * 
 * Usage: node cluster.js (instead of node server.js)
 */

const cluster = require('cluster');
const os = require('os');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 5000;
const NUM_WORKERS = process.env.NUM_WORKERS || os.cpus().length;

if (cluster.isMaster) {
  // ============================================
  // MASTER PROCESS
  // ============================================
  masterProcess();
} else {
  // ============================================
  // WORKER PROCESS
  // ============================================
  workerProcess();
}

/**
 * Master Process - Spawns and manages worker processes
 */
async function masterProcess() {
  logger.info(`🚀 Master process ${process.pid} starting...`);
  logger.info(`📊 Spawning ${NUM_WORKERS} worker processes (1 per CPU core)`);

  // Spawn initial workers
  for (let i = 0; i < NUM_WORKERS; i++) {
    cluster.fork();
  }

  // Track worker count
  let activeWorkers = NUM_WORKERS;

  // ============================================
  // WORKER CRASH & RESTART
  // ============================================
  cluster.on('exit', (worker, code, signal) => {
    activeWorkers--;
    
    if (signal) {
      logger.warn(`⚠️  Worker ${worker.process.pid} killed by signal: ${signal}`);
    } else if (code !== 0) {
      logger.error(`❌ Worker ${worker.process.pid} exited with code ${code}`);
      // Only auto-restart if not a graceful shutdown
      if (!isShuttingDown) {
        logger.info(`🔄 Restarting worker...`);
        const newWorker = cluster.fork();
        activeWorkers++;
      }
    } else {
      logger.info(`✅ Worker ${worker.process.pid} exited gracefully`);
    }

    // If all workers are dead and we're not shutting down, restart them
    if (activeWorkers === 0 && !isShuttingDown) {
      logger.warn('All workers died! Restarting...');
      for (let i = 0; i < NUM_WORKERS; i++) {
        cluster.fork();
        activeWorkers++;
      }
    }
  });

  // ============================================
  // MASTER SHUTDOWN HANDLERS
  // ============================================
  let isShuttingDown = false;

  const handleMasterShutdown = async (signal) => {
    isShuttingDown = true;
    logger.warn(`Master received ${signal} - shutting down gracefully...`);

    // Kill all workers gracefully
    const workerPids = Object.values(cluster.workers).map(w => w.process.pid);
    logger.info(`Sending SIGTERM to ${workerPids.length} workers: ${workerPids.join(', ')}`);

    Object.values(cluster.workers).forEach(worker => {
      worker.kill('SIGTERM');
    });

    // Wait for all workers to exit (with timeout)
    const shutdownTimeout = setTimeout(() => {
      logger.error('Worker shutdown timeout - forcing exit');
      Object.values(cluster.workers).forEach(worker => {
        worker.kill('SIGKILL');
      });
      process.exit(1);
    }, 30000);

    // Wait for workers to exit
    const checkInterval = setInterval(() => {
      const aliveWorkers = Object.values(cluster.workers).filter(w => !w.isDead());
      if (aliveWorkers.length === 0) {
        clearInterval(checkInterval);
        clearTimeout(shutdownTimeout);
        logger.info('All workers shut down - master exiting');
        process.exit(0);
      }
    }, 100);
  };

  process.on('SIGTERM', () => handleMasterShutdown('SIGTERM'));
  process.on('SIGINT', () => handleMasterShutdown('SIGINT'));

  // ============================================
  // LOAD DISTRIBUTION INFO
  // ============================================
  logger.info(`✅ Cluster mode active`);
  logger.info(`📈 Load balanced across ${NUM_WORKERS} workers`);
  logger.info(`🌐 Server listening on port ${PORT}`);
  logger.info(`Worker PIDs: ${Object.values(cluster.workers).map(w => w.process.pid).join(', ')}`);

  // Log cluster stats every 30 seconds
  setInterval(() => {
    const workers = Object.values(cluster.workers).filter(w => !w.isDead());
    logger.info(`📊 Active workers: ${workers.length}/${NUM_WORKERS}`);
  }, 30000);
}

/**
 * Worker Process - Runs the actual Express server
 */
function workerProcess() {
  logger.info(`🔄 Worker process ${process.pid} starting...`);

  // Import and start the Express server
  require('./server');

  // Log when worker is ready
  setTimeout(() => {
    logger.info(`✅ Worker ${process.pid} ready to accept requests`);
  }, 1000);

  // Handle worker shutdown signals
  process.on('SIGTERM', () => {
    logger.warn(`Worker ${process.pid} received SIGTERM - starting graceful shutdown`);
    // The server.js handles the rest
  });

  process.on('SIGINT', () => {
    logger.warn(`Worker ${process.pid} received SIGINT - starting graceful shutdown`);
    // The server.js handles the rest
  });
}

/**
 * CLUSTER MODE BENEFITS:
 * 
 * 1. CPU Utilization
 *    - Uses all available CPU cores
 *    - Each core runs a worker process
 *    - No CPU cores left idle
 * 
 * 2. Load Distribution
 *    - Node.js distributes incoming connections across workers
 *    - Built-in load balancing (RoundRobin)
 *    - Automatic connection distribution
 * 
 * 3. High Availability
 *    - Master monitors workers
 *    - Crashed workers auto-restart
 *    - System continues if a worker dies
 * 
 * 4. Graceful Shutdown
 *    - Master coordinates shutdown
 *    - Waits for all workers to finish requests
 *    - Prevents data corruption
 * 
 * EXAMPLE SCENARIOS:
 * 
 * Machine with 4 CPU cores:
 * - Master process (1 orchestrator)
 * - 4 Worker processes (1 per core)
 * - Each connection routed to least-busy worker
 * - Total throughput ≈ Single-process × 4
 * 
 * If Worker 2 crashes:
 * - Connections automatically rerouted to Workers 1, 3, 4
 * - Master spawns new Worker 2
 * - System continues without downtime
 * 
 * Graceful Shutdown (SIGTERM):
 * - Master tells all workers: "Stop accepting new requests"
 * - Workers finish current requests
 * - Workers close connections
 * - Master waits (30 second timeout)
 * - All exit cleanly
 */
