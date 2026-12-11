import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, ErrorState, Input, PageHeader, Spinner, StatCard } from "../components/ui";
import { api } from "../lib/api";
import { dateIN, rupees } from "../lib/format";

interface GstReport {
  month: string;
  isGstRegistered: boolean;
  invoiceCount: number;
  totals: { taxable: number; cgst: number; sgst: number; igst: number; total: number };
  byRate: { rate: number; taxable: number; cgst: number; sgst: number; igst: number }[];
  b2b: { count: number; taxable: number; tax: number };
  b2c: { count: number; taxable: number; tax: number };
  invoices: { id: string; number: string; date: string; customerName: string; customerGstin: string | null; placeOfSupply: string; taxable: number; tax: number; total: number }[];
}

export function ReportsPage() {
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["gst", month], queryFn: () => api<GstReport>(`/reports/gst?month=${month}`) });

  function exportCsv() {
    if (!data) return;
    const rows = [
      ["Invoice No", "Date", "Customer", "Customer GSTIN", "Place of Supply", "Taxable Value", "Tax", "Invoice Value"],
      ...data.invoices.map((i) => [i.number, dateIN(i.date), i.customerName, i.customerGstin ?? "", i.placeOfSupply, (i.taxable / 100).toFixed(2), (i.tax / 100).toFixed(2), (i.total / 100).toFixed(2)]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `gst-sales-${month}.csv`;
    a.click();
  }

  return (
    <>
      <PageHeader
        title="GST reports"
        subtitle="Monthly sales summary for GSTR-1 / GSTR-3B filing"
        actions={
          <>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-auto" />
            <Button variant="secondary" onClick={exportCsv} disabled={!data?.invoiceCount}>
              <Download className="size-4" /> Export CSV
            </Button>
          </>
        }
      />
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <Spinner />
      ) : (
        <>
          {!data.isGstRegistered && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Your business has no GSTIN yet, so bills are non-GST. <Link to="/settings" className="font-semibold underline">Add GSTIN in settings</Link>.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total sales" value={rupees(data.totals.total)} hint={`${data.invoiceCount} bills`} />
            <StatCard label="Taxable value" value={rupees(data.totals.taxable)} />
            <StatCard label="CGST + SGST" value={rupees(data.totals.cgst + data.totals.sgst)} hint={`${rupees(data.totals.cgst)} + ${rupees(data.totals.sgst)}`} />
            <StatCard label="IGST" value={rupees(data.totals.igst)} hint="Inter-state sales" />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <h2 className="mb-3 font-semibold">Rate-wise summary</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr className="border-b border-slate-100">
                      <th className="py-2 font-medium">GST rate</th>
                      <th className="py-2 text-right font-medium">Taxable</th>
                      <th className="py-2 text-right font-medium">CGST</th>
                      <th className="py-2 text-right font-medium">SGST</th>
                      <th className="py-2 text-right font-medium">IGST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.byRate.map((r) => (
                      <tr key={r.rate}>
                        <td className="py-2 font-medium">{r.rate}%</td>
                        <td className="py-2 text-right">{rupees(r.taxable, { decimals: true })}</td>
                        <td className="py-2 text-right">{rupees(r.cgst, { decimals: true })}</td>
                        <td className="py-2 text-right">{rupees(r.sgst, { decimals: true })}</td>
                        <td className="py-2 text-right">{rupees(r.igst, { decimals: true })}</td>
                      </tr>
                    ))}
                    {data.byRate.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          No sales this month
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">B2B vs B2C</h2>
              {[
                ["B2B (customer has GSTIN)", data.b2b],
                ["B2C (consumers)", data.b2c],
              ].map(([label, v]) => {
                const x = v as GstReport["b2b"];
                return (
                  <div key={label as string} className="mb-3 rounded-xl bg-slate-50 p-3">
                    <p className="text-sm font-medium">{label as string}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {x.count} bills · taxable {rupees(x.taxable)} · tax {rupees(x.tax)}
                    </p>
                  </div>
                );
              })}
            </Card>
          </div>

          <Card className="mt-4">
            <h2 className="border-b border-slate-100 px-5 py-4 font-semibold">Bills in {new Date(`${data.month}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr className="border-b border-slate-100">
                    <th className="px-5 py-2.5 font-medium">Bill</th>
                    <th className="px-5 py-2.5 font-medium">Customer</th>
                    <th className="hidden px-5 py-2.5 font-medium md:table-cell">Place of supply</th>
                    <th className="px-5 py-2.5 text-right font-medium">Taxable</th>
                    <th className="px-5 py-2.5 text-right font-medium">Tax</th>
                    <th className="px-5 py-2.5 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="px-5 py-2.5">
                        <Link to={`/bills/${i.id}`} className="font-medium text-brand-700 hover:underline">
                          {i.number}
                        </Link>
                        <p className="text-xs text-slate-500">{dateIN(i.date)}</p>
                      </td>
                      <td className="px-5 py-2.5">
                        {i.customerName}
                        {i.customerGstin && <p className="text-xs text-slate-500">{i.customerGstin}</p>}
                      </td>
                      <td className="hidden px-5 py-2.5 text-slate-600 md:table-cell">{i.placeOfSupply}</td>
                      <td className="px-5 py-2.5 text-right">{rupees(i.taxable, { decimals: true })}</td>
                      <td className="px-5 py-2.5 text-right">{rupees(i.tax, { decimals: true })}</td>
                      <td className="px-5 py-2.5 text-right font-semibold">{rupees(i.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
