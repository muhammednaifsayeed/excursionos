const { query } = require('../config/postgres');
const { setCache, getCache, delCachePattern } = require('../config/redis');
const { publishEvent } = require('../config/rabbitmq');

const WEATHER_KEY = 'excursionos:weather_disrupted';

async function status(req, res) {
  const cached = await getCache(WEATHER_KEY);
  if (cached !== null) global.weatherDisrupted = cached === true || cached === 'true';
  else global.weatherDisrupted = global.weatherDisrupted === true;
  res.json({ isDisrupted: global.weatherDisrupted });
}

async function disrupt(req, res) {
  global.weatherDisrupted = true;
  await setCache(WEATHER_KEY, true, 86400 * 365);
  const timestamp = new Date();
  await query(`UPDATE bookings b SET status = 'WEATHER_ALERT', updated_at = NOW()
    FROM tours t WHERE t.id = b.tour_id AND b.status IN ('confirmed', 'CONFIRMED')
      AND (t.category IN ('BOAT_CRUISE', 'boat_tour', 'sunset_cruise', 'island_hopping')
        OR t.category ILIKE '%boat%' OR t.category ILIKE '%coast%')`);
  await publishEvent('weather.grounding', { event: 'WEATHER_GROUNDING', reason: 'High Swell & Rain', timestamp });
  await delCachePattern('booking:*');
  res.json({ status: 'DISRUPTED', message: 'Severe storm disruption active' });
}

async function restore(req, res) {
  global.weatherDisrupted = false;
  await setCache(WEATHER_KEY, false, 86400 * 365);
  const timestamp = new Date();
  await query(`UPDATE bookings b SET status = 'confirmed', updated_at = NOW()
    FROM tours t WHERE t.id = b.tour_id AND b.status = 'WEATHER_ALERT'
      AND (t.category IN ('BOAT_CRUISE', 'boat_tour', 'sunset_cruise', 'island_hopping')
        OR t.category ILIKE '%boat%' OR t.category ILIKE '%coast%')`);
  await publishEvent('weather.cleared', { event: 'WEATHER_CLEARED', timestamp });
  await delCachePattern('booking:*');
  res.json({ status: 'NORMAL', message: 'Weather conditions clear' });
}

module.exports = { status, disrupt, restore };
