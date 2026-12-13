const crypto = require('crypto');
const { query, withTransaction } = require('../config/postgres');
const { delCachePattern } = require('../config/redis');
const ReviewMedia = require('../models/ReviewMedia');
const { enqueueOutboxEvent } = require('../cdc/outboxRelay');
const AppError = require('../utils/AppError');

async function listReviewsByTour(tourId, { page = 1, limit = 10 } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
  const skip = (safePage - 1) * safeLimit;

  const [items, total] = await Promise.all([
    ReviewMedia.find({ tourId }).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
    ReviewMedia.countDocuments({ tourId }),
  ]);

  return {
    items,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

async function listRecentReviews({ page = 1, limit = 100 } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(250, Math.max(1, parseInt(limit, 10) || 100));
  const skip = (safePage - 1) * safeLimit;
  const [items, total] = await Promise.all([
    ReviewMedia.find({}).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
    ReviewMedia.countDocuments({}),
  ]);
  return {
    items,
    pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) },
  };
}

async function createReview(payload = {}) {
  let tourId = payload.tourId || payload.tour_id || null;
  const userId = payload.userId || payload.user_id || payload.traveler_id ||
    `traveler:${String(payload.traveler_name || payload.authorName || 'guest').trim().toLowerCase()}`;
  const authorName = payload.authorName || payload.traveler_name || 'Traveler';
  const tourName = payload.tourName || payload.tour_name || payload.title || 'Landmark memory';
  const title = payload.title || tourName;
  const rating = Number(payload.rating);
  const comment = String(payload.comment || '').trim();
  const category = String(payload.category || '');
  const photoUrl = String(payload.photoUrl || payload.photo_url || '');
  const visitedAt = String(payload.visitedAt || payload.visited_at || '');
  if (!tourName.trim() || !authorName.trim() || !Number.isInteger(rating) || rating < 1 || rating > 5 || !comment) {
    throw new AppError('Missing or invalid journal review fields', 400, 'VALIDATION_ERROR');
  }

  let tour = null;
  if (tourId) {
    const tourRes = await query('SELECT id, guide_id FROM tours WHERE id = $1', [tourId]);
    tour = tourRes.rows[0] || null;
  }
  const reviewId = crypto.randomUUID();
  const guideId = tour?.guide_id || null;
  const linkedTourId = tour ? String(tour.id) : `journal:${reviewId}`;
  let verifiedBooking = false;
  if (tour) {
    const bookingCheck = await query(
      `SELECT id FROM bookings
       WHERE tour_id = $1 AND user_id = $2 AND status IN ('confirmed', 'completed')
       LIMIT 1`,
      [tour.id, userId]
    );
    verifiedBooking = bookingCheck.rows.length > 0;
  }

  const photos = Array.isArray(payload.photos) ? [...payload.photos] : [];
  if (photoUrl && !photos.some((photo) => photo?.url === photoUrl)) photos.push({ url: photoUrl });
  const reviewDoc = await ReviewMedia.create({
    reviewId,
    tourId: linkedTourId,
    tourName,
    category,
    photoUrl: photoUrl || photos[0]?.url || '',
    visitedAt,
    guideId,
    userId,
    authorName,
    rating,
    title,
    comment,
    photos,
    verifiedBooking,
  });

  if (tour) {
    const [tourStats] = await ReviewMedia.aggregate([
      { $match: { tourId: linkedTourId } },
      { $group: { _id: '$tourId', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);
    const [guideStats] = guideId
      ? await ReviewMedia.aggregate([
          { $match: { guideId } },
          { $group: { _id: '$guideId', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
        ])
      : [null];

    await withTransaction(async (client) => {
      if (tourStats) {
        await client.query(
          'UPDATE tours SET rating_avg = $1, review_count = $2, updated_at = NOW() WHERE id = $3',
          [Number(tourStats.avg).toFixed(2), tourStats.count, tour.id]
        );
      }
      if (guideId && guideStats) {
        await client.query(
          'UPDATE guides SET rating_avg = $1, review_count = $2 WHERE id = $3',
          [Number(guideStats.avg).toFixed(2), guideStats.count, guideId]
        );
      }
      await enqueueOutboxEvent(client, {
        aggregateType: 'review',
        aggregateId: reviewId,
        eventType: 'review.created',
        payload: { reviewId, tourId: linkedTourId, guideId, userId, rating, verifiedBooking },
      });
    });
    await delCachePattern(`tour:detail:${tour.id}*`);
    await delCachePattern('tours:list:*');
    await delCachePattern('guides:*');
  }
  return reviewDoc.toObject();
}

async function deleteReview(reviewId) {
  const deleted = await ReviewMedia.findOneAndDelete({ reviewId }).lean();
  if (!deleted) throw new AppError('Journal entry not found', 404, 'REVIEW_NOT_FOUND');
  return { reviewId, deleted: true };
}

module.exports = {
  listReviewsByTour,
  listRecentReviews,
  createReview,
  deleteReview,
};
