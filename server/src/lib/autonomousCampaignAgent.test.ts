import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeCampaignAgentSummary,
  computeIsoWeekKey,
  formatCampaignProposalsCsv,
  generateWeeklyCampaignProposals,
  normalizeCampaignAgentConfig,
} from "./autonomousCampaignAgent.js";

describe("autonomousCampaignAgent (Phase 125)", () => {
  it("normalizes config bounds including maxDiscountPct guardrail", () => {
    const cfg = normalizeCampaignAgentConfig({
      weeklyDay: "INVALID",
      language: "SPANISH",
      maxDiscountPct: 80,
      preferredChannels: ["WHATSAPP", "BOGUS"],
    });
    assert.equal(cfg.weeklyDay, "MON");
    assert.equal(cfg.language, "HINGLISH");
    assert.equal(cfg.maxDiscountPct, 50);
    assert.deepEqual(cfg.preferredChannels, ["WHATSAPP"]);
  });

  it("generates up to 3 weekly MSME proposals respecting maxDiscountPct and live signals", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const cfg = normalizeCampaignAgentConfig({ maxDiscountPct: 5, language: "ENGLISH" });
    const proposals = generateWeeklyCampaignProposals(
      {
        businessName: "Malwa Jewels",
        city: "Indore",
        totalCustomers: 180,
        customersWithDueCount: 12,
        khataDuePaise: 4500000,
        openLeadsCount: 9,
        hotLeadsCount: 4,
        topProducts: [{ name: "Silver Anklets", pricePaise: 250000 }],
        recentCampaignsCount30d: 1,
        now,
      },
      cfg,
    );

    assert.equal(proposals.length, 3);
    assert.equal(proposals[0].goal, "KHATA_RECOVERY");
    assert.equal(proposals[0].audience, "DUE");
    assert.equal(proposals[1].goal, "REPEAT_SALES");
    assert.equal(proposals[1].discountPct, 5); // capped at maxDiscountPct
    assert.equal(proposals[2].goal, "LEAD_CONVERSION");
    assert.equal(proposals[0].weekKey, computeIsoWeekKey(now));
  });

  it("falls back to GBP Product Spotlight when no open leads exist", () => {
    const cfg = normalizeCampaignAgentConfig({ maxDiscountPct: 0, language: "HINGLISH" });
    const proposals = generateWeeklyCampaignProposals(
      {
        businessName: "Kailash Dairy",
        city: "Indore",
        totalCustomers: 60,
        customersWithDueCount: 0,
        khataDuePaise: 0,
        openLeadsCount: 0,
        hotLeadsCount: 0,
        topProducts: [{ name: "Fresh Paneer", pricePaise: 42000 }],
        recentCampaignsCount30d: 0,
      },
      cfg,
    );

    assert.equal(proposals.length, 2);
    assert.equal(proposals[0].discountPct, 0);
    assert.equal(proposals[1].goal, "NEW_ARRIVAL");
    assert.equal(proposals[1].channel, "GBP_POST");
  });

  it("computes approval rate KPIs and neutralizes CSV formula injection", () => {
    const cfg = normalizeCampaignAgentConfig({
      maxDiscountPct: 12,
      proposals: [
        {
          id: "cp_1",
          weekKey: "2026-W51",
          fingerprint: "2026-W51_REPEAT_SALES",
          goal: "REPEAT_SALES",
          channel: "WHATSAPP",
          audience: "ALL",
          title: "=CMD|offer",
          headline: "Offer",
          messageCopy: "+SUM(1,2) discount",
          rationale: "test",
          estimatedReach: 100,
          expectedRoiNote: "high",
          discountPct: 10,
          status: "APPROVED_DRAFTED",
          createdAt: "2026-12-18T10:00:00Z",
          decidedAt: "2026-12-18T11:00:00Z",
        },
        {
          id: "cp_2",
          weekKey: "2026-W51",
          fingerprint: "2026-W51_KHATA_RECOVERY",
          goal: "KHATA_RECOVERY",
          channel: "WHATSAPP",
          audience: "DUE",
          title: "Khata nudge",
          headline: "Nudge",
          messageCopy: "Please pay",
          rationale: "test",
          estimatedReach: 10,
          expectedRoiNote: "high",
          discountPct: 0,
          status: "PROPOSED",
          createdAt: "2026-12-18T10:00:00Z",
          decidedAt: null,
        },
      ],
    });

    const summary = computeCampaignAgentSummary(cfg);
    assert.equal(summary.pendingProposals, 1);
    assert.equal(summary.approvedCount, 1);
    assert.equal(summary.approvalRatePct, 100);
    assert.equal(summary.totalEstimatedReach, 110);

    const csv = formatCampaignProposalsCsv(cfg.proposals);
    assert.ok(csv.includes("\"'=CMD|offer\""));
    assert.ok(csv.includes("\"'+SUM(1,2) discount\""));
  });
});
