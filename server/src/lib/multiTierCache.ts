import { cacheStore, type CacheStore } from "./cache.js";

export interface MultiTierCacheOptions {
  l2?: CacheStore;
  maxL1Entries?: number;
  defaultL1Ratio?: number;
  maxL1TtlMs?: number;
}

export interface CacheSetOptions {
  tags?: string[];
  l1TtlMs?: number;
}

export interface MultiTierCacheStats {
  backend: CacheStore["backend"];
  l1Hits: number;
  l2Hits: number;
  misses: number;
  coalesced: number;
  sets: number;
  invalidations: number;
  l1Size: number;
  hitRatePct: number;
}

interface L1Entry {
  value: unknown;
  expiresAt: number;
  l2ExpiresAt: number;
  tags: string[];
  tagVersions: Record<string, number>;
}

interface L2Envelope<T> {
  v: T;
  exp: number;
  tags?: string[];
  tv?: Record<string, number>;
}

export const CACHE_TTL_MS = {
  META_CATALOG: 60 * 60_000, // 1 hour
  PLANS: 10 * 60_000, // 10 min
  PUBLIC_STORE: 60_000, // 1 min
  KB_ARTICLES: 5 * 60_000, // 5 min
  ANNOUNCEMENTS: 2 * 60_000, // 2 min
  ACTIVATION: 30_000, // 30 sec
  ENTITLEMENTS: 60_000, // 1 min
} as const;

/**
 * Multi-tier L1 (process-local LRU Map) + L2 (distributed CacheStore / Upstash Redis REST)
 * cache with single-flight request coalescing and distributed tag-version invalidation.
 */
export class MultiTierCache {
  private readonly l2: CacheStore;
  private readonly maxL1Entries: number;
  private readonly defaultL1Ratio: number;
  private readonly maxL1TtlMs: number;
  private readonly l1 = new Map<string, L1Entry>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly localTagVersions = new Map<string, number>();

  private l1Hits = 0;
  private l2Hits = 0;
  private misses = 0;
  private coalesced = 0;
  private sets = 0;
  private invalidations = 0;

  constructor(options: MultiTierCacheOptions = {}) {
    this.l2 = options.l2 ?? cacheStore;
    this.maxL1Entries = Math.max(10, options.maxL1Entries ?? 500);
    this.defaultL1Ratio = Math.min(1, Math.max(0.05, options.defaultL1Ratio ?? 0.25));
    this.maxL1TtlMs = Math.max(1000, options.maxL1TtlMs ?? 60_000);
  }

  private tagKey(tag: string): string {
    return `__tagver__:${tag}`;
  }

  private computeL1Ttl(ttlMs: number, explicitL1TtlMs?: number): number {
    if (explicitL1TtlMs !== undefined) {
      return Math.max(1, Math.min(ttlMs, explicitL1TtlMs));
    }
    return Math.max(1, Math.min(ttlMs, this.maxL1TtlMs, Math.round(ttlMs * this.defaultL1Ratio)));
  }

  private touchL1(key: string, entry: L1Entry) {
    // Re-insert to maintain LRU order in JS Map
    this.l1.delete(key);
    this.l1.set(key, entry);
    while (this.l1.size > this.maxL1Entries) {
      const oldestKey = this.l1.keys().next().value;
      if (oldestKey === undefined) break;
      this.l1.delete(oldestKey);
    }
  }

  private isTagVersionCurrentLocal(tags: string[], stored: Record<string, number>): boolean {
    for (const tag of tags) {
      const current = this.localTagVersions.get(tag) ?? 0;
      if ((stored[tag] ?? 0) !== current) return false;
    }
    return true;
  }

  private async readTagVersions(tags: string[]): Promise<Record<string, number>> {
    const versions: Record<string, number> = {};
    if (!tags.length) return versions;
    await Promise.all(
      tags.map(async (tag) => {
        const remote = await this.l2.get<number>(this.tagKey(tag));
        const local = this.localTagVersions.get(tag) ?? 0;
        const resolved = Math.max(local, typeof remote === "number" ? remote : 0);
        this.localTagVersions.set(tag, resolved);
        versions[tag] = resolved;
      }),
    );
    return versions;
  }

  async get<T>(key: string): Promise<T | null> {
    const now = Date.now();
    const l1Entry = this.l1.get(key);
    if (l1Entry) {
      if (l1Entry.expiresAt > now && this.isTagVersionCurrentLocal(l1Entry.tags, l1Entry.tagVersions)) {
        this.touchL1(key, l1Entry);
        this.l1Hits += 1;
        return l1Entry.value as T;
      }
      this.l1.delete(key);
    }

    const envelope = await this.l2.get<L2Envelope<T>>(key);
    if (!envelope || typeof envelope !== "object" || envelope.exp <= now) {
      this.misses += 1;
      return null;
    }

    const tags = Array.isArray(envelope.tags) ? envelope.tags : [];
    const storedVersions = envelope.tv ?? {};
    if (tags.length > 0) {
      const currentVersions = await this.readTagVersions(tags);
      for (const tag of tags) {
        if ((storedVersions[tag] ?? 0) !== (currentVersions[tag] ?? 0)) {
          this.misses += 1;
          return null;
        }
      }
    }

    const remainingMs = envelope.exp - now;
    const l1Ttl = this.computeL1Ttl(remainingMs);
    this.touchL1(key, {
      value: envelope.v,
      expiresAt: now + l1Ttl,
      l2ExpiresAt: envelope.exp,
      tags,
      tagVersions: storedVersions,
    });
    this.l2Hits += 1;
    return envelope.v;
  }

  async set<T>(key: string, value: T, ttlMs: number, options?: CacheSetOptions): Promise<void> {
    if (ttlMs <= 0) return;
    const now = Date.now();
    const tags = Array.from(new Set(options?.tags ?? []));
    const tagVersions = tags.length > 0 ? await this.readTagVersions(tags) : {};
    const l1Ttl = this.computeL1Ttl(ttlMs, options?.l1TtlMs);

    this.touchL1(key, {
      value,
      expiresAt: now + l1Ttl,
      l2ExpiresAt: now + ttlMs,
      tags,
      tagVersions,
    });

    const envelope: L2Envelope<T> = {
      v: value,
      exp: now + ttlMs,
      ...(tags.length > 0 ? { tags, tv: tagVersions } : {}),
    };
    await this.l2.set(key, envelope, ttlMs);
    this.sets += 1;
  }

  /**
   * Read-through helper with single-flight coalescing so concurrent requests
   * for a cold key invoke `loader` only once (preventing cache stampedes).
   */
  async getOrLoad<T>(
    key: string,
    ttlMs: number,
    loader: () => Promise<T>,
    options?: CacheSetOptions,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;

    const existing = this.inFlight.get(key);
    if (existing) {
      this.coalesced += 1;
      return existing as Promise<T>;
    }

    const promise = (async () => {
      try {
        const value = await loader();
        await this.set(key, value, ttlMs, options);
        return value;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  async invalidate(key: string): Promise<void> {
    this.l1.delete(key);
    await this.l2.del(key);
    this.invalidations += 1;
  }

  async invalidateByTag(tag: string): Promise<void> {
    const next = (this.localTagVersions.get(tag) ?? 0) + 1;
    this.localTagVersions.set(tag, next);
    await this.l2.set(this.tagKey(tag), next, 24 * 60 * 60_000);
    for (const [k, entry] of this.l1) {
      if (entry.tags.includes(tag)) {
        this.l1.delete(k);
      }
    }
    this.invalidations += 1;
  }

  clearL1(): void {
    this.l1.clear();
  }

  resetStats(): void {
    this.l1Hits = 0;
    this.l2Hits = 0;
    this.misses = 0;
    this.coalesced = 0;
    this.sets = 0;
    this.invalidations = 0;
  }

  stats(): MultiTierCacheStats {
    const total = this.l1Hits + this.l2Hits + this.misses;
    const hits = this.l1Hits + this.l2Hits;
    return {
      backend: this.l2.backend,
      l1Hits: this.l1Hits,
      l2Hits: this.l2Hits,
      misses: this.misses,
      coalesced: this.coalesced,
      sets: this.sets,
      invalidations: this.invalidations,
      l1Size: this.l1.size,
      hitRatePct: total === 0 ? 100 : Math.round((hits / total) * 1000) / 10,
    };
  }
}

export const multiTierCache = new MultiTierCache();
