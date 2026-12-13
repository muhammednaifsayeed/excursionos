require('dotenv').config();

const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 5000,
  postgres: {
    connectionString:
      process.env.DATABASE_URL ||
      'postgres://excursion_user:excursion_password@localhost:5432/excursionos_db',
  },
  mongo: {
    uri:
      process.env.MONGO_URI ||
      'mongodb://excursion_admin:excursion_secret@localhost:27017/excursionos_nosql?authSource=admin',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
  rabbitmq: {
    url:
      process.env.RABBITMQ_URL ||
      'amqp://excursion_mq:excursion_mq_pass@localhost:5672',
    exchange: process.env.RABBITMQ_EXCHANGE || 'tour_events',
  },
  cdc: {
    pollIntervalMs: parseInt(process.env.OUTBOX_POLL_INTERVAL_MS, 10) || 2000,
    batchSize: parseInt(process.env.OUTBOX_BATCH_SIZE, 10) || 25,
  },
};

module.exports = config;
