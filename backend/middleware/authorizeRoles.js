const ALLOWED_ROLES = new Set(['admin', 'analyst', 'customer']);

const authorizeRoles = (...permittedRoles) => {
  const allowed = new Set(
    permittedRoles
      .map((role) => String(role).toLowerCase())
      .filter((role) => ALLOWED_ROLES.has(role))
  );

  return (req, res, next) => {
    const role = String(req.user?.role || '').toLowerCase();
    if (!allowed.size || !allowed.has(role)) {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions',
      });
    }

    next();
  };
};

module.exports = authorizeRoles;
