const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const controller = require('../controllers/weatherController');
const router = express.Router();
router.get('/status', asyncHandler(controller.status));
router.post('/disrupt', asyncHandler(controller.disrupt));
router.post('/restore', asyncHandler(controller.restore));
module.exports = router;
