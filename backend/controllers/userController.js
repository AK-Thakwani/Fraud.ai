/**
 * User Controller
 * Handles user profile endpoints
 * 
 * Cache Integration: 
 * - READ endpoints: Check cache first, fallback to DB
 * - WRITE endpoints: Update DB, then invalidate cache
 */

const userService = require('../services/userService');
const cacheService = require('../services/cacheService');
const validators = require('../utils/validators');
const { sendSuccess, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * GET /api/users/profile
 * Retrieve current user's profile with cache
 * Cache TTL: 30 minutes
 */
exports.getProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const cacheKey = cacheService.CACHE_KEYS.USER_PROFILE(userId);

    // Step 1: Try to get from cache
    let user = await cacheService.get(cacheKey);
    
    if (user) {
      logger.debug(`💾 Cache HIT: User profile ${userId}`);
      return sendSuccess(res, 'User profile retrieved (cached)', user);
    }

    logger.debug(`💾 Cache MISS: User profile ${userId}`);

    // Step 2: Get from database
    user = await userService.getUserProfile(userId);

    // Step 3: Store in cache for 30 minutes
    await cacheService.set(
      cacheKey, 
      user, 
      cacheService.CACHE_EXPIRY.USER_PROFILE
    );

    sendSuccess(res, 'User profile retrieved', user);
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/users/profile
 * Update current user's profile
 * Invalidates cache after update
 */
exports.updateProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { name, email } = req.body;

    // Validate input
    const validation = validators.validateUpdateProfile({ name, email });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    // Update in database
    const user = await userService.updateUserProfile(userId, { name, email });

    // Invalidate profile cache
    await cacheService.del(cacheService.CACHE_KEYS.USER_PROFILE(userId));
    logger.debug(`🗑️  Cache invalidated: User profile ${userId}`);

    sendSuccess(res, 'User profile updated', user);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/users/:id
 * Retrieve a user by ID with cache
 * Cache TTL: 30 minutes
 */
exports.getUserById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || isNaN(id)) {
      return sendError(res, 'Invalid user ID', 400);
    }
    if (String(id) !== String(req.user.id)) {
      return sendError(res, 'User not found', 404);
    }

    const cacheKey = cacheService.CACHE_KEYS.USER_PROFILE(id);

    // Step 1: Try to get from cache
    let user = await cacheService.get(cacheKey);
    
    if (user) {
      logger.debug(`💾 Cache HIT: User ${id}`);
      return sendSuccess(res, 'User retrieved (cached)', user);
    }

    logger.debug(`💾 Cache MISS: User ${id}`);

    // Step 2: Get from database
    user = await userService.getUserById(id);

    // Step 3: Store in cache for 30 minutes
    await cacheService.set(
      cacheKey, 
      user, 
      cacheService.CACHE_EXPIRY.USER_PROFILE
    );

    sendSuccess(res, 'User retrieved', user);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/users/change-password
 * Change user password
 * Invalidates cache after update
 */
exports.changePassword = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { oldPassword, newPassword } = req.body;

    // Validate input
    const validation = validators.validateChangePassword({ oldPassword, newPassword });
    if (!validation.isValid) {
      return sendError(res, validation.errors.join(', '), 400);
    }

    // Change password in database
    await userService.changePassword(userId, oldPassword, newPassword);

    // Invalidate profile cache (password is part of auth)
    await cacheService.del(cacheService.CACHE_KEYS.USER_PROFILE(userId));
    logger.debug(`🗑️  Cache invalidated: User profile ${userId}`);

    sendSuccess(res, 'Password changed successfully');
  } catch (err) {
    next(err);
  }
};
