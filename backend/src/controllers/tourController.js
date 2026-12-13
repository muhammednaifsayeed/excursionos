const tourService = require('../services/tourService');
const geoDiscoveryService = require('../services/geoDiscoveryService');

async function listTours(req, res) {
  const { lat, lng, radius, query } = req.query;
  const result = await geoDiscoveryService.discoverPois({ lat, lng, radius, query });
  const publishedTours = (await tourService.listOperationalTours())
    .filter((tour) => Boolean(tour.operator_license) && tour.lat != null && tour.lng != null)
    .map((tour) => {
      const tourLat = Number(tour.lat ?? result.center.lat);
      const tourLng = Number(tour.lng ?? result.center.lng);
      const distanceKm = Math.acos(Math.min(1, Math.max(-1,
        Math.sin(result.center.lat * Math.PI / 180) * Math.sin(tourLat * Math.PI / 180) +
        Math.cos(result.center.lat * Math.PI / 180) * Math.cos(tourLat * Math.PI / 180) *
        Math.cos((tourLng - result.center.lng) * Math.PI / 180)
      ))) * 6371;
      return {
        ...tour,
        lat: tourLat,
        lng: tourLng,
        distance_km: distanceKm,
        price_usd: Number(tour.price_cents || 0) / 100,
        available_seats: Number(tour.available_seats ?? tour.max_capacity),
        max_capacity: Number(tour.max_capacity),
        harbor_or_meeting_point: tour.harbor_or_meeting_point,
        weather_suitability: tour.weather_suitability,
        summary: `${tour.title} offered by ${tour.agency_name || 'a local operator'}`,
      };
    })
    .filter((tour) => tour.distance_km <= Number(result.center.radius || 25000) / 1000)
    .filter((tour) => !query || `${tour.title} ${tour.category} ${tour.location}`.toLowerCase().includes(String(query).toLowerCase()));
  const existingIds = new Set(result.items.map((item) => String(item.id)));
  const newTours = publishedTours.filter((tour) => !existingIds.has(String(tour.id)));
  result.items = [...newTours, ...result.items].sort((a, b) => Number(a.distance_km || 0) - Number(b.distance_km || 0));
  result.total = result.items.length;
  res.json({ success: true, data: result, ...result });
}

async function listOperationalTours(req, res) {
  const result = await tourService.listOperationalTours(req.query.operator_license || null);
  res.json({ success: true, data: { items: result } });
}

async function getTour(req, res) {
  const result = await tourService.getTourByIdOrSlug(req.params.idOrSlug);
  res.json({ success: true, data: result });
}

async function createTour(req, res) {
  const result = await tourService.createTour(req.body);
  res.status(201).json({ success: true, data: result });
}

async function updateTour(req, res) {
  const result = await tourService.updateTour(req.params.id, req.body);
  res.json({ success: true, data: result });
}

module.exports = {
  listTours,
  listOperationalTours,
  getTour,
  createTour,
  updateTour,
};
