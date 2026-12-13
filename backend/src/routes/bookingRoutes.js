const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const { rateLimit } = require('../middleware/rateLimiter');
const bookingController = require('../controllers/bookingController');

const router = express.Router();

router.get('/', asyncHandler(bookingController.listBookings));
router.post(
  '/',
  rateLimit({ windowSeconds: 60, maxRequests: 20, prefix: 'rl:booking' }),
  asyncHandler(bookingController.createBooking)
);
router.get('/user/:userId', asyncHandler(bookingController.getUserBookings));
router.post('/:id/rebook', asyncHandler(bookingController.rebookBooking));
router.post('/:id/refund', asyncHandler(bookingController.refundBooking));
router.get('/:reference', asyncHandler(bookingController.getBookingByReference));
router.get('/', asyncHandler(bookingController.listBookings));
router.post('/:id/cancel', asyncHandler(bookingController.cancelBooking));

module.exports = router;
