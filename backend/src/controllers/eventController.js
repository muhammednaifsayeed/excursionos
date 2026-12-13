const EventAuditLog = require('../models/EventAuditLog');
const { redis } = require('../config/redis');
const { query } = require('../config/postgres');

async function getAuditLogs(req, res) {
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const routingKey = req.query.routingKey;

  const filter = routingKey ? { routingKey } : {};
  const [logs, confirmedCount, cancelledCount, revenueCents, popularTours] = await Promise.all([
    EventAuditLog.find(filter).sort({ processedAt: -1 }).limit(limit).lean(),
    redis.get('stats:bookings:confirmed_count'),
    redis.get('stats:bookings:cancelled_count'),
    redis.get('stats:bookings:revenue_cents'),
    redis.zrevrange('stats:tours:popular', 0, 4, 'WITHSCORES'),
  ]);

  const outboxRes = await query(
    `SELECT status, COUNT(*)::int AS count FROM outbox_events GROUP BY status`
  );

  res.json({
    success: true,
    data: {
      realtimeMetrics: {
        confirmedBookings: parseInt(confirmedCount || '0', 10),
        cancelledBookings: parseInt(cancelledCount || '0', 10),
        revenueCents: parseInt(revenueCents || '0', 10),
        popularTours,
      },
      outboxSummary: outboxRes.rows,
      auditLogs: logs,
    },
  });
}

module.exports = {
  getAuditLogs,
};
