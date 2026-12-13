const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const externalController = require('../controllers/externalController');

const externalRouter = express.Router();
externalRouter.get('/weather', asyncHandler(externalController.getWeather));
externalRouter.get('/fx-rates', asyncHandler(externalController.getFxRates));

const weatherRouter = express.Router();
weatherRouter.post('/evaluate-radar', asyncHandler(externalController.evaluateRadar));

const geoRouter = express.Router();
geoRouter.get('/search', asyncHandler(externalController.searchCity));

module.exports = {
  externalRouter,
  weatherRouter,
  geoRouter,
};
