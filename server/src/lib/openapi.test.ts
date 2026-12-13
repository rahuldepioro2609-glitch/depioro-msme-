import assert from "node:assert/strict";
import test from "node:test";
import { createObjectStorage } from "./objectStorage.js";
import { buildOpenApiSpec, rewriteApiVersionPath } from "./openapi.js";

test("buildOpenApiSpec returns OpenAPI 3.1.0 with core paths and schemas", () => {
  const spec = buildOpenApiSpec("https://api.example.test/");
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.servers[0]?.url, "https://api.example.test/api/v1");
  assert.ok(spec.components.securitySchemes.bearerAuth);
  assert.ok(spec.components.schemas.ErrorEnvelope);
  assert.ok(spec.paths["/health"]);
  assert.ok(spec.paths["/auth/login"]);
  assert.ok(spec.paths["/billing/plans"]);
  assert.ok(spec.paths["/ai/audit"]);
  assert.ok(spec.paths["/webhooks/whatsapp"]);
});

test("rewriteApiVersionPath rewrites /api/v1 prefixes while preserving queries", () => {
  assert.equal(rewriteApiVersionPath("/api/v1/health"), "/api/health");
  assert.equal(rewriteApiVersionPath("/api/v1/billing/plans?cycle=ANNUAL"), "/api/billing/plans?cycle=ANNUAL");
  assert.equal(rewriteApiVersionPath("/api/v1"), "/api");
  assert.equal(rewriteApiVersionPath("/api/v1?foo=bar"), "/api?foo=bar");
  assert.equal(rewriteApiVersionPath("/api/health"), "/api/health");
  assert.equal(rewriteApiVersionPath("/uploads/posts/a.png"), "/uploads/posts/a.png");
});

test("createObjectStorage defaults to disabled when S3 env vars are unset", async () => {
  const storage = createObjectStorage();
  assert.equal(storage.isEnabled, false);
  assert.equal(await storage.getObject("posts/any.png"), null);
});
