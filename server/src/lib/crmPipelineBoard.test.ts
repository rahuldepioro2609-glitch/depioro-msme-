import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildKanbanBoard,
  buildStageReorderPlan,
  filterAndSortLeads,
  validateBulkStageMove,
} from "./crmPipelineBoard.js";
import type { CrmStageSummaryInput } from "./crmFoundation.js";

const STAGES: CrmStageSummaryInput[] = [
  { id: "s1", name: "New Inquiry", slug: "new", position: 1, color: "#6366F1", winProbability: 10, isWon: false, isLost: false },
  { id: "s2", name: "Proposal", slug: "proposal", position: 2, color: "#F59E0B", winProbability: 75, isWon: false, isLost: false },
  { id: "s3", name: "Won", slug: "won", position: 3, color: "#10B981", winProbability: 100, isWon: true, isLost: false },
];

const LEADS = [
  {
    id: "l1",
    pipelineId: "p1",
    stageId: "s1",
    name: "Aarav Traders",
    phone: "+919876543210",
    company: "Aarav Mart",
    source: "WHATSAPP",
    status: "OPEN",
    temperature: "HOT",
    estimatedValuePaise: 500_000,
    score: 88,
    tags: ["vip", "wholesale"],
    nextFollowUpAt: "2026-12-10T10:00:00.000Z", // overdue vs Dec 17
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
  },
  {
    id: "l2",
    pipelineId: "p1",
    stageId: "s2",
    name: "Neha Salon",
    phone: "+919123456789",
    company: "Glow Studio",
    source: "GBP",
    status: "OPEN",
    temperature: "WARM",
    estimatedValuePaise: 1_000_000,
    score: 62,
    tags: ["salon"],
    nextFollowUpAt: "2026-12-25T10:00:00.000Z",
    createdAt: "2026-12-02T10:00:00.000Z",
    updatedAt: "2026-12-16T10:00:00.000Z",
  },
  {
    id: "l3",
    pipelineId: "p1",
    stageId: "s3",
    name: "Rohan Electronics",
    phone: "+919988776655",
    company: "Rohan Tech",
    source: "MANUAL",
    status: "WON",
    temperature: "HOT",
    estimatedValuePaise: 800_000,
    score: 95,
    tags: ["vip"],
    nextFollowUpAt: null,
    createdAt: "2026-12-03T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
  },
];

describe("Phase 102 — Visual Kanban Deal Pipeline & List View Engine", () => {
  it("filters by search, tag, temperature and sorts by value or score", () => {
    const vipHighValue = filterAndSortLeads(LEADS, { tag: "vip", sortBy: "VALUE_DESC" });
    assert.deepEqual(vipHighValue.map((l) => l.id), ["l3", "l1"]);

    const searchGlow = filterAndSortLeads(LEADS, { q: "glow" });
    assert.deepEqual(searchGlow.map((l) => l.id), ["l2"]);

    const byFollowUp = filterAndSortLeads(LEADS, { sortBy: "FOLLOWUP_ASC" });
    assert.deepEqual(byFollowUp.map((l) => l.id), ["l1", "l2", "l3"]);
  });

  it("groups leads into ordered Kanban columns with weighted values and overdue counts", () => {
    const cols = buildKanbanBoard(STAGES, LEADS, new Date("2026-12-17T00:00:00.000Z"));
    assert.equal(cols.length, 3);
    assert.equal(cols[0].stageId, "s1");
    assert.equal(cols[0].count, 1);
    assert.equal(cols[0].overdueCount, 1);
    assert.equal(cols[0].hotCount, 1);
    assert.equal(cols[0].weightedValuePaise, 50_000); // 10% of 500,000

    assert.equal(cols[1].stageId, "s2");
    assert.equal(cols[1].weightedValuePaise, 750_000); // 75% of 1,000,000
    assert.equal(cols[1].overdueCount, 0);
  });

  it("validates bulk stage moves, skips already-in-target leads, and rejects cross-pipeline IDs", () => {
    const res = validateBulkStageMove(["l1", "l3", "l1"], STAGES[2], LEADS, "p1");
    assert.deepEqual(res.validLeadIds, ["l1", "l3"]);
    assert.deepEqual(res.changedLeadIds, ["l1"]);
    assert.equal(res.skippedAlreadyInTarget, 1);
    assert.equal(res.targetStatus, "WON");

    assert.throws(
      () => validateBulkStageMove(["l999"], STAGES[1], LEADS, "p1"),
      /does not belong to this pipeline/,
    );
  });

  it("validates stage reorder permutations and assigns 1-based positions", () => {
    const plan = buildStageReorderPlan(STAGES, ["s2", "s1", "s3"]);
    assert.deepEqual(plan, [
      { id: "s2", position: 1 },
      { id: "s1", position: 2 },
      { id: "s3", position: 3 },
    ]);

    assert.throws(
      () => buildStageReorderPlan(STAGES, ["s1", "s2"]),
      /include every stage/,
    );
  });
});
