import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";
import { Badge, Button, Card, Spinner, cx, errorText, useToast } from "./ui";

interface PaymentReconciliationRow {
  paymentId: string;
  invoiceNumber: string;
  razorpayOrderId: string | null;
  amountPaise: number;
  paidAt: string;
  planCode: string;
  expectedCredits: number;
  grantedCredits: number;
  ledgerEntryIds: string[];
  status: "MATCHED" | "UNCREDITED" | "DUPLICATE_GRANT" | "AMOUNT_MISMATCH";
}

interface BillingIntegrityReport {
  integrityScore: number;
  status: "ATOMIC_SYNCED" | "DRIFT_DETECTED";
  businessCredits: number;
  latestLedgerBalance: number | null;
  balanceDrift: number;
  paidPaymentsCount: number;
  matchedCount: number;
  uncreditedCount: number;
  duplicateGrantCount: number;
  totalExpectedCredits: number;
  totalGrantedCredits: number;
  rows: PaymentReconciliationRow[];
}

export function BillingLedgerIntegrityCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManageBilling = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();
  const [reconciling, setReconciling] = useState(false);

  const integrityQ = useQuery({
    queryKey: ["billing-integrity", business.id],
    queryFn: () => api<BillingIntegrityReport>("/billing/reconcile"),
  });

  async function handleReconcile() {
    setReconciling(true);
    try {
      const res = await post<{ ok: boolean; repairedPayments: number; totalCreditsRepaired: number }>("/billing/reconcile", {});
      if (res.repairedPayments > 0) {
        toast(`Reconciled ${res.repairedPayments} payment(s) and credited +${res.totalCreditsRepaired} AI credits`, "success");
      } else {
        toast("Payment-to-credit ledger is already 100% synced", "success");
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["billing-integrity", business.id] }),
        qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
        refresh(),
      ]);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setReconciling(false);
    }
  }

  function handleExportCsv() {
    window.open("/api/billing/reconcile/export", "_blank", "noopener,noreferrer");
  }

  const report = integrityQ.data;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-brand-600" />
            <h2 className="font-bold text-slate-900">Payment-to-Credit Atomic Integrity</h2>
            {report && (
              <Badge color={report.status === "ATOMIC_SYNCED" ? "green" : "amber"}>
                {report.status === "ATOMIC_SYNCED" ? "Atomic & Synced" : "Drift Detected"}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Every Razorpay payment, subscription activation, and AI credit grant settles inside one atomic database transaction with idempotent replay protection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="size-3.5" /> Export Audit CSV
          </Button>
          {canManageBilling && (
            <Button size="sm" variant="primary" loading={reconciling} onClick={handleReconcile}>
              <RefreshCw className="size-3.5" /> Reconcile Ledger
            </Button>
          )}
        </div>
      </div>

      {integrityQ.isLoading || !report ? (
        <div className="mt-4">
          <Spinner />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Integrity Score</p>
              <p className={cx("mt-1 text-xl font-extrabold", report.integrityScore === 100 ? "text-emerald-600" : "text-amber-600")}>
                {report.integrityScore}/100
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Paid Reconciled</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">
                {report.matchedCount}/{report.paidPaymentsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Uncredited Paid</p>
              <p className={cx("mt-1 text-xl font-extrabold", report.uncreditedCount === 0 ? "text-slate-900" : "text-red-600")}>
                {report.uncreditedCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Balance Drift</p>
              <p className={cx("mt-1 text-xl font-extrabold", report.balanceDrift === 0 ? "text-emerald-600" : "text-amber-600")}>
                {report.balanceDrift === 0 ? "0 credits" : `${report.balanceDrift > 0 ? "+" : ""}${report.balanceDrift}`}
              </p>
            </div>
          </div>

          {report.rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase text-slate-400">
                    <th className="py-2 pr-3">Invoice</th>
                    <th className="py-2 pr-3">Plan</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Credits (Granted / Expected)</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Settled At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.rows.slice(0, 8).map((row) => (
                    <tr key={row.paymentId}>
                      <td className="py-2 pr-3 font-mono text-slate-700">{row.invoiceNumber}</td>
                      <td className="py-2 pr-3 font-semibold text-slate-800">{row.planCode}</td>
                      <td className="py-2 pr-3 text-slate-700">{rupees(row.amountPaise)}</td>
                      <td className="py-2 pr-3 font-semibold text-slate-800">
                        {row.grantedCredits} / {row.expectedCredits}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge color={row.status === "MATCHED" ? "green" : row.status === "UNCREDITED" ? "red" : "amber"}>
                          {row.status === "MATCHED" ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="size-3" /> Matched
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <AlertTriangle className="size-3" /> {row.status.replace("_", " ")}
                            </span>
                          )}
                        </Badge>
                      </td>
                      <td className="py-2 text-slate-500">{dateIN(row.paidAt, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
