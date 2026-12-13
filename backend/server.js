const cron = require('node-cron');
const config = require('./src/config');
const app = require('./src/app');
const logger = require('./src/utils/logger');
const { connectPostgres, closePostgres, query } = require('./src/config/postgres');
const { connectMongo, closeMongo } = require('./src/config/mongo');
const { connectRedis, closeRedis, delCachePattern, getCache } = require('./src/config/redis');
const { connectRabbitMQ, closeRabbitMQ } = require('./src/config/rabbitmq');
const { initPostgresSchema } = require('./src/db/postgresSchema');
const { startOutboxRelay, stopOutboxRelay } = require('./src/cdc/outboxRelay');
const { startEventConsumers } = require('./src/cdc/eventConsumers');
const { replaceActiveAlerts, getActiveAlerts } = require('./src/services/watchdogState');

let httpServer = null;
let departureCronTask = null;
let watchdogCronTask = null;
global.weatherDisrupted = false;

async function bootstrap() {
  try {
    logger.info('Bootstrapping ExcursionOS BFF...');

    await Promise.all([
      connectPostgres(),
      connectMongo(),
      connectRedis(),
      connectRabbitMQ(),
    ]);

    await initPostgresSchema();
    global.weatherDisrupted = (await getCache('excursionos:weather_disrupted')) === true;
    await startEventConsumers();
    startOutboxRelay();

    // Scheduled job: mark past open/full schedules as departed every 5 minutes
    departureCronTask = cron.schedule('*/5 * * * *', async () => {
      try {
        const res = await query(
          `UPDATE tour_schedules
           SET status = 'departed', version = version + 1
           WHERE status IN ('open', 'full') AND departure_time < NOW()`
        );
        if (res.rowCount > 0) {
          await delCachePattern('tour:detail:*');
          await delCachePattern('tours:list:*');
          logger.info(`Cron marked ${res.rowCount} past schedule(s) as departed`);
        }
      } catch (err) {
        logger.error('Departure cron job error', { error: err.message });
      }
    });

    // Escalate departures within 30 minutes when the assigned guide has not checked in.
    watchdogCronTask = cron.schedule('* * * * *', async () => {
      try {
        const { rows } = await query(
          `SELECT s.id, s.tour_id, t.title, s.departure_time
           FROM tour_schedules s
           JOIN tours t ON s.tour_id = t.id
           WHERE s.departure_time > NOW()
             AND s.departure_time <= (NOW() + INTERVAL '30 minutes')
             AND s.guide_checked_in = FALSE
             AND s.status IN ('open', 'full')`
        );
        const previouslyActive = new Set(getActiveAlerts().map((alert) => String(alert.schedule_id)));
        replaceActiveAlerts(rows);
        for (const row of rows) {
          if (!previouslyActive.has(String(row.id))) {
            logger.warn('⚠️ WATCHDOG ESCALATION: Tour departing in <30m with no guide check-in!', {
              scheduleId: row.id,
              tourId: row.tour_id,
              title: row.title,
              departureTime: row.departure_time,
            });
          }
        }
      } catch (err) {
        logger.error('Guide safety watchdog cron job error', { error: err.message });
      }
    });

    httpServer = app.listen(config.port, () => {
      logger.info(`ExcursionOS Express BFF listening on http://localhost:${config.port}`);
    });
  } catch (err) {
    logger.error('Fatal bootstrap error', { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.warn(`Received ${signal}. Starting graceful shutdown...`);
  stopOutboxRelay();
  if (departureCronTask) {
    departureCronTask.stop();
  }
  if (watchdogCronTask) watchdogCronTask.stop();

  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
    logger.info('HTTP server closed');
  }

  await Promise.allSettled([
    closeRabbitMQ(),
    closeRedis(),
    closeMongo(),
    closePostgres(),
  ]);

  logger.info('Graceful shutdown complete');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

bootstrap();
