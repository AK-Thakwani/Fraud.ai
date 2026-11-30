const { parentPort, workerData } = require('worker_threads');

/**
 * Data Parallelism Worker
 * Processes a chunk of transactions to find hidden fraud patterns
 */
function analyzePatterns(transactions) {
  const findings = [];
  
  // 1. Velocity Clustering (Rapid small transactions)
  const timeGroups = {};
  transactions.forEach(tx => {
    const hour = new Date(tx.created_at).getHours();
    if (!timeGroups[hour]) timeGroups[hour] = [];
    timeGroups[hour].push(tx);
  });

  // 2. High-Risk Time Analysis
  Object.entries(timeGroups).forEach(([hour, group]) => {
    if (group.length > 5 && (hour < 6 || hour > 23)) {
      findings.push({
        type: 'NIGHT_VELOCITY',
        severity: 'HIGH',
        details: `${group.length} transactions detected during high-risk hours (${hour}:00).`,
        count: group.length
      });
    }
  });

  // 3. Amount Rounding (Mule behavior often uses round numbers)
  const roundNumbers = transactions.filter(tx => tx.amount % 10 === 0 && tx.amount > 100);
  if (roundNumbers.length / transactions.length > 0.4 && transactions.length > 10) {
    findings.push({
      type: 'ROUND_NUMBER_ANOMALY',
      severity: 'MEDIUM',
      details: 'High percentage of round-number transactions detected, common in money laundering.'
    });
  }

  // 4. Sequential ID Analysis (Simulated)
  // In a real scenario, we'd check if IDs or timestamps are too perfectly spaced
  
  return findings;
}

// Execute analysis and send results back to main thread
const results = analyzePatterns(workerData);
parentPort.postMessage(results);
