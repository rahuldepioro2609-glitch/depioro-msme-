import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  auditPrismaSchemaIndexes,
  generateCreateIndexSql,
  parseExplainJsonPlan,
  parsePrismaSchemaIndexes,
  REQUIRED_COMPOSITE_INDEXES,
} from "./dbIndexAudit.js";

describe("P171 dbIndexAudit", () => {
  it("parses @@index and @@unique declarations from Prisma schema text", () => {
    const sample = `
model Customer {
  id String @id
  businessId String
  phone String?
  @@index([businessId, balance])
  @@index([businessId, phone])
  @@unique([businessId, id])
}
`;
    const parsed = parsePrismaSchemaIndexes(sample);
    assert.deepEqual(parsed.Customer.indexes, [
      ["businessId", "balance"],
      ["businessId", "phone"],
    ]);
    assert.deepEqual(parsed.Customer.uniques, [["businessId", "id"]]);
  });

  it("verifies live server/prisma/schema.prisma covers 100% of required composite indexes", () => {
    const schemaPath = path.resolve(process.cwd(), "prisma/schema.prisma");
    const schemaText = fs.readFileSync(schemaPath, "utf8");
    const audit = auditPrismaSchemaIndexes(schemaText);

    assert.equal(
      audit.missing.length,
      0,
      `Missing composite indexes: ${audit.missing.map((m) => `${m.model}(${m.fields.join(",")})`).join(", ")}`,
    );
    assert.equal(audit.coveragePct, 100);
    assert.equal(audit.coveredCount, REQUIRED_COMPOSITE_INDEXES.length);
  });

  it("flags missing indexes accurately on an unindexed schema", () => {
    const minimal = `
model Campaign {
  id String @id
  businessId String
}
`;
    const audit = auditPrismaSchemaIndexes(minimal, [
      {
        model: "Campaign",
        fields: ["businessId", "status", "scheduledAt"],
        purpose: "Scheduled broadcast dispatcher",
        severity: "CRITICAL",
      },
    ]);
    assert.equal(audit.coveragePct, 0);
    assert.equal(audit.missing.length, 1);
    assert.equal(audit.missing[0].model, "Campaign");
  });

  it("parses EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) and flags seq scans & clean index scans", () => {
    const badPlan = [
      {
        "Planning Time": 0.4,
        "Execution Time": 240.5,
        Plan: {
          "Node Type": "Seq Scan",
          "Relation Name": "Invoice",
          "Total Cost": 4200,
          "Actual Total Time": 238.1,
          "Actual Rows": 12000,
          "Plan Rows": 10000,
          "Shared Hit Blocks": 40,
          "Shared Read Blocks": 160,
        },
      },
    ];
    const badResult = parseExplainJsonPlan(badPlan);
    assert.equal(badResult.seqScans.length, 1);
    assert.equal(badResult.bufferHitRatio, 20);
    assert.equal(badResult.grade, "D");
    assert.ok(badResult.warnings.length >= 2);

    const goodPlan = [
      {
        "Planning Time": 0.2,
        "Execution Time": 1.8,
        Plan: {
          "Node Type": "Index Scan",
          "Relation Name": "Invoice",
          "Index Name": "Invoice_businessId_status_date_idx",
          "Total Cost": 12.4,
          "Actual Total Time": 1.5,
          "Actual Rows": 25,
          "Plan Rows": 25,
          "Shared Hit Blocks": 12,
          "Shared Read Blocks": 0,
        },
      },
    ];
    const goodResult = parseExplainJsonPlan(goodPlan);
    assert.equal(goodResult.indexScans, 1);
    assert.equal(goodResult.seqScans.length, 0);
    assert.equal(goodResult.bufferHitRatio, 100);
    assert.equal(goodResult.grade, "A");
  });

  it("generates safe zero-downtime CREATE INDEX CONCURRENTLY SQL statements", () => {
    const sql = generateCreateIndexSql([
      {
        model: "Order",
        fields: ["businessId", "status", "createdAt"],
        purpose: "Open orders",
        severity: "CRITICAL",
      },
    ]);
    assert.equal(
      sql[0],
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS "Order_businessId_status_createdAt_idx" ON "Order" ("businessId", "status", "createdAt");',
    );
  });
});
