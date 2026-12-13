const crypto = require('crypto');
const { query, withTransaction } = require('../config/postgres');
const { getCache, setCache, delCachePattern } = require('../config/redis');
const AppError = require('../utils/AppError');

async function listGuides() {
  const cacheKey = 'guides:list:all';
  const cached = await getCache(cacheKey);
  if (cached) return { items: cached, cacheHit: true };

  const { rows } = await query(
    `SELECT g.id, g.user_id, u.full_name AS name, u.email, u.phone,
       g.license_no, g.bio, g.bio AS specialty, g.languages, g.specialties,
       g.hourly_rate_cents / 100.0 AS hourly_rate,
       g.years_experience AS experience_years, g.avatar_url,
       g.rating_avg AS rating, g.review_count, g.total_tours_completed,
       g.is_active, g.is_verified AS is_approved
     FROM guides g JOIN users u ON u.id = g.user_id
     WHERE g.is_verified = TRUE AND g.application_status = 'APPROVED' AND g.is_active = TRUE
     ORDER BY g.rating_avg DESC`
  );

  const items = rows.map((r) => ({
    ...r,
    rating: Number(r.rating),
    languages: Array.isArray(r.languages) ? r.languages : [],
    specialties: Array.isArray(r.specialties) ? r.specialties : [],
    hourly_rate: Number(r.hourly_rate || 0),
  }));
  await setCache(cacheKey, items, 120);
  return { items, cacheHit: false };
}

async function getGuideById(guideId) {
  const cacheKey = `guides:detail:${guideId}`;
  const cached = await getCache(cacheKey);
  if (cached) return { ...cached, cacheHit: true };

  const { rows } = await query(
    `SELECT
       g.*, u.full_name, u.email
     FROM guides g
     JOIN users u ON u.id = g.user_id
     WHERE g.id = $1`,
    [guideId]
  );

  if (rows.length === 0) {
    throw new AppError('Guide not found', 404, 'GUIDE_NOT_FOUND');
  }

  const toursRes = await query(
    `SELECT id, slug, title, category, location, duration_minutes, price_cents, currency, rating_avg
     FROM tours
     WHERE guide_id = $1 AND is_active = TRUE
     ORDER BY rating_avg DESC`,
    [guideId]
  );

  const rosterRes = await query(
    `SELECT gh.id, gh.booking_reference, gh.traveler_name, gh.traveler_email,
            gh.scheduled_for, gh.duration_hours, gh.total_cents, gh.status,
            gh.created_at, 'guide_hire' AS roster_type
     FROM guide_hires gh WHERE gh.guide_id = $1 AND gh.scheduled_for >= NOW()
     UNION ALL
     SELECT b.id, b.booking_reference, b.passenger_name AS traveler_name, u.email AS traveler_email,
            s.departure_time AS scheduled_for, t.duration_minutes / 60 AS duration_hours,
            b.total_cents, b.status, b.created_at, 'tour' AS roster_type
     FROM tours t
     JOIN tour_schedules s ON s.tour_id = t.id
     JOIN bookings b ON b.schedule_id = s.id
     JOIN users u ON u.id = b.user_id
     WHERE t.guide_id = $1 AND s.departure_time >= NOW() AND b.status IN ('confirmed', 'CONFIRMED')
     ORDER BY scheduled_for ASC`,
    [guideId]
  );

  const result = {
    ...rows[0],
    rating_avg: Number(rows[0].rating_avg),
    tours: toursRes.rows.map((t) => ({ ...t, rating_avg: Number(t.rating_avg) })),
    roster: rosterRes.rows,
    cacheHit: false,
  };

  await setCache(cacheKey, result, 120);
  return result;
}

function profileList(value, fallback = []) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((item) => item.trim()).filter(Boolean);
  return fallback;
}

async function authenticateGuide({ name, email, phone, license_no: licenseNo }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const cleanLicense = String(licenseNo || '').trim();
  if (!cleanName || !cleanEmail || !cleanPhone || !cleanLicense) {
    throw new AppError('Name, email, phone, and license number are required', 400, 'VALIDATION_ERROR');
  }

  const guide = await withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT g.id, g.user_id, u.full_name AS name, u.email, u.phone, g.license_no,
              g.bio, g.languages, g.specialties, g.hourly_rate_cents / 100.0 AS hourly_rate,
              g.years_experience AS experience_years, g.avatar_url, g.rating_avg AS rating,
              g.review_count, g.total_tours_completed, g.is_active, g.is_verified AS is_approved
       FROM guides g JOIN users u ON u.id = g.user_id
       WHERE LOWER(u.email) = $1 OR g.license_no = $2 LIMIT 1`,
      [cleanEmail, cleanLicense]
    );
    if (existing.rows[0]) return existing.rows[0];

    const user = await client.query(
      `INSERT INTO users (full_name, email, phone, role) VALUES ($1, $2, $3, 'guide')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name,
         phone = EXCLUDED.phone, role = 'guide' RETURNING id`,
      [cleanName, cleanEmail, cleanPhone]
    );
    const created = await client.query(
      `INSERT INTO guides (user_id, license_no, bio, languages, specialties,
         home_harbor, hourly_rate_cents, years_experience, avatar_url, is_verified, is_active,
         application_status, rating_avg, review_count, total_tours_completed)
       VALUES ($1, $2, 'Certified local sightseeing guide.',
         ARRAY['English', 'Malayalam'], ARRAY['Heritage Walks', 'Coastal History'],
         'Local Sightseeing Region', 2500, 1, '', TRUE, TRUE, 'APPROVED', 5.0, 1, 0)
       RETURNING id, user_id, license_no, bio, languages, specialties,
         hourly_rate_cents / 100.0 AS hourly_rate, years_experience AS experience_years,
         avatar_url, rating_avg AS rating, review_count, total_tours_completed,
         is_active, is_verified AS is_approved`,
      [user.rows[0].id, cleanLicense]
    );
    return { ...created.rows[0], name: cleanName, email: cleanEmail, phone: cleanPhone };
  });
  try { await delCachePattern('guides:*'); } catch {}
  return guide;
}

async function updateGuideProfile(guideId, profile = {}) {
  const languages = profileList(profile.languages);
  const specialties = profileList(profile.specialties);
  const rate = Number(profile.hourly_rate);
  const experience = Math.max(0, Math.floor(Number(profile.experience_years) || 0));
  if (!Number.isFinite(rate) || rate < 0) {
    throw new AppError('hourly_rate must be a non-negative number', 400, 'VALIDATION_ERROR');
  }
  const { rows } = await query(
    `UPDATE guides g SET bio = $2, languages = $3, specialties = $4,
       hourly_rate_cents = $5, years_experience = $6, avatar_url = $7,
       is_active = $8
     FROM users u WHERE g.user_id = u.id AND g.id = $1
     RETURNING g.id, g.user_id, u.full_name AS name, u.email, u.phone, g.license_no,
       g.bio, g.languages, g.specialties, g.hourly_rate_cents / 100.0 AS hourly_rate,
       g.years_experience AS experience_years, g.avatar_url, g.rating_avg AS rating,
       g.review_count, g.total_tours_completed, g.is_active, g.is_verified AS is_approved`,
    [guideId, String(profile.bio || '').trim(), languages, specialties,
      Math.round(rate * 100), experience, String(profile.avatar_url || '').trim(),
      profile.is_active !== false]
  );
  if (!rows.length) throw new AppError('Guide not found', 404, 'GUIDE_NOT_FOUND');
  try { await delCachePattern('guides:*'); } catch {}
  return rows[0];
}

async function createGuideHire(guideId, { traveler_name: travelerName, traveler_email: travelerEmail, duration_hours: durationHours = 4 } = {}) {
  const name = String(travelerName || '').trim();
  const email = String(travelerEmail || '').trim().toLowerCase();
  const hours = Math.max(1, Math.floor(Number(durationHours) || 4));
  if (!name || !email) throw new AppError('Traveler name and email are required', 400, 'VALIDATION_ERROR');
  const reference = `GH-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const { rows } = await query(
    `INSERT INTO guide_hires (booking_reference, guide_id, traveler_name, traveler_email,
       scheduled_for, duration_hours, total_cents)
     SELECT $1, g.id, $2, $3, NOW() + INTERVAL '1 day', $4,
       ROUND(COALESCE(g.hourly_rate_cents, 0) * $4)::INT
     FROM guides g WHERE g.id = $5 AND g.is_verified = TRUE AND g.is_active = TRUE
     RETURNING *`,
    [reference, name, email, hours, guideId]
  );
  if (!rows.length) throw new AppError('Active certified guide not found', 404, 'GUIDE_NOT_FOUND');
  try { await delCachePattern(`guides:detail:${guideId}`); } catch {}
  return rows[0];
}

async function applyAsGuide({ fullName, email, bio, languages, certifications, yearsExperience, homeHarbor, hourlyRateCents }) {
  if (!fullName || !email || !bio || !homeHarbor || !Number.isInteger(Number(hourlyRateCents)) || Number(hourlyRateCents) < 1) {
    throw new AppError('full_name, email, bio, home_harbor, and a positive hourly_rate_cents are required', 400, 'VALIDATION_ERROR');
  }
  const result = await withTransaction(async (client) => {
    const user = await client.query(
      `INSERT INTO users (full_name, email, role)
       VALUES ($1, LOWER($2), 'guide')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, role = 'guide'
       RETURNING id`,
      [String(fullName).trim(), String(email).trim()]
    );
    const guide = await client.query(
      `INSERT INTO guides (user_id, bio, languages, certifications, years_experience, home_harbor, hourly_rate_cents, is_verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE)
       ON CONFLICT (user_id) DO UPDATE SET
         bio = EXCLUDED.bio, languages = EXCLUDED.languages,
         certifications = EXCLUDED.certifications, years_experience = EXCLUDED.years_experience,
         home_harbor = EXCLUDED.home_harbor, hourly_rate_cents = EXCLUDED.hourly_rate_cents,
         is_verified = FALSE, application_status = 'PENDING'
       RETURNING id, user_id, bio, languages, certifications, years_experience, home_harbor,
                 hourly_rate_cents, is_verified, application_status`,
      [user.rows[0].id, String(bio).trim(), Array.isArray(languages) ? languages : [],
        Array.isArray(certifications) ? certifications : [],
        Math.max(0, Number(yearsExperience) || 0), String(homeHarbor).trim(), Number(hourlyRateCents)]
    );
    return guide.rows[0];
  });
  await delCachePattern('guides:*');
  return result;
}

async function listPendingGuides() {
  const { rows } = await query(
    `SELECT g.id, g.user_id, u.full_name, u.email, g.bio, g.languages, g.certifications,
            g.years_experience, g.home_harbor, g.hourly_rate_cents, g.application_status, g.created_at
     FROM guides g JOIN users u ON u.id = g.user_id
     WHERE g.application_status = 'PENDING' ORDER BY g.created_at ASC`
  );
  return rows;
}

async function approveGuide(guideId) {
  const { rows } = await query(
    `UPDATE guides SET is_verified = TRUE, application_status = 'APPROVED' WHERE id = $1
     RETURNING id, user_id, is_verified, application_status`,
    [guideId]
  );
  if (!rows.length) throw new AppError('Guide not found', 404, 'GUIDE_NOT_FOUND');
  await delCachePattern('guides:*');
  return rows[0];
}

async function rejectGuide(guideId) {
  const { rows } = await query(
    `UPDATE guides SET is_verified = FALSE, application_status = 'REJECTED'
     WHERE id = $1 RETURNING id, user_id, is_verified, application_status`,
    [guideId]
  );
  if (!rows.length) throw new AppError('Guide not found', 404, 'GUIDE_NOT_FOUND');
  await delCachePattern('guides:*');
  return rows[0];
}

module.exports = {
  listGuides,
  getGuideById,
  authenticateGuide,
  updateGuideProfile,
  createGuideHire,
  applyAsGuide,
  listPendingGuides,
  approveGuide,
  rejectGuide,
};
