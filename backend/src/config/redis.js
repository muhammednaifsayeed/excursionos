const Redis = require('ioredis');
const crypto = require('crypto');
const config = require('./index');
const logger = require('../utils/logger');

const redis = new Redis(config.redis.url, {
  maxRetriesPerRequest: 3,
  lazyConnect: true,
  retryStrategy(times) {
    return Math.min(times * 200, 3000);
  },
});

redis.on('error', (err) => {
  logger.error('Redis client error', { error: err.message });
});

async function connectRedis() {
  if (redis.status === 'wait') {
    await redis.connect();
  }
  await redis.ping();
  logger.info('Redis 7 connected');
}

async function getCache(key) {
  const raw = await redis.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function setCache(key, value, ttlSeconds = 120) {
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  await redis.set(key, serialized, 'EX', ttlSeconds);
}

async function delCache(key) {
  await redis.del(key);
}

async function delCachePattern(pattern) {
  let cursor = '0';
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = nextCursor;
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } while (cursor !== '0');
}

/**
 * Acquires a distributed mutex lock in Redis (SET NX PX).
 * Returns the lock token if acquired, or null if already locked.
 */
async function acquireLock(lockKey, ttlMs = 5000) {
  const token = crypto.randomUUID();
  const res = await redis.set(lockKey, token, 'PX', ttlMs, 'NX');
  return res === 'OK' ? token : null;
}

/**
 * Releases a distributed lock only if the caller owns the token.
 */
async function releaseLock(lockKey, token) {
  if (!token) return;
  const lua = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;
  await redis.eval(lua, 1, lockKey, token);
}

async function checkRedisHealth() {
  const start = Date.now();
  const pong = await redis.ping();
  if (pong !== 'PONG') throw new Error(`Unexpected Redis PING response: ${pong}`);
  return { status: 'up', latencyMs: Date.now() - start };
}

async function closeRedis() {
  await redis.quit();
  logger.info('Redis connection closed');
}

module.exports = {
  redis,
  connectRedis,
  getCache,
  setCache,
  delCache,
  delCachePattern,
  acquireLock,
  releaseLock,
  checkRedisHealth,
  closeRedis,
};
