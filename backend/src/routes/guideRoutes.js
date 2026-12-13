const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const guideController = require('../controllers/guideController');

const router = express.Router();

router.post('/apply', asyncHandler(guideController.applyAsGuide));
router.post('/auth', asyncHandler(guideController.authenticateGuide));
router.post('/checkin', asyncHandler(guideController.checkIn));
router.get('/', asyncHandler(guideController.listGuides));
router.post('/:id/bookings', asyncHandler(guideController.hireGuide));
router.put('/:id/profile', asyncHandler(guideController.updateProfile));
router.get('/:id', asyncHandler(guideController.getGuide));

module.exports = router;
