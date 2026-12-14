import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appendContentVersion,
  buildApprovalQueueSummary,
  canApproveWithRole,
  canTransitionApprovalStage,
  computeVersionDiff,
  DEFAULT_APPROVAL_POLICY,
  formatApprovalQueueCsv,
  type ApprovalWorkflowStore,
} from "./contentApproval.js";

describe("contentApproval", () => {
  it("enforces valid stage transitions and minimum approver RBAC roles", () => {
    assert.equal(canTransitionApprovalStage("DRAFT", "IN_REVIEW"), true);
    assert.equal(canTransitionApprovalStage("IN_REVIEW", "APPROVED"), true);
    assert.equal(canTransitionApprovalStage("IN_REVIEW", "CHANGES_REQUESTED"), true);
    assert.equal(canTransitionApprovalStage("CHANGES_REQUESTED", "APPROVED"), false);
    assert.equal(canTransitionApprovalStage("PUBLISHED", "DRAFT"), false);

    assert.equal(canApproveWithRole("OWNER", "ADMIN"), true);
    assert.equal(canApproveWithRole("ADMIN", "MANAGER"), true);
    assert.equal(canApproveWithRole("STAFF", "MANAGER"), false);
    assert.equal(canApproveWithRole("VIEWER", "MANAGER"), false);
  });

  it("caps version snapshots at 10 and computes field-level diffs", () => {
    let versions: ReturnType<typeof appendContentVersion> = [];
    for (let i = 1; i <= 12; i++) {
      versions = appendContentVersion(versions, {
        headline: `Headline v${i}`,
        subtext: "Subtext",
        caption: `Caption text ${i}`,
        hashtags: ["#ShopLocal"],
        savedAt: new Date(2026, 11, i).toISOString(),
        savedBy: "Rahul",
        note: `Rev ${i}`,
      });
    }
    assert.equal(versions.length, 10);
    assert.equal(versions[0].version, 3);
    assert.equal(versions[9].version, 12);

    const diff = computeVersionDiff(versions[8], versions[9]);
    assert.deepEqual(diff, ["headline", "caption"]);
  });

  it("builds approval queue summary and flags overdue SLA reviews", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const store: ApprovalWorkflowStore = {
      policy: { ...DEFAULT_APPROVAL_POLICY, slaHours: 12 },
      records: {
        p1: {
          postId: "p1",
          stage: "IN_REVIEW",
          submittedAt: "2026-12-14T10:00:00Z", // 26h ago -> breached
          reviewedAt: null,
          reviewedBy: null,
          comments: [],
          versions: [],
        },
        p2: {
          postId: "p2",
          stage: "APPROVED",
          submittedAt: "2026-12-15T08:00:00Z",
          reviewedAt: "2026-12-15T09:00:00Z",
          reviewedBy: "Owner",
          comments: [],
          versions: [],
        },
      },
    };

    const summary = buildApprovalQueueSummary(
      [
        {
          id: "p1",
          headline: "Diwali Offer",
          subtext: "",
          caption: "Caption 1",
          hashtags: [],
          occasion: "Diwali",
          status: "DRAFT",
          language: "hinglish",
          scheduledAt: null,
          publishedAt: null,
          createdAt: new Date("2026-12-14T09:00:00Z"),
        },
        {
          id: "p2",
          headline: "Weekend Sale",
          subtext: "",
          caption: "Caption 2",
          hashtags: [],
          occasion: "Weekend",
          status: "DRAFT",
          language: "hinglish",
          scheduledAt: null,
          publishedAt: null,
          createdAt: new Date("2026-12-15T07:00:00Z"),
        },
      ],
      store,
      now,
    );

    assert.equal(summary.total, 2);
    assert.equal(summary.counts.IN_REVIEW, 1);
    assert.equal(summary.counts.APPROVED, 1);
    assert.equal(summary.overdueReviewCount, 1);
    assert.equal(summary.items[0].slaBreached, true);
    assert.equal(summary.items[1].slaBreached, false);
  });

  it("exports formula-safe RFC-4180 CSV for the approval queue", () => {
    const store: ApprovalWorkflowStore = { policy: DEFAULT_APPROVAL_POLICY, records: {} };
    const summary = buildApprovalQueueSummary(
      [
        {
          id: "p1",
          headline: "=HYPERLINK(\"bad\")",
          subtext: "",
          caption: "Hello",
          hashtags: [],
          occasion: "=SUM(A1)",
          status: "DRAFT",
          language: "english",
          scheduledAt: null,
          publishedAt: null,
          createdAt: new Date("2026-12-15T00:00:00Z"),
        },
      ],
      store,
    );
    const csv = formatApprovalQueueCsv(summary);
    assert.ok(csv.includes("Post_ID"));
    assert.ok(csv.includes("'=SUM(A1)"));
    assert.ok(!csv.includes('"=SUM(A1)"'));
  });
});
