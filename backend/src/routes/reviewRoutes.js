const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const reviewController = require('../controllers/reviewController');

const router = express.Router();

router.get('/tour/:tourId', asyncHandler(reviewController.listTourReviews));
router.get('/', asyncHandler(reviewController.listReviews));
router.post('/', asyncHandler(reviewController.createReview));
router.delete('/:reviewId', asyncHandler(reviewController.deleteReview));

module.exports = router;
