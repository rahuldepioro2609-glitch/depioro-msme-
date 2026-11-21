/** Same maths as the server (server/src/lib/gst.ts) for live totals while typing a bill. */
export function calcInvoice(items: { qty: number; unitPrice: number; gstRate: number }[], opts: { isGst: boolean; interState: boolean; pricesIncludeTax: boolean }) {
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
  return { lines, subtotal, tax, cgst, sgst, igst, roundOff: total - exact, total };
}
