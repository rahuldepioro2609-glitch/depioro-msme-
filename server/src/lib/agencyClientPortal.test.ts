import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildClientPortalSummary,
  evaluatePortalLinkAccess,
  formatClientPortalAuditCsv,
  generatePortalAccessToken,
  normalizeClientPortalStore,
  verifyPortalAccessToken,
} from "./agencyClientPortal.js";

describe("Phase 145 — Client Portal Mode (Approvals, Reports & Reviews)", () => {
  it("generates opaque dp_prt_* tokens and verifies constant-time SHA-256 hashes", () => {
    const { rawToken, tokenHash, tokenPrefix } = generatePortalAccessToken();
    assert.ok(rawToken.startsWith("dp_prt_"));
    assert.equal(tokenHash.length, 64);
    assert.equal(tokenPrefix, rawToken.slice(0, 12));

    assert.equal(verifyPortalAccessToken(tokenHash, rawToken), true);
    assert.equal(verifyPortalAccessToken(tokenHash, `${rawToken}x`), false);
    assert.equal(verifyPortalAccessToken(tokenHash, ""), false);
  });

  it("enforces enabled status, expiry window, and cryptographic token match on portal access", () => {
    const { rawToken, tokenHash } = generatePortalAccessToken();
    const now = new Date("2026-12-18T12:00:00.000Z");

    const ok = evaluatePortalLinkAccess(
      { enabled: true, expiresAt: "2026-12-30T12:00:00.000Z", tokenHash },
      rawToken,
      now,
    );
    assert.equal(ok.allowed, true);
    assert.equal(ok.code, "OK");

    const disabled = evaluatePortalLinkAccess({ enabled: false, expiresAt: null, tokenHash }, rawToken, now);
    assert.equal(disabled.allowed, false);
    assert.equal(disabled.code, "DISABLED");

    const expired = evaluatePortalLinkAccess(
      { enabled: true, expiresAt: "2026-12-01T00:00:00.000Z", tokenHash },
      rawToken,
      now,
    );
    assert.equal(expired.allowed, false);
    assert.equal(expired.code, "EXPIRED");

    const badToken = evaluatePortalLinkAccess({ enabled: true, expiresAt: null, tokenHash }, "dp_prt_wrong", now);
    assert.equal(badToken.allowed, false);
    assert.equal(badToken.code, "INVALID_TOKEN");
  });

  it("normalizes store and computes active link & approval rate KPIs", () => {
    const { tokenHash, tokenPrefix } = generatePortalAccessToken();
    const store = normalizeClientPortalStore({
      links: [
        { id: "l1", businessId: "b1", businessName: "Spice Villa", slug: "spice-villa", label: "Owner Link", tokenHash, tokenPrefix, enabled: true },
        { id: "l2", businessId: "b2", businessName: "Urban Cuts", slug: "urban-cuts", label: "Old Link", tokenHash, tokenPrefix, enabled: false },
      ],
      decisions: [
        { id: "d1", businessId: "b1", postId: "p1", postHeadline: "Diwali Offer", decision: "APPROVED", clientName: "Rohan", comment: "Looks great" },
        { id: "d2", businessId: "b1", postId: "p2", postHeadline: "Weekend Combo", decision: "CHANGES_REQUESTED", clientName: "Rohan", comment: "Update price" },
        { id: "d3", businessId: "b1", postId: "p3", postHeadline: "New Menu", decision: "APPROVED", clientName: "Rohan", comment: "Approved" },
      ],
    });

    const summary = buildClientPortalSummary(store);
    assert.equal(summary.totalLinks, 2);
    assert.equal(summary.activeLinks, 1);
    assert.equal(summary.disabledLinks, 1);
    assert.equal(summary.totalDecisions, 3);
    assert.equal(summary.approvedCount, 2);
    assert.equal(summary.changesRequestedCount, 1);
    assert.equal(summary.approvalRatePct, 67);
  });

  it("neutralizes OWASP CSV formula injection in client portal audit export", () => {
    const { tokenHash, tokenPrefix } = generatePortalAccessToken();
    const store = normalizeClientPortalStore({
      links: [{ id: "l1", businessId: "b1", businessName: "=SUM(A1:A2)", slug: "s1", label: "Portal", tokenHash, tokenPrefix, enabled: true }],
      decisions: [{ id: "d1", businessId: "b1", postId: "p1", postHeadline: "Post", decision: "APPROVED", clientName: "+CMD", comment: "@evil" }],
    });
    const csv = formatClientPortalAuditCsv(store);
    assert.ok(csv.includes("'=SUM(A1:A2)"));
    assert.ok(csv.includes("'+CMD"));
    assert.ok(csv.includes("'@evil"));
  });
});
