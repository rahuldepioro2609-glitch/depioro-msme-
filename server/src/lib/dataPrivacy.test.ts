import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildConsentLogEntry,
  buildPrivacyExportEnvelope,
  evaluateDeletionCascadePlan,
  hashClientIp,
  redactSensitiveExportFields,
} from "./dataPrivacy.js";

describe("dataPrivacy (P184)", () => {
  it("recursively redacts sensitive credentials and hashes from export payloads", () => {
    const raw = {
      id: "user_1",
      name: "Rahul",
      passwordHash: "secret-bcrypt",
      twoFactorSecret: "totp-secret",
      nested: {
        metaAccessToken: "eaab-secret",
        ok: true,
      },
    };
    const clean = redactSensitiveExportFields(raw) as Record<string, unknown>;
    assert.equal(clean.name, "Rahul");
    assert.equal("passwordHash" in clean, false);
    assert.equal("twoFactorSecret" in clean, false);
    assert.equal("metaAccessToken" in (clean.nested as Record<string, unknown>), false);
    assert.equal((clean.nested as Record<string, unknown>).ok, true);
  });

  it("hashes client IPs non-reversibly and builds structured consent logs", () => {
    const h1 = hashClientIp("203.0.113.10");
    const h2 = hashClientIp("203.0.113.10");
    assert.equal(h1, h2);
    assert.equal(h1.length, 16);
    assert.equal(h1.includes("203.0.113"), false);

    const entry = buildConsentLogEntry({
      userId: "u1",
      purpose: "WHATSAPP_ALERTS",
      granted: true,
      policyVersion: "2026-12",
      source: "WEB",
      ip: "203.0.113.10",
    });
    assert.equal(entry.ipHash, h1);
    assert.equal(entry.granted, true);
    assert.equal(entry.purpose, "WHATSAPP_ALERTS");
  });

  it("blocks deletion when user owns active shared workspaces", () => {
    const plan = evaluateDeletionCascadePlan({
      ownedActiveWorkspaces: 1,
      ownedWorkspacesWithOtherMembers: 1,
      hasTaxInvoices: true,
    });
    assert.equal(plan.mode, "BLOCKED_TRANSFER_OWNERSHIP");
    assert.equal(plan.canProceed, false);
    assert.ok(plan.blockers.length > 0);
    assert.ok(plan.retainedForCompliance.some((line) => line.includes("GST")));
  });

  it("allows soft-delete archive for solo owners and anonymization for non-owners", () => {
    const solo = evaluateDeletionCascadePlan({
      ownedActiveWorkspaces: 1,
      ownedWorkspacesWithOtherMembers: 0,
      hasTaxInvoices: false,
    });
    assert.equal(solo.mode, "SOFT_DELETE_ARCHIVE");
    assert.equal(solo.canProceed, true);

    const member = evaluateDeletionCascadePlan({
      ownedActiveWorkspaces: 0,
      ownedWorkspacesWithOtherMembers: 0,
      hasTaxInvoices: false,
    });
    assert.equal(member.mode, "ANONYMIZE_USER");
    assert.equal(member.canProceed, true);
  });

  it("wraps sanitized exports in a SHA-256-checksummed portability envelope", () => {
    const envelope = buildPrivacyExportEnvelope({
      userId: "u1",
      sections: { name: "Shop", passwordHash: "never-export" },
    });
    assert.equal(envelope.format, "depioro-privacy-export-v1");
    assert.equal(envelope.checksumSha256.length, 64);
    assert.equal("passwordHash" in envelope.data, false);
  });
});
