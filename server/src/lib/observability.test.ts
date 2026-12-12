import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import { HttpError, errorHandler } from "./http.js";
import { getRequestId, redactMeta } from "./logger.js";
import { requestIdMiddleware } from "./requestId.js";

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

test("redactMeta masks sensitive keys recursively while preserving safe fields", () => {
  const input = {
    method: "POST",
    authorization: "Bearer abc",
    nested: {
      apiKey: "k_123",
      metaAccessToken: "tok_abc",
      city: "Indore",
    },
  };
  const out = redactMeta(input) as Record<string, unknown>;
  assert.equal(out.method, "POST");
  assert.equal(out.authorization, "[REDACTED]");
  assert.deepEqual(out.nested, {
    apiKey: "[REDACTED]",
    metaAccessToken: "[REDACTED]",
    city: "Indore",
  });
});

test("requestIdMiddleware honors valid incoming header and propagates via AsyncLocalStorage", () => {
  const req = { headers: { "x-request-id": "req_trace-123" } } as unknown as Request;
  const { res, getHeader } = mockRes();
  let seenInside: string | undefined;

  requestIdMiddleware(req, res, () => {
    seenInside = getRequestId();
  });

  assert.equal(req.requestId, "req_trace-123");
  assert.equal(getHeader("x-request-id"), "req_trace-123");
  assert.equal(seenInside, "req_trace-123");
});

test("requestIdMiddleware generates UUID for missing or invalid incoming header and attaches to errors", () => {
  const req = { headers: { "x-request-id": "bad header with spaces!" } } as unknown as Request;
  const mock = mockRes();

  requestIdMiddleware(req, mock.res, () => {
    errorHandler(new HttpError(403, "Forbidden action"), req, mock.res, () => {});
  });

  assert.ok(req.requestId && req.requestId.length >= 16);
  assert.equal(mock.getHeader("x-request-id"), req.requestId);
  assert.equal(mock.getStatus(), 403);
  assert.deepEqual(mock.getBody(), {
    error: "Forbidden action",
    code: "FORBIDDEN",
    requestId: req.requestId,
  });
});
