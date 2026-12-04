const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/authorizeRoles');
const { targetReportLimiter } = require('../middleware/rateLimiter');

/**
 * AI Neural Sentinel Routes
 */

// POST /api/ai/chat - Stream chat with investigator
router.post('/chat', authMiddleware, aiController.chat);

// GET /api/ai/verify-merchant/:merchantName - Manual merchant audit
router.get('/verify-merchant/:merchantName', authMiddleware, aiController.verifyMerchant);

// GET /api/ai/metrics - Get model metrics
router.get('/metrics', authMiddleware, authorizeRoles('admin', 'analyst'), aiController.getMetrics);

// POST /api/ai/validate-target - Forensic audit of account/card/wallet
router.post('/validate-target', authMiddleware, aiController.validateTarget);

// POST /api/ai/scan-url - Scan URL for phishing
router.post('/scan-url', authMiddleware, aiController.scanUrl);

// POST /api/ai/scan-message - Scan text message for spam/phishing
router.post('/scan-message', authMiddleware, aiController.scanMessage);

// POST /api/ai/verify-transaction - Manually verify a transaction
router.post('/verify-transaction', authMiddleware, authorizeRoles('admin', 'analyst'), aiController.verifyTransaction);

// POST /api/ai/block-target - Block merchant or account
router.post('/block-target', authMiddleware, targetReportLimiter, aiController.blockTarget);

// Analyst review queue for user-submitted target reports
router.get('/target-reports', authMiddleware, authorizeRoles('admin', 'analyst'), aiController.getTargetReports);
router.patch('/target-reports/:reportId', authMiddleware, authorizeRoles('admin', 'analyst'), aiController.reviewTargetReport);

// GET /api/ai/export-sar/:transactionId - Generate formal FinCEN SAR Report
router.get('/export-sar/:transactionId', authMiddleware, authorizeRoles('admin', 'analyst'), aiController.exportSAR);

module.exports = router;
