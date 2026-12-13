const crypto = require('crypto');
const { query, withTransaction } = require('../config/postgres');
const { getCache, setCache, delCachePattern } = require('../config/redis');
const TourContent = require('../models/TourContent');
const ReviewMedia = require('../models/ReviewMedia');
const { enqueueOutboxEvent } = require('../cdc/outboxRelay');
const AppError = require('../utils/AppError');

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function listTours({
  category,
  location,
  search,
  minPrice,
  maxPrice,
  page = 1,
  limit = 12,
}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));
  const offset = (safePage - 1) * safeLimit;

  const cacheKey = `tours:list:${crypto
    .createHash('md5')
    .update(JSON.stringify({ category, location, search, minPrice, maxPrice, safePage, safeLimit }))
    .digest('hex')}`;

  const cached = await getCache(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const conditions = ['t.is_active = TRUE'];
  const params = [];

  if (category) {
    params.push(category);
    conditions.push(`t.category = $${params.length}`);
  }
  if (location) {
    params.push(`%${location}%`);
    conditions.push(`t.location ILIKE $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(t.title ILIKE $${params.length} OR t.location ILIKE $${params.length})`);
  }
  if (minPrice !== undefined) {
    params.push(parseInt(minPrice, 10));
    conditions.push(`t.price_cents >= $${params.length}`);
  }
  if (maxPrice !== undefined) {
    params.push(parseInt(maxPrice, 10));
    conditions.push(`t.price_cents <= $${params.length}`);
  }

  const whereClause = conditions.join(' AND ');

  const countRes = await query(
    `SELECT COUNT(*)::int AS total FROM tours t WHERE ${whereClause}`,
    params
  );
  const total = countRes.rows[0].total;

  params.push(safeLimit, offset);
  const { rows } = await query(
    `SELECT
       t.id, t.slug, t.title, t.category, t.location, t.harbor_or_meeting_point,
       t.lat, t.lng, t.weather_suitability,
       t.duration_minutes, t.price_cents, t.currency, t.max_capacity,
       t.rating_avg, t.review_count, t.created_at,
       g.id AS guide_id, u.full_name AS guide_name, g.languages AS guide_languages,
       g.home_harbor AS guide_harbor, g.rating_avg AS guide_rating, g.is_verified AS guide_verified,
       (
         SELECT MIN(ts.departure_time)
         FROM tour_schedules ts
         WHERE ts.tour_id = t.id AND ts.status = 'open' AND ts.departure_time > NOW()
       ) AS next_departure,
       (
         SELECT ts.available_seats
         FROM tour_schedules ts
         WHERE ts.tour_id = t.id AND ts.status = 'open' AND ts.departure_time > NOW()
         ORDER BY ts.departure_time ASC
         LIMIT 1
       ) AS available_seats
     FROM tours t
     LEFT JOIN guides g ON g.id = t.guide_id
     LEFT JOIN users u ON u.id = g.user_id
     WHERE ${whereClause}
     ORDER BY t.rating_avg DESC, t.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  // Merge rich MongoDB TourContent summary/media and upcoming schedules
  const tourIds = rows.map((r) => r.id);
  const [contents, schedulesRes] = await Promise.all([
    TourContent.find({ tourId: { $in: tourIds } })
      .select('tourId summary highlights itinerary inclusions media tags boatSpecs.vesselName')
      .lean(),
    tourIds.length > 0
      ? query(
          `SELECT id, tour_id, departure_time, available_seats, booked_seats, status
           FROM tour_schedules
           WHERE tour_id = ANY($1::uuid[]) AND departure_time > NOW() AND status = 'open'
           ORDER BY departure_time ASC`,
          [tourIds]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const contentMap = new Map(contents.map((c) => [c.tourId, c]));
  const scheduleMap = new Map();
  for (const sched of schedulesRes.rows) {
    if (!scheduleMap.has(sched.tour_id)) scheduleMap.set(sched.tour_id, []);
    scheduleMap.get(sched.tour_id).push(sched);
  }

  const items = rows.map((row) => {
    const rich = contentMap.get(row.id) || {};
    const tourSchedules = scheduleMap.get(row.id) || [];
    return {
      ...row,
      is_guided: Boolean(row.guide_id),
      isGuided: Boolean(row.guide_id),
      rating_avg: Number(row.rating_avg),
      guide_rating: row.guide_rating != null ? Number(row.guide_rating) : null,
      guide_languages: row.guide_languages || [],
      available_seats:
        row.available_seats != null ? Number(row.available_seats) : row.max_capacity,
      schedules: tourSchedules,
      summary: rich.summary || null,
      highlights: rich.highlights || [],
      itinerary: rich.itinerary || [],
      inclusions: rich.inclusions || [],
      media: rich.media || null,
      tags: rich.tags || [],
      vesselName: rich.boatSpecs?.vesselName || null,
    };
  });

  const payload = {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
    cacheHit: false,
  };

  await setCache(cacheKey, payload, 60);
  return payload;
}

async function listOperationalTours(operatorLicense = null) {
  const { rows } = await query(
    `SELECT t.id, t.slug, t.title, t.category, t.location, t.harbor_or_meeting_point,
            t.lat, t.lng, t.image_url, t.weather_suitability, t.duration_minutes, t.price_cents,
            t.currency, t.max_capacity, t.guide_id, t.is_active, t.created_at,
            t.operator_license, t.agency_name,
            next_schedule.id AS schedule_id, next_schedule.departure_time,
            next_schedule.available_seats, next_schedule.status AS schedule_status
     FROM tours t
     LEFT JOIN LATERAL (
       SELECT s.id, s.departure_time, s.available_seats, s.status
       FROM tour_schedules s
       WHERE s.tour_id = t.id AND s.departure_time >= NOW() AND s.status IN ('open', 'full')
       ORDER BY s.departure_time ASC LIMIT 1
     ) next_schedule ON TRUE
     WHERE t.is_active = TRUE
       AND ($1::text IS NULL OR t.operator_license = $1)
     ORDER BY next_schedule.departure_time NULLS LAST, t.title ASC`,
    [operatorLicense]
  );
  return rows;
}

async function getTourByIdOrSlug(idOrSlug) {
  const cacheKey = `tour:detail:${idOrSlug}`;
  const cached = await getCache(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const isUuid = UUID_REGEX.test(idOrSlug);
  const { rows } = await query(
    `SELECT
       t.*,
       g.id AS guide_id, g.bio AS guide_bio, g.languages AS guide_languages,
       g.certifications AS guide_certifications, g.years_experience AS guide_years_experience,
       g.home_harbor AS guide_harbor, g.rating_avg AS guide_rating, g.is_verified AS guide_verified,
       u.full_name AS guide_name
     FROM tours t
     LEFT JOIN guides g ON g.id = t.guide_id
     LEFT JOIN users u ON u.id = g.user_id
     WHERE ${isUuid ? 't.id = $1' : 't.slug = $1'}`,
    [idOrSlug]
  );

  if (rows.length === 0) {
    throw new AppError('Tour not found', 404, 'TOUR_NOT_FOUND');
  }

  const tour = rows[0];

  const [schedulesRes, content, recentReviews] = await Promise.all([
    query(
      `SELECT id, departure_time, available_seats, booked_seats, status
       FROM tour_schedules
       WHERE tour_id = $1 AND departure_time > NOW()
       ORDER BY departure_time ASC`,
      [tour.id]
    ),
    TourContent.findOne({ tourId: tour.id }).lean(),
    ReviewMedia.find({ tourId: tour.id }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  const result = {
    ...tour,
    is_guided: Boolean(tour.guide_id),
    isGuided: Boolean(tour.guide_id),
    rating_avg: Number(tour.rating_avg),
    guide_rating: tour.guide_rating != null ? Number(tour.guide_rating) : null,
    guide_languages: tour.guide_languages || [],
    schedules: schedulesRes.rows,
    content: content || null,
    reviews: recentReviews,
    cacheHit: false,
  };

  await setCache(cacheKey, result, 90);
  return result;
}

async function createTour(data) {
  const {
    slug,
    title,
    category,
    location,
    harborOrMeetingPoint,
    durationMinutes,
    priceCents,
    currency = 'USD',
    maxCapacity,
    guideId,
    operator_license: operatorLicense,
    agency_name: agencyName,
    schedules = [],
    content = {},
  } = data;

  if (!slug || !title || !category || !location || !harborOrMeetingPoint) {
    throw new AppError('Missing required tour fields', 400, 'VALIDATION_ERROR');
  }

  const createdTour = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO tours (
         slug, title, category, location, harbor_or_meeting_point,
         lat, lng, weather_suitability,
         duration_minutes, price_cents, currency, max_capacity, guide_id,
         operator_license, agency_name
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        slug,
        title,
        category,
        location,
        harborOrMeetingPoint,
        data.lat ?? null,
        data.lng ?? null,
        data.weatherSuitability || 'WEATHER_SENSITIVE',
        durationMinutes,
        priceCents,
        currency,
        maxCapacity,
        guideId || null,
        operatorLicense || null,
        agencyName || null,
      ]
    );
    const tour = rows[0];

    for (const dep of schedules) {
      await client.query(
        `INSERT INTO tour_schedules (tour_id, departure_time, available_seats)
         VALUES ($1, $2, $3)`,
        [tour.id, dep.departureTime, dep.availableSeats ?? maxCapacity]
      );
    }

    await enqueueOutboxEvent(client, {
      aggregateType: 'tour',
      aggregateId: tour.id,
      eventType: 'tour.created',
      payload: {
        tourId: tour.id,
        slug: tour.slug,
        title: tour.title,
        category: tour.category,
        priceCents: tour.price_cents,
      },
    });

    return tour;
  });

  await TourContent.create({
    tourId: createdTour.id,
    slug: createdTour.slug,
    summary: content.summary || title,
    highlights: content.highlights || [],
    itinerary: content.itinerary || [],
    inclusions: content.inclusions || [],
    exclusions: content.exclusions || [],
    boatSpecs: content.boatSpecs || undefined,
    meetingInstructions: content.meetingInstructions || harborOrMeetingPoint,
    cancellationPolicy: content.cancellationPolicy,
    media: content.media || {},
    faqs: content.faqs || [],
    tags: content.tags || [],
  });

  await delCachePattern('tours:list:*');
  return getTourByIdOrSlug(createdTour.id);
}

async function updateTour(tourId, updates) {
  const { title, priceCents, isActive, content } = updates;

  const updated = await withTransaction(async (client) => {
    const existing = await client.query('SELECT * FROM tours WHERE id = $1 FOR UPDATE', [tourId]);
    if (existing.rows.length === 0) {
      throw new AppError('Tour not found', 404, 'TOUR_NOT_FOUND');
    }

    const curr = existing.rows[0];
    const { rows } = await client.query(
      `UPDATE tours
       SET title = $1, price_cents = $2, is_active = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        title ?? curr.title,
        priceCents ?? curr.price_cents,
        isActive ?? curr.is_active,
        tourId,
      ]
    );

    await enqueueOutboxEvent(client, {
      aggregateType: 'tour',
      aggregateId: tourId,
      eventType: 'tour.updated',
      payload: {
        tourId,
        title: rows[0].title,
        priceCents: rows[0].price_cents,
        isActive: rows[0].is_active,
      },
    });

    return rows[0];
  });

  if (content) {
    await TourContent.updateOne({ tourId }, { $set: content }, { upsert: true });
  }

  await delCachePattern('tours:list:*');
  await delCachePattern(`tour:detail:${tourId}*`);
  return updated;
}

module.exports = {
  listTours,
  listOperationalTours,
  getTourByIdOrSlug,
  createTour,
  updateTour,
};
