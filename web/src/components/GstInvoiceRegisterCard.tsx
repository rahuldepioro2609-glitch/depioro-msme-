import { useQuery } from "@tanstack/react-query";
import { Download, FileCheck2, FileText, Printer, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, Spinner, useToast } from "./ui";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";

interface GstRegisterRow {
  invoiceNumber: string;
  issuedAt: string;
  financialYear: string;
  buyerName: string;
  buyerGstin: string;
  placeOfSupply: string;
  supplyType: "INTRA_STATE" | "INTER_STATE" | "EXPORT_LUT";
  currency: "INR" | "USD" | "EUR";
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

interface GstRegisterSummary {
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
  rows: GstRegisterRow[];
}

function formatMoney(minor: number, currency: "INR" | "USD" | "EUR") {
  if (currency === "USD") return `$${(minor / 100).toFixed(2)}`;
  if (currency === "EUR") return `€${(minor / 100).toFixed(2)}`;
  return rupees(minor);
}

export function GstInvoiceRegisterCard({ onOpenInvoice }: { onOpenInvoice?: (paymentId: string) => void }) {
  const business = useBusiness();
  const toast = useToast();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const registerQ = useQuery({
    queryKey: ["billing-gst-register", business.id],
    queryFn: () => api<GstRegisterSummary>("/billing/invoices/register"),
  });

  async function handleExportCsv() {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/billing/invoices/register/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-gstr1-invoice-register.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("GSTR-1 invoice register exported");
    } catch {
      toast("Could not export GST register", "error");
    } finally {
      setExporting(false);
    }
  }

  async function handleOpenPdfHtml(paymentId: string, invoiceNumber: string) {
    setDownloadingId(paymentId);
    try {
      const token = tokenStore.get();
      const res = await apiFetch(`/api/billing/payments/${paymentId}/invoice/pdf-html`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load invoice PDF view");
      const html = await res.text();
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank", "noopener,noreferrer");
      if (!win) {
        const a = document.createElement("a");
        a.href = url;
        a.download = `${invoiceNumber}.html`;
        a.click();
        toast(`Saved printable invoice ${invoiceNumber}.html`);
      } else {
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch {
      toast("Could not generate GST Tax Invoice PDF view", "error");
    } finally {
      setDownloadingId(null);
    }
  }

  const data = registerQ.data;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileCheck2 className="size-5 text-brand-600" />
            <h2 className="text-base font-bold text-slate-900">GST Tax Invoices &amp; GSTR-1 Register</h2>
            <Badge color="brand">SAC 998314</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Print/PDF-ready A4 Tax Invoices with CGST/SGST/IGST splits, zero-rated export LUT notes, Amount in Words, and GSTR-1 CSV export.
          </p>
        </div>
        <Button variant="secondary" size="sm" loading={exporting} onClick={handleExportCsv}>
          <Download className="size-3.5" /> Export GSTR-1 CSV
        </Button>
      </div>

      {registerQ.isLoading || !data ? (
        <div className="mt-4">
          <Spinner />
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Taxable Value (INR)</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{rupees(data.inrTaxableMinor)}</p>
              <p className="text-[11px] text-slate-500">{data.totalInvoices} total invoice(s)</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total GST Collected</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{rupees(data.inrTotalTaxMinor)}</p>
              <p className="text-[11px] text-slate-500">
                CGST {rupees(data.inrCgstMinor)} · SGST {rupees(data.inrSgstMinor)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-500">IGST / Inter-State</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{rupees(data.inrIgstMinor)}</p>
              <p className="text-[11px] text-slate-500">
                B2B: {data.b2bCount} · B2C: {data.b2cCount}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase text-emerald-700">
                <ShieldCheck className="size-3.5" /> Zero-Rated Exports
              </div>
              <p className="mt-1 text-lg font-extrabold text-emerald-900">{data.exportCount} LUT</p>
              <p className="text-[11px] text-emerald-700">
                USD ${(data.intlUsdTotalMinor / 100).toFixed(2)} · EUR €{(data.intlEurTotalMinor / 100).toFixed(2)}
              </p>
            </div>
          </div>

          {!data.rows.length ? (
            <div className="mt-4">
              <EmptyState
                icon={<FileText className="size-6" />}
                title="No GST invoices yet"
                text="Paid subscriptions and AI credit top-ups automatically generate GST-compliant tax invoices here."
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                    <th className="py-2 pr-3">Invoice #</th>
                    <th className="py-2 pr-3">Date / FY</th>
                    <th className="py-2 pr-3">Supply</th>
                    <th className="py-2 pr-3">Place of Supply</th>
                    <th className="py-2 pr-3 text-right">Taxable</th>
                    <th className="py-2 pr-3 text-right">Tax</th>
                    <th className="py-2 pr-3 text-right">Total</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.slice(0, 15).map((row) => (
                    <tr key={row.paymentId}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800">{row.invoiceNumber}</td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        <div>{dateIN(row.issuedAt)}</div>
                        <div className="text-[10px] text-slate-400">FY {row.financialYear}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          color={
                            row.supplyType === "EXPORT_LUT"
                              ? "green"
                              : row.supplyType === "INTER_STATE"
                                ? "amber"
                                : "brand"
                          }
                        >
                          {row.supplyType === "EXPORT_LUT" ? "EXPORT LUT" : row.b2b ? "B2B GST" : "B2C GST"}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">{row.placeOfSupply}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">{formatMoney(row.taxableAmountMinor, row.currency)}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">{formatMoney(row.totalTaxMinor, row.currency)}</td>
                      <td className="py-2.5 pr-3 text-right font-bold text-slate-900">{formatMoney(row.grandTotalMinor, row.currency)}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenInvoice && (
                            <Button size="sm" variant="ghost" onClick={() => onOpenInvoice(row.paymentId)}>
                              <FileText className="size-3.5" /> Details
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={downloadingId === row.paymentId}
                            onClick={() => handleOpenPdfHtml(row.paymentId, row.invoiceNumber)}
                          >
                            <Printer className="size-3.5" /> PDF
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
