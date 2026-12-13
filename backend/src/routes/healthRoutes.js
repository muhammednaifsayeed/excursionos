const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const healthController = require('../controllers/healthController');

const router = express.Router();
router.get('/', asyncHandler(healthController.getHealth));

module.exports = router;
