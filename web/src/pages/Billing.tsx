import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CreditCard, FileText, Lock, Printer, ShieldCheck, Sparkles, XCircle, Zap } from "lucide-react";
import { useState } from "react";
import { BillingLedgerIntegrityCard } from "../components/BillingLedgerIntegrityCard";
import { BillingPortalSummaryCard } from "../components/BillingPortalSummaryCard";
import { BillingReconciliationRefundCard } from "../components/BillingReconciliationRefundCard";
import { CouponsReferralsCard } from "../components/CouponsReferralsCard";
import { CreditTopupForecastCard } from "../components/CreditTopupForecastCard";
import { GstInvoiceRegisterCard } from "../components/GstInvoiceRegisterCard";
import { InternationalBillingCard } from "../components/InternationalBillingCard";
import { RazorpaySubscriptionLifecycleCard } from "../components/RazorpaySubscriptionLifecycleCard";
import { SubscriptionLifecycleOpsCard } from "../components/SubscriptionLifecycleOpsCard";
import { WorkspaceEntitlementsCard } from "../components/WorkspaceEntitlementsCard";
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader, Spinner, StatCard, cx, errorText, useToast } from "../components/ui";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";
import { WORKSPACE_ROLE_META } from "../lib/rbac";
import type { AiCreditLedgerT, BillingCycle, PaymentT, PlanCode, PlanT, SubscriptionT } from "../lib/types";

interface BillingOverview {
  aiCredits: number;
  subscription: SubscriptionT | null;
  payments: PaymentT[];
  ledger: AiCreditLedgerT[];
  creditCosts: Record<string, number>;
  razorpay: { configured: boolean; keyId: string; sandbox: boolean };
}

interface SubscribeResponse {
  free: boolean;
  sandbox?: boolean;
  keyId?: string;
  orderId?: string;
  amount?: number;
  currency?: string;
  paymentId?: string;
  plan?: PlanT;
  billingCycle?: BillingCycle;
  subscription?: SubscriptionT;
}

interface InvoiceDetail {
  invoiceNumber: string;
  issuedAt: string;
  business: { name: string; email: string | null; phone: string; address: string | null; city: string | null; gstin: string | null };
  seller: { name: string; tagline: string; email: string };
  payment: PaymentT & { subscription?: { plan?: { name: string }; billingCycle?: string } | null };
  gstInvoice?: {
    financialYear: string;
    supplyType: "INTRA_STATE" | "INTER_STATE" | "EXPORT_LUT";
    placeOfSupply: string;
    b2b: boolean;
    amountInWords: string;
    seller: { sacCode: string };
    breakdown: {
      currency: "INR" | "USD" | "EUR";
      taxableAmountMinor: number;
      cgstRatePct: number;
      cgstMinor: number;
      sgstRatePct: number;
      sgstMinor: number;
      igstRatePct: number;
      igstMinor: number;
      totalTaxMinor: number;
      grandTotalMinor: number;
    };
    complianceNotes: string[];
  };
}

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export function BillingPage() {
  const business = useBusiness();
  const { user, refresh, workspaceRole, can } = useAuth();
  const canManageBilling = can("workspace.billing");
  const roleMeta = WORKSPACE_ROLE_META[workspaceRole];
  const qc = useQueryClient();
  const toast = useToast();

  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");
  const [section, setSection] = useState<"plans" | "credits" | "invoices" | "ops">("plans");
  const [opsTool, setOpsTool] = useState<"portal" | "entitlements" | "lifecycle" | "razorpay" | "intl" | "reconcile" | "integrity">("portal");
  const [subscribing, setSubscribing] = useState<PlanCode | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<SubscribeResponse | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);

  const plansQ = useQuery({
    queryKey: ["billing-plans"],
    queryFn: () => api<PlanT[]>("/billing/plans"),
  });

  const overviewQ = useQuery({
    queryKey: ["billing-overview", business.id],
    queryFn: () => api<BillingOverview>("/billing/overview"),
  });

  const invoiceQ = useQuery({
    queryKey: ["billing-invoice", invoiceId],
    queryFn: () => api<InvoiceDetail>(`/billing/payments/${invoiceId}/invoice`),
    enabled: Boolean(invoiceId),
  });

  async function invalidateAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-portal", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-posture", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-integrity", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-gst-register", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-lifecycle", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-promos", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-plans"] }),
      refresh(),
    ]);
  }

  async function handleSelectPlan(plan: PlanT) {
    setSubscribing(plan.code);
    try {
      const res = await post<SubscribeResponse>("/billing/subscribe", { planCode: plan.code, billingCycle: cycle });
      if (res.free) {
        toast(`Switched to ${plan.name} plan`);
        await invalidateAll();
        return;
      }

      if (res.sandbox) {
        setSandboxOrder(res);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        toast("Could not load Razorpay checkout. Opening sandbox fallback.", "error");
        setSandboxOrder(res);
        return;
      }

      const rzp = new window.Razorpay({
        key: res.keyId,
        amount: res.amount,
        currency: res.currency ?? "INR",
        name: "DEPIORO AI",
        description: `${plan.name} (${cycle}) Subscription`,
        order_id: res.orderId,
        prefill: {
          name: user?.name ?? business.name,
          email: user?.email ?? business.email ?? undefined,
          contact: user?.phone ?? business.phone,
        },
        theme: { color: "#7657F6" },
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            await post("/billing/verify", {
              ...response,
              planCode: plan.code,
              billingCycle: cycle,
            });
            toast(`${plan.name} plan activated!`);
            await invalidateAll();
          } catch (err) {
            toast(errorText(err), "error");
          }
        },
      });
      rzp.open();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSubscribing(null);
    }
  }

  async function handleSandboxConfirm(success: boolean) {
    if (!sandboxOrder?.orderId || !sandboxOrder.plan) return;
    if (!success) {
      setSandboxOrder(null);
      toast("Sandbox payment cancelled", "error");
      return;
    }
    setVerifying(true);
    try {
      await post("/billing/verify", {
        razorpay_order_id: sandboxOrder.orderId,
        razorpay_payment_id: `pay_sandbox_${Date.now()}`,
        razorpay_signature: `sig_sandbox_${Date.now()}`,
        planCode: sandboxOrder.plan.code,
        billingCycle: sandboxOrder.billingCycle ?? cycle,
      });
      toast(`${sandboxOrder.plan.name} plan activated!`);
      setSandboxOrder(null);
      await invalidateAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setVerifying(false);
    }
  }

  async function handleCancelSubscription() {
    setCancelling(true);
    try {
      await post("/billing/cancel", {});
      toast("Subscription will cancel at the end of the current billing period");
      await invalidateAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setCancelling(false);
    }
  }

  const plans = plansQ.data ?? [];
  const ov = overviewQ.data;
  const sub = ov?.subscription;
  const currentCode = sub?.plan?.code ?? "FREE";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing, Plans & AI Credits"
        subtitle="Manage your DEPIORO AI subscription, Razorpay payments, and AI credit usage."
        actions={
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 shadow-sm">
            {(["MONTHLY", "ANNUAL"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCycle(c)}
                className={cx(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                  cycle === c ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {c === "MONTHLY" ? "Monthly" : "Annual (Save ~17%)"}
              </button>
            ))}
          </div>
        }
      />

      {!canManageBilling && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <Lock className="size-4 shrink-0 text-amber-600" />
          <span>
            Billing and subscription changes require <strong>Owner</strong> or <strong>Admin</strong> access. You are viewing this workspace as <strong>{roleMeta.label}</strong>.
          </span>
        </div>
      )}

      {overviewQ.isLoading ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Current Plan"
              value={sub?.plan?.name ?? "Free"}
              hint={
                sub?.cancelAtPeriodEnd ? (
                  <span className="font-semibold text-amber-600">Cancels on {dateIN(sub.currentPeriodEnd)}</span>
                ) : sub ? (
                  `${sub.billingCycle} · ${sub.status}`
                ) : (
                  "Active"
                )
              }
              tone="brand"
              icon={<ShieldCheck className="size-5" />}
            />
            <StatCard
              label="AI Credits Remaining"
              value={String(ov?.aiCredits ?? business.aiCredits ?? 0)}
              hint={`Allowance: ${sub?.plan?.monthlyCredits ?? 50} / month`}
              icon={<Sparkles className="size-5" />}
            />
            <StatCard
              label="Renewal Date"
              value={sub ? dateIN(sub.currentPeriodEnd) : "—"}
              hint={sub?.cancelAtPeriodEnd ? "Auto-renew disabled" : "Auto-renews at period end"}
              icon={<CreditCard className="size-5" />}
            />
            <StatCard
              label="Business Profiles Limit"
              value={`${sub?.plan?.maxBusinesses ?? 1} max`}
              hint={ov?.razorpay.sandbox ? "Razorpay Sandbox Mode" : "Razorpay Live Checkout"}
              icon={<Zap className="size-5" />}
            />
          </div>

          {/* Clean 4-tab switcher so Plans & Upgrade opens first without 10 ops cards above it */}
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
            {(
              [
                ["plans", "Plans & Upgrade"],
                ["credits", "Credits & Offers"],
                ["invoices", "Invoices & GST"],
                ["ops", "Billing Ops"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={cx(
                  "shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
                  section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {section === "plans" && (
          <>
          {sub && sub.plan.code !== "FREE" && !sub.cancelAtPeriodEnd && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">
              <span className="text-slate-600">
                Active <strong>{sub.plan.name}</strong> ({sub.billingCycle.toLowerCase()}) subscription renews on <strong>{dateIN(sub.currentPeriodEnd)}</strong>.
              </span>
              {canManageBilling && (
                <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50" onClick={() => setCancelOpen(true)}>
                  <XCircle className="size-4" /> Cancel subscription
                </Button>
              )}
            </div>
          )}

          {/* Plan Comparison */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((p) => {
              const isCurrent = p.code === currentCode && (p.code === "FREE" || sub?.billingCycle === cycle);
              const price = cycle === "ANNUAL" ? p.annualPrice : p.monthlyPrice;
              const isPopular = p.code === "PROFESSIONAL";
              return (
                <Card
                  key={p.id}
                  className={cx(
                    "flex flex-col justify-between p-5 transition",
                    isPopular && "border-brand-500 ring-2 ring-brand-500/20",
                    isCurrent && "bg-brand-50/30",
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                      {isCurrent ? (
                        <Badge color="brand">Current</Badge>
                      ) : isPopular ? (
                        <Badge color="green">Popular</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{p.tagline}</p>

                    <div className="mt-4 flex items-baseline gap-1">
                      <span className="text-3xl font-extrabold text-slate-900">{price === 0 ? "₹0" : rupees(price, { decimals: false })}</span>
                      <span className="text-xs text-slate-500">/{cycle === "ANNUAL" ? "year" : "month"}</span>
                    </div>

                    <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                      {p.monthlyCredits.toLocaleString("en-IN")} AI credits / mo · Up to {p.maxBusinesses} {p.maxBusinesses === 1 ? "business" : "businesses"}
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-slate-600">
                      {(p.features ?? []).map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6">
                    <Button
                      className="w-full"
                      variant={isCurrent ? "secondary" : isPopular ? "primary" : "secondary"}
                      disabled={isCurrent || !canManageBilling || subscribing !== null}
                      loading={subscribing === p.code}
                      onClick={() => handleSelectPlan(p)}
                    >
                      {isCurrent ? "Current Plan" : !canManageBilling ? "Owner / Admin only" : price === 0 ? "Switch to Free" : "Select Plan"}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
          </>
          )}

          {section === "credits" && (
          <div className="space-y-5">
            <CreditTopupForecastCard />
            <CouponsReferralsCard />
          {/* AI Credit Costs & Ledger */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="p-5">
              <h2 className="font-bold text-slate-900">AI Credit Costs</h2>
              <p className="mt-1 text-xs text-slate-500">Credits are automatically refunded if an AI call fails.</p>
              <dl className="mt-4 divide-y divide-slate-100 text-sm">
                {Object.entries(ov?.creditCosts ?? {}).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between py-2">
                    <dt className="font-medium text-slate-600">{k.replace(/^AI_/, "").replace(/_/g, " ")}</dt>
                    <dd className="font-bold text-slate-900">
                      {v} {v === 1 ? "credit" : "credits"}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card className="p-5 lg:col-span-2">
              <h2 className="mb-3 font-bold text-slate-900">AI Credit History</h2>
              {!ov?.ledger.length ? (
                <EmptyState icon={<Sparkles className="size-6" />} title="No credit activity yet" text="Credit grants, AI usage, and refunds appear here." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                        <th className="py-2 pr-3">Operation</th>
                        <th className="py-2 pr-3">Change</th>
                        <th className="py-2 pr-3">Balance</th>
                        <th className="py-2">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ov.ledger.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2.5 pr-3 font-medium text-slate-800">{row.reason}</td>
                          <td className={cx("py-2.5 pr-3 font-bold", row.delta >= 0 ? "text-emerald-600" : "text-slate-700")}>
                            {row.delta >= 0 ? `+${row.delta}` : row.delta}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600">{row.balanceAfter}</td>
                          <td className="py-2.5 text-xs text-slate-500">{dateIN(row.createdAt, true)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
          </div>
          )}

          {section === "invoices" && (
          <div className="space-y-5">
            <GstInvoiceRegisterCard onOpenInvoice={(id) => setInvoiceId(id)} />
          {/* Payment History */}
          <Card className="p-5">
            <h2 className="mb-3 font-bold text-slate-900">Payment History & Invoices</h2>
            {!ov?.payments.length ? (
              <EmptyState icon={<FileText className="size-6" />} title="No payments yet" text="Your subscription payments and downloadable invoices will appear here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                      <th className="py-2 pr-3">Invoice</th>
                      <th className="py-2 pr-3">Description</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ov.payments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-2.5 pr-3 font-mono text-xs text-slate-700">{pay.invoiceNumber ?? pay.razorpayOrderId ?? pay.id.slice(-8)}</td>
                        <td className="py-2.5 pr-3 text-slate-700">{pay.notes ?? "Subscription"}</td>
                        <td className="py-2.5 pr-3 font-bold text-slate-900">{rupees(pay.amount)}</td>
                        <td className="py-2.5 pr-3">
                          <Badge color={pay.status === "PAID" ? "green" : pay.status === "FAILED" ? "red" : "amber"}>{pay.status}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-500">{dateIN(pay.paidAt ?? pay.createdAt, true)}</td>
                        <td className="py-2.5 text-right">
                          <Button size="sm" variant="secondary" onClick={() => setInvoiceId(pay.id)}>
                            <FileText className="size-3.5" /> Invoice
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          </div>
          )}

          {section === "ops" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
                {(
                  [
                    ["portal", "Portal Summary"],
                    ["entitlements", "Entitlements"],
                    ["lifecycle", "Lifecycle Ops"],
                    ["razorpay", "Razorpay Webhooks"],
                    ["intl", "International"],
                    ["reconcile", "Reconciliation"],
                    ["integrity", "Ledger Integrity"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setOpsTool(id)}
                    className={cx(
                      "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                      opsTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {opsTool === "portal" && <BillingPortalSummaryCard />}
              {opsTool === "entitlements" && <WorkspaceEntitlementsCard />}
              {opsTool === "lifecycle" && <SubscriptionLifecycleOpsCard />}
              {opsTool === "razorpay" && <RazorpaySubscriptionLifecycleCard />}
              {opsTool === "intl" && <InternationalBillingCard />}
              {opsTool === "reconcile" && <BillingReconciliationRefundCard />}
              {opsTool === "integrity" && <BillingLedgerIntegrityCard />}
            </div>
          )}
        </>
      )}

      {/* Sandbox Checkout Modal */}
      <Modal open={Boolean(sandboxOrder)} onClose={() => setSandboxOrder(null)} title="Razorpay Sandbox Checkout">
        {sandboxOrder && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-brand-50 p-4 text-brand-900">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">Test Mode Active</p>
              <p className="mt-1 text-lg font-bold">
                {sandboxOrder.plan?.name} ({sandboxOrder.billingCycle})
              </p>
              <p className="mt-1 text-2xl font-extrabold">{rupees(sandboxOrder.amount ?? 0)}</p>
              <p className="mt-1 font-mono text-xs text-brand-700">Order: {sandboxOrder.orderId}</p>
            </div>
            <p className="text-xs text-slate-500">
              Razorpay API keys are not configured in `.env`, so DEPIORO AI uses sandbox verification. Simulate a payment result below:
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => handleSandboxConfirm(false)} disabled={verifying}>
                Cancel Payment
              </Button>
              <Button variant="success" loading={verifying} onClick={() => handleSandboxConfirm(true)}>
                Simulate Successful Payment
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Invoice Modal */}
      <Modal open={Boolean(invoiceId)} onClose={() => setInvoiceId(null)} title="Tax Invoice / Payment Receipt" wide>
        {invoiceQ.isLoading || !invoiceQ.data ? (
          <Spinner />
        ) : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="text-lg font-extrabold text-slate-900">{invoiceQ.data.seller.name}</p>
                <p className="text-xs text-slate-500">{invoiceQ.data.seller.tagline}</p>
                <p className="text-xs text-slate-500">{invoiceQ.data.seller.email}</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-sm font-bold text-slate-900">{invoiceQ.data.invoiceNumber}</p>
                <p className="text-xs text-slate-500">Issued: {dateIN(invoiceQ.data.issuedAt, true)}</p>
                <Badge color={invoiceQ.data.payment.status === "PAID" ? "green" : "amber"} className="mt-1">
                  {invoiceQ.data.payment.status}
                </Badge>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <p className="font-bold text-slate-900">Billed To: {invoiceQ.data.business.name}</p>
              <p>{[invoiceQ.data.business.address, invoiceQ.data.business.city].filter(Boolean).join(", ") || "India"}</p>
              <p>
                Phone: {invoiceQ.data.business.phone}
                {invoiceQ.data.business.gstin ? ` · GSTIN: ${invoiceQ.data.business.gstin}` : ""}
              </p>
            </div>

            <div className="flex items-center justify-between border-y border-slate-100 py-3">
              <div>
                <p className="font-semibold text-slate-900">{invoiceQ.data.payment.notes ?? "DEPIORO AI Subscription"}</p>
                <p className="font-mono text-xs text-slate-400">
                  Payment ID: {invoiceQ.data.payment.razorpayPaymentId ?? "—"}
                  {invoiceQ.data.gstInvoice ? ` · SAC ${invoiceQ.data.gstInvoice.seller.sacCode} · FY ${invoiceQ.data.gstInvoice.financialYear}` : ""}
                </p>
              </div>
              <p className="text-lg font-extrabold text-slate-900">{rupees(invoiceQ.data.payment.amount)}</p>
            </div>

            {invoiceQ.data.gstInvoice && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                  <span className="font-bold text-slate-800">GST Tax Breakdown</span>
                  <span className="text-slate-500">Place of Supply: {invoiceQ.data.gstInvoice.placeOfSupply}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2 sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Taxable Value</p>
                    <p className="font-bold text-slate-800">{rupees(invoiceQ.data.gstInvoice.breakdown.taxableAmountMinor)}</p>
                  </div>
                  {invoiceQ.data.gstInvoice.supplyType === "INTRA_STATE" ? (
                    <>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400">CGST ({invoiceQ.data.gstInvoice.breakdown.cgstRatePct}%)</p>
                        <p className="font-bold text-slate-800">{rupees(invoiceQ.data.gstInvoice.breakdown.cgstMinor)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400">SGST ({invoiceQ.data.gstInvoice.breakdown.sgstRatePct}%)</p>
                        <p className="font-bold text-slate-800">{rupees(invoiceQ.data.gstInvoice.breakdown.sgstMinor)}</p>
                      </div>
                    </>
                  ) : (
                    <div>
                      <p className="text-[10px] uppercase text-slate-400">IGST ({invoiceQ.data.gstInvoice.breakdown.igstRatePct}%)</p>
                      <p className="font-bold text-slate-800">{rupees(invoiceQ.data.gstInvoice.breakdown.igstMinor)}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Total Tax</p>
                    <p className="font-bold text-slate-900">{rupees(invoiceQ.data.gstInvoice.breakdown.totalTaxMinor)}</p>
                  </div>
                </div>
                <p className="mt-2 border-t border-slate-200 pt-2 text-[11px] text-slate-600">
                  <strong>In words:</strong> {invoiceQ.data.gstInvoice.amountInWords}
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="size-4" /> Print / Save PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancelSubscription}
        loading={cancelling}
        title="Cancel subscription?"
        text="Your paid features will remain active until the end of the current billing period, after which your account will revert to the Free plan."
        confirmLabel="Cancel at period end"
      />
    </div>
  );
}
