const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/validationMiddleware');
const authMiddleware = require('../middleware/authMiddleware');
const biometricsMiddleware = require('../middleware/biometricsMiddleware');
const { addTransaction, getTransactions, getTransactionById, deleteTransaction, processISO20022Transaction } = require('../controllers/transactionController');

// @route   POST api/transactions
// @desc    Add a transaction; Idempotency-Key optionally protects client retries
// @access  Private
router.post('/', authMiddleware, biometricsMiddleware, asyncHandler(addTransaction));

// @route   POST api/transactions/iso20022
// @desc    Ingest ISO 20022 pacs.008 XML; Idempotency-Key optionally protects retries
// @access  Private
router.post('/iso20022', authMiddleware, asyncHandler(processISO20022Transaction));

// @route   GET api/transactions
// @desc    Get all transactions for user
// @access  Private
router.get('/', authMiddleware, asyncHandler(getTransactions));

// @route   GET api/transactions/:id
// @desc    Get a specific transaction
// @access  Private
router.get('/:id', authMiddleware, asyncHandler(getTransactionById));

// @route   DELETE api/transactions/:id
// @desc    Delete a specific transaction
// @access  Private
router.delete('/:id', authMiddleware, asyncHandler(deleteTransaction));

module.exports = router;
