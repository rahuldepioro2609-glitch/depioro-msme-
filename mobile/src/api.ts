import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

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
  options: { method?: string; body?: unknown; _retried?: boolean } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
      headers: {
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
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

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body });
export const put = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const del = <T = unknown>(path: string) => api<T>(path, { method: "DELETE" });
export const getAuthProviders = () =>
  api<{ google: { enabled: boolean; webRedirectEnabled: boolean; clientId: string | null } }>("/auth/providers");
export const signInWithGoogleToken = <T = unknown>(idToken: string) => post<T>("/auth/google", { idToken });

/** Tiny data-fetching hook: { data, loading, error, reload }. */
export function useApi<T>(path: string | null, refreshKey?: unknown) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    setError(null);
    try {
      setData(await api<T>(path));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, refreshKey]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, loading, error, reload: load, setData };
}
