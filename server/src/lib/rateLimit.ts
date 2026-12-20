import { ERROR_CODES } from "@depioro/shared";
import type { NextFunction, Request, Response } from "express";
import { MemoryCacheStore, cacheStore, type CacheStore, type CounterResult } from "./cache.js";

/**
 * Fixed-window rate limiter backed by CacheStore (Redis REST when configured, else in-memory).
 * Emits standard X-RateLimit-* headers and returns 429 + Retry-After when exceeded.
 */
export function createRateLimiter(opts: {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyFn?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  message?: string;
  store?: CacheStore;
}) {
  const store = opts.store ?? (cacheStore.backend === "memory" ? new MemoryCacheStore(`rl:${opts.name}:`) : cacheStore);
  const keyPrefix = opts.store || cacheStore.backend !== "memory" ? `rl:${opts.name}:` : "";

  const handleResult = (res: Response, next: NextFunction, result: CounterResult) => {
    const remaining = Math.max(0, opts.maxRequests - result.count);
    res.setHeader("X-RateLimit-Limit", String(opts.maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (result.count > opts.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: opts.message ?? "Too many requests. Please slow down and try again shortly.",
        code: ERROR_CODES.RATE_LIMITED,
      });
    }
    return next();
  };

  return (req: Request, res: Response, next: NextFunction) => {
    if (opts.skip?.(req)) return next();
    const key = `${keyPrefix}${opts.keyFn ? opts.keyFn(req) : req.ip || "unknown"}`;

    if (store.incrementSync) {
      const result = store.incrementSync(key, opts.windowMs);
      return handleResult(res, next, result);
    }

    return store
      .increment(key, opts.windowMs)
      .then((result) => handleResult(res, next, result))
      .catch(next);
  };
}
