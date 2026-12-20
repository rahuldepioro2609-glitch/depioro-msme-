import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RotateCcw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Spinner, errorText, useToast } from "./ui";
import { api, post, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";

interface RefundEligibility {
  eligible: boolean;
  alreadyRefunded: boolean;
  code: string;
  reason: string;
  refundAmountMinor: number;
  isPartial: boolean;
  creditClawback: number;
  daysSincePayment: number;
}

interface RefundablePayment {
  id: string;
  invoiceNumber: string | null;
  provider: string;
  amount: number;
  currency: string;
  paidAt: string | null;
  createdAt: string;
  notes: string | null;
  eligibility: RefundEligibility;
}

interface BillingPostureResponse {
  ok: boolean;
  posture: {
    score: number;
    maxScore: number;
    controls: Record<string, boolean>;
    summary: {
      razorpayEventsCount: number;
      stripeEventsCount: number;
      topupPacksCount: number;
      refundReasonsCount: number;
      defaultTrialDays: number;
      refundWindowDays: number;
    };
  };
  refundReasons: string[];
  summary: {
    totalPayments: number;
    refundableCount: number;
    refundedCount: number;
    refundedTotalMinor: number;
  };
  refundablePayments: RefundablePayment[];
}

export function BillingReconciliationRefundCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManage = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();

  const [reason, setReason] = useState("CUSTOMER_REQUEST");
  const [clawbackCredits, setClawbackCredits] = useState(true);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const postureQ = useQuery({
    queryKey: ["billing-posture", business.id],
    queryFn: () => api<BillingPostureResponse>("/billing/posture"),
  });

  async function handleRefund(paymentId: string) {
    setRefundingId(paymentId);
    try {
      const res = await post<{ ok: boolean; alreadyRefunded?: boolean; refundReference?: string; creditClawback?: number }>(
        `/billing/payments/${paymentId}/refund`,
        { reason, clawbackCredits },
      );
      if (res.alreadyRefunded) {
        toast("Payment was already refunded (idempotent)");
      } else {
        toast(`Refund ${res.refundReference ?? ""} processed${res.creditClawback ? ` (-${res.creditClawback} credits)` : ""}`);
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["billing-posture", business.id] }),
        qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
        qc.invalidateQueries({ queryKey: ["billing-portal", business.id] }),
        qc.invalidateQueries({ queryKey: ["billing-integrity", business.id] }),
        refresh(),
      ]);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setRefundingId(null);
    }
  }

  async function handleExportRefunds() {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/billing/refunds/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-billing-refunds.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Refund reconciliation CSV downloaded");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  const data = postureQ.data;
  const posture = data?.posture;

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-emerald-600" />
            <h2 className="font-bold text-slate-900">Billing Posture & Atomic Refund Workflow</h2>
            {posture && (
              <Badge color={posture.score === 100 ? "green" : "amber"}>
                Stage 14 Posture: {posture.score}/{posture.maxScore}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Idempotent atomic refunds with safe non-negative AI credit clawback, audit logs, and 10-control billing posture verification.
          </p>
        </div>
        <Button size="sm" variant="secondary" loading={exporting} onClick={handleExportRefunds}>
          <Download className="size-3.5" /> Export Refunds CSV
        </Button>
      </div>

      {postureQ.isLoading || !data ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-400">Refund Window</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{data.posture.summary.refundWindowDays} days</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-400">Refundable Paid</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{data.summary.refundableCount}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-400">Refunded Count</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{data.summary.refundedCount}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase text-slate-400">Refunded Total</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{rupees(data.summary.refundedTotalMinor)}</p>
            </div>
          </div>

          {canManage && data.refundablePayments.length > 0 && (
            <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800">Refundable Paid Payments</p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {(data.refundReasons ?? []).map((r) => (
                      <option key={r} value={r}>
                        {r.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-slate-600">
                    <input
                      type="checkbox"
                      checked={clawbackCredits}
                      onChange={(e) => setClawbackCredits(e.target.checked)}
                    />
                    Claw back plan credits
                  </label>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {data.refundablePayments.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-800">{p.invoiceNumber ?? p.id.slice(-8)}</span>
                      <span className="ml-2 text-slate-500">
                        {p.currency === "INR" ? rupees(p.amount) : `${p.currency} ${(p.amount / 100).toFixed(2)}`} ·{" "}
                        {dateIN(p.paidAt ?? p.createdAt)}
                      </span>
                      {!p.eligibility.eligible && (
                        <p className="text-[11px] text-amber-700">{p.eligibility.reason}</p>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!p.eligibility.eligible || refundingId !== null}
                      loading={refundingId === p.id}
                      onClick={() => handleRefund(p.id)}
                    >
                      <RotateCcw className="size-3.5" /> Refund
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
