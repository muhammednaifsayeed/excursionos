const crypto = require('crypto');
const { withTransaction } = require('../config/postgres');
const { publishEvent } = require('../config/rabbitmq');
const config = require('../config');
const logger = require('../utils/logger');

let relayTimer = null;
let isPolling = false;

/**
 * Inserts an outbox event inside an existing PostgreSQL transaction.
 */
async function enqueueOutboxEvent(
  client,
  { aggregateType, aggregateId, eventType, payload }
) {
  const eventId = crypto.randomUUID();
  const envelope = {
    eventId,
    eventType,
    aggregateType,
    aggregateId: String(aggregateId),
    occurredAt: new Date().toISOString(),
    data: payload,
  };

  await client.query(
    `INSERT INTO outbox_events (event_id, aggregate_type, aggregate_id, event_type, payload)
     VALUES ($1, $2, $3, $4, $5)`,
    [eventId, aggregateType, String(aggregateId), eventType, JSON.stringify(envelope)]
  );

  return eventId;
}

/**
 * Polls pending outbox events using FOR UPDATE SKIP LOCKED and publishes them
 * to RabbitMQ `tour_events`.
 */
async function processOutboxBatch() {
  if (isPolling) return 0;
  isPolling = true;
  let publishedCount = 0;

  try {
    await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT id, event_id, event_type, aggregate_type, aggregate_id, payload, retry_count
         FROM outbox_events
         WHERE status = 'pending'
         ORDER BY created_at ASC
         LIMIT $1
         FOR UPDATE SKIP LOCKED`,
        [config.cdc.batchSize]
      );

      for (const row of rows) {
        try {
          await publishEvent(row.event_type, row.payload, {
            'x-event-id': row.event_id,
            'x-aggregate-type': row.aggregate_type,
            'x-aggregate-id': row.aggregate_id,
          });

          await client.query(
            `UPDATE outbox_events
             SET status = 'published', published_at = NOW(), last_error = NULL
             WHERE id = $1`,
            [row.id]
          );
          publishedCount += 1;
        } catch (err) {
          const nextRetry = row.retry_count + 1;
          const nextStatus = nextRetry >= 5 ? 'failed' : 'pending';
          await client.query(
            `UPDATE outbox_events
             SET retry_count = $1, status = $2, last_error = $3
             WHERE id = $4`,
            [nextRetry, nextStatus, err.message, row.id]
          );
          logger.warn('Failed to publish outbox event', {
            eventId: row.event_id,
            eventType: row.event_type,
            retry: nextRetry,
            error: err.message,
          });
        }
      }
    });

    if (publishedCount > 0) {
      logger.debug(`CDC Outbox Relay published ${publishedCount} event(s)`);
    }
    return publishedCount;
  } finally {
    isPolling = false;
  }
}

function startOutboxRelay() {
  if (relayTimer) return;
  relayTimer = setInterval(() => {
    processOutboxBatch().catch((err) => {
      logger.error('Outbox relay cycle error', { error: err.message });
    });
  }, config.cdc.pollIntervalMs);
  logger.info(
    `CDC Outbox Relay started (interval=${config.cdc.pollIntervalMs}ms, batch=${config.cdc.batchSize})`
  );
}

function stopOutboxRelay() {
  if (relayTimer) {
    clearInterval(relayTimer);
    relayTimer = null;
    logger.info('CDC Outbox Relay stopped');
  }
}

module.exports = {
  enqueueOutboxEvent,
  processOutboxBatch,
  startOutboxRelay,
  stopOutboxRelay,
};
