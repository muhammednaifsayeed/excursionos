const crypto = require('crypto');
const AppError = require('../utils/AppError');

function requireAdminKey(req, res, next) {
  // Local demo access keeps the evaluator HUD usable without a .env file.
  // Production deployments must always provide an explicit ADMIN_API_KEY.
  const configuredKey = process.env.ADMIN_API_KEY ||
    (process.env.NODE_ENV === 'production' ? null : 'excursionos-admin-2026');
  if (!configuredKey) {
    return next(new AppError('Admin API is not configured', 503, 'ADMIN_AUTH_NOT_CONFIGURED'));
  }
  const suppliedKey = req.get('x-admin-key') || '';
  const configured = Buffer.from(configuredKey);
  const supplied = Buffer.from(suppliedKey);
  if (configured.length !== supplied.length || !crypto.timingSafeEqual(configured, supplied)) {
    return next(new AppError('Admin authorization required', 401, 'UNAUTHORIZED'));
  }
  return next();
}

module.exports = { requireAdminKey };
