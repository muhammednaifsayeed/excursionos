const { getCache, setCache, delCachePattern } = require('../config/redis');
const { query, withTransaction } = require('../config/postgres');
const { enqueueOutboxEvent } = require('../cdc/outboxRelay');
const TourContent = require('../models/TourContent');
const logger = require('../utils/logger');

const DEFAULT_LAT = 8.558;
const DEFAULT_LNG = 76.881;

function mapWmoCodeToCondition(code, rainProb, windSpeed) {
  if (rainProb > 75 || (code >= 80 && code <= 99)) {
    return 'Heavy Rain / Storm Risk';
  }
  if (windSpeed > 40) {
    return 'High Coastal Winds';
  }
  if (code >= 51 && code <= 67) {
    return 'Light Rain Showers';
  }
  if (code >= 1 && code <= 3) {
    return 'Partly Cloudy';
  }
  if (code === 45 || code === 48) {
    return 'Coastal Mist / Fog';
  }
  return 'Clear Skies';
}

async function getLiveWeather(latInput, lngInput) {
  const lat = Number.isFinite(Number(latInput)) ? Number(latInput) : DEFAULT_LAT;
  const lng = Number.isFinite(Number(lngInput)) ? Number(lngInput) : DEFAULT_LNG;
  const cacheKey = `weather:${lat}:${lng}`;

  const cached = await getCache(cacheKey);
  if (cached) {
    return {
      ...cached,
      redis_cache_status: 'HIT',
    };
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lng)}` +
    `&current_weather=true&hourly=precipitation_probability,windspeed_10m&timezone=auto`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Open-Meteo API responded with status ${response.status}`);
  }
  const data = await response.json();

  const current = data.current_weather || {};
  const hourly = data.hourly || {};
  const times = hourly.time || [];
  const probs = hourly.precipitation_probability || [];
  const winds = hourly.windspeed_10m || [];

  // Match current hour index in hourly arrays
  const currentIsoHour = (current.time || '').slice(0, 13);
  let idx = times.findIndex((t) => String(t).startsWith(currentIsoHour));
  if (idx < 0) idx = 0;

  const temperature = Number(current.temperature ?? 28.5);
  const windspeed = Number(current.windspeed ?? winds[idx] ?? 10);
  const rainProbability = Number(probs[idx] ?? 10);
  const weatherCode = Number(current.weathercode ?? 0);
  const condition = mapWmoCodeToCondition(weatherCode, rainProbability, windspeed);
  const isBoatSafe = rainProbability <= 75 && windspeed <= 40;

  // Build next 4 hourly slots for WeatherConciergeMFE
  const hourlyPreview = [];
  for (let i = idx; i < Math.min(idx + 6, times.length); i += 2) {
    hourlyPreview.push({
      time: times[i],
      rain_probability: Number(probs[i] ?? rainProbability),
      windspeed: Number(winds[i] ?? windspeed),
    });
  }

  const payload = {
    latitude: lat,
    longitude: lng,
    temperature,
    windspeed,
    rain_probability: rainProbability,
    condition,
    weather_code: weatherCode,
    is_boat_safe: isBoatSafe,
    hourly: hourlyPreview,
    fetched_at: new Date().toISOString(),
  };

  await setCache(cacheKey, payload, 300);

  return {
    ...payload,
    redis_cache_status: 'MISS',
  };
}

async function getLiveFxRates() {
  const cacheKey = 'fx_rates:latest';
  const cached = await getCache(cacheKey);
  if (cached) {
    return {
      ...cached,
      redis_cache_status: 'HIT',
    };
  }

  const url = 'https://api.frankfurter.app/latest?from=USD&to=INR,EUR,GBP';
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Frankfurter FX API responded with status ${response.status}`);
  }
  const data = await response.json();

  const payload = {
    base: 'USD',
    date: data.date || new Date().toISOString().slice(0, 10),
    rates: {
      USD: 1,
      INR: Number(data.rates?.INR ?? 84.0),
      EUR: Number(data.rates?.EUR ?? 0.92),
      GBP: Number(data.rates?.GBP ?? 0.79),
    },
    cache_ttl_seconds: 3600,
    fetched_at: new Date().toISOString(),
  };

  await setCache(cacheKey, payload, 3600);

  return {
    ...payload,
    redis_cache_status: 'MISS',
  };
}

async function evaluateWeatherRadar({ lat, lng, simulateStorm = false, reason, tourId } = {}) {
  const weather = await getLiveWeather(lat, lng);
  const effectiveRain = simulateStorm ? Math.max(weather.rain_probability, 88) : weather.rain_probability;
  const effectiveWind = simulateStorm ? Math.max(weather.windspeed, 46) : weather.windspeed;
  const isSevere = Boolean(simulateStorm) || effectiveRain > 75 || effectiveWind > 40;

  const boatToursRes = await query(
    `SELECT id, slug, title, category, location, harbor_or_meeting_point, price_cents
     FROM tours
     WHERE is_active = TRUE
       AND category IN ('BOAT_CRUISE', 'boat_tour', 'sunset_cruise', 'island_hopping')
       AND ($1::text IS NULL OR id::text = $1)
     ORDER BY title ASC`,
    [tourId ? String(tourId) : null]
  );
  const affectedBoatTours = boatToursRes.rows;

  if (!isSevere) {
    return {
      severity: 'NORMAL',
      is_boat_safe: true,
      cdc_event_published: false,
      weather,
      affected_boat_tours: affectedBoatTours,
      indoor_alternatives: [],
    };
  }

  const eventReason =
    reason ||
    (simulateStorm
      ? 'Simulated Severe Coastal Storm & High Swell Surge'
      : `Live Open-Meteo Threshold Exceeded (Rain ${effectiveRain}%, Wind ${effectiveWind} km/h)`);

  // Fetch automated indoor alternatives from PostgreSQL + MongoDB
  const indoorPgRes = await query(
    `SELECT t.id, t.slug, t.title, t.category, t.location, t.harbor_or_meeting_point,
            t.lat, t.lng, t.duration_minutes, t.price_cents, t.weather_suitability,
            next_slot.id AS next_slot_id, next_slot.departure_time AS next_slot
     FROM tours t
     LEFT JOIN LATERAL (
       SELECT s.id, s.departure_time FROM tour_schedules s
       WHERE s.tour_id = t.id AND s.status = 'open' AND s.available_seats > 0
         AND s.departure_time > NOW()
       ORDER BY s.departure_time ASC LIMIT 1
     ) next_slot ON TRUE
     WHERE t.is_active = TRUE
       AND (t.weather_suitability = 'ALL_WEATHER' OR t.category IN ('MUSEUM_INDOOR', 'CULTURAL_SHOW'))
     ORDER BY t.price_cents ASC`
  );
  const indoorIds = indoorPgRes.rows.map((r) => r.id);
  const indoorContents = await TourContent.find({ tourId: { $in: indoorIds } }).lean();
  const contentMap = new Map(indoorContents.map((c) => [c.tourId, c]));

  const indoorAlternatives = indoorPgRes.rows.map((row) => {
    const rich = contentMap.get(row.id) || {};
    return {
      ...row,
      summary: rich.summary || null,
      inclusions: rich.inclusions || [],
      media: rich.media || null,
    };
  });

  // Cancel unsafe departures and enqueue CDC in one transaction; the outbox relay publishes it.
  const cdcEventPayload = {
    eventType: 'CANCELLED_WEATHER',
    reason: eventReason,
    latitude: weather.latitude,
    longitude: weather.longitude,
    rainProbability: effectiveRain,
    windspeedKmh: effectiveWind,
    affectedTourIds: affectedBoatTours.map((t) => t.id),
    recommendedAlternativeIds: indoorAlternatives.map((t) => t.id),
    evaluatedAt: new Date().toISOString(),
  };

  let cancelledScheduleIds = [];
  await withTransaction(async (client) => {
    if (affectedBoatTours.length > 0) {
      const cancelled = await client.query(
        `UPDATE tour_schedules SET status = 'cancelled', version = version + 1
         WHERE tour_id = ANY($1::uuid[]) AND status IN ('open', 'full')
           AND departure_time > NOW()
         RETURNING id`,
        [affectedBoatTours.map((tour) => tour.id)]
      );
      cancelledScheduleIds = cancelled.rows.map((row) => row.id);
    }
    await enqueueOutboxEvent(client, {
      aggregateType: 'weather_radar',
      aggregateId: affectedBoatTours[0]?.id || 'coastal-zone-1',
      eventType: 'CANCELLED_WEATHER',
      payload: { ...cdcEventPayload, cancelledScheduleIds },
    });
  });
  if (cancelledScheduleIds.length > 0) {
    await delCachePattern('tours:list:*');
    await delCachePattern('tour:detail:*');
  }

  return {
    severity: 'SEVERE',
    is_boat_safe: false,
    cdc_event_queued: true,
    exchange: 'tour_events',
    event_type: 'CANCELLED_WEATHER',
    reason: eventReason,
    weather: {
      ...weather,
      rain_probability: effectiveRain,
      windspeed: effectiveWind,
      condition: 'Severe Coastal Storm',
      is_boat_safe: false,
    },
    affected_boat_tours: affectedBoatTours,
    cancelled_schedule_ids: cancelledScheduleIds,
    indoor_alternatives: indoorAlternatives,
  };
}

module.exports = {
  getLiveWeather,
  getLiveFxRates,
  evaluateWeatherRadar,
};
