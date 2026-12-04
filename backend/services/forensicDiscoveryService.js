const { Worker } = require('worker_threads');
const path = require('path');
const db = require('../config/db');
const logger = require('../utils/logger');

/**
 * Forensic Discovery Service
 * Uses Data Parallelism (Worker Threads) to scan massive datasets
 */
const runDeepScan = async (userId) => {
  try {
    logger.info(`🔍 Starting Deep Data Scan for user ${userId}...`);

    // 1. Fetch all historical transactions
    const result = await db.query(
      'SELECT * FROM Transactions WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC',
      [userId]
    );
    
    const transactions = result.rows;
    if (transactions.length < 10) {
      return { status: 'INSUFFICIENT_DATA', message: 'Need at least 10 transactions for pattern analysis.' };
    }

    // 2. Data Parallelism: Split data into chunks (e.g. 2 chunks for dual-core simulation)
    const mid = Math.ceil(transactions.length / 2);
    const chunks = [
      transactions.slice(0, mid),
      transactions.slice(mid)
    ];

    logger.info(`🧵 Spawning ${chunks.length} worker threads for Data Parallelism...`);

    // 3. Run Workers in Parallel
    const workerPromises = chunks.map(chunk => {
      return new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, '../workers/patternWorker.js'), {
          workerData: chunk
        });
        
        worker.on('message', resolve);
        worker.on('error', reject);
        worker.on('exit', (code) => {
          if (code !== 0) reject(new Error(`Worker stopped with exit code ${code}`));
        });
      });
    });

    // 4. Aggregate Results
    const allFindings = await Promise.all(workerPromises);
    const combinedFindings = allFindings.flat();

    // 5. Deduplicate and score
    const uniqueFindings = Array.from(new Set(combinedFindings.map(f => JSON.stringify(f))))
      .map(s => JSON.parse(s));

    logger.info(`✅ Deep Scan complete. Found ${uniqueFindings.length} pattern anomalies.`);
    
    return {
      userId,
      scanTimestamp: new Date().toISOString(),
      transactionCount: transactions.length,
      findings: uniqueFindings,
      riskLevel: uniqueFindings.length > 2 ? 'HIGH' : uniqueFindings.length > 0 ? 'MEDIUM' : 'LOW'
    };

  } catch (err) {
    logger.error('Deep Scan Error:', err.message);
    throw err;
  }
};

module.exports = {
  runDeepScan
};
