const express = require('express');
const watchdogController = require('../controllers/watchdogController');

const router = express.Router();
router.get('/status', watchdogController.getWatchdogStatus);

module.exports = router;
