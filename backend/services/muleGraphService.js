/**
 * Receiver-Side Mule Graph & Smurfing Topology Service
 *
 * Combines live PostgreSQL graph/flow aggregations with the trained
 * Pakistan Financial Mule Network ML model (/score-mule) and falls back
 * gracefully to deterministic fan-in/smurfing rules when ML is offline.
 */

const db = require('../config/db');
const mlService = require('./mlService');
const logger = require('../utils/logger');

const LEGIT_LOOKALIKES = new Set(['normal', 'kameti', 'remittance', 'merchant']);

/**
 * Analyze receiver-side fan-in and smurfing velocity for a transaction.
 *
 * @param {Object} params
 * @param {string|number} params.userId
 * @param {string} params.merchantName
 * @param {number} params.amount
 * @param {number} [params.merchantWebTrust=0.6]
 * @returns {Promise<Object>}
 */
const detectFanInAndSmurfing = async ({ userId, merchantName, amount, currency = 'PKR', merchantWebTrust = 0.6 }) => {
  const safeAmount = parseFloat(amount) || 0;
  const normalizedCurrency = String(currency || 'PKR').toUpperCase();
  if (!merchantName || merchantName === 'Unknown') {
    return {
      riskBoost: 0.0,
      topologyFlags: [],
      fanInSenders: 0,
      recentSplitCount: 0,
      mlMulePrediction: null,
      details: null,
    };
  }

  let riskBoost = 0.0;
  const topologyFlags = [];
  const details = [];
  let fanInSenders = 0;
  let recentSplitCount = 0;
  let mlMulePrediction = null;

  try {
    const [fanInRes, smurfRes] = await Promise.all([
      db.query(
        `SELECT
           COUNT(DISTINCT user_id) AS unique_senders,
           COUNT(id) AS tx_count,
           COALESCE(SUM(amount), 0) AS total_inflow
         FROM transactions
         WHERE merchant_name = $1 AND currency = $2 AND deleted_at IS NULL
           AND created_at > NOW() - INTERVAL '24 hours'`,
        [merchantName, normalizedCurrency]
      ),
      db.query(
        `SELECT
           COUNT(id) AS split_count,
           COALESCE(SUM(amount), 0) AS split_total
         FROM transactions
         WHERE user_id = $1 AND deleted_at IS NULL AND currency = $3
           AND merchant_name = $2
           AND created_at > NOW() - INTERVAL '2 hours'`,
        [userId, merchantName, normalizedCurrency]
      ),
    ]);

    const fanInRow = fanInRes?.rows?.[0] || {};
    fanInSenders = parseInt(fanInRow.unique_senders, 10) || 0;
    const fanInTxCount = parseInt(fanInRow.tx_count, 10) || 0;
    const fanInVolume = parseFloat(fanInRow.total_inflow) || 0;

    const smurfRow = smurfRes?.rows?.[0] || {};
    recentSplitCount = parseInt(smurfRow.split_count, 10) || 0;
    const priorSplitTotal = parseFloat(smurfRow.split_total) || 0;
    const combinedWindowVolume = priorSplitTotal + safeAmount;

    // Query trained Pakistan Mule Network model when graph activity is non-trivial
    if (normalizedCurrency === 'PKR'
      && (fanInSenders >= 2 || recentSplitCount >= 1)
      && typeof mlService.scoreMule === 'function') {
      const inAvg = fanInTxCount > 0 ? fanInVolume / fanInTxCount : safeAmount;
      const outTx = recentSplitCount + 1;
      const graphFeatures = {
        opened_day: -30,
        sim_age_days: 180,
        is_business_account: merchantWebTrust >= 0.85 ? 1 : 0,
        device_shared_accounts: 1,
        cnic_shared_accounts: 1,
        in_tx_count: fanInTxCount,
        in_unique_senders: fanInSenders,
        in_total_amount: fanInVolume,
        in_avg_amount: inAvg,
        in_max_amount: Math.max(inAvg, safeAmount),
        out_tx_count: outTx,
        out_unique_receivers: 1,
        out_total_amount: combinedWindowVolume,
        out_avg_amount: combinedWindowVolume / outTx,
        out_max_amount: safeAmount,
        pass_through_ratio: Math.min(fanInVolume, combinedWindowVolume) / (Math.max(fanInVolume, combinedWindowVolume) + 1),
        net_flow_ratio: (fanInVolume - combinedWindowVolume) / (fanInVolume + combinedWindowVolume + 1),
        fan_in_out_product: fanInSenders * 1,
        cross_inst_in_ratio: 0.5,
        cross_inst_out_ratio: 0.5,
        raast_ratio: 0.5,
        ibft_ratio: 0.5,
        active_span_days: 1,
        tx_per_active_day: fanInTxCount + outTx,
        small_out_ratio: normalizedCurrency === 'PKR' && safeAmount < 25000 ? 1.0 : 0.0,
      };
      mlMulePrediction = await mlService.scoreMule(graphFeatures);
    }

    if (mlMulePrediction && typeof mlMulePrediction.muleProbability === 'number') {
      const prob = mlMulePrediction.muleProbability;
      const typ = mlMulePrediction.predictedTypology || 'normal';
      if (prob >= 0.5 && !LEGIT_LOOKALIKES.has(typ)) {
        riskBoost = Math.min(0.45, prob * 0.45);
        topologyFlags.push(`ML_MULE_${typ.toUpperCase()}`);
        details.push(
          `Trained Mule Network model flagged "${merchantName}" (${typ}, ${(prob * 100).toFixed(1)}% confidence)`
        );
      }
    } else {
      // Deterministic fallback when ML mule endpoint is unavailable
      if (fanInSenders >= 4 && fanInTxCount >= 5 && merchantWebTrust < 0.85) {
        riskBoost += 0.25;
        topologyFlags.push('FAN_IN_BURST');
        details.push(
          `Receiver fan-in anomaly: ${fanInSenders} distinct accounts sent $${fanInVolume.toFixed(0)} in 24h`
        );
        logger.warn(`Fan-in mule signal: ${fanInSenders} unique senders in 24h`);
      }

      if (normalizedCurrency === 'PKR'
        && recentSplitCount >= 2
        && safeAmount > 0
        && safeAmount < 1000
        && combinedWindowVolume >= 1500) {
        riskBoost += 0.25;
        topologyFlags.push('SMURFING_SPLIT');
        details.push(
          `Smurfing split pattern: ${recentSplitCount + 1} sub-PKR-1,000 transfers totaling PKR ${combinedWindowVolume.toFixed(0)} in 2h`
        );
        logger.warn('Smurfing split signal detected');
      }
    }
  } catch (err) {
    logger.warn('Mule topology check degraded gracefully:', err.message);
  }

  return {
    riskBoost: Number(Math.min(0.45, riskBoost).toFixed(4)),
    topologyFlags,
    fanInSenders,
    recentSplitCount,
    mlMulePrediction,
    details: details.length ? details.join(' | ') : null,
  };
};

/**
 * 2-Hop Connected-Component Mule Ring Clustering (per Savage 2016 / Sardine case study).
 * Groups linked users, devices, IPs, and shared unverified merchants into a single ring cluster.
 *
 * @param {Object} params
 * @param {string|number} params.userId
 * @param {string} [params.ipAddress]
 * @param {string} [params.deviceId]
 * @param {string} [params.merchantName]
 * @returns {Promise<Object>}
 */
const clusterMuleRing = async ({ userId, ipAddress, deviceId, merchantName }) => {
  const emptyCluster = {
    clusterId: 'isolated',
    isRingCluster: false,
    clusterSize: 1,
    linkedUsers: [],
    linkedDevices: [],
    linkedMerchants: [],
    clusterRiskScore: 0.0,
    summary: null,
  };

  if (!userId && !ipAddress && !deviceId) return emptyCluster;

  try {
    const res = await db.query(
      `SELECT user_id, ip_address, device_id, merchant_name
       FROM transactions
       WHERE deleted_at IS NULL
         AND created_at > NOW() - INTERVAL '7 days'
         AND (
           user_id = $1
           OR ($2::text IS NOT NULL AND ip_address = $2)
           OR ($3::text IS NOT NULL AND device_id = $3)
           OR ($4::text IS NOT NULL AND merchant_name = $4)
         )
       LIMIT 200`,
      [
        userId,
        ipAddress || null,
        deviceId || null,
        merchantName && merchantName !== 'Unknown' ? merchantName : null,
      ]
    );

    const rows = res?.rows || [];
    if (rows.length === 0) return emptyCluster;

    // Build entity-link graph: user <-> device / ip / merchant
    const adj = new Map();
    const addEdge = (a, b) => {
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a).add(b);
      adj.get(b).add(a);
    };

    for (const row of rows) {
      if (!row.user_id) continue;
      const uNode = `user:${row.user_id}`;
      if (row.device_id) addEdge(uNode, `dev:${row.device_id}`);
      if (row.ip_address) addEdge(uNode, `ip:${row.ip_address}`);
      if (row.merchant_name && row.merchant_name !== 'Unknown') {
        addEdge(uNode, `merc:${row.merchant_name}`);
      }
    }

    const startNode = `user:${userId}`;
    if (!adj.has(startNode)) return emptyCluster;

    // BFS connected component
    const visited = new Set([startNode]);
    const queue = [startNode];
    const users = new Set();
    const devices = new Set();
    const merchants = new Set();

    while (queue.length > 0) {
      const curr = queue.shift();
      if (curr.startsWith('user:')) users.add(curr.slice(5));
      else if (curr.startsWith('dev:')) devices.add(curr.slice(4));
      else if (curr.startsWith('merc:')) merchants.add(curr.slice(5));

      for (const nxt of adj.get(curr) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    const linkedUsers = Array.from(users).filter((u) => String(u) !== String(userId));
    const clusterSize = users.size;
    if (clusterSize <= 1) return emptyCluster;

    const sortedIds = Array.from(users).sort().join(',');
    let hash = 0;
    for (let i = 0; i < sortedIds.length; i++) {
      hash = (hash * 31 + sortedIds.charCodeAt(i)) >>> 0;
    }
    const clusterId = `ring_${hash.toString(16)}`;
    const clusterRiskScore = Number(
      Math.min(0.99, 0.25 + linkedUsers.length * 0.15 + Math.max(0, devices.size - 1) * 0.1).toFixed(4)
    );

    return {
      clusterId,
      isRingCluster: clusterSize >= 3,
      clusterSize,
      linkedUsers,
      linkedDevices: Array.from(devices),
      linkedMerchants: Array.from(merchants),
      clusterRiskScore,
      summary: `Mule Ring Cluster ${clusterId}: ${clusterSize} linked accounts across ${devices.size} devices and ${merchants.size} merchants`,
    };
  } catch (err) {
    logger.warn('Mule ring clustering degraded gracefully:', err.message);
    return emptyCluster;
  }
};

module.exports = {
  detectFanInAndSmurfing,
  clusterMuleRing,
};
