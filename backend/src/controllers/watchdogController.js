const { getActiveAlerts } = require('../services/watchdogState');

function getWatchdogStatus(req, res) {
  res.json({ success: true, data: getActiveAlerts() });
}

module.exports = { getWatchdogStatus };
