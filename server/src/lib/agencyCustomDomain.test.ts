import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CNAME_TARGET,
  buildRequiredDnsRecords,
  evaluateDnsVerificationResult,
  formatCustomDomainAuditCsv,
  generateDomainVerificationToken,
  normalizeCustomDomainState,
  normalizeHostname,
  resolveTenantByHost,
} from "./agencyCustomDomain.js";

describe("Phase 144 — Custom Agency Domain Support & SSL Tenant Resolution", () => {
  it("validates RFC-1035 hostnames, strips ports/trailing dots, and rejects reserved or IP hosts", () => {
    const ok = normalizeHostname("Portal.ApexGrowth.IN:443.");
    assert.equal(ok.valid, true);
    assert.equal(ok.hostname, "portal.apexgrowth.in");

    assert.equal(normalizeHostname("127.0.0.1").valid, false);
    assert.equal(normalizeHostname("*.apexgrowth.in").valid, false);
    assert.equal(normalizeHostname("app.depioro.ai").valid, false);
    assert.equal(normalizeHostname("localhost").valid, false);
    assert.equal(normalizeHostname("singlelabel").valid, false);
  });

  it("generates deterministic DNS records and evaluates CNAME + TXT verification", () => {
    const token = generateDomainVerificationToken("biz_101", "portal.apexgrowth.in");
    assert.ok(token.startsWith("depioro-verify="));
    const records = buildRequiredDnsRecords("portal.apexgrowth.in", token);
    assert.equal(records.length, 2);
    assert.equal(records[0].type, "CNAME");
    assert.equal(records[1].host, "_depioro-verify.portal.apexgrowth.in");

    const pending = evaluateDnsVerificationResult({
      cnameTargets: ["wrong.target.net"],
      txtRecords: [token],
      expectedCname: DEFAULT_CNAME_TARGET,
      expectedToken: token,
    });
    assert.equal(pending.verified, false);
    assert.equal(pending.nextStatus, "PENDING_DNS");

    const verified = evaluateDnsVerificationResult({
      cnameTargets: ["edge.depioro.ai."],
      txtRecords: ["other-record", token],
      expectedCname: DEFAULT_CNAME_TARGET,
      expectedToken: token,
    });
    assert.equal(verified.verified, true);
    assert.equal(verified.nextStatus, "ACTIVE");
    assert.equal(verified.nextSslStatus, "ACTIVE");
  });

  it("resolves tenant branding strictly for verified active hosts and ignores unverified ones", () => {
    const token = generateDomainVerificationToken("biz_101", "portal.apexgrowth.in");
    const activeState = normalizeCustomDomainState({
      enabled: true,
      primaryDomain: "portal.apexgrowth.in",
      status: "ACTIVE",
      sslStatus: "ACTIVE",
      forceHttps: true,
      hstsEnabled: true,
      verificationToken: token,
    });
    const pendingState = normalizeCustomDomainState({
      enabled: true,
      primaryDomain: "pending.agency.in",
      status: "PENDING_DNS",
      verificationToken: "depioro-verify=1234",
    });

    const records = [
      {
        businessId: "biz_101",
        domainState: activeState,
        branding: {
          brandName: "Apex Growth",
          tagline: "Local Growth OS",
          logoUrl: "/api/images/apex",
          primaryColor: "#1D4ED8",
          secondaryColor: "#0F172A",
          accentColor: "#10B981",
          hideDepioroBranding: true,
          supportUrl: "",
        },
      },
      {
        businessId: "biz_202",
        domainState: pendingState,
        branding: {
          brandName: "Pending Co",
          tagline: "",
          logoUrl: "",
          primaryColor: "#4F46E5",
          secondaryColor: "#0F172A",
          accentColor: "#10B981",
          hideDepioroBranding: false,
          supportUrl: "",
        },
      },
    ];

    const hit = resolveTenantByHost({ hostHeader: "PORTAL.APEXGROWTH.IN:443", records });
    assert.equal(hit.matched, true);
    assert.equal(hit.businessId, "biz_101");
    assert.equal(hit.branding?.brandName, "Apex Growth");
    assert.equal(hit.hstsEnabled, true);

    const missPending = resolveTenantByHost({ hostHeader: "pending.agency.in", records });
    assert.equal(missPending.matched, false);
  });

  it("neutralizes OWASP CSV formula injection in custom domain audit export", () => {
    const state = normalizeCustomDomainState({
      primaryDomain: "portal.apexgrowth.in",
      status: "PENDING_DNS",
      verificationToken: "depioro-verify=abc123",
      history: [{ id: "e1", timestamp: "2026-12-18T00:00:00Z", action: "CHECK", status: "ERROR", detail: "=CMD|evil" }],
    });
    const csv = formatCustomDomainAuditCsv(state);
    assert.ok(csv.includes("'=CMD|evil"));
  });
});
