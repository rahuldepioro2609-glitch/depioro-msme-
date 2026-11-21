import { amountInWords, dateIN, prettyPhone, rupees } from "../lib/format";
import { useStateName } from "../lib/hooks";
import type { Business, Invoice, InvoiceItem } from "../lib/types";

type DocBusiness = Pick<Business, "name" | "phone" | "address" | "city" | "stateCode" | "pincode" | "gstin" | "upiId" | "invoiceTerms" | "brandColor">;

/** Printable tax invoice. Used by the owner view and the public share page. */
export function InvoiceDoc({ invoice, items, business }: { invoice: Invoice; items: InvoiceItem[]; business: DocBusiness }) {
  const stateName = useStateName();
  const due = invoice.total - invoice.paidAmount;

  // rate-wise tax summary
  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const it of items) {
    const row = byRate.get(it.gstRate) ?? { taxable: 0, tax: 0 };
    row.taxable += it.taxableValue;
    row.tax += it.taxAmount;
    byRate.set(it.gstRate, row);
  }

  return (
    <div className="print-area mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 text-sm shadow-sm sm:p-8">
      <div className="flex flex-col justify-between gap-4 border-b-2 pb-5 sm:flex-row" style={{ borderColor: business.brandColor }}>
        <div>
          <h2 className="text-xl font-extrabold" style={{ color: business.brandColor }}>
            {business.name}
          </h2>
          <p className="mt-1 max-w-xs text-slate-600">{[business.address, business.city, business.pincode].filter(Boolean).join(", ")}</p>
          <p className="text-slate-600">{stateName(business.stateCode)}</p>
          <p className="text-slate-600">📞 {prettyPhone(business.phone)}</p>
          {business.gstin && <p className="mt-1 font-semibold">GSTIN: {business.gstin}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-lg font-bold uppercase tracking-wide text-slate-800">{invoice.isGst ? "Tax Invoice" : "Bill of Supply"}</p>
          <p className="mt-1">
            <span className="text-slate-500">Invoice no:</span> <b>{invoice.number}</b>
          </p>
          <p>
            <span className="text-slate-500">Date:</span> {dateIN(invoice.date)}
          </p>
          {invoice.dueDate && (
            <p>
              <span className="text-slate-500">Due:</span> {dateIN(invoice.dueDate)}
            </p>
          )}
          {invoice.status === "CANCELLED" && <p className="mt-2 inline-block rounded border-2 border-red-500 px-2 py-0.5 font-bold text-red-600">CANCELLED</p>}
        </div>
      </div>

      <div className="grid gap-4 py-4 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</p>
          <p className="mt-1 font-semibold">{invoice.customerName}</p>
          {invoice.customerAddress && <p className="text-slate-600">{invoice.customerAddress}</p>}
          {invoice.customerPhone && <p className="text-slate-600">{prettyPhone(invoice.customerPhone)}</p>}
          {invoice.customerGstin && <p className="font-medium">GSTIN: {invoice.customerGstin}</p>}
        </div>
        {invoice.isGst && (
          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Place of supply</p>
            <p className="mt-1">
              {stateName(invoice.placeOfSupply)} ({invoice.placeOfSupply})
            </p>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px]">
          <thead>
            <tr className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500">
              <th className="px-2 py-2">#</th>
              <th className="px-2 py-2">Item</th>
              {invoice.isGst && <th className="px-2 py-2">HSN</th>}
              <th className="px-2 py-2 text-right">Qty</th>
              <th className="px-2 py-2 text-right">Rate</th>
              {invoice.isGst && <th className="px-2 py-2 text-right">GST</th>}
              <th className="px-2 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={it.id} className="border-b border-slate-100">
                <td className="px-2 py-2 text-slate-500">{i + 1}</td>
                <td className="px-2 py-2 font-medium">{it.name}</td>
                {invoice.isGst && <td className="px-2 py-2 text-slate-500">{it.hsnCode ?? "-"}</td>}
                <td className="px-2 py-2 text-right">
                  {it.qty} {it.unit}
                </td>
                <td className="px-2 py-2 text-right">{rupees(it.unitPrice, { decimals: true })}</td>
                {invoice.isGst && <td className="px-2 py-2 text-right">{it.gstRate}%</td>}
                <td className="px-2 py-2 text-right font-medium">{rupees(it.total, { decimals: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-col-reverse gap-6 sm:flex-row sm:justify-between">
        <div className="space-y-3 sm:max-w-xs">
          {invoice.isGst && byRate.size > 0 && (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1">GST %</th>
                  <th className="py-1 text-right">Taxable</th>
                  <th className="py-1 text-right">{invoice.isInterState ? "IGST" : "CGST + SGST"}</th>
                </tr>
              </thead>
              <tbody>
                {[...byRate.entries()].map(([rate, r]) => (
                  <tr key={rate} className="border-t border-slate-100">
                    <td className="py-1">{rate}%</td>
                    <td className="py-1 text-right">{rupees(r.taxable, { decimals: true })}</td>
                    <td className="py-1 text-right">{rupees(r.tax, { decimals: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-slate-600">
            <span className="font-semibold">Amount in words:</span> {amountInWords(invoice.total)}
          </p>
          {invoice.notes && <p className="text-xs text-slate-600">Note: {invoice.notes}</p>}
          {business.invoiceTerms && <p className="text-[11px] text-slate-500">{business.invoiceTerms}</p>}
        </div>
        <div className="w-full space-y-1.5 sm:w-64">
          <Row label={invoice.isGst ? "Taxable value" : "Subtotal"} value={rupees(invoice.subtotal, { decimals: true })} />
          {invoice.cgst > 0 && <Row label="CGST" value={rupees(invoice.cgst, { decimals: true })} />}
          {invoice.sgst > 0 && <Row label="SGST" value={rupees(invoice.sgst, { decimals: true })} />}
          {invoice.igst > 0 && <Row label="IGST" value={rupees(invoice.igst, { decimals: true })} />}
          {invoice.roundOff !== 0 && <Row label="Round off" value={`${invoice.roundOff > 0 ? "+" : "−"}${rupees(Math.abs(invoice.roundOff), { decimals: true })}`} />}
          <div className="flex justify-between border-t-2 border-slate-800 pt-2 text-base font-bold">
            <span>Total</span>
            <span>{rupees(invoice.total, { decimals: true })}</span>
          </div>
          {invoice.paidAmount > 0 && <Row label="Paid" value={rupees(invoice.paidAmount, { decimals: true })} />}
          {due > 0 && invoice.status !== "CANCELLED" && (
            <div className="flex justify-between font-semibold text-red-600">
              <span>Balance due</span>
              <span>{rupees(due, { decimals: true })}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 flex items-end justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
        <p>{business.upiId ? `Pay via UPI: ${business.upiId}` : "Thank you for your business!"}</p>
        <div className="text-right">
          <p className="mb-6">For {business.name}</p>
          <p>Authorised signatory</p>
        </div>
      </div>
      <p className="mt-4 text-center text-[10px] text-slate-400">Made with Depioro</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="font-medium text-slate-900">{value}</span>
    </div>
  );
}
