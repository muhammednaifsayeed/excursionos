const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const legacyController = require('../controllers/legacyController');

const router = express.Router();
router.get('/export-csv', asyncHandler(legacyController.exportCsv));
router.get('/export-manifest/:id', asyncHandler(legacyController.exportManifest));

module.exports = router;
