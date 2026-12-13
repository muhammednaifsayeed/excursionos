const reviewService = require('../services/reviewService');

async function listTourReviews(req, res) {
  const result = await reviewService.listReviewsByTour(req.params.tourId, req.query);
  res.json({ success: true, data: result });
}

async function listReviews(req, res) {
  const result = await reviewService.listRecentReviews(req.query);
  res.json({ success: true, data: result });
}

async function createReview(req, res) {
  const result = await reviewService.createReview(req.body);
  res.status(201).json({ success: true, data: result });
}

async function deleteReview(req, res) {
  const result = await reviewService.deleteReview(req.params.reviewId);
  res.json({ success: true, data: result });
}

module.exports = {
  listTourReviews,
  listReviews,
  createReview,
  deleteReview,
};
