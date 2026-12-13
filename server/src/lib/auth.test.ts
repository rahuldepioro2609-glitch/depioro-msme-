import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { requireAdmin, requireBusiness, requireVerifiedEmail, signToken } from "./auth.js";
import { HttpError } from "./http.js";
import { createRateLimiter } from "./rateLimit.js";

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (k: string) => headers[k.toLowerCase()],
  };
}

test("createRateLimiter allows within window and blocks excess with 429", () => {
  const limiter = createRateLimiter({
    name: "test",
    windowMs: 60_000,
    maxRequests: 2,
    keyFn: (req) => String(req.headers["x-test-key"] ?? "default"),
  });

  const req = { headers: { "x-test-key": "tenant-a" }, ip: "127.0.0.1" } as unknown as Request;
  let nextCalls = 0;
  const next = () => {
    nextCalls += 1;
  };

  limiter(req, mockRes().res, next);
  limiter(req, mockRes().res, next);
  assert.equal(nextCalls, 2);

  const blocked = mockRes();
  limiter(req, blocked.res, next);
  assert.equal(nextCalls, 2);
  assert.equal(blocked.getStatus(), 429);
  assert.ok(Number(blocked.getHeader("retry-after")) >= 1);
});

test("auth guards enforce admin role, business context, and JWT signing", () => {
  const token = signToken("user_42");
  const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  assert.equal(decoded.sub, "user_42");

  assert.throws(
    () => requireAdmin({ userRole: "OWNER" } as Request, {} as Response, () => {}),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );

  let adminPassed = false;
  requireAdmin({ userRole: "SUPER_ADMIN" } as Request, {} as Response, () => {
    adminPassed = true;
  });
  assert.equal(adminPassed, true);

  assert.throws(
    () => requireBusiness({} as Request, {} as Response, () => {}),
    (err: unknown) => err instanceof HttpError && err.status === 409,
  );
});

test("requireVerifiedEmail blocks unverified email accounts while allowing verified and phone-only users", () => {
  assert.throws(
    () =>
      requireVerifiedEmail(
        { userEmail: "owner@example.com", userEmailVerified: false } as Request,
        {} as Response,
        () => {},
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403,
  );

  let passed = 0;
  requireVerifiedEmail({ userEmail: "owner@example.com", userEmailVerified: true } as Request, {} as Response, () => {
    passed += 1;
  });
  requireVerifiedEmail({ userEmail: undefined, userEmailVerified: false } as Request, {} as Response, () => {
    passed += 1;
  });
  assert.equal(passed, 2);
});
