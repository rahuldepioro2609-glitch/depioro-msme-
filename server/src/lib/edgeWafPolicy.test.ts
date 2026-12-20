import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EDGE_TLS_POLICY, EDGE_WAF_RULES, getEdgeWafPolicySummary } from "./edgeWafPolicy.js";

describe("edgeWafPolicy (P193)", () => {
  it("enforces Full Strict TLS >= 1.2 with TLS 1.3 and 1-year HSTS preload", () => {
    assert.equal(EDGE_TLS_POLICY.sslMode, "FULL_STRICT");
    assert.equal(EDGE_TLS_POLICY.minTlsVersion, "1.2");
    assert.equal(EDGE_TLS_POLICY.tls13Enabled, true);
    assert.equal(EDGE_TLS_POLICY.hstsMaxAgeSeconds, 31_536_000);
    assert.equal(EDGE_TLS_POLICY.hstsPreload, true);
  });

  it("includes auth/public rate limits, webhook bypasses, and /api/metrics edge lock", () => {
    const summary = getEdgeWafPolicySummary();
    assert.equal(summary.ruleCount, EDGE_WAF_RULES.length);
    assert.equal(summary.rateLimitRules, 2);
    assert.equal(summary.webhookBypassRules, 3);
    assert.equal(summary.blockedExternalRules, 1);
  });
});
