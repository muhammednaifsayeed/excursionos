const { checkPostgresHealth, query } = require('../config/postgres');
const { checkMongoHealth } = require('../config/mongo');
const { checkRedisHealth } = require('../config/redis');
const { checkRabbitMQHealth } = require('../config/rabbitmq');

async function getHealth(req, res) {
  const checks = await Promise.allSettled([
    checkPostgresHealth(),
    checkMongoHealth(),
    checkRedisHealth(),
    checkRabbitMQHealth(),
  ]);

  const [pg, mongo, redis, rabbitmq] = checks.map((result) =>
    result.status === 'fulfilled'
      ? result.value
      : { status: 'down', error: result.reason?.message || 'Unknown error' }
  );

  let outboxStats = null;
  if (pg.status === 'up') {
    const { rows } = await query(
      `SELECT status, COUNT(*)::int AS count FROM outbox_events GROUP BY status`
    );
    outboxStats = rows.reduce((acc, row) => {
      acc[row.status] = row.count;
      return acc;
    }, {});
  }

  const allUp = [pg, mongo, redis, rabbitmq].every((s) => s.status === 'up');

  res.status(allUp ? 200 : 503).json({
    success: allUp,
    service: 'excursionos-bff',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    dependencies: {
      postgres: pg,
      mongodb: mongo,
      redis,
      rabbitmq,
    },
    cdcOutbox: outboxStats,
  });
}

module.exports = {
  getHealth,
};
