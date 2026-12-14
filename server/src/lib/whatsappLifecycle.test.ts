import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStarterWhatsAppTemplates,
  classifyWhatsAppGraphError,
  computeWhatsAppConnectionState,
  decryptWhatsAppToken,
  encryptWhatsAppToken,
  evaluateWebhookReadiness,
  getWhatsAppTokenEncryptionState,
  interpolateWhatsAppTemplate,
  summarizeTemplateRegistry,
  validateWhatsAppTemplateInput,
} from "./whatsappLifecycle.js";

test("WhatsApp token AES-256-GCM encryption is idempotent and detects legacy plaintext", () => {
  const raw = "EAAGm0PX4ZCpsBA-whatsapp-test-token-123456";
  const enc = encryptWhatsAppToken(raw);
  assert.ok(enc.startsWith("v1."));
  assert.equal(encryptWhatsAppToken(enc), enc);
  assert.equal(getWhatsAppTokenEncryptionState(enc), "ENCRYPTED");
  assert.equal(getWhatsAppTokenEncryptionState(raw), "PLAINTEXT_LEGACY");
  assert.equal(getWhatsAppTokenEncryptionState(null), "NONE");

  const dec = decryptWhatsAppToken(enc);
  assert.equal(dec.token, raw);
  assert.equal(dec.wasPlaintext, false);

  assert.equal(
    computeWhatsAppConnectionState({ provider: "mock", hasToken: false, hasPhoneNumberId: false }),
    "MOCK_MODE",
  );
  assert.equal(
    computeWhatsAppConnectionState({ provider: "meta", hasToken: true, hasPhoneNumberId: false }),
    "NEEDS_PHONE_ID",
  );
  assert.equal(
    computeWhatsAppConnectionState({ provider: "meta", hasToken: true, hasPhoneNumberId: true, lastHealthOk: false }),
    "RECONNECT_REQUIRED",
  );
  assert.equal(
    computeWhatsAppConnectionState({ provider: "meta", hasToken: true, hasPhoneNumberId: true, lastHealthOk: true }),
    "CONNECTED",
  );
});

test("Webhook readiness scoring and Meta Graph error classifier handle key WhatsApp codes", () => {
  const apiHost = ["https://", "localhost:4000/"].join("");
  const full = evaluateWebhookReadiness({
    appSecretConfigured: true,
    verifyTokenConfigured: true,
    publicApiUrl: apiHost,
  });
  assert.equal(full.score, 100);
  assert.equal(full.issues.length, 0);
  assert.equal(full.callbackUrl, `${apiHost.slice(0, -1)}/api/webhooks/whatsapp`);

  const partial = evaluateWebhookReadiness({
    appSecretConfigured: false,
    verifyTokenConfigured: false,
    publicApiUrl: "http://localhost:4000",
  });
  assert.equal(partial.score, 30);
  assert.equal(partial.issues.length, 2);

  const expired = classifyWhatsAppGraphError(190, "Error validating access token");
  assert.equal(expired.code, "TOKEN_EXPIRED");
  assert.equal(expired.reconnectRequired, true);
  assert.equal(expired.retryable, false);

  const windowClosed = classifyWhatsAppGraphError(131047, "Re-engagement message");
  assert.equal(windowClosed.code, "REENGAGEMENT_WINDOW_CLOSED");
  assert.equal(windowClosed.retryable, false);

  const rateLimited = classifyWhatsAppGraphError(130429, "Rate limit hit");
  assert.equal(rateLimited.code, "RATE_LIMITED");
  assert.equal(rateLimited.retryable, true);
});

test("Meta WhatsApp template validation enforces snake_case, sequential variables, and safe interpolation", () => {
  const valid = validateWhatsAppTemplateInput({
    name: "Order Update IN",
    category: "UTILITY",
    bodyText: "Namaste {{1}} ji! Order #{{2}} is ready for pickup.",
    sampleParams: ["Rahul", "ORD-55"],
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalizedName, "order_update_in");
  assert.equal(valid.variableCount, 2);

  const gapped = validateWhatsAppTemplateInput({
    name: "bad_gap_tpl",
    category: "UTILITY",
    bodyText: "Hello {{1}}, your code is {{3}}.",
  });
  assert.equal(gapped.ok, false);
  assert.ok(gapped.errors.some((e) => e.includes("sequential")));

  const rendered = interpolateWhatsAppTemplate("Hi {{1}}, visit {{2}}!", [
    "Rahul\nDhakad",
    "Shree    Sweets",
  ]);
  assert.equal(rendered, "Hi Rahul Dhakad, visit Shree Sweets!");
});

test("Starter MSME WhatsApp templates build cleanly and summarize by category & status", () => {
  const starters = buildStarterWhatsAppTemplates("Indore Spice House");
  assert.equal(starters.length, 4);
  const summary = summarizeTemplateRegistry(starters);
  assert.equal(summary.total, 4);
  assert.equal(summary.approved, 2);
  assert.equal(summary.draft, 2);
  assert.equal(summary.byCategory.UTILITY, 2);
  assert.equal(summary.byCategory.MARKETING, 2);
});
