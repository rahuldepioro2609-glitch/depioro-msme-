import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ERROR_CODES } from "@depioro/shared";
import { config } from "../config.js";
import { HttpError } from "./http.js";
import { REFRESH_TOKEN_TTL_MS } from "./sessions.js";

export const REFRESH_COOKIE_NAME = "depioro_rt";
export const CSRF_COOKIE_NAME = "depioro_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

const MAX_AGE_SECONDS = Math.floor(REFRESH_TOKEN_TTL_MS / 1000);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Routes exempt from prior CSRF cookie requirement (pre-auth login/signup & HMAC-verified webhooks). */
const CSRF_EXEMPT_PREFIXES = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/otp/request",
  "/api/auth/otp/verify",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/verify-email",
  "/api/billing/webhook",
  "/api/webhooks/",
  "/api/public/",
];

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function generateCsrfToken(): string {
  return randomBytes(24).toString("base64url");
}

interface CookieOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "Lax" | "Strict" | "None";
  path?: string;
  maxAge?: number;
}

export function serializeCookie(name: string, value: string, opts: CookieOptions = {}): string {
  const segments = [`${name}=${encodeURIComponent(value)}`];
  segments.push(`Path=${opts.path ?? "/"}`);
  if (opts.maxAge !== undefined) segments.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAge))}`);
  if (opts.httpOnly) segments.push("HttpOnly");
  if (opts.secure) segments.push("Secure");
  segments.push(`SameSite=${opts.sameSite ?? "Lax"}`);
  return segments.join("; ");
}

function appendSetCookie(res: Response, cookieStr: string): void {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing.map(String), cookieStr]);
  } else {
    res.setHeader("Set-Cookie", [String(existing), cookieStr]);
  }
}

export function setCsrfCookie(res: Response, existingToken?: string, isProd = config.isProd): string {
  const token = existingToken && existingToken.length >= 16 ? existingToken : generateCsrfToken();
  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, token, {
      httpOnly: false, // readable by SPA for double-submit X-CSRF-Token header
      secure: isProd,
      sameSite: "Lax",
      path: "/",
      maxAge: MAX_AGE_SECONDS,
    }),
  );
  return token;
}

export function setAuthCookies(res: Response, refreshToken: string, isProd = config.isProd): string {
  appendSetCookie(
    res,
    serializeCookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: "Lax",
      path: "/api",
      maxAge: MAX_AGE_SECONDS,
    }),
  );
  return setCsrfCookie(res, undefined, isProd);
}

export function clearAuthCookies(res: Response, isProd = config.isProd): void {
  appendSetCookie(
    res,
    serializeCookie(REFRESH_COOKIE_NAME, "", {
      httpOnly: true,
      secure: isProd,
      sameSite: "Lax",
      path: "/api",
      maxAge: 0,
    }),
  );
  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, "", {
      httpOnly: false,
      secure: isProd,
      sameSite: "Lax",
      path: "/",
      maxAge: 0,
    }),
  );
}

export function safeEqualString(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * Double-submit CSRF guard:
 * Enforces matching `X-CSRF-Token` header and `depioro_csrf` cookie on all state-changing
 * requests that carry the `HttpOnly` refresh session cookie (`depioro_rt`).
 * Mobile/CLI Bearer clients without cookies and HMAC-signed webhooks pass through unaffected.
 */
export function csrfProtectionMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const rawPath = req.baseUrl ? `${req.baseUrl}${req.path}` : (req.originalUrl || req.path);
  const reqPath = (rawPath.split("?")[0] ?? req.path).replace(/^\/api\/v\d+(?=\/|$)/, "/api");
  if (CSRF_EXEMPT_PREFIXES.some((prefix) => reqPath.startsWith(prefix))) {
    next();
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  if (!cookies[REFRESH_COOKIE_NAME]) {
    next();
    return;
  }

  const csrfCookie = cookies[CSRF_COOKIE_NAME] ?? "";
  const rawHeader = req.headers[CSRF_HEADER_NAME];
  const csrfHeader = typeof rawHeader === "string" ? rawHeader.trim() : "";

  if (!safeEqualString(csrfCookie, csrfHeader)) {
    throw new HttpError(403, "Invalid or missing CSRF token. Please refresh and try again.", ERROR_CODES.FORBIDDEN);
  }

  next();
}
