const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const controller = require('../controllers/agencyController');
const router = express.Router();
router.get('/', asyncHandler(controller.list));
module.exports = router;
