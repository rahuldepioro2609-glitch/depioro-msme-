import { cacheStore, type CacheStore } from "./cache.js";

export interface LockoutOptions {
  namespace: string;
  maxAttempts: number;
  windowMs: number;
  lockoutMs: number;
}

export interface LockoutStatus {
  locked: boolean;
  retryAfterSeconds: number;
  attempts: number;
}

export interface LockoutFailureResult extends LockoutStatus {
  justLocked: boolean;
  remainingAttempts: number;
}

export function createLockoutGuard(store: CacheStore, opts: LockoutOptions) {
  const attemptKey = (id: string) => `${opts.namespace}:attempts:${id.trim().toLowerCase()}`;
  const lockKey = (id: string) => `${opts.namespace}:locked:${id.trim().toLowerCase()}`;

  return {
    async checkLocked(identifier: string): Promise<LockoutStatus> {
      const lockedUntilRaw = await store.get(lockKey(identifier));
      if (lockedUntilRaw) {
        const lockedUntil = Number(lockedUntilRaw);
        const remainingMs = lockedUntil - Date.now();
        if (remainingMs > 0) {
          return {
            locked: true,
            retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
            attempts: opts.maxAttempts,
          };
        }
      }
      const attemptsRaw = await store.get(attemptKey(identifier));
      return {
        locked: false,
        retryAfterSeconds: 0,
        attempts: attemptsRaw ? Number(attemptsRaw) || 0 : 0,
      };
    },

    async recordFailure(identifier: string): Promise<LockoutFailureResult> {
      const existing = await this.checkLocked(identifier);
      if (existing.locked) {
        return { ...existing, justLocked: false, remainingAttempts: 0 };
      }

      const { count } = await store.increment(attemptKey(identifier), opts.windowMs);
      if (count >= opts.maxAttempts) {
        const lockedUntil = Date.now() + opts.lockoutMs;
        await store.set(lockKey(identifier), String(lockedUntil), opts.lockoutMs);
        return {
          locked: true,
          justLocked: true,
          attempts: count,
          remainingAttempts: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(opts.lockoutMs / 1000)),
        };
      }

      return {
        locked: false,
        justLocked: false,
        attempts: count,
        remainingAttempts: Math.max(0, opts.maxAttempts - count),
        retryAfterSeconds: 0,
      };
    },

    async clearFailures(identifier: string): Promise<void> {
      await Promise.all([store.del(attemptKey(identifier)), store.del(lockKey(identifier))]);
    },
  };
}

export const loginLockout = createLockoutGuard(cacheStore, {
  namespace: "auth_login_lockout",
  maxAttempts: 5,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});
