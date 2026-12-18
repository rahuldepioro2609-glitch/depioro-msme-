import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildGstInvoiceRegister,
  buildGstTaxInvoicePayload,
  calculateGstInvoiceBreakdown,
  formatGstInvoiceRegisterCsv,
  getIndianFinancialYear,
  numberToIndianWords,
  renderGstTaxInvoiceHtml,
} from "./gstTaxInvoice.js";

describe("Phase 136: GST-Compliant Tax Invoice PDF Generator", () => {
  it("computes intra-state CGST+SGST, inter-state IGST, and USD/EUR zero-rated LUT export with zero float drift", () => {
    const intra = calculateGstInvoiceBreakdown({
      amountMinor: 118000, // ₹1,180.00 incl. 18% GST
      currency: "INR",
      sellerStateCode: "23",
      buyerStateCode: "23",
    });
    assert.equal(intra.supplyType, "INTRA_STATE");
    assert.equal(intra.taxableAmountMinor, 100000);
    assert.equal(intra.cgstMinor, 9000);
    assert.equal(intra.sgstMinor, 9000);
    assert.equal(intra.igstMinor, 0);
    assert.equal(intra.grandTotalMinor, 118000);

    const inter = calculateGstInvoiceBreakdown({
      amountMinor: 118000,
      currency: "INR",
      sellerStateCode: "23",
      buyerStateCode: "27",
    });
    assert.equal(inter.supplyType, "INTER_STATE");
    assert.equal(inter.igstMinor, 18000);
    assert.equal(inter.cgstMinor, 0);
    assert.equal(inter.sgstMinor, 0);

    const exportUsd = calculateGstInvoiceBreakdown({
      amountMinor: 4900,
      currency: "USD",
      sellerStateCode: "23",
      buyerStateCode: "96",
    });
    assert.equal(exportUsd.supplyType, "EXPORT_LUT");
    assert.equal(exportUsd.totalTaxMinor, 0);
    assert.equal(exportUsd.taxableAmountMinor, 4900);
    assert.equal(exportUsd.grandTotalMinor, 4900);

    // Financial year boundary check (March vs April)
    assert.equal(getIndianFinancialYear("2026-03-31T10:00:00Z"), "2025-26");
    assert.equal(getIndianFinancialYear("2026-04-01T10:00:00Z"), "2026-27");
  });

  it("converts minor units into Indian numbering words accurately", () => {
    assert.equal(numberToIndianWords(118000, "INR"), "Rupees One Thousand One Hundred Eighty Only");
    assert.equal(numberToIndianWords(125050, "INR"), "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only");
    assert.equal(numberToIndianWords(12345600, "INR"), "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six Only");
    assert.equal(numberToIndianWords(4999, "USD"), "US Dollars Forty Nine and Ninety Nine Cents Only");
  });

  it("builds compliant B2B payload and escapes XSS payloads in print/PDF HTML", () => {
    const payload = buildGstTaxInvoicePayload({
      payment: {
        id: "pay_test_123456",
        invoiceNumber: "DEP-INV-202612-ABC12",
        provider: "RAZORPAY",
        razorpayOrderId: "order_abc",
        razorpayPaymentId: "pay_xyz",
        amount: 236000,
        currency: "INR",
        status: "PAID",
        notes: 'Professional (MONTHLY) <script>alert(1)</script> [PROFESSIONAL:MONTHLY]',
        paidAt: "2026-12-18T10:00:00.000Z",
        createdAt: "2026-12-18T10:00:00.000Z",
      },
      business: {
        name: 'Sharma Traders "Indore" <img src=x onerror=alert(2)>',
        email: "owner@sharma.in",
        phone: "+919876543210",
        address: "MG Road",
        city: "Indore",
        stateCode: "23",
        gstin: "23ABCDE1234F1Z5",
      },
      seller: {
        gstin: "23ZZZZZ9999Z1Z5",
        stateCode: "23",
      },
    });

    assert.equal(payload.b2b, true);
    assert.equal(payload.supplyType, "INTRA_STATE");
    assert.equal(payload.seller.sacCode, "998314");

    const html = renderGstTaxInvoiceHtml(payload);
    assert.ok(html.includes("@media print"));
    assert.ok(html.includes("998314"));
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("&lt;img src=x onerror=alert(2)&gt;"));
  });

  it("summarizes GSTR-1 register and neutralizes OWASP CSV formula injection", () => {
    const inv1 = buildGstTaxInvoicePayload({
      payment: {
        id: "p1",
        invoiceNumber: "DEP-INV-1",
        provider: "RAZORPAY",
        razorpayOrderId: "o1",
        razorpayPaymentId: "rp1",
        amount: 118000,
        currency: "INR",
        status: "PAID",
        notes: "Starter",
        paidAt: "2026-12-10T00:00:00Z",
        createdAt: "2026-12-10T00:00:00Z",
      },
      business: {
        name: "=CMD|'/C calc'!A0",
        email: "a@b.com",
        phone: "+919000000001",
        address: "Indore",
        city: "Indore",
        stateCode: "23",
        gstin: "23ABCDE1234F1Z5",
      },
    });
    const inv2 = buildGstTaxInvoicePayload({
      payment: {
        id: "p2",
        invoiceNumber: "DEP-INV-2",
        provider: "STRIPE",
        razorpayOrderId: "cs_1",
        razorpayPaymentId: "pi_1",
        amount: 4900,
        currency: "USD",
        status: "PAID",
        notes: "Pro USD",
        paidAt: "2026-12-11T00:00:00Z",
        createdAt: "2026-12-11T00:00:00Z",
      },
      business: {
        name: "Global LLC",
        email: "g@global.co",
        phone: "+15550001111",
        address: null,
        city: "Austin",
        stateCode: "96",
        gstin: null,
      },
    });

    const summary = buildGstInvoiceRegister([inv1, inv2]);
    assert.equal(summary.totalInvoices, 2);
    assert.equal(summary.b2bCount, 1);
    assert.equal(summary.exportCount, 1);
    assert.equal(summary.inrTaxableMinor, 100000);
    assert.equal(summary.inrTotalTaxMinor, 18000);
    assert.equal(summary.intlUsdTotalMinor, 4900);

    const csv = formatGstInvoiceRegisterCsv(summary);
    assert.ok(csv.includes('"\'=CMD|\'/C calc\'!A0"'));
    assert.ok(csv.includes('"EXPORT_LUT"'));
  });
});
