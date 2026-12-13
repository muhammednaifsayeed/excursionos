const { redis } = require('../config/redis');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

function rateLimit({ windowSeconds = 60, maxRequests = 30, prefix = 'rl' } = {}) {
  return async (req, res, next) => {
    const identifier = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const key = `${prefix}:${identifier}`;

    try {
      const current = await redis.incr(key);
      if (current === 1) {
        await redis.expire(key, windowSeconds);
      }

      res.setHeader('X-RateLimit-Limit', maxRequests);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - current));

      if (current > maxRequests) {
        return next(
          new AppError('Too many requests, please try again later.', 429, 'RATE_LIMITED')
        );
      }
      return next();
    } catch (err) {
      // Fail open if Redis is temporarily unavailable
      logger.warn('Rate limiter bypassed due to Redis error', { error: err.message });
      return next();
    }
  };
}

module.exports = {
  rateLimit,
};
