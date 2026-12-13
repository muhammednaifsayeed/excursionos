const bookingService = require('../services/bookingService');

async function verifyTicket(req, res) {
  const result = await bookingService.verifyTicket(req.body?.booking_ref, req.body?.token);
  res.json(result);
}

module.exports = { verifyTicket };
