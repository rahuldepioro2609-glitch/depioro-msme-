const LEGACY_TOKEN_KEY = "depioro_token";
const LEGACY_REFRESH_KEY = "depioro_refresh_token";
const CSRF_COOKIE_NAME = "depioro_csrf";
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

let memoryAccessToken: string | null = null;

function readCookie(name: string): string | null {
  try {
    const parts = document.cookie.split(";");
    for (const part of parts) {
      const idx = part.indexOf("=");
      if (idx <= 0) continue;
      if (part.slice(0, idx).trim() === name) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
  } catch {
    /* cookie access unavailable */
  }
  return null;
}

export const csrfStore = {
  get: () => readCookie(CSRF_COOKIE_NAME),
};

export const tokenStore = {
  get: () => {
    if (memoryAccessToken) return memoryAccessToken;
    try {
      return localStorage.getItem(LEGACY_TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    memoryAccessToken = t;
    try {
      // Never persist refresh tokens in localStorage; keep access token in memory when HttpOnly cookie is active
      localStorage.removeItem(LEGACY_REFRESH_KEY);
      if (!t || readCookie(CSRF_COOKIE_NAME)) {
        localStorage.removeItem(LEGACY_TOKEN_KEY);
      } else {
        localStorage.setItem(LEGACY_TOKEN_KEY, t);
      }
    } catch {
      /* storage unavailable */
    }
  },
  hasSessionHint: () => Boolean(memoryAccessToken || readCookie(CSRF_COOKIE_NAME) || tokenStore.get()),
  clear: () => {
    memoryAccessToken = null;
    try {
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      localStorage.removeItem(LEGACY_REFRESH_KEY);
    } catch {
      /* storage unavailable */
    }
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

export async function tryRotateToken(): Promise<string | null> {
  if (!refreshInFlight) {
    const csrf = csrfStore.get();
    refreshInFlight = fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      },
      body: JSON.stringify({}),
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as { token?: string } | null;
        if (!data?.token) return null;
        tokenStore.set(data.token);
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
  const method = (options.method ?? (options.body !== undefined ? "POST" : "GET")).toUpperCase();
  const token = tokenStore.get();
  const csrf = MUTATING_METHODS.has(method) ? csrfStore.get() : null;

  const res = await fetch(`/api${path}`, {
    method,
    credentials: "include",
    headers: {
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && !options._retried && !SKIP_REFRESH_PATHS.has(path) && csrfStore.get()) {
    const newToken = await tryRotateToken();
    if (newToken) {
      return api<T>(path, { ...options, _retried: true });
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && (token || csrfStore.get())) {
      tokenStore.clear();
      onUnauthorized?.();
    }
    throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
  _retried = false,
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const token = tokenStore.get();
  const csrf = MUTATING_METHODS.has(method) ? csrfStore.get() : null;
  const headers = new Headers(init.headers);
  if (token && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${token}`);
  if (csrf && !headers.has("X-CSRF-Token")) headers.set("X-CSRF-Token", csrf);

  const normalizedPath = path.startsWith("/api/") ? path : `/api${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(normalizedPath, {
    ...init,
    method,
    credentials: "include",
    headers,
  });

  if (res.status === 401 && !_retried && csrfStore.get()) {
    const newToken = await tryRotateToken();
    if (newToken) {
      return apiFetch(path, init, true);
    }
  }
  return res;
}

function emitApiToast(text: string, tone: "success" | "error" = "error"): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("depioro:toast", { detail: { text, tone } }));
  }
}

/** Downloads an authenticated API export (CSV/ICS/MD/JSON/etc.) with automatic Bearer + 401 refresh. */
export async function downloadFromApi(path: string, fallbackFilename = "export.csv"): Promise<void> {
  try {
    const res = await apiFetch(path);
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new ApiError(res.status, (err as { error?: string } | null)?.error ?? `Download failed (${res.status})`);
    }
    const cd = res.headers.get("Content-Disposition") ?? "";
    const match = cd.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i);
    const filename = match ? decodeURIComponent(match[1].trim()) : fallbackFilename;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (err) {
    emitApiToast(err instanceof Error ? err.message : "Download failed. Please try again.");
  }
}

/** Opens an authenticated HTML report from the API in a new browser tab via a Blob URL. */
export async function openHtmlFromApi(path: string): Promise<void> {
  try {
    const res = await apiFetch(path);
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new ApiError(res.status, (err as { error?: string } | null)?.error ?? `Report failed (${res.status})`);
    }
    const html = await res.text();
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    emitApiToast(err instanceof Error ? err.message : "Could not open report. Please try again.");
  }
}

export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body });
export const put = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: "PUT", body });
export const patch = <T = unknown>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body });
export const del = <T = unknown>(path: string) => api<T>(path, { method: "DELETE" });
