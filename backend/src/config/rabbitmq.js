const amqp = require('amqplib');
const config = require('./index');
const logger = require('../utils/logger');

let connection = null;
let channel = null;

const EXCHANGE = config.rabbitmq.exchange;
const DLX_EXCHANGE = `${EXCHANGE}.dlx`;

async function connectRabbitMQ() {
  if (connection && channel) return { connection, channel };

  connection = await amqp.connect(config.rabbitmq.url);
  connection.on('error', (err) => {
    logger.error('RabbitMQ connection error', { error: err.message });
  });
  connection.on('close', () => {
    logger.warn('RabbitMQ connection closed');
    connection = null;
    channel = null;
  });

  channel = await connection.createConfirmChannel();
  await channel.prefetch(10);

  // Primary topic exchange for CDC domain events
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  // Dead-letter exchange for failed/unprocessed messages
  await channel.assertExchange(DLX_EXCHANGE, 'topic', { durable: true });
  await channel.assertQueue(`${EXCHANGE}.dead_letters`, { durable: true });
  await channel.bindQueue(`${EXCHANGE}.dead_letters`, DLX_EXCHANGE, '#');

  logger.info(`RabbitMQ 3 connected (Topic Exchange: ${EXCHANGE})`);
  return { connection, channel };
}

function getChannel() {
  if (!channel) {
    throw new Error('RabbitMQ channel not initialized');
  }
  return channel;
}

/**
 * Publishes a persistent JSON event to the `tour_events` topic exchange
 * using publisher confirms.
 */
async function publishEvent(routingKey, payload, headers = {}) {
  const ch = getChannel();
  const messageBuffer = Buffer.from(JSON.stringify(payload));

  return new Promise((resolve, reject) => {
    ch.publish(
      EXCHANGE,
      routingKey,
      messageBuffer,
      {
        persistent: true,
        contentType: 'application/json',
        timestamp: Date.now(),
        headers,
      },
      (err) => {
        if (err) return reject(err);
        return resolve(true);
      }
    );
  });
}

/**
 * Creates a durable queue bound to one or more routing keys on `tour_events`
 * with dead-lettering enabled.
 */
async function subscribe(queueName, bindingKeys, handler) {
  const ch = getChannel();
  await ch.assertQueue(queueName, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': DLX_EXCHANGE,
    },
  });

  for (const key of bindingKeys) {
    await ch.bindQueue(queueName, EXCHANGE, key);
  }

  await ch.consume(queueName, async (msg) => {
    if (!msg) return;
    const routingKey = msg.fields.routingKey;
    try {
      const content = JSON.parse(msg.content.toString('utf8'));
      await handler(content, routingKey, msg);
      ch.ack(msg);
    } catch (err) {
      logger.error('Error processing RabbitMQ message', {
        queue: queueName,
        routingKey,
        error: err.message,
      });
      // Reject without requeue so it routes to DLX
      ch.nack(msg, false, false);
    }
  });

  logger.info(`Subscribed queue "${queueName}" to [${bindingKeys.join(', ')}]`);
}

async function checkRabbitMQHealth() {
  const start = Date.now();
  if (!connection || !channel) {
    throw new Error('RabbitMQ not connected');
  }
  await channel.checkExchange(EXCHANGE);
  return { status: 'up', latencyMs: Date.now() - start };
}

async function closeRabbitMQ() {
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
    logger.info('RabbitMQ connection closed');
  } finally {
    channel = null;
    connection = null;
  }
}

module.exports = {
  EXCHANGE,
  connectRabbitMQ,
  publishEvent,
  subscribe,
  checkRabbitMQHealth,
  closeRabbitMQ,
};
