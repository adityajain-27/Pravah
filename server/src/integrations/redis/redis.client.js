import { createClient } from "redis";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

export const redisClient = createClient({
  url: env.REDIS_URL,
  socket: {
    reconnectStrategy: (retries) => retries >= 5 ? false : Math.min(retries * 250, 5_000),
  },
});

redisClient.on("connect", () => logger.info("Redis connected"));
redisClient.on("ready", () => logger.info("Redis ready"));
redisClient.on("reconnecting", () => logger.warn("Redis reconnecting"));
redisClient.on("error", (err) => logger.error({ err }, "Redis client error"));

export async function connectRedis() {
  if (redisClient.isOpen) return redisClient.isReady;
  try {
    await redisClient.connect();
    return redisClient.isReady;
  } catch (err) {
    logger.error({ err }, "Redis connection failed — live GPS cache disabled");
    return false;
  }
}

export async function disconnectRedis() {
  if (!redisClient.isOpen) return;
  try {
    await redisClient.quit();
    logger.info("Redis disconnected");
  } catch (err) {
    logger.error({ err }, "Redis disconnect failed");
    if (redisClient.isOpen) redisClient.disconnect();
  }
}

export async function pingRedis() {
  if (!redisClient.isReady) return false;
  try {
    return (await redisClient.ping()) === "PONG";
  } catch (err) {
    logger.error({ err }, "Redis health check failed");
    return false;
  }
}
