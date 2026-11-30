const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');

/**
 * Auth Middleware
 * Protects routes by verifying JWT tokens
 */
const authMiddleware = (req, res, next) => {
  try {
    // 1. Get Authorization header
    const authHeader = req.header('Authorization');
    
    if (!authHeader) {
      return res.status(401).json({ 
        success: false, 
        message: 'Authorization header missing' 
      });
    }

    // 2. Check if token starts with Bearer
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ 
        success: false, 
        message: 'No token, authorization denied' 
      });
    }

    // 3. Extract token
    const token = authHeader.split(' ')[1];

    // 4. Verify JWT token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // 5. Attach user data to request
    req.user = decoded.user;
    
    logger.debug('User authenticated', { userId: req.user.id });
    next();
    
  } catch (err) {
    logger.error('Auth middleware error', { message: err.message });
    
    // Different error messages for different scenarios
    if (err.name === 'JsonWebTokenError') {
      return res.status(401).json({ 
        success: false, 
        message: 'Token is not valid' 
      });
    }
    
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ 
        success: false, 
        message: 'Token has expired' 
      });
    }
    
    return res.status(401).json({ 
      success: false, 
      message: 'Authorization failed' 
    });
  }
};

module.exports = authMiddleware;
