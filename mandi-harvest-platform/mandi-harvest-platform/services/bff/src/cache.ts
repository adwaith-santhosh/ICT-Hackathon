import { Request, Response, NextFunction } from "express";
import Redis from "ioredis";
import { Logger } from "pino";

export const redis = new Redis(
  process.env.REDIS_URL || "redis://localhost:6379",
  {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt) => Math.min(attempt * 200, 1000),
  },
);

export function cacheMiddleware(ttlSeconds: number, logger: Logger) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const key = `bff:cache:${req.originalUrl}`;
    try {
      const cached = await redis.get(key);
      if (cached) {
        res.locals.marketSnapshot = JSON.parse(cached);
        res.setHeader("X-Cache", "HIT");
      } else {
        res.setHeader("X-Cache", "MISS");
        // Only store shared market data. Forecasts and alerts are farm-specific.
        res.locals.saveMarketSnapshot = (snapshot: unknown) =>
          redis
            .setex(key, ttlSeconds, JSON.stringify(snapshot))
            .catch((error: unknown) =>
              logger.warn({ err: error }, "Could not write dashboard cache"),
            );
      }
      next();
    } catch (error) {
      logger.warn(
        { err: error },
        "Redis unavailable; serving dashboard without cache",
      );
      res.setHeader("X-Cache", "BYPASS");
      next();
    }
  };
}

export async function invalidateCache(logger: Logger, pattern = "bff:cache:*") {
  try {
    const keys: string[] = [];
    let cursor = "0";
    do {
      const [nextCursor, batch] = await redis.scan(
        cursor,
        "MATCH",
        pattern,
        "COUNT",
        100,
      );
      keys.push(...batch);
      cursor = nextCursor;
    } while (cursor !== "0");
    if (keys.length > 0) await redis.del(...keys);
  } catch (error) {
    logger.warn({ err: error }, "Could not invalidate dashboard cache");
  }
}
