/**
 * Phase 168 — Offline-First Caching & Optimistic Updates Engine.
 * Zero-dependency pure helpers for cache envelopes, TTL/stale windows,
 * offline mutation queues with exponential backoff, and optimistic list rollbacks.
 */

export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh
export const DEFAULT_MAX_STALE_MS = 24 * 60 * 60 * 1000; // 24 hours usable offline
export const MAX_OFFLINE_QUEUE_SIZE = 50;
export const DEFAULT_MAX_RETRY_ATTEMPTS = 5;

export interface CacheEnvelope<T = unknown> {
  key: string;
  data: T;
  storedAt: number;
  ttlMs: number;
  maxStaleMs: number;
}

export function createCacheEntry<T>(
  key: string,
  data: T,
  options?: { now?: number; ttlMs?: number; maxStaleMs?: number },
): CacheEnvelope<T> {
  const now = options?.now ?? Date.now();
  const ttlMs = Math.max(0, options?.ttlMs ?? DEFAULT_CACHE_TTL_MS);
  const maxStaleMs = Math.max(ttlMs, options?.maxStaleMs ?? DEFAULT_MAX_STALE_MS);
  return {
    key: String(key),
    data,
    storedAt: now,
    ttlMs,
    maxStaleMs,
  };
}

export function isCacheEntryFresh(entry: Pick<CacheEnvelope, "storedAt" | "ttlMs"> | null | undefined, now = Date.now()): boolean {
  if (!entry || !Number.isFinite(entry.storedAt) || !Number.isFinite(entry.ttlMs)) return false;
  return now - entry.storedAt <= entry.ttlMs;
}

export function isCacheEntryUsable(
  entry: Pick<CacheEnvelope, "storedAt" | "maxStaleMs"> | null | undefined,
  now = Date.now(),
): boolean {
  if (!entry || !Number.isFinite(entry.storedAt) || !Number.isFinite(entry.maxStaleMs)) return false;
  return now - entry.storedAt <= entry.maxStaleMs;
}

export function getCacheAgeLabel(storedAt: number, now = Date.now()): string {
  const deltaSec = Math.max(0, Math.floor((now - storedAt) / 1000));
  if (deltaSec < 60) return "just now";
  const deltaMin = Math.floor(deltaSec / 60);
  if (deltaMin < 60) return `${deltaMin}m ago`;
  const deltaHrs = Math.floor(deltaMin / 60);
  if (deltaHrs < 48) return `${deltaHrs}h ago`;
  return `${Math.floor(deltaHrs / 24)}d ago`;
}

export function pruneExpiredEntries<T>(
  entries: Record<string, CacheEnvelope<T>>,
  now = Date.now(),
): Record<string, CacheEnvelope<T>> {
  const out: Record<string, CacheEnvelope<T>> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (isCacheEntryUsable(v, now)) {
      out[k] = v;
    }
  }
  return out;
}

export type OfflineMutationMethod = "POST" | "PUT" | "PATCH" | "DELETE";
export type OfflineMutationStatus = "QUEUED" | "SYNCING" | "FAILED";

export interface OfflineMutationItem {
  id: string;
  idempotencyKey: string;
  path: string;
  method: OfflineMutationMethod;
  body?: unknown;
  label?: string;
  createdAt: number;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number;
  status: OfflineMutationStatus;
  lastError?: string;
}

export function computeBackoffMs(attempts: number, baseMs = 2_000, capMs = 60_000): number {
  const safeAttempts = Math.max(1, Math.floor(attempts));
  return Math.min(capMs, baseMs * 2 ** (safeAttempts - 1));
}

export function enqueueMutation(
  queue: OfflineMutationItem[],
  input: {
    id: string;
    idempotencyKey: string;
    path: string;
    method: OfflineMutationMethod;
    body?: unknown;
    label?: string;
    maxAttempts?: number;
    now?: number;
  },
  maxQueueSize = MAX_OFFLINE_QUEUE_SIZE,
): OfflineMutationItem[] {
  const now = input.now ?? Date.now();
  const existingIdx = queue.findIndex((item) => item.idempotencyKey === input.idempotencyKey);
  const nextItem: OfflineMutationItem = {
    id: input.id,
    idempotencyKey: input.idempotencyKey,
    path: input.path,
    method: input.method,
    body: input.body,
    label: input.label,
    createdAt: now,
    attempts: 0,
    maxAttempts: Math.max(1, input.maxAttempts ?? DEFAULT_MAX_RETRY_ATTEMPTS),
    nextRetryAt: now,
    status: "QUEUED",
  };
  if (existingIdx >= 0) {
    const updated = [...queue];
    updated[existingIdx] = { ...updated[existingIdx], body: input.body, label: input.label ?? updated[existingIdx].label, status: "QUEUED", nextRetryAt: now };
    return updated;
  }
  const appended = [...queue, nextItem];
  if (appended.length > maxQueueSize) {
    return appended.slice(appended.length - maxQueueSize);
  }
  return appended;
}

export function markMutationFailed(
  item: OfflineMutationItem,
  errorMessage: string,
  now = Date.now(),
): OfflineMutationItem {
  const attempts = item.attempts + 1;
  const exhausted = attempts >= item.maxAttempts;
  return {
    ...item,
    attempts,
    status: exhausted ? "FAILED" : "QUEUED",
    lastError: errorMessage.slice(0, 240),
    nextRetryAt: now + computeBackoffMs(attempts),
  };
}

export function shouldDropMutation(item: OfflineMutationItem): boolean {
  return item.attempts >= item.maxAttempts && item.status === "FAILED";
}

export interface OfflineQueueSummary {
  total: number;
  queued: number;
  syncing: number;
  failed: number;
  readyNow: number;
}

export function summarizeQueue(queue: OfflineMutationItem[], now = Date.now()): OfflineQueueSummary {
  let queued = 0;
  let syncing = 0;
  let failed = 0;
  let readyNow = 0;
  for (const item of queue) {
    if (item.status === "SYNCING") syncing += 1;
    else if (item.status === "FAILED") failed += 1;
    else {
      queued += 1;
      if (item.nextRetryAt <= now) readyNow += 1;
    }
  }
  return { total: queue.length, queued, syncing, failed, readyNow };
}

export interface OptimisticSnapshot<T> {
  previous: T[];
  next: T[];
}

export function applyOptimisticListUpdate<T extends { id: string }>(
  list: T[],
  action:
    | { type: "prepend"; item: T }
    | { type: "patch"; id: string; patch: Partial<T> }
    | { type: "remove"; id: string },
): OptimisticSnapshot<T> {
  const previous = [...list];
  let next: T[];
  if (action.type === "prepend") {
    next = [action.item, ...list.filter((item) => item.id !== action.item.id)];
  } else if (action.type === "patch") {
    next = list.map((item) => (item.id === action.id ? { ...item, ...action.patch } : item));
  } else {
    next = list.filter((item) => item.id !== action.id);
  }
  return { previous, next };
}
