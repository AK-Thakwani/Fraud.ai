/**
 * Fraud Routes
 */

const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/validationMiddleware');
const fraudController = require('../controllers/fraudController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');

// All routes require authentication
router.use(authMiddleware);

// @route   GET api/fraud/alerts
// @desc    Get unresolved fraud alerts
// @access  Private
router.get('/alerts', asyncHandler(fraudController.getAlerts));

// @route   GET api/fraud/alerts/all
// @desc    Get all alerts (with filters)
// @access  Private
router.get('/alerts/all', asyncHandler(fraudController.getAllAlerts));

// @route   PUT api/fraud/alerts/:id
// @desc    Resolve an alert
// @access  Private
router.put('/alerts/:id', asyncHandler(fraudController.resolveAlert));

// @route   GET api/fraud/analysis/:transactionId
// @desc    Get fraud analysis for a transaction
// @access  Private
router.get('/analysis/:transactionId', asyncHandler(fraudController.getTransactionAnalysis));

// @route   GET api/fraud/risk-score
// @desc    Get user risk score
// @access  Private
router.get('/risk-score', asyncHandler(fraudController.getUserRiskScore));

// @route   GET api/fraud/merchants/trust
// @desc    Get global merchant trust index
// @access  Private
router.get('/merchants/trust', asyncHandler(fraudController.getMerchantTrust));

// @route   POST api/fraud/cooling-off/resolve
// @desc    Resolve an APP scam cooling-off hold (CONFIRM after timer or CANCEL)
// @access  Private
router.post('/cooling-off/resolve', asyncHandler(fraudController.resolveCoolingOff));

// @route   GET api/fraud/intelligence-summary
// @desc    Get live drift & 2026 protection telemetry
// @access  Private
router.get('/intelligence-summary', authorizeRoles('admin', 'analyst'), asyncHandler(fraudController.getIntelligenceSummary));

module.exports = router;
