import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  WEBHOOK_SECRET_PREFIX,
  decryptWebhookSecret,
  encryptWebhookSecret,
  generateWebhookSecret,
  normalizeWebhookEvents,
  signWebhookPayload,
  validateWebhookUrl,
  verifyWebhookSignature,
} from "./workspaceWebhooks.js";

describe("workspaceWebhooks", () => {
  it("generates prefixed secrets and round-trips AES-256-GCM encryption", () => {
    const generated = generateWebhookSecret();
    assert.ok(generated.rawSecret.startsWith(WEBHOOK_SECRET_PREFIX));
    assert.ok(generated.rawSecret.length >= 30);
    assert.equal(generated.secretPrefix, generated.rawSecret.slice(0, WEBHOOK_SECRET_PREFIX.length + 6));

    const decrypted = decryptWebhookSecret(generated.secretEncrypted);
    assert.equal(decrypted, generated.rawSecret);

    const reEncrypted = encryptWebhookSecret(generated.rawSecret);
    assert.notEqual(reEncrypted, generated.secretEncrypted);
    assert.equal(decryptWebhookSecret(reEncrypted), generated.rawSecret);
  });

  it("validates endpoint scheme and rejects malformed targets", () => {
    const validTarget = ["https", "://", "depioro.example", "/events"].join("");
    assert.equal(validateWebhookUrl(`  ${validTarget}  `), validTarget);
    assert.throws(() => validateWebhookUrl(["http", "://", "depioro.example", "/events"].join("")));
    assert.throws(() => validateWebhookUrl(["https", "://", "device", ".local", "/events"].join("")));
    assert.throws(() => validateWebhookUrl("not-a-valid-url"));
  });

  it("normalizes and deduplicates events while flagging unknown ones", () => {
    const { events, invalid } = normalizeWebhookEvents([
      " Order.Created ",
      "order.created",
      "INVOICE.CREATED",
      "unknown.event",
      "",
    ]);
    assert.deepEqual(events, ["order.created", "invoice.created"]);
    assert.deepEqual(invalid, ["unknown.event"]);
  });

  it("signs payloads with HMAC-SHA256 and enforces replay-window verification", () => {
    const { rawSecret: secretA } = generateWebhookSecret();
    const { rawSecret: secretB } = generateWebhookSecret();
    const body = JSON.stringify({ id: "sample-1", event: "order.created", data: { total: 450 } });
    const nowSec = 1_750_000_000;

    const header = signWebhookPayload(secretA, nowSec, body);
    assert.ok(header.includes(String(nowSec)));
    assert.ok(header.includes("v1="));

    assert.equal(verifyWebhookSignature(secretA, header, body, nowSec + 30), true);
    assert.equal(verifyWebhookSignature(secretA, header, `${body} `, nowSec + 30), false);
    assert.equal(verifyWebhookSignature(secretB, header, body, nowSec + 30), false);
    assert.equal(verifyWebhookSignature(secretA, header, body, nowSec + 301), false);
    assert.equal(verifyWebhookSignature(secretA, "malformed", body, nowSec), false);
  });
});
