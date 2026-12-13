const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const tourController = require('../controllers/tourController');

const router = express.Router();

router.get('/', asyncHandler(tourController.listTours));
router.get('/operations', asyncHandler(tourController.listOperationalTours));
router.get('/:idOrSlug', asyncHandler(tourController.getTour));
router.post('/', asyncHandler(tourController.createTour));
router.patch('/:id', asyncHandler(tourController.updateTour));

module.exports = router;
