import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAgencyPortfolioSnapshot,
  evaluateClientEnrollmentGuard,
  formatAgencyClientsCsv,
  generateClientCode,
  normalizeAgencyState,
} from "./agencyArchitecture.js";

describe("Phase 141 — Agency Account Architecture (Multi-Client Workspaces)", () => {
  it("normalizes agency state with safe defaults, bounds, and deterministic client codes", () => {
    const state = normalizeAgencyState(
      {
        profile: { agencyName: "Apex Local Digital", mode: "MULTI_BRANCH", maxClients: 9999 },
        groups: ["North", "South", "North"],
      },
      { businessName: "Fallback", email: "ops@apex.in", phone: "+919876543210" },
    );

    assert.equal(state.profile.agencyName, "Apex Local Digital");
    assert.equal(state.profile.mode, "MULTI_BRANCH");
    assert.equal(state.profile.maxClients, 500); // clamped
    assert.deepEqual(state.groups, ["North", "South"]);

    const code1 = generateClientCode("Indore Cafe", "biz_123", "MULTI_BRANCH");
    const code2 = generateClientCode("Indore Cafe", "biz_123", "MULTI_BRANCH");
    assert.equal(code1, code2);
    assert.ok(code1.startsWith("BRN-"));
  });

  it("aggregates portfolio KPIs and enforces strict tenant isolation against foreign bindings", () => {
    const state = normalizeAgencyState(
      {
        profile: { agencyName: "GrowthLabs", mode: "AGENCY", maxClients: 10 },
        groups: ["Healthcare", "Retail"],
        bindings: [
          {
            businessId: "biz_a",
            clientCode: "CLI-A",
            groupName: "Healthcare",
            tier: "GROWTH",
            status: "ACTIVE",
            monthlyRetainerPaise: 1500000,
            accountManagerName: "Aarav",
          },
          {
            // Foreign tenant ID that is NOT in accessibleBusinesses must never appear
            businessId: "biz_foreign_secret",
            clientCode: "CLI-SECRET",
            groupName: "Retail",
            tier: "ENTERPRISE",
            status: "ACTIVE",
            monthlyRetainerPaise: 9900000,
          },
        ],
      },
      { businessName: "GrowthLabs" },
    );

    const snapshot = buildAgencyPortfolioSnapshot({
      state,
      activeBusinessId: "biz_a",
      accessibleBusinesses: [
        {
          id: "biz_a",
          name: "Smile Dental",
          category: "Dental Clinic",
          city: "Indore",
          phone: "+919876543210",
          storeSlug: "smile-dental",
          branchCode: null,
          branchLabel: null,
          aiCredits: 420,
          gbpConnected: true,
          planCode: "PROFESSIONAL",
          role: "OWNER",
          isOwner: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
        {
          id: "biz_b",
          name: "Fresh Mart",
          category: "Grocery",
          city: "Bhopal",
          phone: "+919876543211",
          storeSlug: "fresh-mart",
          branchCode: "BR-02",
          branchLabel: "Retail",
          aiCredits: 180,
          gbpConnected: false,
          planCode: "STARTER",
          role: "OWNER",
          isOwner: true,
          createdAt: "2026-02-01T00:00:00Z",
        },
      ],
    });

    assert.equal(snapshot.clients.length, 2);
    assert.equal(snapshot.clients.some((c) => c.businessId === "biz_foreign_secret"), false);
    assert.equal(snapshot.kpis.enrolledClients, 2);
    assert.equal(snapshot.kpis.totalAiCredits, 600);
    assert.equal(snapshot.kpis.totalMonthlyRetainerPaise, 1500000);
    assert.equal(snapshot.kpis.gbpConnectedCount, 1);
  });

  it("blocks cross-tenant enrollment and enforces maxClients capacity", () => {
    const state = normalizeAgencyState(
      {
        profile: { agencyName: "Small Agency", mode: "AGENCY", maxClients: 1 },
        bindings: [{ businessId: "biz_1", clientCode: "CLI-1", groupName: "HQ", tier: "STANDARD", status: "ACTIVE" }],
      },
      { businessName: "Small Agency" },
    );
    const accessible = new Set(["biz_1", "biz_2"]);

    const forbidden = evaluateClientEnrollmentGuard({
      state,
      businessId: "biz_other_tenant",
      accessibleBusinessIds: accessible,
    });
    assert.equal(forbidden.allowed, false);
    assert.equal(forbidden.code, "TENANT_FORBIDDEN");

    const capacity = evaluateClientEnrollmentGuard({
      state,
      businessId: "biz_2",
      accessibleBusinessIds: accessible,
    });
    assert.equal(capacity.allowed, false);
    assert.equal(capacity.code, "CAPACITY_REACHED");

    const updateExisting = evaluateClientEnrollmentGuard({
      state,
      businessId: "biz_1",
      accessibleBusinessIds: accessible,
    });
    assert.equal(updateExisting.allowed, true);
  });

  it("neutralizes OWASP CSV formula injection in agency client directory export", () => {
    const state = normalizeAgencyState({}, { businessName: "Agency" });
    const snapshot = buildAgencyPortfolioSnapshot({
      state,
      activeBusinessId: "biz_1",
      accessibleBusinesses: [
        {
          id: "biz_1",
          name: "=CMD|' /C calc'!A0",
          category: "Retail",
          city: "+Indore",
          phone: "+919876543210",
          storeSlug: "evil",
          branchCode: null,
          branchLabel: "@HQ",
          aiCredits: 100,
          gbpConnected: true,
          planCode: "FREE",
          role: "OWNER",
          isOwner: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
      ],
    });
    const csv = formatAgencyClientsCsv(snapshot.clients);
    assert.ok(csv.includes("'=CMD|' /C calc'!A0"));
    assert.ok(csv.includes("'+Indore"));
    assert.ok(csv.includes("'@HQ"));
  });
});
