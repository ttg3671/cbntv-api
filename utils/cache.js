import redisClient from "../config/redis.js"; 
import logger from "../libs/logger.js";

export const getOrSetCache = async (key, cb, ttl = 3600) => {
  try {
    const cachedData = await redisClient.get(key);
    if (cachedData) {
      logger.info(`Cache Hit: ${key}`);
      // console.log(cachedData);
      return JSON.parse(cachedData);
    }

    logger.info(`Cache Miss: ${key}. Fetching fresh data...`);
    const freshData = await cb();
    
    if (freshData !== undefined && freshData !== null) {
      await redisClient.set(key, JSON.stringify(freshData), 'EX', ttl);
      logger.info(`Cache Set: ${key} with TTL ${ttl}s`);
    }
    return freshData;
  } catch (error) {
    logger.error(`Cache Error for ${key}:`, error);
    return await cb();
  }
};

export const clearCache = async (pattern) => {
  try {
    if (!pattern) return;

    logger.info(`Requested cache invalidation for pattern: ${pattern}`);

    // Exact key match (no wildcard)
    if (!pattern.includes('*')) {
      const deleted = await redisClient.del(pattern);
      if (deleted > 0) {
        logger.info(`Successfully invalidated exact key: ${pattern}`);
      } else {
        logger.info(`Key not found, nothing to delete: ${pattern}`);
      }
      return;
    }

    // Pattern-based match using SCAN
    let cursor = '0';
    let totalDeleted = 0;
    
    do {
      const [newCursor, keys] = await redisClient.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = newCursor;
      
      if (keys && keys.length > 0) {
        await redisClient.del(...keys);
        totalDeleted += keys.length;
      }
    } while (cursor !== '0');

    if (totalDeleted > 0) {
      logger.info(`Successfully invalidated ${totalDeleted} keys matching pattern: ${pattern}`);
    } else {
      logger.info(`No keys found matching pattern: ${pattern}`);
    }
  } catch (error) {
    logger.error(`Cache Invalidation Error for ${pattern}:`, error);
  }
};