const crypto = require('crypto');
const { query, withTransaction } = require('../config/postgres');
const { acquireLock, releaseLock, delCachePattern } = require('../config/redis');
const { enqueueOutboxEvent } = require('../cdc/outboxRelay');
const AppError = require('../utils/AppError');

const HMAC_SECRET = process.env.HMAC_SECRET || 'excursionos-secret-key-2026';

function createBookingHmac(bookingReference, tourId, passengerName, seats) {
  const message = `${bookingReference}:${tourId}:${passengerName}:${seats}`;
  return crypto.createHmac('sha256', HMAC_SECRET).update(message).digest('hex');
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function generateBookingReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `EXC-${datePart}-${randomPart}`;
}

async function getBookingWithTour(bookingId) {
  const { rows } = await query(
    `SELECT
       b.*, t.title, t.title AS tour_title, t.category,
       (t.guide_id IS NOT NULL) AS is_guided,
       t.lat, t.lng, t.image_url, t.harbor_or_meeting_point,
       t.operator_license, t.agency_name
     FROM bookings b
     LEFT JOIN tours t ON t.id = b.tour_id
     WHERE b.id = $1`,
    [bookingId]
  );
  return rows[0] || null;
}

async function createBooking({
  tourId,
  scheduleId,
  userId,
  passengerName,
  passengerEmail,
  tourTitle,
  priceCents,
  guestCount = 1,
  specialRequests = null,
  idempotencyKey = null,
}) {
  if (!tourId || (!userId && !passengerEmail) || guestCount < 1) {
    throw new AppError(
      'tourId, user identifier, and valid guestCount are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  let resolvedTourId = tourId;
  let resolvedScheduleId = scheduleId;

  // Resolve OSM slug or non-UUID tourId to PostgreSQL UUID
  if (!UUID_REGEX.test(resolvedTourId)) {
    const existingTour = await query('SELECT id FROM tours WHERE slug = $1', [resolvedTourId]);
    if (existingTour.rows.length > 0) {
      resolvedTourId = existingTour.rows[0].id;
    } else {
      const inserted = await query(
        `INSERT INTO tours (
           slug, title, category, location, harbor_or_meeting_point,
           duration_minutes, price_cents, currency, max_capacity, is_active
         ) VALUES ($1, $2, 'sightseeing', 'Nearby Landmark', $2, 90, $3, 'USD', 20, TRUE)
         ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title
         RETURNING id`,
        [resolvedTourId, (tourTitle || resolvedTourId).slice(0, 195), Number(priceCents || 1500)]
      );
      resolvedTourId = inserted.rows[0].id;
    }
  }

  // Resolve non-UUID scheduleId to an open schedule for resolvedTourId
  if (!resolvedScheduleId || !UUID_REGEX.test(resolvedScheduleId)) {
    const openSched = await query(
      `SELECT id FROM tour_schedules
       WHERE tour_id = $1 AND status = 'open' AND departure_time > NOW()
       ORDER BY departure_time ASC
       LIMIT 1`,
      [resolvedTourId]
    );
    if (openSched.rows.length > 0) {
      resolvedScheduleId = openSched.rows[0].id;
    } else {
      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
      tomorrow.setMinutes(0, 0, 0);
      const createdSched = await query(
        `INSERT INTO tour_schedules (tour_id, departure_time, available_seats, booked_seats, status)
         VALUES ($1, $2, 20, 0, 'open')
         ON CONFLICT (tour_id, departure_time) DO UPDATE SET available_seats = tour_schedules.available_seats
         RETURNING id`,
        [resolvedTourId, tomorrow.toISOString()]
      );
      resolvedScheduleId = createdSched.rows[0].id;
    }
  }

  let normalizedPassengerName = (passengerName || 'Excursion Traveler').trim();
  let resolvedUserId = userId;
  if (!resolvedUserId || !UUID_REGEX.test(resolvedUserId)) {
    const email = (passengerEmail || 'traveler@excursionos.io').trim().toLowerCase();
    const fullName = normalizedPassengerName;
    const userRes = await query(
      `INSERT INTO users (full_name, email, role)
       VALUES ($1, $2, 'traveler')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [fullName, email]
    );
    resolvedUserId = userRes.rows[0].id;
  } else {
    const userRes = await query('SELECT full_name FROM users WHERE id = $1', [resolvedUserId]);
    if (!userRes.rows.length) {
      throw new AppError('Traveler account not found', 404, 'USER_NOT_FOUND');
    }
    normalizedPassengerName = userRes.rows[0].full_name;
  }

  // Idempotency check
  if (idempotencyKey) {
    const existing = await query('SELECT id FROM bookings WHERE idempotency_key = $1', [
      idempotencyKey,
    ]);
    if (existing.rows.length > 0) {
      return {
        booking: await getBookingWithTour(existing.rows[0].id),
        idempotentReplay: true,
      };
    }
  }

  // Acquire distributed Redis lock on schedule to prevent concurrent seat overselling
  const lockKey = `lock:schedule:${resolvedScheduleId}`;
  const lockToken = await acquireLock(lockKey, 5000);
  if (!lockToken) {
    throw new AppError(
      'Schedule is currently being booked by another traveler. Please retry.',
      409,
      'SCHEDULE_LOCKED'
    );
  }

  try {
    const booking = await withTransaction(async (client) => {
      // Lock schedule row in PostgreSQL
      const scheduleRes = await client.query(
        `SELECT ts.*, t.price_cents, t.currency, t.title AS tour_title
         FROM tour_schedules ts
         JOIN tours t ON t.id = ts.tour_id
         WHERE ts.id = $1 AND ts.tour_id = $2
         FOR UPDATE OF ts`,
        [resolvedScheduleId, resolvedTourId]
      );

      if (scheduleRes.rows.length === 0) {
        throw new AppError('Tour schedule not found', 404, 'SCHEDULE_NOT_FOUND');
      }

      const schedule = scheduleRes.rows[0];
      if (schedule.status !== 'open') {
        throw new AppError(
          `Schedule is not open for booking (status: ${schedule.status})`,
          409,
          'SCHEDULE_CLOSED'
        );
      }
      if (schedule.available_seats < guestCount) {
        throw new AppError(
          `Only ${schedule.available_seats} seat(s) remaining`,
          409,
          'INSUFFICIENT_SEATS'
        );
      }

      const nextAvailable = schedule.available_seats - guestCount;
      const nextBooked = schedule.booked_seats + guestCount;
      const nextStatus = nextAvailable === 0 ? 'full' : 'open';

      await client.query(
        `UPDATE tour_schedules
         SET available_seats = $1, booked_seats = $2, status = $3, version = version + 1
         WHERE id = $4`,
        [nextAvailable, nextBooked, nextStatus, resolvedScheduleId]
      );

      const totalCents = schedule.price_cents * guestCount;
      const bookingReference = generateBookingReference();
      const hmacToken = createBookingHmac(
        bookingReference,
        resolvedTourId,
        normalizedPassengerName,
        guestCount
      );

      const insertRes = await client.query(
        `INSERT INTO bookings (
           booking_reference, tour_id, schedule_id, user_id,
           guest_count, passenger_name, total_cents, currency, status, special_requests, idempotency_key, hmac_token
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'confirmed', $9, $10, $11)
         RETURNING *`,
        [
          bookingReference,
          resolvedTourId,
          resolvedScheduleId,
          resolvedUserId,
          guestCount,
          normalizedPassengerName,
          totalCents,
          schedule.currency,
          specialRequests,
          idempotencyKey,
          hmacToken,
        ]
      );

      const created = insertRes.rows[0];

      // Atomically enqueue CDC event in the same ACID transaction
      await enqueueOutboxEvent(client, {
        aggregateType: 'booking',
        aggregateId: created.id,
        eventType: 'booking.created',
        payload: {
          bookingId: created.id,
          bookingReference: created.booking_reference,
          tourId: created.tour_id,
          tourTitle: schedule.tour_title,
          scheduleId: created.schedule_id,
          userId: created.user_id,
          guestCount: created.guest_count,
          totalCents: created.total_cents,
          currency: created.currency,
          remainingSeats: nextAvailable,
        },
      });

      return created;
    });

    await delCachePattern(`tour:detail:${tourId}*`);
    await delCachePattern('tours:list:*');

    return {
      booking: await getBookingWithTour(booking.id),
      idempotentReplay: false,
    };
  } finally {
    await releaseLock(lockKey, lockToken);
  }
}

async function cancelBooking(bookingId, reason = 'Traveler requested cancellation') {
  const cancelled = await withTransaction(async (client) => {
    const bookingRes = await client.query(
      'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
      [bookingId]
    );
    if (bookingRes.rows.length === 0) {
      throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    }

    const booking = bookingRes.rows[0];
    if (!['confirmed', 'CONFIRMED', 'BOARDED', 'WEATHER_ALERT'].includes(booking.status)) {
      throw new AppError('Booking is no longer active', 409, 'BOOKING_NOT_ACTIVE');
    }

    const updateRes = await client.query(
      `UPDATE bookings
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [bookingId]
    );

    await client.query(
      `UPDATE tour_schedules
       SET available_seats = available_seats + $1,
           booked_seats = GREATEST(0, booked_seats - $1),
           status = CASE WHEN status = 'full' THEN 'open' ELSE status END,
           version = version + 1
       WHERE id = $2`,
      [booking.guest_count, booking.schedule_id]
    );

    await enqueueOutboxEvent(client, {
      aggregateType: 'booking',
      aggregateId: booking.id,
      eventType: 'booking.cancelled',
      payload: {
        bookingId: booking.id,
        bookingReference: booking.booking_reference,
        tourId: booking.tour_id,
        scheduleId: booking.schedule_id,
        userId: booking.user_id,
        guestCount: booking.guest_count,
        totalCents: booking.total_cents,
        reason,
      },
    });

    return updateRes.rows[0];
  });

  await delCachePattern(`tour:detail:${cancelled.tour_id}*`);
  await delCachePattern('tours:list:*');
  return cancelled;
}

async function rebookBooking(bookingId, { newTourId, slot }) {
  if (!newTourId || slot == null || String(slot).trim() === '') {
    throw new AppError('new_tour_id and slot are required', 400, 'VALIDATION_ERROR');
  }
  const slotValue = String(slot).trim();
  const slotDate = UUID_REGEX.test(slotValue) || Number.isNaN(Date.parse(slotValue))
    ? null
    : new Date(slotValue).toISOString();

  const updated = await withTransaction(async (client) => {
    const bookingResult = await client.query(
      'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
      [bookingId]
    );
    const booking = bookingResult.rows[0];
    if (!booking) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    if (!['confirmed', 'CONFIRMED', 'BOARDED', 'WEATHER_ALERT'].includes(booking.status)) {
      throw new AppError('Only active bookings can be rebooked', 409, 'BOOKING_NOT_ACTIVE');
    }

    const tourResult = await client.query(
      `SELECT id FROM tours WHERE (id::text = $1 OR slug = $1) AND is_active = TRUE`,
      [String(newTourId)]
    );
    if (!tourResult.rowCount) throw new AppError('Replacement tour not found', 404, 'TOUR_NOT_FOUND');
    const resolvedTourId = tourResult.rows[0].id;

    const scheduleResult = await client.query(
      `SELECT s.*, t.price_cents, t.currency, t.title AS tour_title
       FROM tour_schedules s JOIN tours t ON t.id = s.tour_id
       WHERE s.tour_id = $1
         AND (s.id::text = $2 OR ($3::timestamptz IS NOT NULL AND s.departure_time = $3::timestamptz))
         AND s.status = 'open' AND s.departure_time > NOW()
       FOR UPDATE OF s`,
      [resolvedTourId, slotValue, slotDate]
    );
    const nextSchedule = scheduleResult.rows[0];
    if (!nextSchedule) {
      throw new AppError('Replacement slot is not open for this tour', 409, 'SLOT_UNAVAILABLE');
    }
    if (nextSchedule.available_seats < booking.guest_count) {
      throw new AppError('Replacement slot has insufficient seats', 409, 'INSUFFICIENT_SEATS');
    }

    if (String(nextSchedule.id) !== String(booking.schedule_id)) {
      await client.query(
        `UPDATE tour_schedules
         SET available_seats = available_seats - $1,
             booked_seats = booked_seats + $1,
             status = CASE WHEN available_seats - $1 = 0 THEN 'full' ELSE 'open' END,
             version = version + 1
         WHERE id = $2`,
        [booking.guest_count, nextSchedule.id]
      );
      await client.query(
        `UPDATE tour_schedules
         SET available_seats = available_seats + $1,
             booked_seats = GREATEST(0, booked_seats - $1),
             status = CASE WHEN status = 'full' THEN 'open' ELSE status END,
             version = version + 1
         WHERE id = $2`,
        [booking.guest_count, booking.schedule_id]
      );
    }

    const nextHmac = createBookingHmac(
      booking.booking_reference,
      resolvedTourId,
      booking.passenger_name,
      booking.guest_count
    );
    const bookingUpdate = await client.query(
      `UPDATE bookings SET tour_id = $1, schedule_id = $2, slot = $3,
         status = 'CONFIRMED', hmac_token = $4,
         updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [resolvedTourId, nextSchedule.id, slotValue, nextHmac, booking.id]
    );
    const saved = bookingUpdate.rows[0];
    await enqueueOutboxEvent(client, {
      aggregateType: 'booking',
      aggregateId: saved.id,
      eventType: 'booking.rebooked',
      payload: {
        bookingId: saved.id,
        bookingReference: saved.booking_reference,
        oldTourId: booking.tour_id,
        tourId: saved.tour_id,
        oldScheduleId: booking.schedule_id,
        scheduleId: saved.schedule_id,
        slot: saved.slot,
        guestCount: saved.guest_count,
        totalCents: saved.total_cents,
      },
    });
    return { booking: saved, token: nextHmac };
  });

  await delCachePattern('tour:detail:*');
  await delCachePattern('tours:list:*');
  const { rows } = await query(
    `SELECT b.*, t.title, t.title AS tour_title, t.category, t.lat, t.lng,
            t.image_url, t.harbor_or_meeting_point, ts.departure_time,
            (t.guide_id IS NOT NULL) AS is_guided
     FROM bookings b JOIN tours t ON t.id = b.tour_id
     JOIN tour_schedules ts ON ts.id = b.schedule_id WHERE b.id = $1`,
    [updated.booking.id]
  );
  return { booking: rows[0], newHmacToken: updated.token };
}

async function refundBooking(bookingId) {
  const result = await withTransaction(async (client) => {
    const bookingResult = await client.query(
      'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
      [bookingId]
    );
    const booking = bookingResult.rows[0];
    if (!booking) throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
    if (booking.status === 'REFUNDED' && booking.refund_reference) {
      return { status: 'REFUNDED', refundRef: booking.refund_reference, tourId: booking.tour_id };
    }
    if (!['confirmed', 'CONFIRMED', 'BOARDED', 'WEATHER_ALERT'].includes(booking.status)) {
      throw new AppError('Only active bookings can be refunded', 409, 'BOOKING_NOT_REFUNDABLE');
    }

    const refundRef = `RFD-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    await client.query(
      `UPDATE tour_schedules
       SET available_seats = available_seats + $1,
           booked_seats = GREATEST(0, booked_seats - $1),
           status = CASE WHEN status = 'full' THEN 'open' ELSE status END,
           version = version + 1
       WHERE id = $2`,
      [booking.guest_count, booking.schedule_id]
    );
    await client.query(
      `INSERT INTO booking_refunds (booking_id, refund_reference, amount_cents, currency)
       VALUES ($1, $2, $3, $4)`,
      [booking.id, refundRef, booking.total_cents, booking.currency]
    );
    await client.query(
      `UPDATE bookings SET status = 'REFUNDED', refund_reference = $1, updated_at = NOW()
       WHERE id = $2`,
      [refundRef, booking.id]
    );
    await enqueueOutboxEvent(client, {
      aggregateType: 'booking',
      aggregateId: booking.id,
      eventType: 'booking.refunded',
      payload: {
        bookingId: booking.id,
        bookingReference: booking.booking_reference,
        tourId: booking.tour_id,
        scheduleId: booking.schedule_id,
        refundReference: refundRef,
        amountCents: booking.total_cents,
        currency: booking.currency,
      },
    });
    return { status: 'REFUNDED', refundRef, tourId: booking.tour_id };
  });

  await delCachePattern('tour:detail:*');
  await delCachePattern('tours:list:*');
  return result;
}

async function getBookingByReference(reference) {
  const { rows } = await query(
    `SELECT
       b.*,
       t.title AS tour_title, t.slug AS tour_slug, t.location, t.harbor_or_meeting_point,
       ts.departure_time,
       u.full_name AS traveler_name, u.email AS traveler_email
     FROM bookings b
     JOIN tours t ON t.id = b.tour_id
     JOIN tour_schedules ts ON ts.id = b.schedule_id
     JOIN users u ON u.id = b.user_id
     WHERE b.booking_reference = $1`,
    [reference]
  );

  if (rows.length === 0) {
    throw new AppError('Booking not found', 404, 'BOOKING_NOT_FOUND');
  }
  return rows[0];
}

async function getBookingsByUser(userId) {
  const { rows } = await query(
    `SELECT
       b.*,
       t.title AS tour_title, t.slug AS tour_slug, t.category, t.location, t.harbor_or_meeting_point,
       ts.departure_time
     FROM bookings b
     JOIN tours t ON t.id = b.tour_id
     JOIN tour_schedules ts ON ts.id = b.schedule_id
     WHERE b.user_id = $1
     ORDER BY b.created_at DESC`,
    [userId]
  );
  return rows;
}

async function listAllBookings(operatorLicense = null) {
  const { rows } = await query(
    `SELECT
       b.status, b.*,
       t.title, t.title AS tour_title, t.slug AS tour_slug, t.category,
       s.departure_time, b.guest_count AS seats,
       (t.guide_id IS NOT NULL) AS is_guided,
       t.lat, t.lng, t.image_url, t.harbor_or_meeting_point,
       t.operator_license, t.agency_name
     FROM bookings b
     LEFT JOIN tour_schedules s ON s.id = b.schedule_id
     LEFT JOIN tours t ON b.tour_id = t.id
     WHERE ($1::text IS NULL OR t.operator_license = $1)
     ORDER BY b.created_at DESC
     LIMIT 50`,
    [operatorLicense]
  );
  return rows;
}

async function verifyTicket(bookingReference, submittedToken) {
  if (!bookingReference || typeof submittedToken !== 'string') {
    throw new AppError('booking_ref and token are required', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (client) => {
    const result = await client.query(
      `SELECT b.id, b.booking_reference, b.tour_id, b.guest_count, b.status,
              b.hmac_token, b.passenger_name
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       WHERE b.booking_reference = $1
       FOR UPDATE OF b`,
      [bookingReference]
    );
    const booking = result.rows[0];
    if (!booking || !booking.hmac_token) return { verified: false };

    const computedToken = createBookingHmac(
      booking.booking_reference,
      booking.tour_id,
      booking.passenger_name,
      booking.guest_count
    );
    const expected = Buffer.from(computedToken, 'hex');
    const provided = Buffer.from(submittedToken, 'hex');
    const valid = expected.length === 32 && provided.length === expected.length &&
      crypto.timingSafeEqual(expected, provided);
    if (!valid || !['confirmed', 'BOARDED'].includes(booking.status)) {
      return { verified: false };
    }

    if (booking.status !== 'BOARDED') {
      await client.query(
        `UPDATE bookings SET status = 'BOARDED', updated_at = NOW() WHERE id = $1`,
        [booking.id]
      );
    }
    return { verified: true, passenger: booking.passenger_name };
  });
}

module.exports = {
  createBooking,
  cancelBooking,
  rebookBooking,
  refundBooking,
  getBookingByReference,
  getBookingsByUser,
  listAllBookings,
  verifyTicket,
};
