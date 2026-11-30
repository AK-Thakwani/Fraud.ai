/**
 * User Routes
 * User profile and account management
 */

const express = require('express');
const router = express.Router();
const { asyncHandler } = require('../middleware/validationMiddleware');
const authMiddleware = require('../middleware/authMiddleware');
const userController = require('../controllers/userController');

// All routes require authentication
router.use(authMiddleware);

// @route   GET api/users/profile
// @desc    Get current user profile
// @access  Private
router.get('/profile', asyncHandler(userController.getProfile));

// @route   PUT api/users/profile
// @desc    Update current user profile
// @access  Private
router.put('/profile', asyncHandler(userController.updateProfile));

// @route   GET api/users/:id
// @desc    Get user by ID (public profile)
// @access  Private
router.get('/:id', asyncHandler(userController.getUserById));

// @route   PUT api/users/password/change
// @desc    Change password
// @access  Private
router.put('/password/change', asyncHandler(userController.changePassword));

module.exports = router;
