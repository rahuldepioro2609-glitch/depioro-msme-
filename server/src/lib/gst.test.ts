import assert from "node:assert/strict";
import test from "node:test";
import type { Business } from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { calcInvoice } from "./gst.js";
import { HttpError, errorHandler } from "./http.js";
import { publicBusiness } from "./serialize.js";

function mockRes() {
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, getStatus: () => statusCode, getBody: () => body };
}

test("calcInvoice computes intra-state CGST and SGST accurately", () => {
  const result = calcInvoice([{ qty: 2, unitPrice: 10000, gstRate: 18 }], {
    isGst: true,
    interState: false,
    pricesIncludeTax: false,
  });
  assert.equal(result.subtotal, 20000);
  assert.equal(result.cgst, 1800);
  assert.equal(result.sgst, 1800);
  assert.equal(result.igst, 0);
  assert.equal(result.total, 23600);
});

test("calcInvoice computes inter-state IGST and tax-inclusive pricing", () => {
  const result = calcInvoice([{ qty: 1, unitPrice: 11800, gstRate: 18 }], {
    isGst: true,
    interState: true,
    pricesIncludeTax: true,
  });
  assert.equal(result.subtotal, 10000);
  assert.equal(result.igst, 1800);
  assert.equal(result.cgst, 0);
  assert.equal(result.sgst, 0);
  assert.equal(result.total, 11800);
});

test("publicBusiness omits token fields and sets connection flags", () => {
  const sample = {
    id: "biz_1",
    name: "Indore Sweets",
    metaAccessToken: "sample_a",
    metaPageId: "page_123",
    metaIgUserId: null,
    gbpRefreshToken: "sample_b",
    gbpAccount: "accounts/1",
    gbpLocation: "locations/2",
  } as unknown as Business;

  const out = publicBusiness(sample) as Record<string, unknown>;
  assert.equal("metaAccessToken" in out, false);
  assert.equal("gbpRefreshToken" in out, false);
  assert.equal(out.metaConnected, true);
  assert.equal(out.gbpConnected, true);
});

test("errorHandler formats ZodError, HttpError, and fallback 500 responses", () => {
  const req = {} as Request;
  const next = () => {};

  const zodRes = mockRes();
  const parsed = z.object({ email: z.string().email() }).safeParse({ email: "bad" });
  assert.equal(parsed.success, false);
  errorHandler(parsed.error, req, zodRes.res, next);
  assert.equal(zodRes.getStatus(), 400);
  assert.match(String((zodRes.getBody() as { error: string }).error), /^email:/);

  const httpRes = mockRes();
  errorHandler(new HttpError(402, "Insufficient AI credits"), req, httpRes.res, next);
  assert.equal(httpRes.getStatus(), 402);
  assert.deepEqual(httpRes.getBody(), {
    error: "Insufficient AI credits",
    code: "INSUFFICIENT_CREDITS",
  });

  const unknownRes = mockRes();
  errorHandler(new Error("unexpected failure"), req, unknownRes.res, next);
  assert.equal(unknownRes.getStatus(), 500);
  assert.deepEqual(unknownRes.getBody(), {
    error: "Something went wrong",
    code: "INTERNAL_ERROR",
  });
});
