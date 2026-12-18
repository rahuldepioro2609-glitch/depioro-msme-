import { GSTIN_REGEX, stateName } from "./gst.js";

export const DEPIORO_SAC_CODE = "998314"; // IT Design, Development & SaaS Services
export const DEFAULT_GST_RATE_PCT = 18;
export const DEFAULT_SELLER_STATE_CODE = "23"; // Madhya Pradesh

export type GstSupplyType = "INTRA_STATE" | "INTER_STATE" | "EXPORT_LUT";
export type GstCurrency = "INR" | "USD" | "EUR";

export interface GstSellerProfile {
  legalName: string;
  brandName: string;
  tagline: string;
  gstin: string | null;
  stateCode: string;
  stateName: string;
  address: string;
  email: string;
  sacCode: string;
  lutNumber: string | null;
}

export interface GstBuyerProfile {
  name: string;
  email: string | null;
  phone: string;
  address: string | null;
  city: string | null;
  stateCode: string;
  stateName: string;
  gstin: string | null;
  gstinValid: boolean;
}

export interface GstLineItem {
  slNo: number;
  description: string;
  sacCode: string;
  qty: number;
  unitPriceMinor: number;
  taxableAmountMinor: number;
  gstRatePct: number;
  cgstRatePct: number;
  cgstAmountMinor: number;
  sgstRatePct: number;
  sgstAmountMinor: number;
  igstRatePct: number;
  igstAmountMinor: number;
  totalAmountMinor: number;
}

export interface GstTaxBreakdown {
  currency: GstCurrency;
  pricesIncludeTax: boolean;
  supplyType: GstSupplyType;
  gstRatePct: number;
  taxableAmountMinor: number;
  cgstRatePct: number;
  cgstMinor: number;
  sgstRatePct: number;
  sgstMinor: number;
  igstRatePct: number;
  igstMinor: number;
  totalTaxMinor: number;
  roundOffMinor: number;
  grandTotalMinor: number;
}

export interface GstTaxInvoicePayload {
  invoiceNumber: string;
  financialYear: string;
  issuedAt: string;
  status: string;
  reverseCharge: "No";
  supplyType: GstSupplyType;
  placeOfSupply: string;
  placeOfSupplyCode: string;
  b2b: boolean;
  seller: GstSellerProfile;
  buyer: GstBuyerProfile;
  lineItems: GstLineItem[];
  breakdown: GstTaxBreakdown;
  amountInWords: string;
  paymentMeta: {
    paymentId: string;
    provider: string;
    gatewayOrderId: string | null;
    gatewayPaymentId: string | null;
    paidAt: string | null;
  };
  complianceNotes: string[];
}

export interface GstInvoiceRegisterRow {
  invoiceNumber: string;
  issuedAt: string;
  financialYear: string;
  buyerName: string;
  buyerGstin: string;
  placeOfSupply: string;
  supplyType: GstSupplyType;
  currency: GstCurrency;
  taxableAmountMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalTaxMinor: number;
  grandTotalMinor: number;
  status: string;
  paymentId: string;
  b2b: boolean;
}

export interface GstRegisterSummary {
  totalInvoices: number;
  b2bCount: number;
  b2cCount: number;
  exportCount: number;
  inrTaxableMinor: number;
  inrCgstMinor: number;
  inrSgstMinor: number;
  inrIgstMinor: number;
  inrTotalTaxMinor: number;
  inrGrandTotalMinor: number;
  intlUsdTotalMinor: number;
  intlEurTotalMinor: number;
  rows: GstInvoiceRegisterRow[];
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function normalizeGstCurrency(raw: string | null | undefined): GstCurrency {
  const upper = String(raw ?? "INR").trim().toUpperCase();
  if (upper === "USD") return "USD";
  if (upper === "EUR") return "EUR";
  return "INR";
}

export function formatMinorAmount(minor: number, currency: GstCurrency): string {
  const major = (minor / 100).toFixed(2);
  if (currency === "USD") return `$${Number(major).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (currency === "EUR") return `€${Number(major).toLocaleString("en-IE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `₹${Number(major).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Computes Indian Financial Year string (April–March), e.g. 2026-12 -> "2026-27". */
export function getIndianFinancialYear(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const istMs = d.getTime() + 5.5 * 3600_000;
  const ist = new Date(istMs);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth(); // 0 = Jan, 3 = Apr
  const startYear = month >= 3 ? year : year - 1;
  const endTwo = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${endTwo}`;
}

export function resolveDefaultSellerProfile(opts?: {
  email?: string;
  gstin?: string | null;
  stateCode?: string;
  address?: string;
  lutNumber?: string | null;
}): GstSellerProfile {
  const stateCode = (opts?.stateCode ?? DEFAULT_SELLER_STATE_CODE).padStart(2, "0");
  const cleanGstin = opts?.gstin ? opts.gstin.trim().toUpperCase() : null;
  return {
    legalName: "DEPIORO AI Technologies",
    brandName: "DEPIORO AI",
    tagline: "Grow Smarter. Market Better.",
    gstin: cleanGstin && GSTIN_REGEX.test(cleanGstin) ? cleanGstin : null,
    stateCode,
    stateName: stateName(stateCode),
    address: opts?.address ?? "Indore, Madhya Pradesh, India",
    email: opts?.email ?? "billing@depioro.ai",
    sacCode: DEPIORO_SAC_CODE,
    lutNumber: opts?.lutNumber ?? null,
  };
}

/**
 * Computes exact integer minor-unit GST breakdown for a subscription or top-up payment.
 * - INR intra-state: CGST 9% + SGST 9% (tax-inclusive by default on platform plans/top-ups)
 * - INR inter-state: IGST 18%
 * - USD / EUR: Zero-rated Export of Services under LUT (0% IGST, Sec 16 IGST Act)
 */
export function calculateGstInvoiceBreakdown(input: {
  amountMinor: number;
  currency: GstCurrency;
  sellerStateCode: string;
  buyerStateCode: string;
  gstRatePct?: number;
  pricesIncludeTax?: boolean;
}): GstTaxBreakdown {
  const gross = Math.max(0, Math.round(input.amountMinor));
  const currency = input.currency;

  if (currency !== "INR") {
    return {
      currency,
      pricesIncludeTax: true,
      supplyType: "EXPORT_LUT",
      gstRatePct: 0,
      taxableAmountMinor: gross,
      cgstRatePct: 0,
      cgstMinor: 0,
      sgstRatePct: 0,
      sgstMinor: 0,
      igstRatePct: 0,
      igstMinor: 0,
      totalTaxMinor: 0,
      roundOffMinor: 0,
      grandTotalMinor: gross,
    };
  }

  const gstRatePct = input.gstRatePct ?? DEFAULT_GST_RATE_PCT;
  const pricesIncludeTax = input.pricesIncludeTax ?? true;
  const intraState = input.sellerStateCode.padStart(2, "0") === input.buyerStateCode.padStart(2, "0");
  const supplyType: GstSupplyType = intraState ? "INTRA_STATE" : "INTER_STATE";

  const taxableAmountMinor = pricesIncludeTax
    ? Math.round((gross * 100) / (100 + gstRatePct))
    : gross;
  const totalTaxMinor = pricesIncludeTax
    ? gross - taxableAmountMinor
    : Math.round((taxableAmountMinor * gstRatePct) / 100);

  const cgstMinor = intraState ? Math.floor(totalTaxMinor / 2) : 0;
  const sgstMinor = intraState ? totalTaxMinor - cgstMinor : 0;
  const igstMinor = intraState ? 0 : totalTaxMinor;

  const exactTotal = taxableAmountMinor + totalTaxMinor;
  const grandTotalMinor = pricesIncludeTax ? gross : exactTotal;

  return {
    currency,
    pricesIncludeTax,
    supplyType,
    gstRatePct,
    taxableAmountMinor,
    cgstRatePct: intraState ? gstRatePct / 2 : 0,
    cgstMinor,
    sgstRatePct: intraState ? gstRatePct / 2 : 0,
    sgstMinor,
    igstRatePct: intraState ? 0 : gstRatePct,
    igstMinor,
    totalTaxMinor,
    roundOffMinor: grandTotalMinor - exactTotal,
    grandTotalMinor,
  };
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function integerToIndianWords(n: number): string {
  if (n <= 0) return "Zero";
  let rem = Math.floor(n);
  const parts: string[] = [];

  const crore = Math.floor(rem / 10_000_000);
  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
    rem %= 10_000_000;
  }
  const lakh = Math.floor(rem / 100_000);
  if (lakh > 0) {
    parts.push(`${twoDigitWords(lakh)} Lakh`);
    rem %= 100_000;
  }
  const thousand = Math.floor(rem / 1_000);
  if (thousand > 0) {
    parts.push(`${twoDigitWords(thousand)} Thousand`);
    rem %= 1_000;
  }
  const hundred = Math.floor(rem / 100);
  if (hundred > 0) {
    parts.push(`${ONES[hundred]} Hundred`);
    rem %= 100;
  }
  if (rem > 0) {
    parts.push(twoDigitWords(rem));
  }
  return parts.join(" ");
}

/** Converts integer minor units (paise/cents) into legal invoice words using Indian numbering system. */
export function numberToIndianWords(amountMinor: number, currency: GstCurrency): string {
  const safe = Math.max(0, Math.round(amountMinor));
  const major = Math.floor(safe / 100);
  const minor = safe % 100;

  const majorLabel = currency === "USD" ? "US Dollars" : currency === "EUR" ? "Euros" : "Rupees";
  const minorLabel = currency === "INR" ? "Paise" : "Cents";

  const mainPart = `${majorLabel} ${integerToIndianWords(major)}`;
  if (minor === 0) return `${mainPart} Only`;
  return `${mainPart} and ${twoDigitWords(minor)} ${minorLabel} Only`;
}

export function buildGstTaxInvoicePayload(input: {
  payment: {
    id: string;
    invoiceNumber: string | null;
    provider: string;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    amount: number;
    currency: string;
    status: string;
    notes: string | null;
    paidAt: Date | string | null;
    createdAt: Date | string;
    subscription?: { plan?: { name: string; code?: string }; billingCycle?: string } | null;
  };
  business: {
    name: string;
    email: string | null;
    phone: string;
    address: string | null;
    city: string | null;
    stateCode?: string | null;
    gstin: string | null;
  };
  seller?: Partial<GstSellerProfile>;
}): GstTaxInvoicePayload {
  const seller = resolveDefaultSellerProfile({
    email: input.seller?.email,
    gstin: input.seller?.gstin ?? null,
    stateCode: input.seller?.stateCode ?? DEFAULT_SELLER_STATE_CODE,
    address: input.seller?.address,
    lutNumber: input.seller?.lutNumber ?? null,
  });

  const currency = normalizeGstCurrency(input.payment.currency);
  const cleanBuyerGstin = input.business.gstin ? input.business.gstin.trim().toUpperCase() : null;
  const buyerGstinValid = Boolean(cleanBuyerGstin && GSTIN_REGEX.test(cleanBuyerGstin));

  const buyerStateCode = (
    buyerGstinValid && cleanBuyerGstin
      ? cleanBuyerGstin.slice(0, 2)
      : input.business.stateCode || seller.stateCode
  ).padStart(2, "0");

  const buyerStateName = currency === "INR" ? stateName(buyerStateCode) : "Outside India";

  const buyer: GstBuyerProfile = {
    name: input.business.name,
    email: input.business.email,
    phone: input.business.phone,
    address: input.business.address,
    city: input.business.city,
    stateCode: currency === "INR" ? buyerStateCode : "96",
    stateName: buyerStateName,
    gstin: cleanBuyerGstin,
    gstinValid: buyerGstinValid,
  };

  const issuedAtDate = input.payment.paidAt ?? input.payment.createdAt;
  const issuedAt = new Date(issuedAtDate).toISOString();
  const invoiceNumber =
    input.payment.invoiceNumber ?? `DEP-RCP-${input.payment.id.slice(-6).toUpperCase()}`;

  const breakdown = calculateGstInvoiceBreakdown({
    amountMinor: input.payment.amount,
    currency,
    sellerStateCode: seller.stateCode,
    buyerStateCode,
    gstRatePct: DEFAULT_GST_RATE_PCT,
    pricesIncludeTax: true,
  });

  const description =
    input.payment.notes?.replace(/\s*\[[^\]]+\]\s*$/, "").trim() ||
    (input.payment.subscription?.plan?.name
      ? `DEPIORO AI ${input.payment.subscription.plan.name} (${input.payment.subscription.billingCycle ?? "MONTHLY"}) Subscription`
      : "DEPIORO AI SaaS Subscription");

  const lineItems: GstLineItem[] = [
    {
      slNo: 1,
      description,
      sacCode: seller.sacCode,
      qty: 1,
      unitPriceMinor: breakdown.taxableAmountMinor,
      taxableAmountMinor: breakdown.taxableAmountMinor,
      gstRatePct: breakdown.gstRatePct,
      cgstRatePct: breakdown.cgstRatePct,
      cgstAmountMinor: breakdown.cgstMinor,
      sgstRatePct: breakdown.sgstRatePct,
      sgstAmountMinor: breakdown.sgstMinor,
      igstRatePct: breakdown.igstRatePct,
      igstAmountMinor: breakdown.igstMinor,
      totalAmountMinor: breakdown.grandTotalMinor,
    },
  ];

  const complianceNotes: string[] = [];
  if (breakdown.supplyType === "EXPORT_LUT") {
    complianceNotes.push(
      "Supply meant for export of services without payment of IGST under Section 16 of IGST Act (Zero-Rated).",
    );
  } else if (breakdown.supplyType === "INTRA_STATE") {
    complianceNotes.push(`Intra-state supply within ${seller.stateName} (${seller.stateCode}): CGST 9% + SGST 9% applied.`);
  } else {
    complianceNotes.push(`Inter-state supply to ${buyer.stateName} (${buyer.stateCode}): IGST 18% applied.`);
  }
  if (!buyerGstinValid && currency === "INR") {
    complianceNotes.push("B2C invoice (no valid buyer GSTIN on file). Add GSTIN in Business Settings for ITC claims.");
  }

  return {
    invoiceNumber,
    financialYear: getIndianFinancialYear(issuedAt),
    issuedAt,
    status: input.payment.status,
    reverseCharge: "No",
    supplyType: breakdown.supplyType,
    placeOfSupply: currency === "INR" ? `${buyer.stateName} (${buyer.stateCode})` : "Outside India (96)",
    placeOfSupplyCode: currency === "INR" ? buyer.stateCode : "96",
    b2b: currency === "INR" && buyerGstinValid,
    seller,
    buyer,
    lineItems,
    breakdown,
    amountInWords: numberToIndianWords(breakdown.grandTotalMinor, currency),
    paymentMeta: {
      paymentId: input.payment.id,
      provider: input.payment.provider,
      gatewayOrderId: input.payment.razorpayOrderId,
      gatewayPaymentId: input.payment.razorpayPaymentId,
      paidAt: input.payment.paidAt ? new Date(input.payment.paidAt).toISOString() : null,
    },
    complianceNotes,
  };
}

/** Summarizes workspace invoices into a GSTR-1-ready register (B2B, B2C, Exports). */
export function buildGstInvoiceRegister(invoices: GstTaxInvoicePayload[]): GstRegisterSummary {
  const rows: GstInvoiceRegisterRow[] = invoices.map((inv) => ({
    invoiceNumber: inv.invoiceNumber,
    issuedAt: inv.issuedAt,
    financialYear: inv.financialYear,
    buyerName: inv.buyer.name,
    buyerGstin: inv.buyer.gstin ?? "",
    placeOfSupply: inv.placeOfSupply,
    supplyType: inv.supplyType,
    currency: inv.breakdown.currency,
    taxableAmountMinor: inv.breakdown.taxableAmountMinor,
    cgstMinor: inv.breakdown.cgstMinor,
    sgstMinor: inv.breakdown.sgstMinor,
    igstMinor: inv.breakdown.igstMinor,
    totalTaxMinor: inv.breakdown.totalTaxMinor,
    grandTotalMinor: inv.breakdown.grandTotalMinor,
    status: inv.status,
    paymentId: inv.paymentMeta.paymentId,
    b2b: inv.b2b,
  }));

  const inrPaid = rows.filter((r) => r.currency === "INR" && r.status === "PAID");
  return {
    totalInvoices: rows.length,
    b2bCount: rows.filter((r) => r.b2b).length,
    b2cCount: rows.filter((r) => r.currency === "INR" && !r.b2b).length,
    exportCount: rows.filter((r) => r.supplyType === "EXPORT_LUT").length,
    inrTaxableMinor: inrPaid.reduce((s, r) => s + r.taxableAmountMinor, 0),
    inrCgstMinor: inrPaid.reduce((s, r) => s + r.cgstMinor, 0),
    inrSgstMinor: inrPaid.reduce((s, r) => s + r.sgstMinor, 0),
    inrIgstMinor: inrPaid.reduce((s, r) => s + r.igstMinor, 0),
    inrTotalTaxMinor: inrPaid.reduce((s, r) => s + r.totalTaxMinor, 0),
    inrGrandTotalMinor: inrPaid.reduce((s, r) => s + r.grandTotalMinor, 0),
    intlUsdTotalMinor: rows
      .filter((r) => r.currency === "USD" && r.status === "PAID")
      .reduce((s, r) => s + r.grandTotalMinor, 0),
    intlEurTotalMinor: rows
      .filter((r) => r.currency === "EUR" && r.status === "PAID")
      .reduce((s, r) => s + r.grandTotalMinor, 0),
    rows,
  };
}

/** OWASP formula-safe GSTR-1 CSV register export. */
export function formatGstInvoiceRegisterCsv(summary: GstRegisterSummary): string {
  const header = [
    "Invoice Number",
    "Date",
    "Financial Year",
    "Buyer Name",
    "Buyer GSTIN",
    "Category",
    "Place of Supply",
    "Supply Type",
    "Currency",
    "Taxable Value",
    "CGST",
    "SGST",
    "IGST",
    "Total Tax",
    "Grand Total",
    "Status",
  ].join(",");

  const lines = summary.rows.map((r) =>
    [
      csvSafeCell(r.invoiceNumber),
      csvSafeCell(r.issuedAt.slice(0, 10)),
      csvSafeCell(r.financialYear),
      csvSafeCell(r.buyerName),
      csvSafeCell(r.buyerGstin),
      csvSafeCell(r.supplyType === "EXPORT_LUT" ? "EXPORT" : r.b2b ? "B2B" : "B2C"),
      csvSafeCell(r.placeOfSupply),
      csvSafeCell(r.supplyType),
      csvSafeCell(r.currency),
      csvSafeCell((r.taxableAmountMinor / 100).toFixed(2)),
      csvSafeCell((r.cgstMinor / 100).toFixed(2)),
      csvSafeCell((r.sgstMinor / 100).toFixed(2)),
      csvSafeCell((r.igstMinor / 100).toFixed(2)),
      csvSafeCell((r.totalTaxMinor / 100).toFixed(2)),
      csvSafeCell((r.grandTotalMinor / 100).toFixed(2)),
      csvSafeCell(r.status),
    ].join(","),
  );

  return [header, ...lines].join("\n");
}

/**
 * Renders an XSS-escaped, print/PDF-ready A4 GST-compliant Tax Invoice HTML document.
 * Designed for direct browser `window.print()` -> Save as PDF with zero third-party PDF binaries.
 */
export function renderGstTaxInvoiceHtml(inv: GstTaxInvoicePayload): string {
  const cur = inv.breakdown.currency;
  const fmt = (minor: number) => escapeHtml(formatMinorAmount(minor, cur));
  const issuedDate = escapeHtml(new Date(inv.issuedAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }));
  const isIntra = inv.supplyType === "INTRA_STATE";

  const itemRows = inv.lineItems
    .map(
      (line) => `
      <tr>
        <td class="num">${line.slNo}</td>
        <td><strong>${escapeHtml(line.description)}</strong></td>
        <td class="mono">${escapeHtml(line.sacCode)}</td>
        <td class="num">${line.qty}</td>
        <td class="num">${fmt(line.taxableAmountMinor)}</td>
        <td class="num">${line.gstRatePct}%</td>
        ${
          isIntra
            ? `<td class="num">${fmt(line.cgstAmountMinor)}</td><td class="num">${fmt(line.sgstAmountMinor)}</td>`
            : `<td class="num">${fmt(line.igstAmountMinor)}</td>`
        }
        <td class="num strong">${fmt(line.totalAmountMinor)}</td>
      </tr>`,
    )
    .join("");

  const notesHtml = inv.complianceNotes.map((n) => `<li>${escapeHtml(n)}</li>`).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Tax Invoice ${escapeHtml(inv.invoiceNumber)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      background: #f8fafc;
      font-size: 12px;
      line-height: 1.5;
    }
    .sheet {
      max-width: 794px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 28px 32px;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 16px;
      margin-bottom: 18px;
    }
    .brand { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #0f172a; }
    .tagline { font-size: 11px; color: #64748b; margin-top: 2px; }
    .doc-badge {
      display: inline-block;
      background: #0f172a;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      padding: 5px 12px;
      border-radius: 999px;
      text-transform: uppercase;
    }
    .inv-no { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 14px; font-weight: 700; margin-top: 8px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; }
    .box {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 14px;
      background: #f8fafc;
    }
    .box-title {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #64748b;
      margin-bottom: 6px;
    }
    .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 18px; }
    .meta-cell { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; }
    .meta-label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .meta-val { font-size: 11px; font-weight: 700; margin-top: 2px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 9px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
    .num { text-align: right; white-space: nowrap; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; }
    .strong { font-weight: 700; }
    .totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 16px; }
    .totals { width: 320px; border-collapse: collapse; }
    .totals td { border: 1px solid #e2e8f0; padding: 6px 10px; }
    .totals .grand td { background: #0f172a; color: #ffffff; font-weight: 800; font-size: 13px; border-color: #0f172a; }
    .words {
      border: 1px dashed #94a3b8;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f8fafc;
      margin-bottom: 16px;
    }
    .footer { display: flex; justify-content: space-between; align-items: flex-end; border-top: 1px solid #e2e8f0; padding-top: 14px; }
    .notes { font-size: 10px; color: #475569; margin: 0; padding-left: 16px; max-width: 460px; }
    .sign { text-align: right; font-size: 11px; }
    .sign-line { margin-top: 28px; border-top: 1px solid #334155; padding-top: 4px; font-weight: 700; }
    .status-pill {
      display: inline-block;
      margin-top: 6px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      background: ${inv.status === "PAID" ? "#dcfce7" : "#fef3c7"};
      color: ${inv.status === "PAID" ? "#166534" : "#92400e"};
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <div class="brand">${escapeHtml(inv.seller.brandName)}</div>
        <div class="tagline">${escapeHtml(inv.seller.tagline)}</div>
        <div style="margin-top:6px; font-size:11px; color:#334155;">
          ${escapeHtml(inv.seller.legalName)}<br />
          ${escapeHtml(inv.seller.address)}<br />
          Email: ${escapeHtml(inv.seller.email)}
          ${inv.seller.gstin ? `<br /><strong>GSTIN:</strong> <span class="mono">${escapeHtml(inv.seller.gstin)}</span>` : ""}
        </div>
      </div>
      <div style="text-align:right;">
        <span class="doc-badge">${inv.supplyType === "EXPORT_LUT" ? "Export Tax Invoice" : "Tax Invoice"}</span>
        <div class="inv-no">${escapeHtml(inv.invoiceNumber)}</div>
        <div style="font-size:11px; color:#64748b;">Date: ${issuedDate} · FY ${escapeHtml(inv.financialYear)}</div>
        <span class="status-pill">${escapeHtml(inv.status)}</span>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <div class="box-title">Bill To (Recipient)</div>
        <div class="strong" style="font-size:13px;">${escapeHtml(inv.buyer.name)}</div>
        <div style="font-size:11px; color:#334155; margin-top:4px;">
          ${escapeHtml([inv.buyer.address, inv.buyer.city].filter(Boolean).join(", ") || inv.buyer.stateName)}<br />
          Phone: ${escapeHtml(inv.buyer.phone)}
          ${inv.buyer.email ? `<br />Email: ${escapeHtml(inv.buyer.email)}` : ""}
          ${inv.buyer.gstin ? `<br /><strong>GSTIN:</strong> <span class="mono">${escapeHtml(inv.buyer.gstin)}</span>` : ""}
        </div>
      </div>
      <div class="box">
        <div class="box-title">Payment &amp; Compliance</div>
        <div style="font-size:11px; color:#334155;">
          <strong>Provider:</strong> ${escapeHtml(inv.paymentMeta.provider)}<br />
          <strong>Order Ref:</strong> <span class="mono">${escapeHtml(inv.paymentMeta.gatewayOrderId ?? "—")}</span><br />
          <strong>Payment ID:</strong> <span class="mono">${escapeHtml(inv.paymentMeta.gatewayPaymentId ?? "—")}</span><br />
          <strong>Reverse Charge:</strong> ${escapeHtml(inv.reverseCharge)}
        </div>
      </div>
    </div>

    <div class="meta-grid">
      <div class="meta-cell">
        <div class="meta-label">Place of Supply</div>
        <div class="meta-val">${escapeHtml(inv.placeOfSupply)}</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">Supply Type</div>
        <div class="meta-val">${escapeHtml(inv.supplyType.replace(/_/g, " "))}</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">SAC Code</div>
        <div class="meta-val mono">${escapeHtml(inv.seller.sacCode)}</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">Category</div>
        <div class="meta-val">${inv.supplyType === "EXPORT_LUT" ? "Zero-Rated Export" : inv.b2b ? "B2B (ITC Eligible)" : "B2C"}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="num" style="width:36px;">#</th>
          <th>Description of Service</th>
          <th>SAC</th>
          <th class="num">Qty</th>
          <th class="num">Taxable Value</th>
          <th class="num">GST %</th>
          ${isIntra ? `<th class="num">CGST</th><th class="num">SGST</th>` : `<th class="num">IGST</th>`}
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
      </tbody>
    </table>

    <div class="totals-wrap">
      <table class="totals">
        <tr>
          <td>Taxable Value</td>
          <td class="num">${fmt(inv.breakdown.taxableAmountMinor)}</td>
        </tr>
        ${
          isIntra
            ? `<tr><td>CGST @ ${inv.breakdown.cgstRatePct}%</td><td class="num">${fmt(inv.breakdown.cgstMinor)}</td></tr>
               <tr><td>SGST @ ${inv.breakdown.sgstRatePct}%</td><td class="num">${fmt(inv.breakdown.sgstMinor)}</td></tr>`
            : `<tr><td>IGST @ ${inv.breakdown.igstRatePct}%</td><td class="num">${fmt(inv.breakdown.igstMinor)}</td></tr>`
        }
        <tr>
          <td>Total Tax</td>
          <td class="num">${fmt(inv.breakdown.totalTaxMinor)}</td>
        </tr>
        <tr class="grand">
          <td>Grand Total (${escapeHtml(cur)})</td>
          <td class="num">${fmt(inv.breakdown.grandTotalMinor)}</td>
        </tr>
      </table>
    </div>

    <div class="words">
      <span style="font-size:10px; font-weight:700; text-transform:uppercase; color:#64748b;">Amount Chargeable (in words):</span><br />
      <strong>${escapeHtml(inv.amountInWords)}</strong>
    </div>

    <div class="footer">
      <div>
        <div style="font-size:10px; font-weight:700; text-transform:uppercase; color:#64748b; margin-bottom:4px;">Compliance Notes</div>
        <ul class="notes">${notesHtml}</ul>
      </div>
      <div class="sign">
        For <strong>${escapeHtml(inv.seller.legalName)}</strong>
        <div class="sign-line">Authorized Signatory (Computer Generated)</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
