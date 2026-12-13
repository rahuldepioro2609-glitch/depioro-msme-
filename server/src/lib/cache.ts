import { config } from "../config.js";
import { logger } from "./logger.js";

export interface CounterResult {
  count: number;
  resetAt: number;
}

export interface CacheStore {
  readonly backend: "memory" | "redis-rest";
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlMs: number): Promise<void>;
  del(key: string): Promise<void>;
  increment(key: string, windowMs: number): Promise<CounterResult>;
  /** Acquire a distributed mutex lock for ttlMs; returns true if acquired. */
  acquireLock(key: string, ttlMs: number): Promise<boolean>;
  /** Release a previously acquired lock. */
  releaseLock(key: string): Promise<void>;
  /** Optional synchronous fast-path for in-memory stores. */
  incrementSync?(key: string, windowMs: number): CounterResult;
}

interface MemoryEntry {
  raw: string;
  expiresAt: number;
}

interface CounterBucket {
  count: number;
  resetAt: number;
}

export class MemoryCacheStore implements CacheStore {
  readonly backend = "memory" as const;
  private readonly entries = new Map<string, MemoryEntry>();
  private readonly counters = new Map<string, CounterBucket>();
  private readonly locks = new Map<string, number>();
  private readonly prefix: string;

  constructor(prefix = "depioro:") {
    this.prefix = prefix;
    const timer = setInterval(() => this.prune(), 60_000);
    timer.unref();
  }

  private k(key: string) {
    return `${this.prefix}${key}`;
  }

  private prune() {
    const now = Date.now();
    for (const [k, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(k);
    }
    for (const [k, bucket] of this.counters) {
      if (bucket.resetAt <= now) this.counters.delete(k);
    }
    for (const [k, expiresAt] of this.locks) {
      if (expiresAt <= now) this.locks.delete(k);
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.entries.get(this.k(key));
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(this.k(key));
      return null;
    }
    return JSON.parse(entry.raw) as T;
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    if (ttlMs <= 0) return;
    this.entries.set(this.k(key), {
      raw: JSON.stringify(value),
      expiresAt: Date.now() + ttlMs,
    });
  }

  async del(key: string): Promise<void> {
    this.entries.delete(this.k(key));
    this.counters.delete(this.k(key));
  }

  incrementSync(key: string, windowMs: number): CounterResult {
    const now = Date.now();
    const fullKey = this.k(key);
    const existing = this.counters.get(fullKey);
    if (!existing || existing.resetAt <= now) {
      const fresh: CounterBucket = { count: 1, resetAt: now + windowMs };
      this.counters.set(fullKey, fresh);
      return { ...fresh };
    }
    existing.count += 1;
    return { ...existing };
  }

  async increment(key: string, windowMs: number): Promise<CounterResult> {
    return this.incrementSync(key, windowMs);
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    const now = Date.now();
    const fullKey = this.k(key);
    const existing = this.locks.get(fullKey);
    if (existing && existing > now) return false;
    this.locks.set(fullKey, now + Math.max(1, ttlMs));
    return true;
  }

  async releaseLock(key: string): Promise<void> {
    this.locks.delete(this.k(key));
  }
}

type FetchLike = typeof fetch;

/**
 * Zero-dependency Upstash/Redis REST store with automatic fail-open fallback to MemoryCacheStore.
 */
export class UpstashRestCacheStore implements CacheStore {
  readonly backend = "redis-rest" as const;
  private readonly fallback: MemoryCacheStore;
  private readonly fetchImpl: FetchLike;

  constructor(
    private readonly restUrl: string,
    private readonly restToken: string,
    private readonly prefix = "depioro:",
    fetchImpl: FetchLike = fetch,
  ) {
    this.fallback = new MemoryCacheStore(prefix);
    this.fetchImpl = fetchImpl;
  }

  private k(key: string) {
    return `${this.prefix}${key}`;
  }

  private async cmd<T>(args: (string | number)[]): Promise<T> {
    const res = await this.fetchImpl(this.restUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`Redis REST HTTP ${res.status}`);
    const data = (await res.json()) as { result?: T; error?: string };
    if (data.error) throw new Error(data.error);
    return data.result as T;
  }

  private async pipeline(commands: (string | number)[][]): Promise<Array<{ result?: unknown; error?: string }>> {
    const res = await this.fetchImpl(`${this.restUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
    });
    if (!res.ok) throw new Error(`Redis REST pipeline HTTP ${res.status}`);
    return (await res.json()) as Array<{ result?: unknown; error?: string }>;
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.cmd<string | null>(["GET", this.k(key)]);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch (err) {
      logger.warn("redis_get_fallback", { error: err instanceof Error ? err.message : String(err) });
      return this.fallback.get<T>(key);
    }
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    if (ttlMs <= 0) return;
    try {
      await this.cmd(["SET", this.k(key), JSON.stringify(value), "PX", Math.ceil(ttlMs)]);
    } catch (err) {
      logger.warn("redis_set_fallback", { error: err instanceof Error ? err.message : String(err) });
      await this.fallback.set(key, value, ttlMs);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.cmd(["DEL", this.k(key)]);
    } catch (err) {
      logger.warn("redis_del_fallback", { error: err instanceof Error ? err.message : String(err) });
      await this.fallback.del(key);
    }
  }

  async increment(key: string, windowMs: number): Promise<CounterResult> {
    const fullKey = this.k(key);
    try {
      const results = await this.pipeline([
        ["INCR", fullKey],
        ["PEXPIRE", fullKey, Math.ceil(windowMs), "NX"],
        ["PTTL", fullKey],
      ]);
      const count = Number(results[0]?.result ?? 1);
      const ttl = Number(results[2]?.result ?? windowMs);
      const effectiveTtl = ttl > 0 ? ttl : windowMs;
      return { count, resetAt: Date.now() + effectiveTtl };
    } catch (err) {
      logger.warn("redis_increment_fallback", { error: err instanceof Error ? err.message : String(err) });
      return this.fallback.increment(key, windowMs);
    }
  }

  async acquireLock(key: string, ttlMs: number): Promise<boolean> {
    try {
      const result = await this.cmd<string | null>([
        "SET",
        this.k(key),
        "1",
        "NX",
        "PX",
        Math.max(1, Math.ceil(ttlMs)),
      ]);
      return result === "OK";
    } catch (err) {
      logger.warn("redis_lock_fallback", { error: err instanceof Error ? err.message : String(err) });
      return this.fallback.acquireLock(key, ttlMs);
    }
  }

  async releaseLock(key: string): Promise<void> {
    try {
      await this.cmd(["DEL", this.k(key)]);
    } catch (err) {
      logger.warn("redis_unlock_fallback", { error: err instanceof Error ? err.message : String(err) });
      await this.fallback.releaseLock(key);
    }
  }
}

export function createCacheStore(): CacheStore {
  if (config.redis.restUrl && config.redis.restToken) {
    return new UpstashRestCacheStore(config.redis.restUrl, config.redis.restToken, config.redis.keyPrefix);
  }
  return new MemoryCacheStore(config.redis.keyPrefix);
}

export const cacheStore: CacheStore = createCacheStore();
