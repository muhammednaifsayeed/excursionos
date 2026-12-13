const logger = require('../utils/logger');
const AppError = require('../utils/AppError');

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Internal server error';
  let details = err.details || null;

  // PostgreSQL unique violation
  if (err.code === '23505') {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'Duplicate resource conflict';
    details = err.detail || null;
  }

  // PostgreSQL foreign key / check constraint
  if (err.code === '23503' || err.code === '23514') {
    statusCode = 400;
    code = 'CONSTRAINT_VIOLATION';
    details = err.detail || null;
  }

  // Mongoose validation / cast error
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
  }

  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      path: req.originalUrl,
      method: req.method,
      error: err.message,
      stack: err.stack,
    });
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
}

module.exports = {
  asyncHandler,
  notFoundHandler,
  errorHandler,
};
