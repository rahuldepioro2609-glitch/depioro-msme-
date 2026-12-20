import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, CheckCircle2, Clock, Download, Play, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, post, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";
import type { BillingCycle, PlanCode } from "../lib/types";
import { Badge, Button, Card, Spinner, cx, errorText, useToast } from "./ui";

type DunningStage =
  | "HEALTHY"
  | "DAY_0_RETRY"
  | "DAY_1_REMINDER"
  | "DAY_3_FINAL_WARNING"
  | "DAY_7_PAUSE_DOWNGRADE";

interface LifecyclePlanOption {
  code: PlanCode;
  name: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyCredits: number;
}

interface ProrationQuote {
  kind: "UPGRADE" | "DOWNGRADE" | "CYCLE_SWITCH" | "SAME_PLAN";
  currentPlanCode: PlanCode;
  currentPlanName: string;
  currentCycle: BillingCycle;
  targetPlanCode: PlanCode;
  targetPlanName: string;
  targetCycle: BillingCycle;
  totalDaysInCycle: number;
  daysRemaining: number;
  daysUsed: number;
  unusedCreditPaise: number;
  targetFullPricePaise: number;
  netDueNowPaise: number;
  creditCarryoverPaise: number;
  proratedAiCreditsDelta: number;
  applyTiming: "IMMEDIATE" | "PERIOD_END";
  summary: string;
}

interface LifecycleStatusResponse {
  currentPlanCode: PlanCode;
  currentPlanName: string;
  currentCycle: BillingCycle;
  subscriptionStatus: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  plans: LifecyclePlanOption[];
  trial: {
    eligible: boolean;
    reason: string;
    trialDays: number;
    trialActive: boolean;
    trialDaysRemaining: number;
  };
  dunning: {
    stage: DunningStage;
    attemptNumber: number;
    graceDaysRemaining: number;
    shouldAutoDowngrade: boolean;
    notificationSeverity: "NONE" | "WARNING" | "ERROR";
    recommendedAction: string;
    nextRetryAt: string | null;
  };
  state: {
    trialUsed: boolean;
    trialPlanCode: PlanCode | null;
    trialEndsAt: string | null;
    scheduledDowngradePlanCode: PlanCode | null;
    scheduledDowngradeCycle: BillingCycle | null;
    scheduledDowngradeEffectiveAt: string | null;
    dunningStage: DunningStage;
    dunningAttempts: number;
    lastFailureReason: string | null;
    history: Array<{
      id: string;
      timestamp: string;
      event: string;
      detail: string;
      amountPaise: number;
      creditsDelta: number;
      stage: string;
    }>;
  };
}

const DUNNING_STEPS: Array<{ key: DunningStage; label: string; sub: string }> = [
  { key: "DAY_0_RETRY", label: "Day 0", sub: "Retry & alert" },
  { key: "DAY_1_REMINDER", label: "Day 1", sub: "Reminder" },
  { key: "DAY_3_FINAL_WARNING", label: "Day 3", sub: "Final warning" },
  { key: "DAY_7_PAUSE_DOWNGRADE", label: "Day 7", sub: "Pause & Free" },
];

export function SubscriptionLifecycleOpsCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManage = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();

  const [targetPlan, setTargetPlan] = useState<PlanCode>("PROFESSIONAL");
  const [targetCycle, setTargetCycle] = useState<BillingCycle>("MONTHLY");
  const [quote, setQuote] = useState<ProrationQuote | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);
  const [dunningBusy, setDunningBusy] = useState(false);

  const q = useQuery({
    queryKey: ["billing-lifecycle", business.id],
    queryFn: () => api<LifecycleStatusResponse>("/billing/lifecycle/status"),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["billing-lifecycle", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
      refresh(),
    ]);
  }

  async function handlePreview() {
    setPreviewing(true);
    try {
      const res = await post<{ ok: boolean; quote: ProrationQuote }>("/billing/lifecycle/proration-preview", {
        targetPlanCode: targetPlan,
        targetCycle,
      });
      setQuote(res.quote);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setPreviewing(false);
    }
  }

  async function handleApplyChange() {
    setApplying(true);
    try {
      const res = await post<{ ok: boolean; scheduled?: boolean; quote: ProrationQuote }>("/billing/lifecycle/change-plan", {
        targetPlanCode: targetPlan,
        targetCycle,
      });
      toast(res.scheduled ? "Downgrade scheduled for end of billing period" : `Plan changed to ${res.quote.targetPlanName}`);
      setQuote(res.quote);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setApplying(false);
    }
  }

  async function handleStartTrial() {
    setStartingTrial(true);
    try {
      await post("/billing/lifecycle/trial/start", { planCode: "PROFESSIONAL" });
      toast("14-day Professional free trial activated!");
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setStartingTrial(false);
    }
  }

  async function handleDunningAction(action: "TRIGGER_FAILURE" | "ADVANCE_STAGE" | "RECOVER") {
    setDunningBusy(true);
    try {
      const res = await post<{ ok: boolean; dunning: { stage: string } }>("/billing/lifecycle/dunning/simulate", {
        action,
        reason: action === "RECOVER" ? undefined : "Sandbox renewal mandate declined",
      });
      toast(action === "RECOVER" ? "Dunning recovered to healthy state" : `Dunning stage: ${res.dunning.stage}`);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setDunningBusy(false);
    }
  }

  async function handleExportCsv() {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/billing/lifecycle/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-subscription-lifecycle.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  if (q.isLoading || !q.data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const data = q.data;
  const stageIdx = DUNNING_STEPS.findIndex((s) => s.key === data.dunning.stage);

  return (
    <Card className="space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ArrowRightLeft className="size-4 text-brand-600" />
            Prorated Plan Changes, 14-Day Trials & Dunning Recovery
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Exact minor-unit proration quotes, end-of-period downgrade scheduling, one-time free trials, and 4-stage renewal failure recovery.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge color={data.dunning.stage === "HEALTHY" ? "green" : data.dunning.notificationSeverity === "ERROR" ? "red" : "amber"}>
            {data.dunning.stage === "HEALTHY" ? "Payments Healthy" : data.dunning.stage.replace(/_/g, " ")}
          </Badge>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="size-3.5" /> CSV
          </Button>
        </div>
      </div>

      {/* Free Trial Banner */}
      <div
        className={cx(
          "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs",
          data.trial.trialActive
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : data.trial.eligible
              ? "border-brand-200 bg-brand-50 text-brand-900"
              : "border-slate-200 bg-slate-50 text-slate-600",
        )}
      >
        <div className="flex items-center gap-2.5">
          <Sparkles className="size-4 shrink-0" />
          <div>
            <p className="font-bold">
              {data.trial.trialActive
                ? `${data.trial.trialDaysRemaining} day(s) left in your ${data.state.trialPlanCode ?? ""} free trial`
                : data.trial.eligible
                  ? `${data.trial.trialDays}-Day Professional Free Trial Available`
                  : "Free Trial Status"}
            </p>
            <p className="opacity-80">{data.trial.reason}</p>
          </div>
        </div>
        {data.trial.eligible && canManage && (
          <Button size="sm" loading={startingTrial} onClick={handleStartTrial}>
            <Play className="size-3.5" /> Start 14-Day Trial
          </Button>
        )}
      </div>

      {data.state.scheduledDowngradePlanCode && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <Clock className="size-4 shrink-0 text-amber-600" />
          <span>
            Scheduled downgrade to <strong>{data.state.scheduledDowngradePlanCode}</strong> ({data.state.scheduledDowngradeCycle}) on{" "}
            <strong>{data.state.scheduledDowngradeEffectiveAt ? dateIN(data.state.scheduledDowngradeEffectiveAt) : "period end"}</strong>.
          </span>
        </div>
      )}

      {/* Interactive Proration Calculator */}
      <div className="rounded-2xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-700">
            Target Plan
            <select
              value={targetPlan}
              onChange={(e) => {
                setTargetPlan(e.target.value as PlanCode);
                setQuote(null);
              }}
              className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              {data.plans.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({rupees(p.monthlyPrice, { decimals: false })}/mo)
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Billing Cycle
            <select
              value={targetCycle}
              onChange={(e) => {
                setTargetCycle(e.target.value as BillingCycle);
                setQuote(null);
              }}
              className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="ANNUAL">Annual</option>
            </select>
          </label>
          <Button variant="secondary" size="sm" loading={previewing} onClick={handlePreview}>
            Preview Proration
          </Button>
          {quote && quote.kind !== "SAME_PLAN" && canManage && (
            <Button size="sm" loading={applying} onClick={handleApplyChange}>
              {quote.kind === "DOWNGRADE" ? "Schedule Downgrade" : "Apply Prorated Change"}
            </Button>
          )}
        </div>

        {quote && (
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase text-slate-400">Change Type</p>
              <p className="font-bold text-slate-900">{quote.kind.replace(/_/g, " ")}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-400">Unused Credit</p>
              <p className="font-bold text-emerald-700">{rupees(quote.unusedCreditPaise)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-400">Net Due Now</p>
              <p className="font-bold text-slate-900">{rupees(quote.netDueNowPaise)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-400">Bonus AI Credits</p>
              <p className="font-bold text-brand-700">+{quote.proratedAiCreditsDelta}</p>
            </div>
            <p className="col-span-2 border-t border-slate-200 pt-2 text-[11px] text-slate-600 sm:col-span-4">{quote.summary}</p>
          </div>
        )}
      </div>

      {/* 4-Stage Dunning Recovery Timeline */}
      <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            {data.dunning.stage === "HEALTHY" ? (
              <CheckCircle2 className="size-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="size-4 text-amber-600" />
            )}
            4-Stage Dunning Grace Timeline
          </p>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              {data.dunning.stage === "HEALTHY" ? (
                <Button size="sm" variant="secondary" loading={dunningBusy} onClick={() => handleDunningAction("TRIGGER_FAILURE")}>
                  Simulate Renewal Failure
                </Button>
              ) : (
                <>
                  {data.dunning.stage !== "DAY_7_PAUSE_DOWNGRADE" && (
                    <Button size="sm" variant="secondary" loading={dunningBusy} onClick={() => handleDunningAction("ADVANCE_STAGE")}>
                      Advance Dunning Stage
                    </Button>
                  )}
                  <Button size="sm" variant="success" loading={dunningBusy} onClick={() => handleDunningAction("RECOVER")}>
                    <RefreshCw className="size-3.5" /> Recover Payment
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {DUNNING_STEPS.map((step, idx) => {
            const active = idx === stageIdx;
            const passed = stageIdx > idx;
            return (
              <div
                key={step.key}
                className={cx(
                  "rounded-xl border px-3 py-2 text-xs",
                  active
                    ? "border-red-300 bg-red-50 text-red-900"
                    : passed
                      ? "border-amber-200 bg-amber-50 text-amber-900"
                      : "border-slate-200 bg-white text-slate-500",
                )}
              >
                <p className="font-bold">{step.label}</p>
                <p className="text-[11px] opacity-80">{step.sub}</p>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-600">{data.dunning.recommendedAction}</p>
      </div>

      {/* Recent Lifecycle Events */}
      {data.state.history.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                <th className="py-1.5 pr-3">Event</th>
                <th className="py-1.5 pr-3">Detail</th>
                <th className="py-1.5 pr-3">Stage</th>
                <th className="py-1.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.state.history.slice(0, 6).map((h) => (
                <tr key={h.id}>
                  <td className="py-2 pr-3 font-semibold text-slate-800">{h.event.replace(/_/g, " ")}</td>
                  <td className="py-2 pr-3 text-slate-600">{h.detail}</td>
                  <td className="py-2 pr-3">
                    <Badge color={h.stage === "HEALTHY" ? "green" : "amber"}>{h.stage}</Badge>
                  </td>
                  <td className="py-2 text-slate-400">{dateIN(h.timestamp, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
