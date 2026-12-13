const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const eventController = require('../controllers/eventController');

const router = express.Router();

router.get('/audit', asyncHandler(eventController.getAuditLogs));

module.exports = router;
