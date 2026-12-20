import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import {
  DEFAULT_CACHE_TTL_MS,
  DEFAULT_MAX_STALE_MS,
  enqueueOfflineMutation,
  flushOfflineQueue,
  isOfflineNetworkError,
  readCacheEntry,
  registerQueueFlushRunner,
  reportNetworkStatus,
  writeCacheEntry,
  type OfflineMutationMethod,
} from "./offlineCache";

/**
 * API base URL.
 * 1. EXPO_PUBLIC_API_URL if set (use this in production, e.g. https://api.yourdomain.com/api)
 * 2. Otherwise the computer running `expo start` on port 4000, so a real phone on the same Wi-Fi works
 */
function resolveBaseUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (Platform.OS === "web") return "http://localhost:4000/api";
  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.5:8081"
  const host = hostUri?.split(":")[0];
  if (host) return `http://${host}:4000/api`;
  return Platform.OS === "android" ? "http://10.0.2.2:4000/api" : "http://localhost:4000/api";
}

export const API_URL = resolveBaseUrl();
const TOKEN_KEY = "depioro_token";
const REFRESH_KEY = "depioro_refresh_token";

function makeStore(key: string) {
  return {
    async get(): Promise<string | null> {
      if (Platform.OS === "web") return globalThis.localStorage?.getItem(key) ?? null;
      return SecureStore.getItemAsync(key);
    },
    async set(value: string | null): Promise<void> {
      if (Platform.OS === "web") {
        if (value) globalThis.localStorage?.setItem(key, value);
        else globalThis.localStorage?.removeItem(key);
        return;
      }
      if (value) await SecureStore.setItemAsync(key, value);
      else await SecureStore.deleteItemAsync(key);
    },
  };
}

export const tokenStore = makeStore(TOKEN_KEY);
export const refreshTokenStore = makeStore(REFRESH_KEY);

let memoryToken: string | null = null;
let memoryRefreshToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let onUnauthorized: (() => void) | null = null;

export const setToken = (t: string | null) => {
  memoryToken = t;
};
export const setRefreshToken = (t: string | null) => {
  memoryRefreshToken = t;
};
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

/** Single-flight rotating refresh token exchange for Mobile. */
export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const rt = memoryRefreshToken ?? (await refreshTokenStore.get());
    if (!rt) return null;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => ({}))) as { token?: string; refreshToken?: string };
      if (!data.token) return null;
      memoryToken = data.token;
      await tokenStore.set(data.token);
      if (data.refreshToken) {
        memoryRefreshToken = data.refreshToken;
        await refreshTokenStore.set(data.refreshToken);
      }
      return data.token;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

/** Revokes the current rotating RefreshSession on the API before clearing local credentials. */
export async function logoutRemote(): Promise<void> {
  const rt = memoryRefreshToken ?? (await refreshTokenStore.get());
  try {
    await fetch(`${API_URL}/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}),
      },
      body: JSON.stringify(rt ? { refreshToken: rt } : {}),
    });
  } catch {
    /* ignore network error during local logout */
  }
}

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string>; _retried?: boolean } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}),
        ...(options.headers ?? {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    reportNetworkStatus(true);
  } catch {
    reportNetworkStatus(false);
    throw new Error(`Cannot reach server at ${API_URL}. Is the API running?`);
  }

  if (res.status === 401 && !options._retried && !path.startsWith("/auth/refresh") && !path.startsWith("/auth/login") && !path.startsWith("/auth/otp/")) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return api<T>(path, { ...options, _retried: true });
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && (memoryToken || memoryRefreshToken)) onUnauthorized?.();
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

registerQueueFlushRunner((item) =>
  api(item.path, {
    method: item.method,
    body: item.body,
    headers: { "X-Idempotency-Key": item.idempotencyKey },
  }),
);

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body });
export const put = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const del = <T = unknown>(path: string) => api<T>(path, { method: "DELETE" });
export const getAuthProviders = () =>
  api<{ google: { enabled: boolean; webRedirectEnabled: boolean; clientId: string | null } }>("/auth/providers");
export const signInWithGoogleToken = <T = unknown>(idToken: string) => post<T>("/auth/google", { idToken });

/**
 * Offline-resilient mutation helper: executes immediately when reachable,
 * or queues with an idempotency key for automatic retry when reconnected.
 */
export async function mutateWithQueue<T = unknown>(
  path: string,
  options: { method: OfflineMutationMethod; body?: unknown; label?: string; idempotencyKey?: string },
): Promise<{ queued: boolean; data?: T; mutationId?: string }> {
  const idempotencyKey = options.idempotencyKey ?? `${options.method}:${path}:${Date.now()}`;
  try {
    const data = await api<T>(path, {
      method: options.method,
      body: options.body,
      headers: { "X-Idempotency-Key": idempotencyKey },
    });
    // Opportunistically flush any earlier queued changes after a successful request
    void flushOfflineQueue();
    return { queued: false, data };
  } catch (err) {
    if (isOfflineNetworkError(err)) {
      const queued = enqueueOfflineMutation({
        path,
        method: options.method,
        body: options.body,
        label: options.label,
        idempotencyKey,
      });
      return { queued: true, mutationId: queued.id };
    }
    throw err;
  }
}

export interface UseApiOptions {
  ttlMs?: number;
  maxStaleMs?: number;
  skipCache?: boolean;
}

/**
 * Stale-while-revalidate data-fetching hook with offline cache fallback:
 * { data, loading, error, reload, setData, isStale, fromCache, updatedAt }.
 */
export function useApi<T>(path: string | null, refreshKey?: unknown, options?: UseApiOptions) {
  const ttlMs = options?.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  const maxStaleMs = options?.maxStaleMs ?? DEFAULT_MAX_STALE_MS;
  const skipCache = options?.skipCache ?? false;

  const initialCache = path && !skipCache ? readCacheEntry<T>(path) : null;
  const [data, setData] = useState<T | null>(() => initialCache?.data ?? null);
  const [loading, setLoading] = useState<boolean>(Boolean(path && !initialCache));
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState<boolean>(Boolean(initialCache && !initialCache.fresh));
  const [fromCache, setFromCache] = useState<boolean>(Boolean(initialCache));
  const [updatedAt, setUpdatedAt] = useState<number | null>(initialCache?.storedAt ?? null);

  const load = useCallback(async () => {
    if (!path) return;
    const cached = !skipCache ? readCacheEntry<T>(path) : null;
    if (cached) {
      setData(cached.data);
      setFromCache(true);
      setIsStale(!cached.fresh);
      setUpdatedAt(cached.storedAt);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const fresh = await api<T>(path);
      const now = Date.now();
      setData(fresh);
      setFromCache(false);
      setIsStale(false);
      setUpdatedAt(now);
      if (!skipCache) {
        writeCacheEntry(path, fresh, { ttlMs, maxStaleMs });
      }
    } catch (e) {
      if (cached && isOfflineNetworkError(e)) {
        // Keep serving stale cached data gracefully when offline
        setFromCache(true);
        setIsStale(true);
      } else {
        setError((e as Error).message);
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, refreshKey, skipCache, ttlMs, maxStaleMs]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, error, reload: load, setData, isStale, fromCache, updatedAt };
}
