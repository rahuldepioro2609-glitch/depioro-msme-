import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request, Response } from "express";
import { buildEntitlementSnapshot } from "./entitlements.js";
import {
  buildPlanComparisonMatrix,
  evaluateFeatureGateAccess,
  formatEntitlementMatrixCsv,
  requireMinimumPlan,
  requirePlanFeature,
  requirePlanQuota,
} from "./featureGate.js";
import { HttpError } from "./http.js";

function mockReqRes(businessId = "biz_gate") {
  const headers: Record<string, string> = {};
  const req = { business: { id: businessId } } as unknown as Request;
  const res = {
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
  } as unknown as Response;
  return { req, res, headers };
}

describe("Phase 132: Plan Entitlements & Feature Gating Middleware", () => {
  it("falls back to FREE entitlements when subscription is PAST_DUE or CANCELLED while preserving admin overrides", () => {
    const snap = buildEntitlementSnapshot({
      businessId: "biz_past_due",
      planCode: "PROFESSIONAL",
      planName: "Professional",
      subscriptionStatus: "PAST_DUE",
      aiCredits: 120,
      featureOverrides: { "agents.autonomous": true },
      usage: { members: 2, apiKeys: 1, webhooks: 0, businesses: 1, workflows: 1, leads: 20 },
    });

    assert.equal(snap.planCode, "PROFESSIONAL");
    assert.equal(snap.effectivePlanCode, "FREE");

    const workflowsGate = evaluateFeatureGateAccess(snap, "automation.workflows");
    assert.equal(workflowsGate.allowed, false);
    assert.ok(workflowsGate.reason?.includes("PAST_DUE"));

    // Explicit admin override still unlocks the feature
    const agentsGate = evaluateFeatureGateAccess(snap, "agents.autonomous");
    assert.equal(agentsGate.allowed, true);
    assert.equal(agentsGate.overridden, true);
  });

  it("enforces requirePlanFeature and requireMinimumPlan with memoized loading and structured HTTP 402", async () => {
    let loaderCalls = 0;
    const starterSnap = buildEntitlementSnapshot({
      businessId: "biz_starter",
      planCode: "STARTER",
      planName: "Starter",
      aiCredits: 300,
      usage: { members: 2, apiKeys: 1, webhooks: 1, businesses: 1, workflows: 3, leads: 50 },
    });
    const loader = async () => {
      loaderCalls += 1;
      return starterSnap;
    };

    const { req, res, headers } = mockReqRes("biz_starter");

    // 1. Entitled feature passes and sets headers
    let passed = false;
    await requirePlanFeature("crm.pipeline", loader)(req, res, (err?: unknown) => {
      if (!err) passed = true;
    });
    assert.equal(passed, true);
    assert.equal(headers["X-Depioro-Plan"], "STARTER");
    assert.equal(headers["X-Depioro-Feature"], "crm.pipeline");

    // 2. Unentitled feature fails with 402 using memoized snapshot (no second DB call)
    let capturedErr: unknown = null;
    await requirePlanFeature("agents.autonomous", loader)(req, res, (err?: unknown) => {
      capturedErr = err;
    });
    assert.equal(loaderCalls, 1);
    assert.ok(capturedErr instanceof HttpError);
    assert.equal(capturedErr.status, 402);
    assert.equal((capturedErr.details as Record<string, unknown>)?.requiredPlan, "PROFESSIONAL");
    assert.equal((capturedErr.details as Record<string, unknown>)?.upgradeUrl, "/billing");

    // 3. Minimum tier check blocks STARTER on BUSINESS-only route
    let tierErr: unknown = null;
    await requireMinimumPlan("BUSINESS", loader)(req, res, (err?: unknown) => {
      tierErr = err;
    });
    assert.equal(loaderCalls, 1);
    assert.ok(tierErr instanceof HttpError);
    assert.equal(tierErr.status, 402);
    assert.equal((tierErr.details as Record<string, unknown>)?.code, "PLAN_TIER_REQUIRED");
  });

  it("enforces requirePlanQuota on workflows and leads limits with HTTP 402", async () => {
    const maxedSnap = buildEntitlementSnapshot({
      businessId: "biz_free_max",
      planCode: "FREE",
      planName: "Free",
      aiCredits: 50,
      usage: { members: 1, apiKeys: 0, webhooks: 0, businesses: 1, workflows: 2, leads: 100 },
    });
    const loader = async () => maxedSnap;
    const { req, res } = mockReqRes("biz_free_max");

    let wfErr: unknown = null;
    await requirePlanQuota("workflows", loader)(req, res, (err?: unknown) => {
      wfErr = err;
    });
    assert.ok(wfErr instanceof HttpError);
    assert.equal(wfErr.status, 402);
    assert.equal((wfErr.details as Record<string, unknown>)?.resource, "workflows");

    let leadErr: unknown = null;
    await requirePlanQuota("leads", loader)(req, res, (err?: unknown) => {
      leadErr = err;
    });
    assert.ok(leadErr instanceof HttpError);
    assert.equal(leadErr.status, 402);
    assert.equal((leadErr.details as Record<string, unknown>)?.resource, "leads");
  });

  it("builds complete 4-tier plan comparison matrix and OWASP formula-safe CSV export", () => {
    const matrix = buildPlanComparisonMatrix();
    assert.deepEqual(matrix.plans, ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);
    assert.equal(matrix.features.length, 14);
    assert.equal(matrix.quotas.length, 7);

    const biFeat = matrix.features.find((f) => f.key === "bi.executive_reports");
    assert.equal(biFeat?.availability.FREE, false);
    assert.equal(biFeat?.availability.PROFESSIONAL, false);
    assert.equal(biFeat?.availability.BUSINESS, true);

    const snap = buildEntitlementSnapshot({
      businessId: "biz_csv",
      planCode: "PROFESSIONAL",
      planName: "=EVIL()",
      aiCredits: 900,
      usage: { members: 4, apiKeys: 2, webhooks: 1, businesses: 2, workflows: 12, leads: 340 },
    });
    const csv = formatEntitlementMatrixCsv(snap);
    assert.ok(csv.includes('"FEATURE","agents.autonomous"'));
    assert.ok(csv.includes('"QUOTA","workflows","Automation Workflows","QUOTA","12 / 50 (24%)"'));
  });
});
