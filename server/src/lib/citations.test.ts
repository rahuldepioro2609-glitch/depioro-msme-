import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanonicalNap,
  compareNapAgainstCanonical,
  evaluateCitationPortfolio,
  formatCitationsCsv,
} from "./citations.js";

test("compareNapAgainstCanonical normalizes Indian phones and address abbreviations", () => {
  const canonical = buildCanonicalNap({
    name: "Shree Sweets & Bakery",
    phone: "+91 98765-43210",
    address: "42 MG Road, Opp City Mall",
    city: "Indore",
    pincode: "452001",
  });

  const exact = compareNapAgainstCanonical(canonical, {
    name: "shree sweets bakery",
    phone: "09876543210",
    address: "42 MG Rd, Opposite City Mall, Indore 452001",
  });
  assert.equal(exact.napScore, 100);
  assert.deepEqual(exact.mismatches, []);

  const drifted = compareNapAgainstCanonical(canonical, {
    name: "Shree Bakery Old",
    phone: "9999900000",
    address: "12 AB Road, Bhopal 462001",
  });
  assert.equal(drifted.napScore, 0);
  assert.deepEqual(drifted.mismatches, ["NAME", "PHONE", "ADDRESS"]);
});

test("evaluateCitationPortfolio scores authority-weighted coverage and flags NAP drift as NEEDS_FIX", () => {
  const canonical = buildCanonicalNap({
    name: "Indore Kirana Mart",
    phone: "9876543210",
    address: "10 Vijay Nagar",
    city: "Indore",
    pincode: "452010",
  });

  const { summary, directories } = evaluateCitationPortfolio(canonical, [
    {
      directoryKey: "google_business",
      status: "VERIFIED",
      listedName: "Indore Kirana Mart",
      listedPhone: "+919876543210",
      listedAddress: "10 Vijay Nagar, Indore 452010",
    },
    {
      directoryKey: "justdial",
      status: "LISTED",
      listedName: "Indore Kirana Mart",
      listedPhone: "9111122222", // drifted phone!
      listedAddress: "10 Vijay Nagar, Indore 452010",
    },
  ]);

  assert.equal(summary.totalDirectories, 10);
  assert.equal(summary.listedCount, 2);
  assert.equal(summary.verifiedCount, 1);
  assert.equal(summary.needsFixCount, 1);
  assert.equal(summary.missingCount, 8);
  assert.equal(summary.coveragePct, 32); // 18 + 14 out of 100
  assert.equal(summary.avgNapScore, 83); // avg(100, 65) = 82.5 -> 83

  const jd = directories.find((d) => d.directoryKey === "justdial")!;
  assert.equal(jd.status, "NEEDS_FIX");
  assert.deepEqual(jd.mismatches, ["PHONE"]);
});

test("buildCanonicalNap reports missing canonical fields cleanly", () => {
  const nap = buildCanonicalNap({
    name: "Quick Repair",
    phone: null,
    address: null,
    city: "Jaipur",
    pincode: null,
  });

  assert.deepEqual(nap.missingFields, ["Phone", "Street Address", "PIN Code"]);
  assert.equal(nap.fullAddress, "Jaipur");
});

test("formatCitationsCsv escapes commas/quotes and neutralizes spreadsheet formulas", () => {
  const canonical = buildCanonicalNap({
    name: "Safe Shop",
    phone: "9876543210",
    address: "Main Road",
    city: "Indore",
    pincode: "452001",
  });
  const { directories } = evaluateCitationPortfolio(canonical, [
    {
      directoryKey: "justdial",
      status: "LISTED",
      listedName: '=CMD("bad")',
      listedPhone: "9876543210",
      listedAddress: "Main Road, Indore 452001",
    },
  ]);

  const csv = formatCitationsCsv(directories);
  assert.ok(csv.startsWith("Directory,Authority,Tier,Status,NAP Score,Mismatches,Listing URL,Listed Name,Listed Phone,Listed Address\n"));
  assert.ok(csv.includes(`"'=CMD(""bad"")"`));
});
