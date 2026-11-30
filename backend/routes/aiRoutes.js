const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/authMiddleware');

/**
 * AI Neural Sentinel Routes
 */

// POST /api/ai/chat - Stream chat with investigator
router.post('/chat', authMiddleware, aiController.chat);

// GET /api/ai/verify-merchant/:merchantName - Manual merchant audit
router.get('/verify-merchant/:merchantName', authMiddleware, aiController.verifyMerchant);

// GET /api/ai/metrics - Get model metrics
router.get('/metrics', authMiddleware, aiController.getMetrics);

// POST /api/ai/validate-target - Forensic audit of account/card/wallet
router.post('/validate-target', authMiddleware, aiController.validateTarget);

// POST /api/ai/scan-url - Scan URL for phishing
router.post('/scan-url', authMiddleware, aiController.scanUrl);

// POST /api/ai/scan-message - Scan text message for spam/phishing
router.post('/scan-message', authMiddleware, aiController.scanMessage);

// POST /api/ai/verify-transaction - Manually verify a transaction
router.post('/verify-transaction', authMiddleware, aiController.verifyTransaction);

// POST /api/ai/block-target - Block merchant or account
router.post('/block-target', authMiddleware, aiController.blockTarget);

// GET /api/ai/export-sar/:transactionId - Generate formal FinCEN SAR Report
router.get('/export-sar/:transactionId', authMiddleware, aiController.exportSAR);

module.exports = router;
