const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const adminController = require('../controllers/adminController');
const { requireAdminKey } = require('../middleware/adminAuth');

const router = express.Router();
router.get('/pending-guides', requireAdminKey, asyncHandler(adminController.listPendingGuides));
router.post('/approve-guide/:id', requireAdminKey, asyncHandler(adminController.approveGuide));
router.post('/reject-guide/:id', requireAdminKey, asyncHandler(adminController.rejectGuide));

module.exports = router;
