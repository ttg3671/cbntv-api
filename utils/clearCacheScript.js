import redisClient from "../config/redis.js";
import logger from "../libs/logger.js";
import { HOST, NODE_ENV } from "../config/env.js";

async function clearRedis() {
  logger.info(`Running clear-cache in [${NODE_ENV || 'production'}] environment...`);
  logger.info(`Connecting to Redis at: ${HOST}...`);

  try {
    // Check if client is already connected or wait for it
    if (redisClient.status !== 'ready') {
      logger.info(`Redis status: ${redisClient.status}. Waiting for ready...`);
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Redis connection timeout')), 5000);
        redisClient.once('ready', () => {
          clearTimeout(timeout);
          resolve();
        });
        redisClient.once('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });
    }

    logger.info("Starting Redis cache flush (FLUSHALL)...");
    await redisClient.flushall();
    logger.info("✅ SUCCESS: All Redis cache cleared successfully.");
    
    await redisClient.quit();
    process.exit(0);
  } catch (error) {
    logger.error("❌ ERROR: Failed to clear Redis cache:", error);
    process.exit(1);
  }
}

clearRedis();
