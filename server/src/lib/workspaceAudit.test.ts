import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyAuditCategory,
  describeAuditEvent,
  escapeCsvCell,
  formatAuditCsv,
  parseAuditDateRange,
} from "./workspaceAudit.js";

test("classifyAuditCategory maps workspace actions to categories and severities", () => {
  assert.deepEqual(classifyAuditCategory("WORKSPACE_OWNERSHIP_TRANSFERRED"), {
    category: "LIFECYCLE",
    severity: "critical",
  });
  assert.deepEqual(classifyAuditCategory("WORKSPACE_MEMBER_REMOVED"), {
    category: "TEAM",
    severity: "warning",
  });
  assert.deepEqual(classifyAuditCategory("WORKSPACE_BRAND_ASSET_UPDATED"), {
    category: "BRANDING",
    severity: "info",
  });
  assert.deepEqual(classifyAuditCategory("SUBSCRIPTION_CANCELLED"), {
    category: "BILLING",
    severity: "warning",
  });
  assert.deepEqual(classifyAuditCategory("WORKSPACE_AUDIT_EXPORTED"), {
    category: "SECURITY",
    severity: "info",
  });
});

test("describeAuditEvent formats human-readable summaries and parses JSON string metadata", () => {
  const ev = describeAuditEvent({
    id: "aud_1",
    action: "WORKSPACE_MEMBER_ROLE_UPDATED",
    targetType: "WorkspaceMember",
    targetId: "mem_1",
    meta: JSON.stringify({ fromRole: "STAFF", toRole: "MANAGER" }),
    ip: "127.0.0.1",
    createdAt: new Date("2026-12-13T10:00:00.000Z"),
    actor: { id: "u_1", name: "Aarav", email: "aarav@shop.local" },
  });
  assert.equal(ev.category, "TEAM");
  assert.equal(ev.label, "Member role updated");
  assert.match(ev.summary, /Aarav changed a member's role from STAFF to MANAGER/);
  assert.equal(ev.meta?.toRole, "MANAGER");
});

test("parseAuditDateRange validates ISO bounds and rejects inverted ranges", () => {
  const ok = parseAuditDateRange("2026-12-01T00:00:00.000Z", "2026-12-13T23:59:59.000Z");
  assert.equal(ok.error, undefined);
  assert.ok(ok.fromDate instanceof Date);
  assert.ok(ok.toDate instanceof Date);

  const inverted = parseAuditDateRange("2026-12-14T00:00:00.000Z", "2026-12-01T00:00:00.000Z");
  assert.match(inverted.error ?? "", /earlier than or equal/i);

  const invalid = parseAuditDateRange("not-a-date", undefined);
  assert.match(invalid.error ?? "", /Invalid 'from' date/i);
});

test("formatAuditCsv escapes quotes/commas and neutralizes spreadsheet formula injection", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+cmd"), "'+cmd");
  assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');

  const csv = formatAuditCsv([
    describeAuditEvent({
      id: "aud_2",
      action: "WORKSPACE_ARCHIVED",
      targetType: "Business",
      targetId: "biz_1",
      meta: { reason: "=HYPERLINK(\"bad\")" },
      ip: "10.0.0.1",
      createdAt: new Date("2026-12-13T12:00:00.000Z"),
      actor: { id: "u_1", name: "@admin", email: "owner@shop.local" },
    }),
  ]);
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith("Timestamp (UTC),Event ID,Category,Severity"));
  assert.ok(lines[1].includes("'@admin"));
  assert.ok(lines[1].includes("WORKSPACE_ARCHIVED"));
});
