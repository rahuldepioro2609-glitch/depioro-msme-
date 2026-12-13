import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import {
  clearAuthCookies,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  csrfProtectionMiddleware,
  parseCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
} from "./cookies.js";
import { HttpError } from "./http.js";

function mockResponse() {
  const headers: Record<string, string | string[]> = {};
  const res = {
    getHeader(k: string) {
      return headers[k.toLowerCase()];
    },
    setHeader(k: string, v: string | string[]) {
      headers[k.toLowerCase()] = v;
      return this;
    },
  } as unknown as Response;
  return {
    res,
    getSetCookies: () => {
      const v = headers["set-cookie"];
      return Array.isArray(v) ? v : v ? [v] : [];
    },
  };
}

test("parseCookies parses multiple cookies and URL-encoded values cleanly", () => {
  const parsed = parseCookies("depioro_rt=abc%2B123; depioro_csrf=tok_xyz; theme=dark");
  assert.equal(parsed[REFRESH_COOKIE_NAME], "abc+123");
  assert.equal(parsed[CSRF_COOKIE_NAME], "tok_xyz");
  assert.equal(parsed.theme, "dark");
  assert.deepEqual(parseCookies(undefined), {});
});

test("setAuthCookies sets HttpOnly refresh cookie and readable CSRF cookie, and clearAuthCookies expires both", () => {
  const prod = mockResponse();
  const csrf = setAuthCookies(prod.res, "raw-refresh-token", true);
  assert.ok(csrf.length >= 24);
  const cookies = prod.getSetCookies();
  assert.equal(cookies.length, 2);
  assert.ok(cookies[0].includes(`${REFRESH_COOKIE_NAME}=raw-refresh-token`));
  assert.ok(cookies[0].includes("HttpOnly"));
  assert.ok(cookies[0].includes("Secure"));
  assert.ok(cookies[0].includes("SameSite=Lax"));
  assert.ok(cookies[0].includes("Path=/api"));
  assert.ok(cookies[1].includes(`${CSRF_COOKIE_NAME}=${csrf}`));
  assert.ok(!cookies[1].includes("HttpOnly"));
  assert.ok(cookies[1].includes("Secure"));

  const cleared = mockResponse();
  clearAuthCookies(cleared.res, false);
  const clearCookies = cleared.getSetCookies();
  assert.equal(clearCookies.length, 2);
  assert.ok(clearCookies.every((c) => c.includes("Max-Age=0")));
});

test("csrfProtectionMiddleware allows safe methods, mobile Bearer requests, and valid double-submit headers", () => {
  let called = 0;
  const next = () => {
    called += 1;
  };

  // Safe GET with cookie passes without CSRF header
  csrfProtectionMiddleware(
    { method: "GET", originalUrl: "/api/auth/sessions", headers: { cookie: `${REFRESH_COOKIE_NAME}=rt1` } } as Request,
    {} as Response,
    next,
  );
  // Mobile POST without cookie passes without CSRF header
  csrfProtectionMiddleware(
    { method: "POST", originalUrl: "/api/business", headers: { authorization: "Bearer jwt" } } as Request,
    {} as Response,
    next,
  );
  // Pre-auth login POST passes even with stale cookie
  csrfProtectionMiddleware(
    { method: "POST", originalUrl: "/api/auth/login", headers: { cookie: `${REFRESH_COOKIE_NAME}=stale` } } as Request,
    {} as Response,
    next,
  );
  // Cookie-authenticated POST with matching X-CSRF-Token passes
  csrfProtectionMiddleware(
    {
      method: "POST",
      originalUrl: "/api/auth/refresh",
      headers: {
        cookie: `${REFRESH_COOKIE_NAME}=rt1; ${CSRF_COOKIE_NAME}=token_match_123456`,
        [CSRF_HEADER_NAME]: "token_match_123456",
      },
    } as unknown as Request,
    {} as Response,
    next,
  );
  assert.equal(called, 4);
});

test("csrfProtectionMiddleware rejects cookie-backed mutations with missing or mismatched CSRF token", () => {
  assert.throws(
    () =>
      csrfProtectionMiddleware(
        {
          method: "POST",
          originalUrl: "/api/auth/refresh",
          headers: { cookie: `${REFRESH_COOKIE_NAME}=rt1; ${CSRF_COOKIE_NAME}=token_a` },
        } as Request,
        {} as Response,
        () => {},
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );

  assert.throws(
    () =>
      csrfProtectionMiddleware(
        {
          method: "DELETE",
          originalUrl: "/api/auth/sessions/sess_1",
          headers: {
            cookie: `${REFRESH_COOKIE_NAME}=rt1; ${CSRF_COOKIE_NAME}=token_a`,
            [CSRF_HEADER_NAME]: "token_b",
          },
        } as unknown as Request,
        {} as Response,
        () => {},
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );
});
