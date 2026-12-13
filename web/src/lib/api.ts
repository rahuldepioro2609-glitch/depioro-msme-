const TOKEN_KEY = "depioro_token";
const REFRESH_KEY = "depioro_refresh_token";

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
  getRefresh: () => {
    try {
      return localStorage.getItem(REFRESH_KEY);
    } catch {
      return null;
    }
  },
  setRefresh: (t: string | null) => {
    try {
      if (t) localStorage.setItem(REFRESH_KEY, t);
      else localStorage.removeItem(REFRESH_KEY);
    } catch {
      /* storage unavailable */
    }
  },
  clear: () => {
    tokenStore.set(null);
    tokenStore.setRefresh(null);
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

let refreshInFlight: Promise<string | null> | null = null;

async function tryRotateToken(): Promise<string | null> {
  const rt = tokenStore.getRefresh();
  if (!rt) return null;
  if (!refreshInFlight) {
    refreshInFlight = fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: rt }),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as { token?: string; refreshToken?: string } | null;
        if (!data?.token || !data?.refreshToken) return null;
        tokenStore.set(data.token);
        tokenStore.setRefresh(data.refreshToken);
        return data.token;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

const SKIP_REFRESH_PATHS = new Set(["/auth/refresh", "/auth/login", "/auth/register", "/auth/otp/verify", "/auth/logout"]);

export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; _retried?: boolean } = {},
): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`/api${path}`, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && !options._retried && !SKIP_REFRESH_PATHS.has(path) && tokenStore.getRefresh()) {
    const newToken = await tryRotateToken();
    if (newToken) {
      return api<T>(path, { ...options, _retried: true });
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && (token || tokenStore.getRefresh())) {
      tokenStore.clear();
      onUnauthorized?.();
    }
    throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body });
export const put = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const patch = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const del = <T = unknown>(path: string) => api<T>(path, { method: "DELETE" });
