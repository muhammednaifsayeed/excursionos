const guideService = require('../services/guideService');

async function listPendingGuides(req, res) {
  res.json({ success: true, data: await guideService.listPendingGuides() });
}

async function approveGuide(req, res) {
  res.json({ success: true, data: await guideService.approveGuide(req.params.id) });
}

async function rejectGuide(req, res) {
  res.json({ success: true, data: await guideService.rejectGuide(req.params.id) });
}

module.exports = { listPendingGuides, approveGuide, rejectGuide };
