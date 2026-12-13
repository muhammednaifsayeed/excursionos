const express = require('express');
const healthRoutes = require('./healthRoutes');
const tourRoutes = require('./tourRoutes');
const bookingRoutes = require('./bookingRoutes');
const guideRoutes = require('./guideRoutes');
const reviewRoutes = require('./reviewRoutes');
const eventRoutes = require('./eventRoutes');
const { externalRouter, weatherRouter, geoRouter } = require('./externalRoutes');
const ticketRoutes = require('./ticketRoutes');
const legacyRoutes = require('./legacyRoutes');
const watchdogRoutes = require('./watchdogRoutes');
const adminRoutes = require('./adminRoutes');
const agencyRoutes = require('./agencyRoutes');
const weatherControlRoutes = require('./weatherControlRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/tours', tourRoutes);
router.use('/bookings', bookingRoutes);
router.use('/guides', guideRoutes);
// Keep the singular legacy guide endpoint available for existing guide clients.
router.use('/guide', guideRoutes);
router.use('/tickets', ticketRoutes);
router.use('/legacy', legacyRoutes);
router.use('/watchdog', watchdogRoutes);
router.use('/admin', adminRoutes);
router.use('/reviews', reviewRoutes);
router.use('/events', eventRoutes);
router.use('/external', externalRouter);
router.use('/weather', weatherRouter);
router.use('/weather', weatherControlRoutes);
router.use('/agencies', agencyRoutes);
router.use('/geo', geoRouter);

module.exports = router;
