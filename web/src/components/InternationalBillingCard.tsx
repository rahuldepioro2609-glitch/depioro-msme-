import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, CreditCard, Download, Globe2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN } from "../lib/format";
import type { BillingCycle, PlanCode } from "../lib/types";
import { Badge, Button, Card, Modal, Spinner, cx, errorText, useToast } from "./ui";

type IntlCurrency = "USD" | "EUR";

interface MultiCurrencyQuote {
  planId: string;
  planCode: PlanCode;
  name: string;
  tagline: string;
  currency: "INR" | "USD" | "EUR";
  symbol: string;
  gateway: "RAZORPAY" | "STRIPE";
  billingCycle: BillingCycle;
  amountMinor: number;
  formattedAmount: string;
  monthlyCredits: number;
  maxBusinesses: number;
}

interface IntlPayment {
  id: string;
  invoiceNumber: string | null;
  provider: string;
  currency: string;
  amount: number;
  status: string;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
}

interface InternationalCatalogResponse {
  stripe: {
    configured: boolean;
    sandboxMode: boolean;
    webhookConfigured: boolean;
    webhookEndpointPath: string;
    supportedEvents: string[];
  };
  catalog: {
    currency: IntlCurrency;
    meta: { code: IntlCurrency; symbol: string; label: string; gateway: string };
    monthly: MultiCurrencyQuote[];
    annual: MultiCurrencyQuote[];
  };
  payments: IntlPayment[];
}

interface StripeCheckoutResponse {
  ok: boolean;
  sandbox: boolean;
  sessionId: string;
  checkoutUrl: string;
  paymentId: string;
  quote: MultiCurrencyQuote;
}

function formatIntlAmount(amountMinor: number, currency: string) {
  const sym = currency === "EUR" ? "€" : currency === "USD" ? "$" : "₹";
  return `${sym}${(amountMinor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function InternationalBillingCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManageBilling = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();

  const [currency, setCurrency] = useState<IntlCurrency>("USD");
  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");
  const [startingPlan, setStartingPlan] = useState<PlanCode | null>(null);
  const [sandboxSession, setSandboxSession] = useState<StripeCheckoutResponse | null>(null);
  const [completing, setCompleting] = useState(false);

  const intlQ = useQuery({
    queryKey: ["billing-international", business.id, currency],
    queryFn: () => api<InternationalCatalogResponse>(`/billing/international/catalog?currency=${currency}`),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["billing-international", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-integrity", business.id] }),
      qc.invalidateQueries({ queryKey: ["workspace-entitlements", business.id] }),
      refresh(),
    ]);
  }

  async function handleStartCheckout(quote: MultiCurrencyQuote) {
    setStartingPlan(quote.planCode);
    try {
      const res = await post<StripeCheckoutResponse>("/billing/stripe/checkout", {
        planCode: quote.planCode,
        billingCycle: cycle,
        currency,
      });
      if (res.sandbox) {
        setSandboxSession(res);
      } else {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setStartingPlan(null);
    }
  }

  async function handleCompleteSandbox() {
    if (!sandboxSession) return;
    setCompleting(true);
    try {
      const res = await post<{
        ok: boolean;
        outcome: { creditsGranted: number; currency: string; invoiceNumber: string | null };
      }>("/billing/stripe/sandbox-complete", {
        sessionId: sandboxSession.sessionId,
        planCode: sandboxSession.quote.planCode,
        billingCycle: sandboxSession.quote.billingCycle,
        currency: sandboxSession.quote.currency,
      });
      toast(
        `Stripe ${res.outcome.currency} payment settled (+${res.outcome.creditsGranted} AI credits, Invoice ${res.outcome.invoiceNumber ?? "issued"})`,
      );
      setSandboxSession(null);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setCompleting(false);
    }
  }

  function handleCopyWebhook() {
    const url = `${window.location.origin}${intlQ.data?.stripe.webhookEndpointPath ?? "/api/billing/stripe/webhook"}`;
    void navigator.clipboard.writeText(url);
    toast("Stripe webhook URL copied");
  }

  function handleExportCsv() {
    window.open("/api/billing/international/export", "_blank", "noopener,noreferrer");
  }

  const data = intlQ.data;
  const quotes = (cycle === "ANNUAL" ? data?.catalog.annual : data?.catalog.monthly)?.filter((q) => q.planCode !== "FREE") ?? [];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Globe2 className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-slate-900">International Billing (Stripe USD / EUR)</h2>
              {data && (
                <Badge color={data.stripe.configured ? "green" : "amber"}>
                  {data.stripe.configured ? "Stripe Live Ready" : "Stripe Sandbox Mode"}
                </Badge>
              )}
              {data?.stripe.webhookConfigured && <Badge color="green">Webhook Signed (300s)</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Bill international agencies and global branches in USD or EUR via Stripe Checkout with atomic AI credit settlement.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
            {(["USD", "EUR"] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                className={cx(
                  "rounded-full px-3 py-1 text-xs font-semibold transition",
                  currency === cur ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {cur === "USD" ? "USD ($)" : "EUR (€)"}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
            {(["MONTHLY", "ANNUAL"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCycle(c)}
                className={cx(
                  "rounded-full px-2.5 py-1 text-xs font-semibold transition",
                  cycle === c ? "bg-brand-600 text-white" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {c === "MONTHLY" ? "Monthly" : "Annual"}
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={handleCopyWebhook}>
            <Copy className="size-3.5" /> Webhook URL
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="size-3.5" /> CSV
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void intlQ.refetch()}>
            <RefreshCw className={cx("size-3.5", intlQ.isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {intlQ.isLoading || !data ? (
        <div className="py-6">
          <Spinner />
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* 3-tier International Plan Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {quotes.map((q) => (
              <div
                key={q.planCode}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/40 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{q.name}</h3>
                    <Badge color="brand">{q.currency}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{q.tagline}</p>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold text-slate-900">{q.formattedAmount}</span>
                    <span className="text-xs text-slate-500">/{cycle === "ANNUAL" ? "year" : "month"}</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    {q.monthlyCredits.toLocaleString("en-US")} AI credits/mo · Up to {q.maxBusinesses}{" "}
                    {q.maxBusinesses === 1 ? "workspace" : "workspaces"}
                  </p>
                </div>

                <Button
                  size="sm"
                  variant={q.planCode === "PROFESSIONAL" ? "primary" : "secondary"}
                  className="mt-4 w-full"
                  disabled={!canManageBilling || startingPlan !== null}
                  loading={startingPlan === q.planCode}
                  onClick={() => void handleStartCheckout(q)}
                >
                  <CreditCard className="size-3.5" />
                  {canManageBilling ? `Pay via Stripe (${q.currency})` : "Owner / Admin only"}
                </Button>
              </div>
            ))}
          </div>

          {/* International Payments History */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Recent International Payments (USD / EUR)
              </h3>
              <span className="font-mono text-[11px] text-slate-400">{data.stripe.webhookEndpointPath}</span>
            </div>

            {data.payments.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-500">
                <CheckCircle2 className="size-4 text-slate-400" />
                <span>No USD or EUR Stripe payments recorded for this workspace yet.</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                      <th className="py-2 pr-3">Invoice</th>
                      <th className="py-2 pr-3">Gateway</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 font-mono text-slate-700">{p.invoiceNumber ?? p.id.slice(-8)}</td>
                        <td className="py-2 pr-3 text-slate-600">{p.provider}</td>
                        <td className="py-2 pr-3 font-bold text-slate-900">
                          {formatIntlAmount(p.amount, p.currency)}{" "}
                          <span className="font-normal text-slate-400">{p.currency}</span>
                        </td>
                        <td className="py-2 pr-3">
                          <Badge color={p.status === "PAID" ? "green" : p.status === "FAILED" ? "red" : "amber"}>
                            {p.status}
                          </Badge>
                        </td>
                        <td className="py-2 text-slate-500">{dateIN(p.paidAt ?? p.createdAt, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stripe Sandbox Checkout Modal */}
      <Modal
        open={Boolean(sandboxSession)}
        onClose={() => setSandboxSession(null)}
        title="Stripe International Sandbox Checkout"
      >
        {sandboxSession && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-indigo-50 p-4 text-indigo-950">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Stripe Sandbox Mode ({sandboxSession.quote.currency})
              </p>
              <p className="mt-1 text-lg font-bold">
                {sandboxSession.quote.name} ({sandboxSession.quote.billingCycle})
              </p>
              <p className="mt-1 text-2xl font-extrabold">{sandboxSession.quote.formattedAmount}</p>
              <p className="mt-1 font-mono text-xs text-indigo-700">Session: {sandboxSession.sessionId}</p>
            </div>
            <p className="text-xs text-slate-500">
              <code>STRIPE_SECRET_KEY</code> is not set in <code>.env</code>, so DEPIORO AI runs the full atomic{" "}
              <code>checkout.session.completed</code> settlement pipeline in sandbox mode.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setSandboxSession(null)} disabled={completing}>
                Cancel
              </Button>
              <Button variant="success" loading={completing} onClick={() => void handleCompleteSandbox()}>
                Simulate Stripe Payment ({sandboxSession.quote.formattedAmount})
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
