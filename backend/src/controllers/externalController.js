const externalService = require('../services/externalService');
const geoDiscoveryService = require('../services/geoDiscoveryService');

async function getWeather(req, res) {
  const { lat, lng } = req.query;
  const result = await externalService.getLiveWeather(lat, lng);
  res.json({ success: true, ...result });
}

async function getFxRates(req, res) {
  const result = await externalService.getLiveFxRates();
  res.json({ success: true, ...result });
}

async function evaluateRadar(req, res) {
  const result = await externalService.evaluateWeatherRadar(req.body || {});
  res.json({ success: true, ...result });
}

async function searchCity(req, res) {
  const { city } = req.query;
  if (!city) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Query parameter ?city= is required' },
    });
  }
  const result = await geoDiscoveryService.geocodeCity(city);
  if (!result) {
    return res.status(404).json({
      success: false,
      error: { code: 'CITY_NOT_FOUND', message: `No coordinates found for "${city}"` },
    });
  }
  return res.json({ success: true, ...result });
}

module.exports = {
  getWeather,
  getFxRates,
  evaluateRadar,
  searchCity,
};
