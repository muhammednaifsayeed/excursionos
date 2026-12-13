const mongoose = require('mongoose');
const config = require('./index');
const logger = require('../utils/logger');

mongoose.set('strictQuery', true);

async function connectMongo() {
  await mongoose.connect(config.mongo.uri, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 20,
  });
  logger.info('MongoDB 7 connected');
}

async function checkMongoHealth() {
  const start = Date.now();
  if (mongoose.connection.readyState !== 1) {
    throw new Error(`MongoDB not ready (state=${mongoose.connection.readyState})`);
  }
  await mongoose.connection.db.admin().ping();
  return { status: 'up', latencyMs: Date.now() - start };
}

async function closeMongo() {
  await mongoose.connection.close();
  logger.info('MongoDB connection closed');
}

module.exports = {
  mongoose,
  connectMongo,
  checkMongoHealth,
  closeMongo,
};
