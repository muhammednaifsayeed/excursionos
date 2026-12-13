const { generateManifestCsv } = require('../services/legacyExportService');

async function exportManifest(req, res) {
  const csv = await generateManifestCsv(req.params.id, req.query.operator_license);
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename=manifest_legacy.csv',
  });
  res.send(csv);
}

async function exportCsv(req, res) {
  const tourId = req.query.tour_id || req.query.id || null;
  const csv = await generateManifestCsv(tourId, req.query.operator_license);
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename=manifest_legacy.csv',
  });
  res.send(csv);
}

module.exports = { exportManifest, exportCsv };
