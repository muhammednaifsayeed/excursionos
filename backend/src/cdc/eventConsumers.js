const { subscribe } = require('../config/rabbitmq');
const { redis, delCachePattern } = require('../config/redis');
const EventAuditLog = require('../models/EventAuditLog');
const logger = require('../utils/logger');

async function startEventConsumers() {
  // 1. MongoDB Event Audit Log Sink (all domain events)
  await subscribe('excursionos.audit.all', ['#'], async (event, routingKey) => {
    const eventId = event.eventId || `${routingKey}:${Date.now()}`;
    await EventAuditLog.updateOne(
      { eventId },
      {
        $setOnInsert: {
          eventId,
          routingKey,
          aggregateType: event.aggregateType || 'unknown',
          aggregateId: event.aggregateId || 'unknown',
          payload: event.data || event,
          processedAt: new Date(),
        },
      },
      { upsert: true }
    );
    logger.debug('CDC Audit Sink recorded event', { eventId, routingKey });
  });

  // 2. Redis Cache Invalidator (bookings, tours, reviews)
  await subscribe(
    'excursionos.cache.invalidator',
    ['booking.*', 'tour.*', 'review.*'],
    async (event, routingKey) => {
      await delCachePattern('tours:list:*');
      await delCachePattern('guides:*');
      await delCachePattern('analytics:*');

      const data = event.data || {};
      if (data.tourId) {
        await delCachePattern(`tour:detail:${data.tourId}*`);
      }
      if (routingKey.startsWith('tour.') && event.aggregateId) {
        await delCachePattern(`tour:detail:${event.aggregateId}*`);
      }
      logger.debug('CDC Cache Invalidator cleared stale keys', { routingKey });
    }
  );

  // 3. Real-time Redis Analytics Stream Consumer
  await subscribe(
    'excursionos.analytics.bookings',
    ['booking.*'],
    async (event, routingKey) => {
      const data = event.data || {};
      if (routingKey === 'booking.created') {
        const multi = redis.multi();
        multi.incr('stats:bookings:confirmed_count');
        if (data.totalCents) {
          multi.incrby('stats:bookings:revenue_cents', Number(data.totalCents));
        }
        if (data.tourId) {
          multi.zincrby('stats:tours:popular', Number(data.guestCount || 1), data.tourId);
        }
        await multi.exec();
      } else if (routingKey === 'booking.cancelled') {
        const multi = redis.multi();
        multi.incr('stats:bookings:cancelled_count');
        if (data.totalCents) {
          multi.decrby('stats:bookings:revenue_cents', Number(data.totalCents));
        }
        await multi.exec();
      }
      logger.debug('CDC Analytics updated Redis counters', { routingKey });
    }
  );
}

module.exports = {
  startEventConsumers,
};
