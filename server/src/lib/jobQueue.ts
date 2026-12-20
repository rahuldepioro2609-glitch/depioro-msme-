import { cacheStore, type CacheStore } from "./cache.js";
import { logger } from "./logger.js";

export interface JobRunOptions {
  /** Distributed lock duration in ms (prevents duplicate execution across replicas). */
  lockTtlMs?: number;
  /** Maximum attempts including initial try. Defaults to 3. */
  maxAttempts?: number;
  /** Base exponential backoff delay in ms. Defaults to 250ms. */
  baseDelayMs?: number;
}

export interface DeadLetterEntry {
  jobName: string;
  failedAt: string;
  attempts: number;
  error: string;
}

export type JobRunResult<T> =
  | { status: "completed"; value: T; attempts: number; durationMs: number }
  | { status: "skipped_locked" }
  | { status: "failed"; error: string; attempts: number; durationMs: number };

const MAX_DEAD_LETTERS = 50;

export class JobQueue {
  private readonly deadLetters: DeadLetterEntry[] = [];
  private stats = {
    completed: 0,
    skippedLocked: 0,
    failed: 0,
  };

  constructor(private readonly store: CacheStore = cacheStore) {}

  async runLocked<T>(
    jobName: string,
    fn: () => Promise<T>,
    opts: JobRunOptions = {},
  ): Promise<JobRunResult<T>> {
    const lockTtlMs = opts.lockTtlMs ?? 10 * 60_000;
    const maxAttempts = Math.max(1, opts.maxAttempts ?? 3);
    const baseDelayMs = Math.max(1, opts.baseDelayMs ?? 250);
    const lockKey = `joblock:${jobName}`;

    const acquired = await this.store.acquireLock(lockKey, lockTtlMs);
    if (!acquired) {
      this.stats.skippedLocked += 1;
      logger.info("job_skipped_locked", { jobName });
      return { status: "skipped_locked" };
    }

    const startedAt = Date.now();
    let lastError = "Unknown error";

    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const value = await fn();
          const durationMs = Date.now() - startedAt;
          this.stats.completed += 1;
          logger.info("job_completed", { jobName, attempt, durationMs });
          return { status: "completed", value, attempts: attempt, durationMs };
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          logger.warn("job_attempt_failed", { jobName, attempt, maxAttempts, error: lastError });
          if (attempt < maxAttempts) {
            const backoff = baseDelayMs * 2 ** (attempt - 1);
            await new Promise((r) => setTimeout(r, backoff));
          }
        }
      }

      const durationMs = Date.now() - startedAt;
      this.stats.failed += 1;
      this.recordDeadLetter({
        jobName,
        failedAt: new Date().toISOString(),
        attempts: maxAttempts,
        error: lastError,
      });
      logger.error("job_dead_lettered", { jobName, attempts: maxAttempts, durationMs, error: lastError });
      return { status: "failed", error: lastError, attempts: maxAttempts, durationMs };
    } finally {
      await this.store.releaseLock(lockKey);
    }
  }

  private recordDeadLetter(entry: DeadLetterEntry) {
    this.deadLetters.unshift(entry);
    if (this.deadLetters.length > MAX_DEAD_LETTERS) {
      this.deadLetters.length = MAX_DEAD_LETTERS;
    }
  }

  dismissDeadLetter(jobName: string, failedAt?: string): boolean {
    const idx = this.deadLetters.findIndex((d) => d.jobName === jobName && (!failedAt || d.failedAt === failedAt));
    if (idx === -1) return false;
    this.deadLetters.splice(idx, 1);
    return true;
  }

  getStats() {
    return {
      backend: this.store.backend,
      ...this.stats,
      deadLetterCount: this.deadLetters.length,
      recentDeadLetters: this.deadLetters.slice(0, 10),
    };
  }
}

export const jobQueue = new JobQueue(cacheStore);
