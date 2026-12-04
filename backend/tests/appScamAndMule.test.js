/**
 * Unit tests for 2026 APP Scam Coercion & Mule Graph Topology services.
 */

jest.mock('../config/db');
jest.mock('../services/cacheService');
jest.mock('../services/mlService');
jest.mock('../utils/logger');
jest.mock('../repositories/holdRepository');

const db = require('../config/db');
const cacheService = require('../services/cacheService');
const mlService = require('../services/mlService');
const holdRepository = require('../repositories/holdRepository');
const appScamService = require('../services/appScamService');
const muleGraphService = require('../services/muleGraphService');

beforeEach(() => {
  jest.clearAllMocks();
  cacheService.CACHE_KEYS = {
    COOLING_OFF: (userId, txId) => `cooling_off:${userId}:${txId}`,
  };
  cacheService.CACHE_EXPIRY = { COOLING_OFF: 900 };
  holdRepository.insertHold.mockImplementation(async (hold) => hold);
  holdRepository.resolveHold.mockReset();
});

describe('appScamService', () => {
  test('flags REMOTE_ACCESS_COERCION from scam text while client call signals remain advisory', () => {
    const assessment = appScamService.evaluateAppScamRisk(
      {
        amount: 250000,
        currency: 'PKR',
        merchant_name: 'Local Shop',
        is_on_call: true,
        is_in_contacts: false,
        contextMessage: 'Please open AnyDesk and move funds to safe account',
      },
      {
        biometricsRisk: {
          score: 0.45,
          flags: ['Active Remote Access Tool (RAT/TeamViewer/AnyDesk) detected on client device'],
          hasCoercionRisk: true,
        },
        msgResult: { riskScore: 0.5 },
        urlResult: { riskScore: 0.6, category: 'phishing' },
        mlRiskScore: 0.62,
        hour: 14,
      }
    );

    expect(assessment.typology).toBe('REMOTE_ACCESS_COERCION');
    expect(assessment.coercionScore).toBeGreaterThanOrEqual(0.45);
    expect(assessment.coolingOff.required).toBe(true);
    expect(assessment.coolingOff.holdSeconds).toBe(60);
    expect(assessment.coolingOff.questions.length).toBeGreaterThanOrEqual(3);
    expect(assessment.expectedLoss).toBeGreaterThan(0);
    expect(assessment.currency).toBe('PKR');
    expect(assessment.signals).toContain(
      'Client-reported device/call context is unverified and was not used as a scoring signal'
    );
    expect(assessment.psr5050LiabilityShare).toBeCloseTo(assessment.expectedLoss * 0.5, 2);
  });

  test('client call assertions and large raw amounts cannot trigger an APP hold', () => {
    const assessment = appScamService.evaluateAppScamRisk({
      amount: 100000000,
      currency: 'PKR',
      is_on_call: true,
      contextMessage: 'first shirts thirsty policy',
      merchant_name: 'Crypto Exchange',
    }, { hour: 12, mlRiskScore: 0.99 });

    expect(assessment.coercionScore).toBe(0);
    expect(assessment.coolingOff.required).toBe(false);
  });

  test('matches Roman Urdu scam phrases at word boundaries, not substrings', () => {
    const phrase = appScamService.evaluateAppScamRisk(
      { contextMessage: 'OTP share karo warna account band ho jayega' },
      { hour: 12 }
    );
    const substring = appScamService.evaluateAppScamRisk(
      { contextMessage: 'first policy shirts' },
      { hour: 12 }
    );

    expect(phrase.typology).toBe('BANK_IMPERSONATION_VISHING');
    expect(phrase.coercionScore).toBeGreaterThan(0);
    expect(substring.coercionScore).toBe(0);
  });

  test('uses the Pakistan overnight window when no hour is supplied', () => {
    jest.useFakeTimers().setSystemTime(new Date('2025-01-01T20:30:00.000Z'));
    const assessment = appScamService.evaluateAppScamRisk({});
    jest.useRealTimers();

    expect(assessment.signals).toContain('High-risk overnight transfer window (01:00-05:00)');
  });

  test('uses the longer configured friction window only when combined evidence crosses its threshold', () => {
    const assessment = appScamService.evaluateAppScamRisk(
      { contextMessage: 'Please open AnyDesk and verify OTP' },
      {
        hour: 2,
        msgResult: { riskScore: 0.5 },
        urlResult: { riskScore: 0.6 },
      }
    );

    expect(assessment.coercionScore).toBeGreaterThanOrEqual(0.5);
    expect(assessment.coolingOff.holdSeconds).toBe(180);
  });

  test('untrusted client biometrics cannot trigger coercion holds by themselves', () => {
    const assessment = appScamService.evaluateAppScamRisk(
      { amount: 250, merchant_name: 'Local Shop', is_on_call: false, is_in_contacts: true },
      {
        biometricsRisk: {
          score: 0.99,
          flags: ['Client reported remote-access activity (unverified)'],
          hasCoercionRisk: true,
        },
        mlRiskScore: 0.1,
        hour: 11,
      }
    );

    expect(assessment.coercionScore).toBe(0);
    expect(assessment.coolingOff.required).toBe(false);
  });

  test('does not require cooling-off for routine low-risk purchase', () => {
    const assessment = appScamService.evaluateAppScamRisk(
      {
        amount: 18,
        merchant_name: 'Local Bakery',
        is_on_call: false,
        is_in_contacts: true,
      },
      {
        biometricsRisk: { score: 0, flags: [], hasCoercionRisk: false },
        mlRiskScore: 0.12,
        hour: 11,
      }
    );

    expect(assessment.typology).toBe('NONE');
    expect(assessment.coolingOff.required).toBe(false);
    expect(assessment.coolingOff.holdSeconds).toBe(0);
  });

  test('resolves from the durable repository on a cache miss and permits immediate CANCEL', async () => {
    cacheService.get.mockResolvedValue(null);
    holdRepository.resolveHold.mockResolvedValue({
      userId: 'u1',
      transactionId: 'tx-99',
      status: 'CANCELLED_BY_USER',
      unlockAt: new Date(Date.now() + 90000).toISOString(),
    });

    const cancelled = await appScamService.resolveCoolingOffHold('u1', 'tx-99', 'CANCEL', ['Yes, caller pressured me']);
    expect(cancelled.status).toBe('CANCELLED_BY_USER');
    expect(holdRepository.resolveHold).toHaveBeenCalledWith(
      'u1',
      'tx-99',
      'CANCEL',
      ['Yes, caller pressured me']
    );
    expect(cacheService.get).not.toHaveBeenCalled();
    expect(cacheService.set).toHaveBeenCalled();
  });

  test('persists a required hold before attempting the optional cache write', async () => {
    const persistedHold = { userId: 'u1', transactionId: 'tx-100', status: 'PENDING_COOLING_OFF' };
    holdRepository.insertHold.mockResolvedValue(persistedHold);
    cacheService.set.mockResolvedValue(false);

    const result = await appScamService.createCoolingOffHold('u1', 'tx-100', {
      typology: 'SOCIAL_ENGINEERING_PRESSURE',
      coercionScore: 0.6,
      expectedLoss: 120,
      coolingOff: { required: true, holdSeconds: 60, unlockAt: new Date(Date.now() + 60000).toISOString() },
    });

    expect(result).toBe(persistedHold);
    expect(holdRepository.insertHold).toHaveBeenCalledTimes(1);
    expect(cacheService.get).not.toHaveBeenCalled();
  });
});

describe('muleGraphService', () => {
  test('detects FAN_IN_BURST and SMURFING_SPLIT topologies', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ unique_senders: '6', tx_count: '9', total_inflow: '4200' }] })
      .mockResolvedValueOnce({ rows: [{ split_count: '3', split_total: '1400' }] });

    const res = await muleGraphService.detectFanInAndSmurfing({
      userId: 'u1',
      merchantName: 'Rapid Cashout Hub',
      amount: 450,
      currency: 'PKR',
      merchantWebTrust: 0.4,
    });

    expect(res.topologyFlags).toEqual(['FAN_IN_BURST', 'SMURFING_SPLIT']);
    expect(res.riskBoost).toBe(0.45);
    expect(res.fanInSenders).toBe(6);
    expect(res.recentSplitCount).toBe(3);
  });

  test('returns zero boost for normal merchant traffic', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ unique_senders: '1', tx_count: '1', total_inflow: '25' }] })
      .mockResolvedValueOnce({ rows: [{ split_count: '0', split_total: '0' }] });

    const res = await muleGraphService.detectFanInAndSmurfing({
      userId: 'u1',
      merchantName: 'Coffee Shop',
      amount: 25,
      merchantWebTrust: 0.9,
    });

    expect(res.topologyFlags).toEqual([]);
    expect(res.riskBoost).toBe(0);
  });

  test('uses trained ML mule prediction when available and suppresses kameti look-alikes', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ unique_senders: '5', tx_count: '10', total_inflow: '50000' }] })
      .mockResolvedValueOnce({ rows: [{ split_count: '1', split_total: '5000' }] });
    mlService.scoreMule.mockResolvedValueOnce({
      muleProbability: 0.96,
      isMule: true,
      predictedTypology: 'fan_in_fan_out',
      typologyConfidence: 0.94,
    });

    const muleRes = await muleGraphService.detectFanInAndSmurfing({
      userId: 'u1',
      merchantName: 'Suspect Hub',
      amount: 5000,
      currency: 'PKR',
    });
    expect(muleRes.topologyFlags).toEqual(['ML_MULE_FAN_IN_FAN_OUT']);
    expect(muleRes.riskBoost).toBeCloseTo(0.432, 3);

    db.query
      .mockResolvedValueOnce({ rows: [{ unique_senders: '12', tx_count: '12', total_inflow: '120000' }] })
      .mockResolvedValueOnce({ rows: [{ split_count: '0', split_total: '0' }] });
    mlService.scoreMule.mockResolvedValueOnce({
      muleProbability: 0.65,
      isMule: false,
      predictedTypology: 'kameti',
      typologyConfidence: 0.91,
    });

    const kametiRes = await muleGraphService.detectFanInAndSmurfing({
      userId: 'u2',
      merchantName: 'Monthly Kameti Pool',
      amount: 10000,
      currency: 'PKR',
    });
    expect(kametiRes.topologyFlags).toEqual([]);
    expect(kametiRes.riskBoost).toBe(0);
  });

  test('clusters 2-hop linked users, devices, and merchants into a Mule Ring Cluster', async () => {
    db.query.mockResolvedValueOnce({
      rows: [
        { user_id: 'u1', ip_address: '10.0.0.1', device_id: 'dev-A', merchant_name: 'Hub-X' },
        { user_id: 'u2', ip_address: '10.0.0.2', device_id: 'dev-A', merchant_name: 'Hub-Y' },
        { user_id: 'u3', ip_address: '10.0.0.3', device_id: 'dev-B', merchant_name: 'Hub-Y' },
      ],
    });

    const cluster = await muleGraphService.clusterMuleRing({
      userId: 'u1',
      ipAddress: '10.0.0.1',
      deviceId: 'dev-A',
      merchantName: 'Hub-X',
    });

    expect(cluster.isRingCluster).toBe(true);
    expect(cluster.clusterSize).toBe(3);
    expect(cluster.linkedUsers).toEqual(expect.arrayContaining(['u2', 'u3']));
    expect(cluster.clusterId).toMatch(/^ring_/);
    expect(cluster.clusterRiskScore).toBeGreaterThan(0.5);
  });
});
