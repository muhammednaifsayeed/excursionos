const { getCache, setCache } = require('../config/redis');
const { query, withTransaction } = require('../config/postgres');
const TourContent = require('../models/TourContent');
const logger = require('../utils/logger');

const DEFAULT_LAT = 8.558;
const DEFAULT_LNG = 76.881;
const DEFAULT_RADIUS = 25000;

const CATEGORY_IMAGES = {
  'Boat Cruise':
    'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1000&q=80',
  Museum:
    'https://images.unsplash.com/photo-1566127444979-b3d2b654e3d7?auto=format&fit=crop&w=1000&q=80',
  'Heritage Walk':
    'https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?auto=format&fit=crop&w=1000&q=80',
  'Viewpoint & Nature':
    'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?auto=format&fit=crop&w=1000&q=80',
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function inferCategory(tags = {}) {
  const nameLower = (tags.name || '').toLowerCase();
  const tourism = (tags.tourism || '').toLowerCase();
  const leisure = (tags.leisure || '').toLowerCase();
  const historic = (tags.historic || '').toLowerCase();

  if (
    leisure === 'marina' ||
    leisure === 'water_park' ||
    tourism === 'water_park' ||
    /boat|lake|lagoon|harbor|harbour|marina|cruise|backwater|ferry/.test(nameLower)
  ) {
    return 'Boat Cruise';
  }
  if (tourism === 'museum' || tourism === 'theme_park' || tourism === 'zoo') {
    return 'Museum';
  }
  if (historic) {
    return 'Heritage Walk';
  }
  return 'Viewpoint & Nature';
}

function mapCategoryToDb(category) {
  if (category === 'Boat Cruise') return 'BOAT_CRUISE';
  if (category === 'Museum') return 'MUSEUM_INDOOR';
  if (category === 'Heritage Walk') return 'WALKING_TOUR';
  return 'sightseeing';
}

function buildDynamicPriceUsd(category, nodeId) {
  const seed = Number(nodeId) % 7;
  if (category === 'Boat Cruise') return 25 + seed * 3; // $25 - $43
  if (category === 'Heritage Walk') return 15 + seed * 2; // $15 - $27
  if (category === 'Museum') return 8 + (seed % 5) * 2; // $8 - $16
  return 5 + (seed % 4) * 2; // $5 - $11
}

function buildCapacityBadge(category, nodeId) {
  const seats = 6 + (Number(nodeId) % 8);
  if (category === 'Boat Cruise') return `🚤 ${seats} Boat seats left`;
  if (category === 'Heritage Walk') return `🚶 Group limit: 12 (${seats} left)`;
  if (category === 'Museum') return '🏛️ Direct Museum Pass';
  return '🌿 Open Access Pass';
}

function transformOsmElement(el, originLat, originLng) {
  const tags = el.tags || {};
  const nodeLat = Number(el.lat ?? el.center?.lat);
  const nodeLng = Number(el.lon ?? el.center?.lon);
  if (!Number.isFinite(nodeLat) || !Number.isFinite(nodeLng)) return null;

  const osmId = `osm_${el.id}`;
  const rawType = tags.tourism || tags.historic || tags.leisure || 'Landmark';
  const fallbackTitle = rawType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const title = tags.name || `${fallbackTitle} Point`;

  const category = inferCategory(tags);
  const isGuided = category === 'Boat Cruise' || category === 'Heritage Walk';
  const priceUsd = buildDynamicPriceUsd(category, el.id);
  const distanceKm = haversineKm(originLat, originLng, nodeLat, nodeLng);
  const imageUrl = CATEGORY_IMAGES[category] || CATEGORY_IMAGES['Viewpoint & Nature'];
  const capacityBadge = buildCapacityBadge(category, el.id);

  const locationLabel =
    tags['addr:city'] || tags['addr:suburb'] || tags['addr:district'] || 'Nearby Landmark';
  const meetupLabel =
    tags['addr:street'] || tags['addr:place'] || `${title} Main Entrance`;

  return {
    id: osmId,
    slug: osmId,
    title,
    lat: nodeLat,
    lng: nodeLng,
    distance_km: distanceKm,
    category,
    db_category: mapCategoryToDb(category),
    is_guided: isGuided,
    isGuided,
    price_usd: priceUsd,
    price_cents: priceUsd * 100,
    capacity_badge: capacityBadge,
    max_capacity: isGuided ? 12 : 40,
    available_seats: isGuided ? 6 + (Number(el.id) % 6) : 35,
    image_url: imageUrl,
    media: { heroImage: imageUrl },
    weather_suitability: category === 'Museum' ? 'ALL_WEATHER' : 'WEATHER_SENSITIVE',
    location: locationLabel,
    harbor_or_meeting_point: meetupLabel,
    duration_minutes: category === 'Boat Cruise' ? 90 : category === 'Heritage Walk' ? 105 : 75,
    summary:
      tags.description ||
      `${category} at ${title} (${distanceKm} km from selected coordinates).`,
  };
}

/**
 * Asynchronously persists discovered OSM POIs into PostgreSQL & MongoDB
 * so bookings, HMAC passes, and reviews work seamlessly.
 */
async function syncPoisToDatabases(pois) {
  if (!pois || pois.length === 0) return;

  try {
    await withTransaction(async (client) => {
      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
      tomorrow.setMinutes(0, 0, 0);

      for (const poi of pois.slice(0, 40)) {
        const res = await client.query(
          `INSERT INTO tours (
             slug, title, category, location, harbor_or_meeting_point,
             lat, lng, weather_suitability, duration_minutes, price_cents,
             currency, max_capacity, guide_id, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'USD', $11, NULL, TRUE)
           ON CONFLICT (slug) DO UPDATE SET
             title = EXCLUDED.title,
             lat = EXCLUDED.lat,
             lng = EXCLUDED.lng,
             price_cents = EXCLUDED.price_cents,
             updated_at = NOW()
           RETURNING id`,
          [
            poi.slug,
            poi.title.slice(0, 195),
            poi.db_category,
            poi.location.slice(0, 155),
            poi.harbor_or_meeting_point.slice(0, 195),
            poi.lat,
            poi.lng,
            poi.weather_suitability,
            poi.duration_minutes,
            poi.price_cents,
            poi.max_capacity,
          ]
        );

        const tourUuid = res.rows[0].id;
        await client.query(
          `INSERT INTO tour_schedules (tour_id, departure_time, available_seats, booked_seats, status)
           VALUES ($1, $2, $3, 0, 'open')
           ON CONFLICT (tour_id, departure_time) DO NOTHING`,
          [tourUuid, tomorrow.toISOString(), poi.available_seats]
        );
      }
    });

    const bulkOps = pois.slice(0, 40).map((poi) => ({
      updateOne: {
        filter: { slug: poi.slug },
        update: {
          $set: {
            tourId: poi.id,
            slug: poi.slug,
            summary: poi.summary,
            media: { heroImage: poi.image_url, gallery: [] },
            tags: [poi.category.toLowerCase()],
          },
        },
        upsert: true,
      },
    }));
    await TourContent.bulkWrite(bulkOps);
  } catch (err) {
    logger.warn('Async POI DB sync warning', { error: err.message });
  }
}

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

async function fetchFromOverpass(overpassQuery) {
  let lastErr = null;
  for (const endpoint of OVERPASS_MIRRORS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'ExcursionOS/1.0',
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: AbortSignal.timeout(12000),
      });
      if (response.ok) {
        return await response.json();
      }
      lastErr = new Error(`${endpoint} returned status ${response.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('All Overpass mirrors failed');
}

async function discoverPois({ lat, lng, radius, query: searchQuery } = {}) {
  const originLat = Number.isFinite(Number(lat)) ? Number(lat) : DEFAULT_LAT;
  const originLng = Number.isFinite(Number(lng)) ? Number(lng) : DEFAULT_LNG;
  const searchRadius = Number.isFinite(Number(radius)) ? Number(radius) : DEFAULT_RADIUS;

  const latRound = originLat.toFixed(2);
  const lngRound = originLng.toFixed(2);
  const cacheKey = `geo_pois:${latRound}:${lngRound}:${searchRadius}`;

  let pois = await getCache(cacheKey);
  let redisCacheStatus = 'HIT';

  if (!pois) {
    redisCacheStatus = 'MISS';
    const overpassQuery = `[out:json][timeout:15];(node["tourism"~"attraction|museum|viewpoint|theme_park|zoo"](around:${searchRadius},${originLat},${originLng});node["historic"~"monument|castle|memorial|ruins|heritage"](around:${searchRadius},${originLat},${originLng});node["leisure"~"nature_reserve|water_park|park|marina"](around:${searchRadius},${originLat},${originLng}););out center 40;`;

    try {
      const data = await fetchFromOverpass(overpassQuery);
      const elements = Array.isArray(data.elements) ? data.elements : [];

      pois = elements
        .map((el) => transformOsmElement(el, originLat, originLng))
        .filter(Boolean)
        .sort((a, b) => a.distance_km - b.distance_km);

      if (pois.length > 0) {
        await setCache(cacheKey, pois, 3600);
        setImmediate(() => {
          syncPoisToDatabases(pois);
        });
      }
    } catch (err) {
      logger.warn('Overpass mirrors unavailable, falling back to PostgreSQL tours', {
        error: err.message,
      });
      const dbRes = await query(
        `SELECT t.*, g.id AS g_id, u.full_name AS guide_name, g.languages AS guide_languages, g.rating_avg AS guide_rating
         FROM tours t
         LEFT JOIN guides g ON g.id = t.guide_id
         LEFT JOIN users u ON u.id = g.user_id
         WHERE t.is_active = TRUE`
      );
      pois = dbRes.rows
        .map((row) => ({
          id: row.slug || row.id,
          slug: row.slug,
          title: row.title,
          lat: Number(row.lat ?? originLat),
          lng: Number(row.lng ?? originLng),
          distance_km: haversineKm(originLat, originLng, Number(row.lat ?? originLat), Number(row.lng ?? originLng)),
          category: row.category,
          is_guided: Boolean(row.guide_id),
          isGuided: Boolean(row.guide_id),
          price_usd: Math.round((row.price_cents || 1500) / 100),
          price_cents: row.price_cents || 1500,
          capacity_badge: row.category === 'MUSEUM_INDOOR' ? '🏛️ Direct Museum Pass' : '🚤 Boat seats',
          max_capacity: row.max_capacity,
          available_seats: row.max_capacity,
          image_url: CATEGORY_IMAGES[row.category === 'BOAT_CRUISE' ? 'Boat Cruise' : 'Viewpoint & Nature'],
          media: { heroImage: CATEGORY_IMAGES[row.category === 'BOAT_CRUISE' ? 'Boat Cruise' : 'Viewpoint & Nature'] },
          weather_suitability: row.weather_suitability,
          location: row.location,
          harbor_or_meeting_point: row.harbor_or_meeting_point,
          duration_minutes: row.duration_minutes,
          guide_id: row.guide_id,
          guide_name: row.guide_name,
          guide_rating: row.guide_rating ? Number(row.guide_rating) : null,
          guide_languages: row.guide_languages || [],
          summary: `${row.title} (${row.location})`,
        }))
        .sort((a, b) => a.distance_km - b.distance_km);
    }
  } else {
    // Recompute exact distance_km relative to exact unrounded request lat/lng
    pois = pois
      .map((p) => ({
        ...p,
        distance_km: haversineKm(originLat, originLng, p.lat, p.lng),
      }))
      .sort((a, b) => a.distance_km - b.distance_km);
  }

  let filtered = pois;
  if (searchQuery && String(searchQuery).trim()) {
    const q = String(searchQuery).trim().toLowerCase();
    filtered = pois.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q)
    );
  }

  return {
    items: filtered,
    total: filtered.length,
    center: { lat: originLat, lng: originLng, radius: searchRadius },
    redis_cache_status: redisCacheStatus,
    cache_key: cacheKey,
  };
}

async function geocodeCity(city) {
  if (!city || !String(city).trim()) {
    throw new Error('City query parameter is required');
  }
  const cleanCity = String(city).trim();
  const cacheKey = `geo_city:${cleanCity.toLowerCase()}`;
  const cached = await getCache(cacheKey);
  if (cached) {
    return { ...cached, redis_cache_status: 'HIT' };
  }

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
    cleanCity
  )}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'ExcursionOS/1.0 (hackathon-geo-discovery)',
    },
  });

  if (!response.ok) {
    throw new Error(`Nominatim API returned status ${response.status}`);
  }
  const results = await response.json();
  if (!Array.isArray(results) || results.length === 0) {
    return null;
  }

  const top = results[0];
  const payload = {
    lat: Number(top.lat),
    lng: Number(top.lon),
    display_name: top.display_name,
  };

  await setCache(cacheKey, payload, 86400);
  return { ...payload, redis_cache_status: 'MISS' };
}

module.exports = {
  discoverPois,
  geocodeCity,
};
