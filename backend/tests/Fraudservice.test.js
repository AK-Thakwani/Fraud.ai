/**
 * Test suite for services/fraudService.js
 * Place this file at: backend/tests/fraudService.test.js
 * Run with: npm test -- --coverage
 *
 * This file mocks all external dependencies (db, logger, mlService, aiService,
 * cacheService) so tests run instantly without a real database or API calls.
 */

jest.mock('../config/db');
jest.mock('../utils/logger');
jest.mock('../services/mlService');
jest.mock('../services/aiService');
jest.mock('../services/cacheService');

let db, mlService, aiService, cacheService, fraudService;

// fraudService.js keeps an in-memory merchant-trust cache (module-level
// state) with a 5-minute TTL. If we reuse the same module instance across
// tests, a cache hit in one test can silently skip the db.query() call in
// a later test, causing queued mock values to leak between tests. Resetting
// the module registry before every test guarantees a clean slate.
beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();

    db = require('../config/db');
    mlService = require('../services/mlService');
    aiService = require('../services/aiService');
    cacheService = require('../services/cacheService');
    fraudService = require('../services/fraudService');
});

// ---------------------------------------------------------------------------
// Pure functions — no mocking required
// ---------------------------------------------------------------------------

describe('getCategoryRiskScore', () => {
    test('returns correct risk for a known single-word category', () => {
        expect(fraudService.getCategoryRiskScore('Groceries')).toBe(0.05);
        expect(fraudService.getCategoryRiskScore('Jewelry')).toBe(0.8);
    });

    // NOTE: this documents an existing quirk in getCategoryRiskScore's
    // normalization logic. It only capitalizes the very first letter of the
    // whole string (`category.charAt(0).toUpperCase() + category.slice(1).toLowerCase()`),
    // so a two-word category like "Cash Withdrawal" becomes "Cash withdrawal"
    // (lowercase w) and no longer matches the "Cash Withdrawal" key in the
    // risk map — it silently falls back to the "Other" score (0.2) instead of
    // the intended 0.9. Worth fixing with a per-word capitalization helper.
    test('multi-word categories are now correctly matched after the normalization fix', () => {
        expect(fraudService.getCategoryRiskScore('Cash Withdrawal')).toBe(0.9);
        expect(fraudService.getCategoryRiskScore('cash withdrawal')).toBe(0.9);
        expect(fraudService.getCategoryRiskScore('CASH WITHDRAWAL')).toBe(0.9);
    });
    test('is case-insensitive', () => {
        expect(fraudService.getCategoryRiskScore('groceries')).toBe(0.05);
        expect(fraudService.getCategoryRiskScore('SHOPPING')).toBe(0.3);
    });

    test('falls back to "Other" for an unknown category', () => {
        expect(fraudService.getCategoryRiskScore('Crypto Trading')).toBe(0.2);
    });

    test('falls back to "Other" when category is empty/undefined', () => {
        expect(fraudService.getCategoryRiskScore(undefined)).toBe(0.2);
        expect(fraudService.getCategoryRiskScore('')).toBe(0.2);
    });
});

describe('calculateVelocityScore', () => {
    test('returns 0.9 for very high velocity (>10 txns/day)', () => {
        const score = fraudService.calculateVelocityScore({ transactionCount: 50, daysActive: 2 });
        expect(score).toBe(0.9);
    });

    test('returns 0.6 for high velocity (>5)', () => {
        const score = fraudService.calculateVelocityScore({ transactionCount: 30, daysActive: 5 });
        expect(score).toBe(0.6);
    });

    test('returns 0.3 for moderate velocity (>2)', () => {
        const score = fraudService.calculateVelocityScore({ transactionCount: 9, daysActive: 3 });
        expect(score).toBe(0.3);
    });

    test('returns 0.1 for low velocity', () => {
        const score = fraudService.calculateVelocityScore({ transactionCount: 2, daysActive: 30 });
        expect(score).toBe(0.1);
    });

    test('treats missing daysActive as 1 (avoids divide-by-zero)', () => {
        const score = fraudService.calculateVelocityScore({ transactionCount: 1, daysActive: 0 });
        expect(score).toBe(0.1);
    });
});

// ---------------------------------------------------------------------------
// Functions that hit the database (mocked)
// ---------------------------------------------------------------------------

describe('getUserSpendingStats', () => {
    test('returns parsed stats when the query succeeds', async () => {
        db.query.mockResolvedValueOnce({
            rows: [{ transaction_count: '12', average_amount: '245.50', current_merchants: ['Amazon', 'Netflix'] }],
        });

        const stats = await fraudService.getUserSpendingStats('user-1');

        expect(stats.transactionCount).toBe(12);
        expect(stats.averageAmount).toBe(245.5);
        expect(stats.merchantNames).toEqual(['Amazon', 'Netflix']);
    });

    test('returns safe defaults when the database throws', async () => {
        db.query.mockRejectedValueOnce(new Error('connection lost'));

        const stats = await fraudService.getUserSpendingStats('user-1');

        expect(stats).toEqual({
            transactionCount: 1,
            averageAmount: 0,
            daysActive: 1,
            merchantNames: [],
            failedAttempts: 0,
        });
    });
});

describe('getMerchantRiskScore', () => {
    test('returns the historical average risk when enough data exists (tx_count >= 5)', async () => {
        db.query.mockResolvedValueOnce({ rows: [{ avg_risk: '0.42', tx_count: '10' }] });

        const risk = await fraudService.getMerchantRiskScore('Amazon');
        expect(risk).toBe(0.42);
    });

    test('returns the 0.15 baseline when there is not enough history (tx_count < 5)', async () => {
        db.query.mockResolvedValueOnce({ rows: [{ avg_risk: '0.9', tx_count: '2' }] });

        const risk = await fraudService.getMerchantRiskScore('New Shop');
        expect(risk).toBe(0.15);
    });

    test('returns the 0.15 baseline when the database throws', async () => {
        db.query.mockRejectedValueOnce(new Error('timeout'));

        const risk = await fraudService.getMerchantRiskScore('Any Merchant');
        expect(risk).toBe(0.15);
    });
});

describe('getMerchantWebReputation', () => {
    test('returns 0.5 immediately when no merchant name is given', async () => {
        const trust = await fraudService.getMerchantWebReputation(undefined);
        expect(trust).toBe(0.5);
        expect(db.query).not.toHaveBeenCalled();
    });

    test('flags a suspicious keyword merchant as low trust (0.15)', async () => {
        db.query.mockResolvedValueOnce({ rows: [] }); // empty registry
        const trust = await fraudService.getMerchantWebReputation('Free Crypto Giveaway');
        expect(trust).toBe(0.15);
    });

    test('defaults an unknown, clean-sounding merchant to 0.6', async () => {
        db.query.mockResolvedValueOnce({ rows: [] });
        const trust = await fraudService.getMerchantWebReputation('Local Bakery Shop XYZ123');
        expect(trust).toBe(0.6);
    });
});

describe('createFraudAnalysis', () => {
    test('marks a transaction as fraud when probability exceeds the 0.7 threshold, and creates an alert', async () => {
        db.query
            .mockResolvedValueOnce({ rows: [{ id: 1, transaction_id: 'tx-1', is_fraud: true }] }) // insert analysis
            .mockResolvedValueOnce({ rows: [] }); // insert alert

        const analysis = await fraudService.createFraudAnalysis('tx-1', 0.85, 'xgboost_v2', ['new_device'], 'High risk');

        expect(analysis.is_fraud).toBe(true);
        expect(db.query).toHaveBeenCalledTimes(2); // analysis insert + alert insert
    });

    test('does not create an alert when probability is below the threshold', async () => {
        db.query.mockResolvedValueOnce({ rows: [{ id: 2, transaction_id: 'tx-2', is_fraud: false }] });

        const analysis = await fraudService.createFraudAnalysis('tx-2', 0.3, 'xgboost_v2');

        expect(analysis.is_fraud).toBe(false);
        expect(db.query).toHaveBeenCalledTimes(1); // only the analysis insert
    });

    test('propagates the error when the insert fails', async () => {
        db.query.mockRejectedValueOnce(new Error('insert failed'));

        await expect(fraudService.createFraudAnalysis('tx-3', 0.9, 'xgboost_v2')).rejects.toThrow('insert failed');
    });
});

describe('getUnresolvedAlerts', () => {
    test('returns the list of pending alerts for a user', async () => {
        db.query.mockResolvedValueOnce({ rows: [{ id: 1 }, { id: 2 }] });
        const alerts = await fraudService.getUnresolvedAlerts('user-1');
        expect(alerts).toHaveLength(2);
    });

    test('throws when the query fails', async () => {
        db.query.mockRejectedValueOnce(new Error('db down'));
        await expect(fraudService.getUnresolvedAlerts('user-1')).rejects.toThrow('db down');
    });
});

describe('resolveAlert', () => {
    test('resolves an alert that belongs to the user', async () => {
        db.query
            .mockResolvedValueOnce({ rows: [{ id: 'alert-1' }] }) // ownership check
            .mockResolvedValueOnce({ rows: [{ id: 'alert-1', status: 'RESOLVED' }] }); // update

        const result = await fraudService.resolveAlert('alert-1', 'user-1');
        expect(result.status).toBe('RESOLVED');
    });

    test('throws when the alert does not belong to the user (or does not exist)', async () => {
        db.query.mockResolvedValueOnce({ rows: [] }); // ownership check fails

        await expect(fraudService.resolveAlert('alert-x', 'user-1')).rejects.toThrow('Alert not found or unauthorized');
    });
});

describe('getGlobalMerchantTrust', () => {
    test('classifies a merchant with a clean history as VERIFIED', async () => {
        db.query
            .mockResolvedValueOnce({
                rows: [{ merchant: 'Amazon', total_transactions: '20', fraud_incidents: '0', avg_risk_score: '0.1' }],
            });

        const result = await fraudService.getGlobalMerchantTrust();
        expect(result[0].status).toBe('VERIFIED');
    });

    test('classifies a merchant with high risk/incidents as HIGH_RISK', async () => {
        db.query
            .mockResolvedValueOnce({
                rows: [{ merchant: 'Sketchy Shop', total_transactions: '8', fraud_incidents: '4', avg_risk_score: '0.75' }],
            });

        const result = await fraudService.getGlobalMerchantTrust();
        expect(result[0].status).toBe('HIGH_RISK');
    });

    test('classifies a merchant with too little/mixed data as EVALUATING', async () => {
        db.query
            .mockResolvedValueOnce({
                rows: [{ merchant: 'New Merchant', total_transactions: '2', fraud_incidents: '0', avg_risk_score: '0.1' }],
            });

        const result = await fraudService.getGlobalMerchantTrust();
        expect(result[0].status).toBe('EVALUATING');
    });
});

describe('verifyTransaction', () => {
    test('marks a transaction safe and invalidates the user cache', async () => {
        db.query.mockResolvedValueOnce({ rows: [{ transaction_id: 'tx-1', is_fraud: false }] });

        const result = await fraudService.verifyTransaction('tx-1', 'user-1', 'Confirmed by user');

        expect(result.is_fraud).toBe(false);
        expect(cacheService.invalidateUserCache).toHaveBeenCalledWith('user-1');
    });

    test('throws when the transaction is not found or not owned by the user', async () => {
        db.query.mockResolvedValueOnce({ rows: [] });

        await expect(fraudService.verifyTransaction('tx-x', 'user-1')).rejects.toThrow('Transaction not found or not authorized');
    });
});

describe('blockTarget', () => {
    const makeClient = () => {
        const client = { query: jest.fn().mockResolvedValue({ rowCount: 1, rows: [{ id: 1 }] }), release: jest.fn() };
        db.connect.mockResolvedValue(client);
        return client;
    };

    test('records an ordinary merchant report for review', async () => {
        const client = makeClient();
        const result = await fraudService.blockTarget('merchant', 'Scammy Store', 'Reported fraud', 10, false);
        expect(result).toEqual({ status: 'PENDING_REVIEW', duplicate: false });
        expect(client.query).toHaveBeenCalledWith(
            'SELECT pg_advisory_xact_lock(104389, $1::integer)',
            [10]
        );
        expect(client.query).toHaveBeenCalledWith(
            'INSERT INTO FraudTargetReportAttempts (reporter_id) VALUES ($1)',
            [10]
        );
        expect(client.query).toHaveBeenCalledWith(
            expect.stringContaining('INSERT INTO FraudTargetReports'),
            ['merchant', 'scammy store', 'Reported fraud', 10, 'PENDING_REVIEW', null]
        );
        expect(client.query.mock.calls.some(([sql]) => String(sql).includes('MerchantRegistry'))).toBe(false);
    });

    test('enforces the per-reporter report cap across workers using PostgreSQL', async () => {
        const client = makeClient();
        client.query.mockImplementation(async (sql) => (
            String(sql).includes('SELECT COUNT(*)::integer AS request_count')
                ? { rowCount: 1, rows: [{ request_count: 10 }] }
                : { rowCount: 1, rows: [{ id: 1 }] }
        ));

        await expect(fraudService.blockTarget('merchant', 'Scammy Store', 'Reported fraud', 10, false))
            .rejects.toMatchObject({ code: 'TARGET_REPORT_RATE_LIMIT' });

        expect(client.query).toHaveBeenCalledWith('ROLLBACK');
        expect(client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO FraudTargetReports'))).toBe(false);
        expect(client.release).toHaveBeenCalled();
    });

    test('a privileged report applies a global block', async () => {
        const client = makeClient();
        const result = await fraudService.blockTarget('account', '1234567890', 'Confirmed fraud', 2, true);
        expect(result.status).toBe('CONFIRMED');
        expect(client.query.mock.calls.some(([sql]) => String(sql).includes('FraudTargetReportAttempts'))).toBe(false);
        expect(client.query.mock.calls.some(([sql]) => String(sql).includes('BlacklistedAccounts'))).toBe(true);
    });

    test('rolls back and releases the client when persistence fails', async () => {
        const client = makeClient();
        client.query
            .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] })
            .mockResolvedValueOnce({ rowCount: 0, rows: [] })
            .mockResolvedValueOnce({ rowCount: 1, rows: [{ request_count: 0 }] })
            .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] })
            .mockRejectedValueOnce(new Error('constraint violation'));
        await expect(fraudService.blockTarget('merchant', 'X', 'reason', 10, false)).rejects.toThrow('constraint violation');
        expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
        expect(client.release).toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------
// scoreRisk — the main orchestration function (fully mocked dependencies)
// ---------------------------------------------------------------------------

describe('scoreRisk', () => {
    const baseTransaction = {
        userId: 'user-1',
        transactionId: 'tx-100',
        amount: 250,
        merchant_name: 'Amazon',
        category: 'Shopping',
    };

    test('returns the ML prediction on the happy path', async () => {
        db.query.mockResolvedValue({ rows: [{ transaction_count: '5', average_amount: '100', current_merchants: [] }] });
        cacheService.get.mockResolvedValue(null);
        mlService.scoreTransaction.mockResolvedValue({ riskScore: 0.2, recommendation: 'APPROVE', riskFactors: [] });
        aiService.verifyMerchant.mockResolvedValue({ name: 'Amazon', isVerified: true });

        const result = await fraudService.scoreRisk(baseTransaction);

        expect(result.recommendation).toBe('APPROVE');
        expect(mlService.scoreTransaction).toHaveBeenCalled();
    });

    test('escalates to BLOCK when a scanned URL comes back high-risk', async () => {
        db.query.mockResolvedValue({ rows: [{ transaction_count: '5', average_amount: '100', current_merchants: [] }] });
        cacheService.get.mockResolvedValue(null);
        mlService.scoreTransaction.mockResolvedValue({ riskScore: 0.4, recommendation: 'APPROVE', riskFactors: [] });
        aiService.verifyMerchant.mockResolvedValue({ name: 'Amazon', isVerified: true });
        aiService.scanUrl.mockResolvedValue({ riskScore: 0.9, category: 'phishing' });

        const result = await fraudService.scoreRisk({ ...baseTransaction, contextUrl: 'http://suspicious.link' });

        expect(result.recommendation).toBe('BLOCK');
        expect(result.isFraud).toBe(true);
        expect(result.riskScore).toBeCloseTo(0.75, 2); // 0.4 + 0.35
    });

    test('falls back to a rule-based score when the ML engine throws', async () => {
        db.query.mockResolvedValue({ rows: [{ transaction_count: '5', average_amount: '100', current_merchants: [] }] });
        cacheService.get.mockResolvedValue(null);
        mlService.scoreTransaction.mockRejectedValue(new Error('ML engine unavailable'));
        mlService.fallbackScore.mockReturnValue({ riskScore: 0.5, isFraud: false, recommendation: 'REVIEW' });

        const result = await fraudService.scoreRisk(baseTransaction);

        expect(result.recommendation).toBe('REVIEW');
        expect(result.error).toBe('ML engine unavailable');
        expect(mlService.fallbackScore).toHaveBeenCalled();
    });
});