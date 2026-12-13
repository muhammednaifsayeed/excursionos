import axios from 'axios';

const API_BASE =
  typeof window !== 'undefined' && window.location && window.location.hostname
    ? `http://${window.location.hostname}:5000`
    : 'http://localhost:5000';
const PRIMARY_BASE_URL = `${API_BASE}/api/v1`;
const FALLBACK_BASE_URL = `${API_BASE}/api`;

const api = axios.create({
  baseURL: PRIMARY_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

const fallbackApi = axios.create({
  baseURL: FALLBACK_BASE_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Executes a request against /api/v1 and falls back to /api if the v1 route returns 404.
 */
async function requestWithFallback(config) {
  try {
    const response = await api.request(config);
    return response.data;
  } catch (error) {
    if (error?.response?.status === 404) {
      const fallbackResponse = await fallbackApi.request(config);
      return fallbackResponse.data;
    }
    throw error;
  }
}

export async function fetchTours(params = {}) {
  return requestWithFallback({
    method: 'GET',
    url: '/tours',
    params,
  });
}

export async function fetchOperatorTours(operatorLicense) {
  return requestWithFallback({
    method: 'GET',
    url: '/tours/operations',
    params: operatorLicense ? { operator_license: operatorLicense } : {},
  });
}

export async function createBooking(payload) {
  return requestWithFallback({
    method: 'POST',
    url: '/bookings',
    data: payload,
  });
}

export async function fetchBookings(operatorLicense) {
  return requestWithFallback({
    method: 'GET',
    url: '/bookings',
    params: operatorLicense ? { operator_license: operatorLicense } : {},
  });
}

export async function publishTour(payload) {
  return requestWithFallback({ method: 'POST', url: '/tours', data: payload });
}

export async function rebookBooking(bookingId, newTourId, slot) {
  return requestWithFallback({
    method: 'POST',
    url: `/bookings/${encodeURIComponent(bookingId)}/rebook`,
    data: { new_tour_id: newTourId, slot },
  });
}

export async function refundBooking(bookingId) {
  return requestWithFallback({
    method: 'POST',
    url: `/bookings/${encodeURIComponent(bookingId)}/refund`,
  });
}

export async function guideCheckIn(tourId, guideId) {
  return requestWithFallback({
    method: 'POST',
    url: '/guide/checkin',
    data: { tour_id: tourId, guide_id: guideId },
  });
}

export async function verifyTicket(bookingRef, token) {
  return requestWithFallback({
    method: 'POST',
    url: '/tickets/verify',
    data: { booking_ref: bookingRef, token },
  });
}

export async function applyGuide(payload) {
  return requestWithFallback({
    method: 'POST',
    url: '/guides/apply',
    data: payload,
  });
}

export async function fetchGuides() {
  return requestWithFallback({ method: 'GET', url: '/guides' });
}

export async function authenticateGuide(payload) {
  return requestWithFallback({ method: 'POST', url: '/guides/auth', data: payload });
}

export async function fetchGuideProfile(guideId) {
  return requestWithFallback({ method: 'GET', url: `/guides/${encodeURIComponent(guideId)}` });
}

export async function updateGuideProfile(guideId, payload) {
  return requestWithFallback({ method: 'PUT', url: `/guides/${encodeURIComponent(guideId)}/profile`, data: payload });
}

export async function createGuideHire(guideId, payload) {
  return requestWithFallback({ method: 'POST', url: `/guides/${encodeURIComponent(guideId)}/bookings`, data: payload });
}

export async function fetchPendingGuides(adminApiKey) {
  return requestWithFallback({
    method: 'GET',
    url: '/admin/pending-guides',
    headers: { 'x-admin-key': adminApiKey },
  });
}

export async function approveGuide(adminApiKey, guideId) {
  return requestWithFallback({
    method: 'POST',
    url: `/admin/approve-guide/${encodeURIComponent(guideId)}`,
    headers: { 'x-admin-key': adminApiKey },
  });
}

export async function rejectGuide(adminApiKey, guideId) {
  return requestWithFallback({
    method: 'POST',
    url: `/admin/reject-guide/${encodeURIComponent(guideId)}`,
    headers: { 'x-admin-key': adminApiKey },
  });
}

export async function simulateWeatherDisruption(tourId, reason) {
  return requestWithFallback({
    method: 'POST',
    url: '/disruptions/simulate-weather',
    data: { tourId, reason },
  });
}

export async function executeReschedule(payload) {
  return requestWithFallback({
    method: 'POST',
    url: '/disruptions/reschedule',
    data: typeof payload === 'string' ? { proposalId: payload } : payload,
  });
}

export function getLegacyCsvUrl(tourId = null, operatorLicense = null) {
  const selectedBase = typeof window !== 'undefined' ? FALLBACK_BASE_URL : PRIMARY_BASE_URL;
  const base = selectedBase.replace(/\/+$/, '');
  const endpoint = tourId == null
    ? `${base}/legacy/export-csv`
    : `${base}/legacy/export-manifest/${encodeURIComponent(tourId)}`;
  return operatorLicense
    ? `${endpoint}?operator_license=${encodeURIComponent(operatorLicense)}`
    : endpoint;
}

export async function fetchJournalEntries() {
  return requestWithFallback({
    method: 'GET',
    url: '/journal',
  });
}

export async function addJournalEntry(payload) {
  return requestWithFallback({
    method: 'POST',
    url: '/journal',
    data: payload,
  });
}

export async function fetchReviews(params = {}) {
  return requestWithFallback({
    method: 'GET',
    url: '/reviews',
    params,
  });
}

export async function createReview(payload) {
  return requestWithFallback({
    method: 'POST',
    url: '/reviews',
    data: payload,
  });
}

export async function deleteReview(reviewId) {
  return requestWithFallback({
    method: 'DELETE',
    url: `/reviews/${encodeURIComponent(reviewId)}`,
  });
}

export async function checkSystemHealth() {
  return requestWithFallback({
    method: 'GET',
    url: '/health',
  });
}

export async function fetchLiveWeather(lat = 8.558, lng = 76.881) {
  return requestWithFallback({
    method: 'GET',
    url: '/external/weather',
    params: { lat, lng },
  });
}

export async function fetchFxRates() {
  return requestWithFallback({
    method: 'GET',
    url: '/external/fx-rates',
  });
}

export async function evaluateWeatherRadar(payload = {}) {
  return requestWithFallback({
    method: 'POST',
    url: '/weather/evaluate-radar',
    data: payload,
  });
}

export async function getWeatherStatus() {
  return requestWithFallback({ method: 'GET', url: '/weather/status' });
}

export async function setWeatherDisrupted(disrupted) {
  return requestWithFallback({ method: 'POST', url: disrupted ? '/weather/disrupt' : '/weather/restore' });
}

export async function fetchAgencies() {
  return requestWithFallback({ method: 'GET', url: '/agencies' });
}

export async function searchCityGeo(city) {
  return requestWithFallback({
    method: 'GET',
    url: '/geo/search',
    params: { city },
  });
}

export { api, fallbackApi, API_BASE, PRIMARY_BASE_URL, FALLBACK_BASE_URL };
export default api;
