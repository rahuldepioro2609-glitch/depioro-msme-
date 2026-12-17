import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  autoDetectColumnMapping,
  buildSampleImportCsv,
  parseTabularData,
  previewCrmImport,
  scanWorkspaceDuplicates,
  type ExistingLeadRef,
} from "./crmImportDedupe.js";

describe("Phase 108 — CRM CSV / Excel Import & Deduplication", () => {
  it("parses RFC-4180 CSV and Excel tab-separated pastes with auto column mapping", () => {
    const tsv = [
      "Customer Name\tMobile No\tEmail ID\tShop Name\tBudget\tLabels\tRemarks",
      "Ramesh Kumar\t9876543210\tramesh@shop.in\tRamesh Mart\t₹25,000\tvip; wholesale\tUrgent bulk order",
      "Sita Devi\t+91 98223 34455\t\tSita Textiles\tRs. 12000\tfestival-offer\tCall after 5pm",
    ].join("\n");

    const sheet = parseTabularData(tsv);
    assert.equal(sheet.delimiter, "\t");
    assert.equal(sheet.rows.length, 2);

    const mapping = autoDetectColumnMapping(sheet.headers);
    assert.equal(mapping.name, "Customer Name");
    assert.equal(mapping.phone, "Mobile No");
    assert.equal(mapping.email, "Email ID");
    assert.equal(mapping.company, "Shop Name");
    assert.equal(mapping.estimatedValueInr, "Budget");
    assert.equal(mapping.tags, "Labels");
    assert.equal(mapping.notes, "Remarks");
  });

  it("previews 3-way deduplication (ready new, in-file duplicate, existing lead match, invalid row)", () => {
    const csv = [
      "Name,Phone,Email,Company,Value,Source,Tags",
      '"Aarav Mehta",9876543210,aarav@mehta.in,"Mehta Co",50000,WhatsApp,"vip"',
      '"Aarav Duplicate In File",+919876543210,other@mehta.in,"Mehta Co",10000,Import,""',
      '"Existing Lead",9811122233,old@biz.in,"Old Biz",20000,GBP,"wholesale"',
      '"Broken Row",12345,bad-email,"No Contact",0,Manual,""',
    ].join("\n");

    const existingLeads: ExistingLeadRef[] = [
      {
        id: "lead_existing_1",
        name: "Existing Lead DB",
        phone: "+919811122233",
        email: "old@biz.in",
        company: "Old Biz",
        tags: ["vip"],
        notes: null,
        estimatedValuePaise: 1_500_000,
        score: 65,
        status: "OPEN",
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ];

    const preview = previewCrmImport({
      rawText: csv,
      existingLeads,
      existingCustomers: [{ id: "cust_1", name: "Aarav Mehta", phone: "+919876543210" }],
    });

    assert.equal(preview.totalRows, 4);
    assert.equal(preview.readyNewCount, 1);
    assert.equal(preview.duplicateInFileCount, 1);
    assert.equal(preview.duplicateExistingCount, 1);
    assert.equal(preview.invalidCount, 1);

    assert.equal(preview.rows[0].status, "READY_NEW");
    assert.equal(preview.rows[0].matchedCustomerId, "cust_1");
    assert.equal(preview.rows[0].estimatedValuePaise, 5_000_000);
    assert.equal(preview.rows[1].status, "DUPLICATE_IN_FILE");
    assert.equal(preview.rows[2].status, "DUPLICATE_EXISTING");
    assert.equal(preview.rows[2].matchedLeadId, "lead_existing_1");
    assert.equal(preview.rows[3].status, "INVALID");
  });

  it("scans existing workspace leads for duplicate phone/email clusters and selects canonical primary", () => {
    const leads: ExistingLeadRef[] = [
      {
        id: "l_open_low",
        name: "Ramesh",
        phone: "9876543210",
        email: null,
        company: null,
        tags: ["whatsapp-lead"],
        notes: "First note",
        estimatedValuePaise: 1_000_000,
        score: 45,
        status: "OPEN",
        createdAt: "2026-12-05T00:00:00.000Z",
      },
      {
        id: "l_won_high",
        name: "Ramesh Traders",
        phone: "+919876543210",
        email: "ramesh@traders.in",
        company: "Ramesh Traders",
        tags: ["vip"],
        notes: "Won deal",
        estimatedValuePaise: 4_000_000,
        score: 88,
        status: "WON",
        createdAt: "2026-12-02T00:00:00.000Z",
      },
      {
        id: "l_unique",
        name: "Unique Contact",
        phone: "+919900112233",
        email: null,
        company: null,
        tags: [],
        notes: null,
        estimatedValuePaise: 500_000,
        score: 50,
        status: "OPEN",
        createdAt: "2026-12-03T00:00:00.000Z",
      },
    ];

    const clusters = scanWorkspaceDuplicates(leads);
    assert.equal(clusters.length, 1);
    assert.equal(clusters[0].primaryLead.id, "l_won_high");
    assert.deepEqual(
      clusters[0].duplicateLeads.map((d) => d.id),
      ["l_open_low"],
    );
    assert.deepEqual(clusters[0].mergedTags.sort(), ["vip", "whatsapp-lead"]);
    assert.equal(clusters[0].combinedValuePaise, 5_000_000);
  });

  it("produces a valid sample CSV template that parses cleanly with zero invalid rows", () => {
    const sample = buildSampleImportCsv();
    const preview = previewCrmImport({
      rawText: sample,
      existingLeads: [],
      existingCustomers: [],
    });
    assert.equal(preview.totalRows, 3);
    assert.equal(preview.readyNewCount, 3);
    assert.equal(preview.invalidCount, 0);
  });
});
