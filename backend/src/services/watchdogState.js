const activeAlerts = new Map();

function replaceActiveAlerts(rows) {
  const currentIds = new Set(rows.map((row) => String(row.id)));
  for (const alertId of activeAlerts.keys()) {
    if (!currentIds.has(alertId)) activeAlerts.delete(alertId);
  }
  for (const row of rows) {
    const id = String(row.id);
    if (!activeAlerts.has(id)) {
      activeAlerts.set(id, {
        schedule_id: row.id,
        tour_id: row.tour_id,
        title: row.title,
        departure_time: row.departure_time,
        created_at: new Date().toISOString(),
      });
    }
  }
  return [...activeAlerts.values()];
}

function resolveTourAlerts(tourId) {
  for (const [id, alert] of activeAlerts.entries()) {
    if (String(alert.tour_id) === String(tourId)) activeAlerts.delete(id);
  }
}

function getActiveAlerts() {
  return [...activeAlerts.values()];
}

module.exports = { replaceActiveAlerts, resolveTourAlerts, getActiveAlerts };
