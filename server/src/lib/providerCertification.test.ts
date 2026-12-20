import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateProviderCertification } from "./providerCertification.js";

describe("providerCertification (P194)", () => {
  it("flags test Razorpay keys and mock WhatsApp as sandbox without leaking secret values", () => {
    const report = evaluateProviderCertification({
      razorpayKeyId: "rzp_test_12345secret",
      razorpayKeySecret: "top-secret-value",
      razorpayWebhookSecret: "whsec-secret",
      whatsappProvider: "mock",
    });
    assert.equal(report.readyForPublicLaunch, false);
    const rzp = report.providers.find((p) => p.provider.includes("Razorpay"));
    assert.equal(rzp?.status, "SANDBOX_OR_MOCK");
    assert.equal(JSON.stringify(report).includes("top-secret-value"), false);
    assert.equal(JSON.stringify(report).includes("12345secret"), false);
  });

  it("reports readyForPublicLaunch when all 5 core providers are live-configured", () => {
    const report = evaluateProviderCertification({
      metaAppId: "app_1",
      metaAppSecret: "sec_1",
      whatsappProvider: "meta",
      whatsappToken: "wa_tok",
      whatsappPhoneNumberId: "pn_1",
      whatsappAppSecret: "wa_sec",
      googleClientId: "g_id",
      googleClientSecret: "g_sec",
      googlePlacesKey: "g_places",
      razorpayKeyId: "rzp_live_abc",
      razorpayKeySecret: "rzp_sec",
      razorpayWebhookSecret: "rzp_wh",
      resendApiKey: "re_live",
      geminiApiKey: "gem_live",
    });
    assert.equal(report.readyForPublicLaunch, true);
    assert.equal(report.score, 100);
  });
});
