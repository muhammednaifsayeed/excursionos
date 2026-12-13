const { query } = require('../config/postgres');
const AppError = require('../utils/AppError');

function csvCell(value) {
  const safe = value == null ? '' : String(value);
  return `"${safe.replace(/"/g, '""')}"`;
}

async function generateManifestCsv(tourId = null, operatorLicense = null) {
  const sql = `SELECT b.booking_reference, b.tour_id, COALESCE(b.passenger_name, u.full_name) AS passenger_name,
                      b.guest_count, ts.departure_time, b.status, b.total_cents,
                      b.hmac_token, b.created_at
               FROM bookings b
               JOIN users u ON u.id = b.user_id
               JOIN tour_schedules ts ON ts.id = b.schedule_id
               JOIN tours t ON t.id = b.tour_id
               WHERE ($1::text IS NULL OR t.id::text = $1 OR t.slug = $1)
                 AND ($2::text IS NULL OR t.operator_license = $2)
               ORDER BY ts.departure_time, b.created_at`;
  const { rows } = await query(sql, [tourId == null ? null : String(tourId), operatorLicense || null]);
  if (tourId != null && rows.length === 0) {
    const tour = await query('SELECT 1 FROM tours WHERE (id::text = $1 OR slug = $1) AND ($2::text IS NULL OR operator_license = $2)', [String(tourId), operatorLicense || null]);
    if (!tour.rowCount) throw new AppError('Tour not found', 404, 'TOUR_NOT_FOUND');
  }
  const header = 'booking_ref,tour_id,passenger_name,seats,slot,status,amount_usd,hmac_hash,created_at';
  const lines = rows.map((row) => [
    row.booking_reference,
    row.tour_id,
    row.passenger_name,
    row.guest_count,
    row.departure_time?.toISOString?.() || row.departure_time,
    row.status,
    (Number(row.total_cents) / 100).toFixed(2),
    row.hmac_token,
    row.created_at?.toISOString?.() || row.created_at,
  ].map(csvCell).join(','));
  return [header, ...lines].join('\r\n');
}

module.exports = { generateManifestCsv };
