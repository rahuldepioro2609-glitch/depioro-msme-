import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  Download,
  Flame,
  RefreshCw,
  Settings2,
  Sparkles,
  TrendingDown,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { api, post, put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN } from "../lib/format";
import { Badge, Button, Card, Input, Modal, Spinner, cx, errorText, useToast } from "./ui";

type BillingCurrency = "INR" | "USD" | "EUR";

interface PricedTopupPack {
  code: string;
  name: string;
  tagline: string;
  credits: number;
  bonusCredits: number;
  totalCredits: number;
  popular?: boolean;
  currency: BillingCurrency;
  amountMinor: number;
  formattedPrice: string;
}

interface CreditForecastResponse {
  currency: BillingCurrency;
  packs: PricedTopupPack[];
  forecast: {
    currentCredits: number;
    monthlyAllowance: number;
    consumed7d: number;
    consumed30d: number;
    added30d: number;
    refunded30d: number;
    dailyBurnRate7d: number;
    dailyBurnRate30d: number;
    blendedDailyBurnRate: number;
    projectedMonthlyBurn: number;
    daysUntilExhaustion: number | null;
    projectedExhaustionDate: string | null;
    daysUntilRenewal: number | null;
    willExhaustBeforeRenewal: boolean;
    projectedShortfallCredits: number;
    recommendedPackCode: string | null;
    topConsumers: Array<{ reason: string; operations: number; creditsSpent: number; sharePct: number }>;
    dailySeries: Array<{ date: string; spent: number; added: number }>;
  };
  alertPolicy: {
    enabled: boolean;
    lowCreditThreshold: number;
    criticalCreditThreshold: number;
    warnDaysRunway: number;
    cooldownHours: number;
    notifyInApp: boolean;
    lastAlertedAt: string | null;
    lastAlertLevel: string | null;
  };
  alertEvaluation: {
    severity: "OK" | "LOW" | "CRITICAL";
    shouldNotify: boolean;
    cooldownActive: boolean;
    nextEligibleAt: string | null;
    reasons: string[];
  };
  razorpaySandbox: boolean;
  stripeSandbox: boolean;
}

interface TopupOrderResponse {
  ok: boolean;
  sandbox: boolean;
  gateway: "RAZORPAY" | "STRIPE";
  orderId: string;
  paymentId: string;
  amountMinor: number;
  currency: BillingCurrency;
  pack: PricedTopupPack;
}

export function CreditTopupForecastCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManageBilling = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();

  const [currency, setCurrency] = useState<BillingCurrency>("INR");
  const [showPolicy, setShowPolicy] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [checkingAlert, setCheckingAlert] = useState(false);
  const [orderingPack, setOrderingPack] = useState<string | null>(null);
  const [sandboxTopup, setSandboxTopup] = useState<TopupOrderResponse | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [lowThreshold, setLowThreshold] = useState("25");
  const [critThreshold, setCritThreshold] = useState("10");
  const [runwayDays, setRunwayDays] = useState("5");
  const [cooldownHours, setCooldownHours] = useState("24");

  const forecastQ = useQuery({
    queryKey: ["billing-credit-forecast", business.id, currency],
    queryFn: async () => {
      const res = await api<CreditForecastResponse>(`/billing/credits/forecast?currency=${currency}`);
      setLowThreshold(String(res.alertPolicy.lowCreditThreshold));
      setCritThreshold(String(res.alertPolicy.criticalCreditThreshold));
      setRunwayDays(String(res.alertPolicy.warnDaysRunway));
      setCooldownHours(String(res.alertPolicy.cooldownHours));
      return res;
    },
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["billing-credit-forecast", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-integrity", business.id] }),
      refresh(),
    ]);
  }

  async function handleSavePolicy() {
    setSavingPolicy(true);
    try {
      await put("/billing/credits/alert-policy", {
        enabled: true,
        lowCreditThreshold: Number(lowThreshold) || 25,
        criticalCreditThreshold: Number(critThreshold) || 10,
        warnDaysRunway: Number(runwayDays) || 5,
        cooldownHours: Number(cooldownHours) || 24,
        notifyInApp: true,
      });
      toast("Low-credit alert policy saved");
      setShowPolicy(false);
      await forecastQ.refetch();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleCheckAlerts() {
    setCheckingAlert(true);
    try {
      const res = await post<{ ok: boolean; notified: boolean; alertEvaluation: { severity: string } }>(
        "/billing/credits/check-alerts",
        { force: true },
      );
      if (res.notified) {
        toast(`Dispatched ${res.alertEvaluation.severity} low-credit notification`);
      } else {
        toast("Credit balance is healthy — no alert needed");
      }
      await forecastQ.refetch();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setCheckingAlert(false);
    }
  }

  async function handleBuyPack(pack: PricedTopupPack) {
    setOrderingPack(pack.code);
    try {
      const order = await post<TopupOrderResponse>("/billing/credits/topup/order", {
        packCode: pack.code,
        currency,
      });
      setSandboxTopup({ ...order, pack });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setOrderingPack(null);
    }
  }

  async function handleConfirmTopup() {
    if (!sandboxTopup) return;
    setVerifying(true);
    try {
      const res = await post<{ ok: boolean; creditsGranted: number; balanceAfter: number | null; invoiceNumber: string | null }>(
        "/billing/credits/topup/verify",
        {
          orderId: sandboxTopup.orderId,
          gatewayPaymentId: `pay_top_${Date.now()}`,
          gatewaySignature: `sig_top_${Date.now()}`,
          packCode: sandboxTopup.pack.code,
        },
      );
      toast(`+${res.creditsGranted} AI credits added atomically (Invoice ${res.invoiceNumber ?? "issued"})`);
      setSandboxTopup(null);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setVerifying(false);
    }
  }

  function handleExportCsv() {
    window.open("/api/billing/credits/forecast/export", "_blank", "noopener,noreferrer");
  }

  const data = forecastQ.data;
  const f = data?.forecast;
  const evalRes = data?.alertEvaluation;
  const maxDailySpent = Math.max(1, ...(f?.dailySeries.map((d) => d.spent) ?? [1]));

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Flame className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-slate-900">AI Credit Top-Up Packs, Forecasting & Alerts</h2>
              {evalRes && (
                <Badge color={evalRes.severity === "OK" ? "green" : evalRes.severity === "CRITICAL" ? "red" : "amber"}>
                  {evalRes.severity === "OK"
                    ? "Runway Healthy"
                    : evalRes.severity === "CRITICAL"
                      ? "Critical Balance"
                      : "Low Credits"}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Blended 7d/30d burn-rate forecasting, automated low-credit alerts, and instant atomic AI credit top-up packs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
            {(["INR", "USD", "EUR"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={cx(
                  "rounded-full px-2.5 py-1 text-xs font-semibold transition",
                  currency === c ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {c}
              </button>
            ))}
          </div>
          {canManageBilling && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setShowPolicy((v) => !v)}>
                <Settings2 className="size-3.5" /> Alert Rules
              </Button>
              <Button size="sm" variant="secondary" loading={checkingAlert} onClick={() => void handleCheckAlerts()}>
                <Bell className="size-3.5" /> Check Now
              </Button>
            </>
          )}
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="size-3.5" /> CSV
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void forecastQ.refetch()}>
            <RefreshCw className={cx("size-3.5", forecastQ.isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {forecastQ.isLoading || !data || !f ? (
        <div className="py-6">
          <Spinner />
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* Low-Credit Alert Banner */}
          {evalRes && evalRes.severity !== "OK" && (
            <div
              className={cx(
                "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs",
                evalRes.severity === "CRITICAL"
                  ? "border-red-200 bg-red-50 text-red-900"
                  : "border-amber-200 bg-amber-50 text-amber-900",
              )}
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-bold">
                  {evalRes.severity === "CRITICAL" ? "Critical Low-Credit Warning" : "Low-Credit Runway Warning"}
                </p>
                <p className="mt-0.5">{evalRes.reasons.join(" ")}</p>
              </div>
            </div>
          )}

          {/* Collapsible Alert Policy Editor */}
          {showPolicy && canManageBilling && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Low Threshold</label>
                <Input value={lowThreshold} onChange={(e) => setLowThreshold(e.target.value)} type="number" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Critical Threshold</label>
                <Input value={critThreshold} onChange={(e) => setCritThreshold(e.target.value)} type="number" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Runway Warn (Days)</label>
                <Input value={runwayDays} onChange={(e) => setRunwayDays(e.target.value)} type="number" className="mt-1" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600">Cooldown (Hours)</label>
                <Input value={cooldownHours} onChange={(e) => setCooldownHours(e.target.value)} type="number" className="mt-1" />
              </div>
              <div className="flex items-end">
                <Button size="sm" variant="primary" className="w-full" loading={savingPolicy} onClick={() => void handleSavePolicy()}>
                  Save Policy
                </Button>
              </div>
            </div>
          )}

          {/* 4-Metric Forecast Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Current Balance</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">{f.currentCredits}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Plan allowance: {f.monthlyAllowance}/mo</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Blended Burn Rate</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">{f.blendedDailyBurnRate}/day</p>
              <p className="mt-0.5 text-[11px] text-slate-500">7d: {f.consumed7d} · 30d: {f.consumed30d}</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Est. Runway</p>
              <p className={cx("mt-1 text-xl font-extrabold", f.willExhaustBeforeRenewal ? "text-amber-600" : "text-emerald-700")}>
                {f.daysUntilExhaustion !== null ? `${f.daysUntilExhaustion}d` : "∞"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {f.projectedExhaustionDate ? `Est. ${dateIN(f.projectedExhaustionDate)}` : "No active burn"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Projected 30d Need</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">{f.projectedMonthlyBurn}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {f.projectedShortfallCredits > 0 ? `Shortfall: ~${f.projectedShortfallCredits}` : "Covered by balance"}
              </p>
            </div>
          </div>

          {/* 14-day Burn Chart + Top Consumers */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50/40 p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <TrendingDown className="size-3.5 text-amber-600" /> 14-Day IST Daily Burn
                </p>
                <span className="text-[11px] text-slate-400">Credits spent/day</span>
              </div>
              <div className="flex h-24 items-end gap-1.5">
                {f.dailySeries.map((pt) => {
                  const pct = Math.max(6, Math.round((pt.spent / maxDailySpent) * 100));
                  return (
                    <div key={pt.date} className="group flex flex-1 flex-col items-center gap-1" title={`${pt.date}: ${pt.spent} spent`}>
                      <div
                        className={cx("w-full rounded-t transition-all", pt.spent > 0 ? "bg-brand-500 group-hover:bg-brand-600" : "bg-slate-200")}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[9px] text-slate-400">{pt.date.slice(8)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/40 p-4">
              <p className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Sparkles className="size-3.5 text-brand-600" /> Top AI Credit Consumers (30d)
              </p>
              {f.topConsumers.length === 0 ? (
                <p className="text-xs text-slate-500">No AI credits consumed in the last 30 days.</p>
              ) : (
                <div className="space-y-2">
                  {f.topConsumers.slice(0, 4).map((c) => (
                    <div key={c.reason} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{c.reason.replace(/^AI_/, "").replace(/_/g, " ")}</span>
                        <span className="font-semibold text-slate-900">
                          {c.creditsSpent} cr ({c.sharePct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${c.sharePct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 4 AI Credit Top-Up Packs */}
          <div>
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Instant AI Credit Top-Up Packs ({currency})
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {data.packs.map((pack) => {
                const isRecommended = f.recommendedPackCode === pack.code;
                return (
                  <div
                    key={pack.code}
                    className={cx(
                      "flex flex-col justify-between rounded-xl border p-4 transition",
                      isRecommended
                        ? "border-amber-400 bg-amber-50/40 ring-1 ring-amber-300"
                        : pack.popular
                          ? "border-brand-300 bg-brand-50/20"
                          : "border-slate-200 bg-white",
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-slate-900">{pack.name}</h4>
                        {isRecommended ? (
                          <Badge color="amber">Recommended</Badge>
                        ) : pack.popular ? (
                          <Badge color="brand">Popular</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{pack.tagline}</p>
                      <div className="mt-3 flex items-baseline gap-1.5">
                        <span className="text-2xl font-extrabold text-slate-900">{pack.formattedPrice}</span>
                        <span className="text-xs font-semibold text-emerald-700">
                          +{pack.totalCredits.toLocaleString("en-IN")} cr
                        </span>
                      </div>
                      {pack.bonusCredits > 0 && (
                        <p className="mt-1 text-[11px] font-semibold text-brand-600">
                          Includes +{pack.bonusCredits} free bonus credits
                        </p>
                      )}
                    </div>

                    <Button
                      size="sm"
                      variant={isRecommended || pack.popular ? "primary" : "secondary"}
                      className="mt-4 w-full"
                      disabled={!canManageBilling || orderingPack !== null}
                      loading={orderingPack === pack.code}
                      onClick={() => void handleBuyPack(pack)}
                    >
                      <Zap className="size-3.5" />
                      {canManageBilling ? `Top Up ${pack.totalCredits} Credits` : "Owner / Admin only"}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Top-Up Checkout Confirmation Modal */}
      <Modal open={Boolean(sandboxTopup)} onClose={() => setSandboxTopup(null)} title="AI Credit Top-Up Checkout">
        {sandboxTopup && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-amber-50 p-4 text-amber-950">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
                {sandboxTopup.sandbox ? `${sandboxTopup.gateway} Sandbox Mode` : sandboxTopup.gateway}
              </p>
              <p className="mt-1 text-lg font-bold">
                {sandboxTopup.pack.name} — +{sandboxTopup.pack.totalCredits} AI Credits
              </p>
              <p className="mt-1 text-2xl font-extrabold">{sandboxTopup.pack.formattedPrice}</p>
              <p className="mt-1 font-mono text-xs text-amber-700">Order: {sandboxTopup.orderId}</p>
            </div>
            <p className="text-xs text-slate-500">
              Credits are credited atomically into your workspace balance and immutable AI credit ledger inside a single database transaction.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSandboxTopup(null)} disabled={verifying}>
                Cancel
              </Button>
              <Button variant="success" loading={verifying} onClick={() => void handleConfirmTopup()}>
                Complete Top-Up (+{sandboxTopup.pack.totalCredits} Credits)
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
