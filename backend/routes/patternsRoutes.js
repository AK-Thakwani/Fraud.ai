/**
 * Spending Patterns Routes
 */

const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/validationMiddleware');
const patternsController = require('../controllers/patternsController');
const authMiddleware = require('../middleware/authMiddleware');

// All routes require authentication
router.use(authMiddleware);

// @route   GET api/patterns
// @desc    Get all spending patterns
// @access  Private
router.get('/', asyncHandler(patternsController.getSpendingPatterns));

// @route   GET api/patterns/analytics
// @desc    Get spending analytics for timeframe
// @access  Private
router.get('/analytics', asyncHandler(patternsController.getSpendingAnalytics));

// @route   GET api/patterns/top
// @desc    Get top spending categories
// @access  Private
router.get('/top', asyncHandler(patternsController.getTopCategories));

// @route   POST api/patterns
// @desc    Create new spending pattern
// @access  Private
router.post('/', asyncHandler(patternsController.createPattern));

// @route   POST api/patterns/deep-scan
// @desc    Perform intensive pattern discovery using Data Parallelism
// @access  Private
router.post('/deep-scan', asyncHandler(require('../controllers/patternController').triggerDeepScan));

module.exports = router;
