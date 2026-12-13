const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const logger = require('./utils/logger');
const { asyncHandler } = require('./middleware/errorHandler');
const healthController = require('./controllers/healthController');

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info(`${req.method} ${req.originalUrl}`, {
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
});

app.get('/', (req, res) => {
  res.json({
    service: 'ExcursionOS Express BFF',
    version: '1.0.0',
    endpoints: [
      '/api/health',
      '/api/tours',
      '/api/bookings',
      '/api/guides',
      '/api/reviews',
      '/api/events/audit',
    ],
  });
});

app.get('/health', asyncHandler(healthController.getHealth));

app.use('/api/v1', routes);
app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
