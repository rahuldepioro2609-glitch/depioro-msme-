import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_MAX_STALE_MS = 24 * 60 * 60 * 1000;
export const MAX_OFFLINE_QUEUE_SIZE = 50;
export const DEFAULT_MAX_RETRY_ATTEMPTS = 5;

const CACHE_INDEX_KEY = "depioro_offline_cache_v1";
const QUEUE_KEY = "depioro_offline_queue_v1";
const MAX_STORED_CACHE_KEYS = 40;
const MAX_SECURE_STORE_BYTES = 1800; // stay safely under iOS/Android SecureStore entry limit

export interface CacheEnvelope<T = unknown> {
  key: string;
  data: T;
  storedAt: number;
  ttlMs: number;
  maxStaleMs: number;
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

export interface OfflineStatusSnapshot {
  online: boolean;
  syncing: boolean;
  pendingCount: number;
  failedCount: number;
  queueTotal: number;
  cacheEntries: number;
  lastSyncedAt: number | null;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();
let memoryQueue: OfflineMutationItem[] = [];
let onlineState = typeof navigator === "undefined" ? true : navigator.onLine !== false;
let syncingState = false;
let lastSyncedAt: number | null = null;
let hydrated = false;

type Listener = () => void;
const listeners = new Set<Listener>();
function emit() {
  for (const fn of listeners) fn();
}

async function rawGet(key: string): Promise<string | null> {
  try {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(key) ?? null;
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function rawSet(key: string, value: string | null): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (value) globalThis.localStorage?.setItem(key, value);
      else globalThis.localStorage?.removeItem(key);
      return;
    }
    if (!value) {
      await SecureStore.deleteItemAsync(key);
      return;
    }
    if (value.length <= MAX_SECURE_STORE_BYTES) {
      await SecureStore.setItemAsync(key, value);
    }
  } catch {
    // Non-fatal: L1 memory cache remains active
  }
}

export async function hydrateOfflineStore(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  const [rawCache, rawQueue] = await Promise.all([rawGet(CACHE_INDEX_KEY), rawGet(QUEUE_KEY)]);
  if (rawCache) {
    try {
      const parsed = JSON.parse(rawCache) as Record<string, CacheEnvelope<unknown>>;
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed)) {
        if (v && Number.isFinite(v.storedAt) && now - v.storedAt <= (v.maxStaleMs ?? DEFAULT_MAX_STALE_MS)) {
          memoryCache.set(k, v);
        }
      }
    } catch {
      /* ignore corrupt cache */
    }
  }
  if (rawQueue) {
    try {
      const parsed = JSON.parse(rawQueue) as OfflineMutationItem[];
      if (Array.isArray(parsed)) {
        memoryQueue = parsed.slice(-MAX_OFFLINE_QUEUE_SIZE).map((item) => ({
          ...item,
          status: item.status === "SYNCING" ? "QUEUED" : item.status,
        }));
      }
    } catch {
      /* ignore corrupt queue */
    }
  }
  emit();
}

function persistCacheSoon() {
  if (Platform.OS !== "web") return; // keep native SecureStore lean for queue + auth tokens
  const sorted = Array.from(memoryCache.entries())
    .sort((a, b) => b[1].storedAt - a[1].storedAt)
    .slice(0, MAX_STORED_CACHE_KEYS);
  const obj: Record<string, CacheEnvelope<unknown>> = {};
  for (const [k, v] of sorted) obj[k] = v;
  void rawSet(CACHE_INDEX_KEY, JSON.stringify(obj));
}

function persistQueueSoon() {
  void rawSet(QUEUE_KEY, JSON.stringify(memoryQueue));
}

export function isOfflineNetworkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /cannot reach server|network request failed|failed to fetch|offline|timeout|econnrefused/i.test(msg);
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

export function readCacheEntry<T>(key: string): { data: T; fresh: boolean; storedAt: number } | null {
  const entry = memoryCache.get(key) as CacheEnvelope<T> | undefined;
  if (!entry) return null;
  const age = Date.now() - entry.storedAt;
  if (age > entry.maxStaleMs) {
    memoryCache.delete(key);
    persistCacheSoon();
    return null;
  }
  return { data: entry.data, fresh: age <= entry.ttlMs, storedAt: entry.storedAt };
}

export function writeCacheEntry<T>(
  key: string,
  data: T,
  options?: { ttlMs?: number; maxStaleMs?: number },
): void {
  const ttlMs = Math.max(0, options?.ttlMs ?? DEFAULT_CACHE_TTL_MS);
  const maxStaleMs = Math.max(ttlMs, options?.maxStaleMs ?? DEFAULT_MAX_STALE_MS);
  memoryCache.set(key, { key, data, storedAt: Date.now(), ttlMs, maxStaleMs });
  if (memoryCache.size > MAX_STORED_CACHE_KEYS) {
    const oldest = Array.from(memoryCache.entries()).sort((a, b) => a[1].storedAt - b[1].storedAt)[0];
    if (oldest) memoryCache.delete(oldest[0]);
  }
  persistCacheSoon();
  emit();
}

export function invalidateCachePrefix(prefix: string): void {
  let changed = false;
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
      changed = true;
    }
  }
  if (changed) {
    persistCacheSoon();
    emit();
  }
}

export function clearAllOfflineCache(): void {
  memoryCache.clear();
  memoryQueue = [];
  void rawSet(CACHE_INDEX_KEY, null);
  void rawSet(QUEUE_KEY, null);
  emit();
}

export function reportNetworkStatus(online: boolean): void {
  if (onlineState === online) return;
  onlineState = online;
  if (online) lastSyncedAt = Date.now();
  emit();
}

export function getOfflineStatusSnapshot(): OfflineStatusSnapshot {
  let pendingCount = 0;
  let failedCount = 0;
  for (const item of memoryQueue) {
    if (item.status === "FAILED") failedCount += 1;
    else pendingCount += 1;
  }
  return {
    online: onlineState,
    syncing: syncingState,
    pendingCount,
    failedCount,
    queueTotal: memoryQueue.length,
    cacheEntries: memoryCache.size,
    lastSyncedAt,
  };
}

export function getQueuedMutations(): OfflineMutationItem[] {
  return [...memoryQueue];
}

export function enqueueOfflineMutation(input: {
  path: string;
  method: OfflineMutationMethod;
  body?: unknown;
  label?: string;
  idempotencyKey?: string;
  maxAttempts?: number;
}): OfflineMutationItem {
  const now = Date.now();
  const idempotencyKey = input.idempotencyKey ?? `${input.method}:${input.path}:${now}`;
  const existingIdx = memoryQueue.findIndex((item) => item.idempotencyKey === idempotencyKey);
  const item: OfflineMutationItem = {
    id: `mut_${now}_${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey,
    path: input.path,
    method: input.method,
    body: input.body,
    label: input.label,
    createdAt: now,
    attempts: 0,
    maxAttempts: input.maxAttempts ?? DEFAULT_MAX_RETRY_ATTEMPTS,
    nextRetryAt: now,
    status: "QUEUED",
  };
  if (existingIdx >= 0) {
    memoryQueue[existingIdx] = { ...memoryQueue[existingIdx], body: input.body, label: input.label ?? memoryQueue[existingIdx].label, status: "QUEUED", nextRetryAt: now };
  } else {
    memoryQueue = [...memoryQueue, item].slice(-MAX_OFFLINE_QUEUE_SIZE);
  }
  persistQueueSoon();
  emit();
  return existingIdx >= 0 ? memoryQueue[existingIdx] : item;
}

export function clearFailedMutations(): void {
  memoryQueue = memoryQueue.filter((item) => item.status !== "FAILED");
  persistQueueSoon();
  emit();
}

export function retryFailedMutations(): void {
  const now = Date.now();
  memoryQueue = memoryQueue.map((item) =>
    item.status === "FAILED" ? { ...item, status: "QUEUED", attempts: 0, nextRetryAt: now, lastError: undefined } : item,
  );
  persistQueueSoon();
  emit();
}

let flushRunner: ((item: OfflineMutationItem) => Promise<unknown>) | null = null;
export function registerQueueFlushRunner(runner: (item: OfflineMutationItem) => Promise<unknown>): void {
  flushRunner = runner;
}

export async function flushOfflineQueue(): Promise<{ succeeded: number; failed: number; remaining: number }> {
  if (syncingState || !flushRunner || !memoryQueue.length) {
    return { succeeded: 0, failed: 0, remaining: memoryQueue.length };
  }
  syncingState = true;
  emit();
  let succeeded = 0;
  let failed = 0;
  const now = Date.now();
  const nextQueue: OfflineMutationItem[] = [];

  for (const item of memoryQueue) {
    if (item.status === "FAILED" || item.nextRetryAt > now) {
      nextQueue.push(item);
      continue;
    }
    try {
      await flushRunner({ ...item, status: "SYNCING" });
      succeeded += 1;
      onlineState = true;
      lastSyncedAt = Date.now();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      if (isOfflineNetworkError(err)) {
        onlineState = false;
      }
      const attempts = item.attempts + 1;
      const exhausted = attempts >= item.maxAttempts;
      nextQueue.push({
        ...item,
        attempts,
        status: exhausted ? "FAILED" : "QUEUED",
        lastError: msg.slice(0, 240),
        nextRetryAt: Date.now() + Math.min(60_000, 2_000 * 2 ** (attempts - 1)),
      });
      failed += 1;
    }
  }

  memoryQueue = nextQueue;
  syncingState = false;
  persistQueueSoon();
  emit();
  return { succeeded, failed, remaining: memoryQueue.length };
}

export function subscribeOfflineStatus(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOfflineStatus(): OfflineStatusSnapshot & {
  syncNow: () => Promise<void>;
  retryFailed: () => Promise<void>;
  clearFailed: () => void;
} {
  const [snap, setSnap] = useState<OfflineStatusSnapshot>(() => getOfflineStatusSnapshot());

  useEffect(() => {
    void hydrateOfflineStore();
    const unsub = subscribeOfflineStatus(() => setSnap(getOfflineStatusSnapshot()));

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const onOnline = () => {
        reportNetworkStatus(true);
        void flushOfflineQueue();
      };
      const onOffline = () => reportNetworkStatus(false);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      return () => {
        unsub();
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      };
    }
    return unsub;
  }, []);

  return {
    ...snap,
    syncNow: async () => {
      await flushOfflineQueue();
    },
    retryFailed: async () => {
      retryFailedMutations();
      await flushOfflineQueue();
    },
    clearFailed: clearFailedMutations,
  };
}
