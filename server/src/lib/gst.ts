export const STATES: { code: string; name: string }[] = [
  { code: "01", name: "Jammu & Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra & Nagar Haveli and Daman & Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman & Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
  { code: "97", name: "Other Territory" },
];

export const GST_RATES = [0, 3, 5, 12, 18, 28, 40];

export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const stateName = (code: string) => STATES.find((s) => s.code === code)?.name ?? code;

export interface LineInput {
  qty: number;
  unitPrice: number; // paise
  gstRate: number;
}

export interface LineResult {
  taxableValue: number;
  taxAmount: number;
  total: number;
}

export interface InvoiceTotals {
  lines: LineResult[];
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
}

/**
 * GST maths for an invoice. Intra-state supply → CGST + SGST (half each),
 * inter-state → IGST. Grand total is rounded to the nearest rupee.
 */
export function calcInvoice(
  items: LineInput[],
  opts: { isGst: boolean; interState: boolean; pricesIncludeTax: boolean },
): InvoiceTotals {
  const lines = items.map((it) => {
    const rate = opts.isGst ? it.gstRate : 0;
    const gross = Math.round(it.qty * it.unitPrice);
    const taxableValue = opts.pricesIncludeTax ? Math.round((gross * 100) / (100 + rate)) : gross;
    const taxAmount = opts.pricesIncludeTax ? gross - taxableValue : Math.round((taxableValue * rate) / 100);
    return { taxableValue, taxAmount, total: taxableValue + taxAmount };
  });
  const subtotal = lines.reduce((s, l) => s + l.taxableValue, 0);
  const tax = lines.reduce((s, l) => s + l.taxAmount, 0);
  const igst = opts.interState ? tax : 0;
  const cgst = opts.interState ? 0 : Math.floor(tax / 2);
  const sgst = opts.interState ? 0 : tax - cgst;
  const exact = subtotal + tax;
  const total = Math.round(exact / 100) * 100;
  return { lines, subtotal, cgst, sgst, igst, roundOff: total - exact, total };
}
