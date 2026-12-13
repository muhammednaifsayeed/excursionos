const bookingService = require('../services/bookingService');

async function createBooking(req, res) {
  const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey || null;
  const result = await bookingService.createBooking({
    ...req.body,
    idempotencyKey,
  });

  res.status(result.idempotentReplay ? 200 : 201).json({
    success: true,
    data: result.booking,
    idempotentReplay: result.idempotentReplay,
  });
}

async function cancelBooking(req, res) {
  const result = await bookingService.cancelBooking(req.params.id, req.body?.reason);
  res.json({ success: true, data: result });
}

async function rebookBooking(req, res) {
  const result = await bookingService.rebookBooking(req.params.id, {
    newTourId: req.body?.new_tour_id,
    slot: req.body?.slot,
  });
  res.json({
    success: true,
    booking: result.booking,
    new_hmac_token: result.newHmacToken,
  });
}

async function refundBooking(req, res) {
  const result = await bookingService.refundBooking(req.params.id);
  res.json({
    success: true,
    status: result.status,
    refund_ref: result.refundRef,
  });
}

async function getBookingByReference(req, res) {
  const result = await bookingService.getBookingByReference(req.params.reference);
  res.json({ success: true, data: result });
}

async function getUserBookings(req, res) {
  const result = await bookingService.getBookingsByUser(req.params.userId);
  res.json({ success: true, data: result });
}

async function listBookings(req, res) {
  const result = await bookingService.listAllBookings(req.query.operator_license || null);
  res.json({ success: true, data: result });
}

module.exports = {
  createBooking,
  cancelBooking,
  rebookBooking,
  refundBooking,
  getBookingByReference,
  getUserBookings,
  listBookings,
};
