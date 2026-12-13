const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const ticketController = require('../controllers/ticketController');

const router = express.Router();
router.post('/verify', asyncHandler(ticketController.verifyTicket));

module.exports = router;
