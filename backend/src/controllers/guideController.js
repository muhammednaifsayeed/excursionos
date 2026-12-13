const guideService = require('../services/guideService');

async function listGuides(req, res) {
  const result = await guideService.listGuides();
  res.json({ success: true, data: result });
}

async function getGuide(req, res) {
  const result = await guideService.getGuideById(req.params.id);
  res.json({ success: true, data: result });
}

async function authenticateGuide(req, res) {
  const result = await guideService.authenticateGuide(req.body || {});
  res.json({ success: true, data: result });
}

async function updateProfile(req, res) {
  const result = await guideService.updateGuideProfile(req.params.id, req.body || {});
  res.json({ success: true, data: result });
}

async function hireGuide(req, res) {
  const result = await guideService.createGuideHire(req.params.id, req.body || {});
  res.status(201).json({ success: true, data: result });
}

async function applyAsGuide(req, res) {
  const result = await guideService.applyAsGuide({
    fullName: req.body?.full_name,
    email: req.body?.email,
    bio: req.body?.bio,
    languages: req.body?.languages,
    certifications: req.body?.certifications,
    yearsExperience: req.body?.years_experience,
    homeHarbor: req.body?.home_harbor,
    hourlyRateCents: req.body?.hourly_rate_cents,
  });
  res.status(201).json({ success: true, data: result });
}

async function checkIn(req, res) {
  const { guide_id: guideId, tour_id: tourId, lat, lng } = req.body || {};
  if (!guideId || !tourId) {
    const AppError = require('../utils/AppError');
    throw new AppError('guide_id and tour_id are required', 400, 'VALIDATION_ERROR');
  }
  const { withTransaction } = require('../config/postgres');
  const { redis } = require('../config/redis');
  const { enqueueOutboxEvent } = require('../cdc/outboxRelay');
  const logger = require('../utils/logger');
  const { resolveTourAlerts } = require('../services/watchdogState');

  const checkedIn = await withTransaction(async (client) => {
    const assigned = await client.query(
      `SELECT id FROM tours WHERE id::text = $1 AND guide_id::text = $2`,
      [String(tourId), String(guideId)]
    );
    if (!assigned.rowCount) {
      const AppError = require('../utils/AppError');
      throw new AppError('Guide is not assigned to this tour', 404, 'GUIDE_ASSIGNMENT_NOT_FOUND');
    }
    const parameterLat = Number.isFinite(Number(lat)) ? Number(lat) : null;
    const parameterLng = Number.isFinite(Number(lng)) ? Number(lng) : null;
    const schedule = await client.query(
      `UPDATE tour_schedules SET guide_checked_in = TRUE, guide_checked_in_at = NOW(),
         guide_checkin_lat = $2, guide_checkin_lng = $3
       WHERE id = (SELECT id FROM tour_schedules
         WHERE tour_id::text = $1 AND departure_time > NOW() AND status IN ('open', 'full')
         ORDER BY departure_time ASC LIMIT 1 FOR UPDATE)
       RETURNING id, tour_id, departure_time, guide_checked_in_at`,
      [String(tourId), parameterLat, parameterLng]
    );
    if (!schedule.rowCount) {
      const AppError = require('../utils/AppError');
      throw new AppError('No upcoming active schedule found for this tour', 404, 'SCHEDULE_NOT_FOUND');
    }
    await enqueueOutboxEvent(client, {
      aggregateType: 'tour',
      aggregateId: String(tourId),
      eventType: 'guide.checked_in',
      payload: {
        guideId,
        tourId,
        scheduleId: schedule.rows[0].id,
        lat: parameterLat,
        lng: parameterLng,
        checkedInAt: schedule.rows[0].guide_checked_in_at,
      },
    });
    return schedule.rows[0];
  });

  resolveTourAlerts(tourId);
  try {
    await redis.set(`guide:checkin:${tourId}`, JSON.stringify({
      guideId, tourId, scheduleId: checkedIn.id, lat: parameterLat,
      lng: parameterLng, checkedInAt: checkedIn.guide_checked_in_at,
    }), 'EX', 86400);
  } catch (err) {
    logger.error('Guide arrival Redis update failed; check-in CDC event is queued', { error: err.message });
  }
  res.json({ status: 'success', message: 'Arrival verified; safety watchdog disarmed.' });
}

module.exports = {
  listGuides,
  getGuide,
  authenticateGuide,
  updateProfile,
  hireGuide,
  applyAsGuide,
  checkIn,
};
