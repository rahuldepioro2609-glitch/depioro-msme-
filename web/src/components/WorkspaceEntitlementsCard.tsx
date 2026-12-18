import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, CheckCircle2, Download, Gauge, Layers, Lock, Minus, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { Badge, Button, Card, cx } from "./ui";

interface QuotaUsageStatus {
  used: number;
  limit: number;
  remaining: number;
  percentUsed: number;
  exceeded: boolean;
}

interface FeatureEntitlement {
  key: string;
  label: string;
  description: string;
  category: "WORKSPACE" | "GROWTH" | "AI_AGENTS";
  minPlan: string;
  enabled: boolean;
  overridden: boolean;
}

interface EntitlementSnapshot {
  businessId: string;
  planCode: string;
  effectivePlanCode: string;
  planName: string;
  subscriptionStatus: string;
  aiCredits: number;
  features: FeatureEntitlement[];
  quotas: {
    members: QuotaUsageStatus;
    apiKeys: QuotaUsageStatus;
    webhooks: QuotaUsageStatus;
    businesses: QuotaUsageStatus;
    workflows: QuotaUsageStatus;
    leads: QuotaUsageStatus;
    monthlyCredits: number;
  };
}

interface PlanComparisonMatrixResponse {
  currentPlan: string;
  effectivePlan: string;
  subscriptionStatus: string;
  matrix: {
    plans: string[];
    quotas: Array<{
      key: string;
      label: string;
      values: Record<string, number>;
    }>;
    features: Array<{
      key: string;
      label: string;
      description: string;
      category: "WORKSPACE" | "GROWTH" | "AI_AGENTS";
      minPlan: string;
      availability: Record<string, boolean>;
    }>;
  };
}

const CATEGORY_LABELS: Record<FeatureEntitlement["category"], string> = {
  WORKSPACE: "Workspace & Governance",
  GROWTH: "Growth, CRM & Channels",
  AI_AGENTS: "Autonomous AI & Executive BI",
};

const CATEGORY_ORDER: Array<FeatureEntitlement["category"]> = ["WORKSPACE", "GROWTH", "AI_AGENTS"];

function QuotaBar({ label, status }: { label: string; status: QuotaUsageStatus }) {
  const tone =
    status.percentUsed >= 100
      ? "bg-red-500"
      : status.percentUsed >= 75
        ? "bg-amber-500"
        : "bg-emerald-500";
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-700">{label}</span>
        <span className={cx("font-bold", status.exceeded ? "text-red-600" : "text-slate-900")}>
          {status.used.toLocaleString("en-IN")} / {status.limit.toLocaleString("en-IN")}
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div className={cx("h-full rounded-full transition-all", tone)} style={{ width: `${status.percentUsed}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] text-slate-500">
        {status.exceeded
          ? "Quota reached — upgrade to expand"
          : `${status.remaining.toLocaleString("en-IN")} remaining on active tier`}
      </p>
    </div>
  );
}

export function WorkspaceEntitlementsCard() {
  const business = useBusiness();
  const [showMatrix, setShowMatrix] = useState(false);

  const query = useQuery({
    queryKey: ["workspace-entitlements", business.id],
    queryFn: () => api<EntitlementSnapshot>("/business/entitlements"),
  });

  const matrixQuery = useQuery({
    queryKey: ["billing-entitlements-matrix", business.id],
    queryFn: () => api<PlanComparisonMatrixResponse>("/billing/entitlements/matrix"),
    enabled: showMatrix,
  });

  if (query.isLoading || !query.data) return null;

  const snap = query.data;
  const effectivePlan = snap.effectivePlanCode ?? snap.planCode;
  const isDegraded = effectivePlan !== snap.planCode;
  const enabledCount = snap.features.filter((f) => f.enabled).length;

  function handleExportCsv() {
    window.open("/api/billing/entitlements/export", "_blank", "noopener,noreferrer");
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Gauge className="size-4.5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900">Plan Entitlements & Feature Gating</h2>
            <p className="text-xs text-slate-500">
              Live workspace limits and <strong>{enabledCount}/{snap.features.length}</strong> platform capabilities enforced for <strong>{snap.planName}</strong>.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={isDegraded ? "amber" : "brand"}>
            {isDegraded ? `${snap.planCode} → ${effectivePlan}` : effectivePlan}
          </Badge>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowMatrix((prev) => !prev)}
          >
            <Layers className="size-3.5" />
            {showMatrix ? "Hide Plan Matrix" : "Compare Plans"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
          >
            <Download className="size-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {isDegraded && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <div>
            <span className="font-semibold">Subscription status is {snap.subscriptionStatus}.</span>{" "}
            Paid features are temporarily gated to <strong>{effectivePlan}</strong> tier limits until your subscription is renewed.
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <QuotaBar label="Team Members & Invites" status={snap.quotas.members} />
        <QuotaBar label="Active API Keys" status={snap.quotas.apiKeys} />
        <QuotaBar label="Outbound Webhooks" status={snap.quotas.webhooks} />
        <QuotaBar label="Business Profiles" status={snap.quotas.businesses} />
        <QuotaBar label="Automation Workflows" status={snap.quotas.workflows} />
        <QuotaBar label="CRM Leads" status={snap.quotas.leads} />
      </div>

      <div className="mt-5 space-y-4">
        {CATEGORY_ORDER.map((category) => {
          const items = snap.features.filter((f) => (f.category ?? "WORKSPACE") === category);
          if (items.length === 0) return null;
          return (
            <div key={category}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {CATEGORY_LABELS[category]}
              </h3>
              <div className="mt-2 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {items.map((feat) => (
                  <div
                    key={feat.key}
                    className={cx(
                      "flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs",
                      feat.enabled ? "border-emerald-200/80 bg-emerald-50/40" : "border-slate-200 bg-slate-50/60",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        {feat.enabled ? (
                          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <Lock className="size-3.5 shrink-0 text-slate-400" />
                        )}
                        <span>{feat.label}</span>
                        {feat.overridden && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                            <Sparkles className="size-2.5" /> Override
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{feat.description}</p>
                    </div>
                    <span
                      className={cx(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        feat.enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600",
                      )}
                    >
                      {feat.enabled ? "Enabled" : `${feat.minPlan}+`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {showMatrix && matrixQuery.data && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3.5 py-2.5 font-semibold">Capability / Quota</th>
                {matrixQuery.data.matrix.plans.map((plan) => (
                  <th
                    key={plan}
                    className={cx(
                      "px-3 py-2.5 text-center font-semibold",
                      plan === effectivePlan && "bg-brand-50/70 text-brand-700",
                    )}
                  >
                    {plan}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matrixQuery.data.matrix.quotas.map((q) => (
                <tr key={q.key} className="bg-white">
                  <td className="px-3.5 py-2 font-medium text-slate-700">{q.label}</td>
                  {matrixQuery.data!.matrix.plans.map((plan) => (
                    <td
                      key={plan}
                      className={cx(
                        "px-3 py-2 text-center font-semibold text-slate-900",
                        plan === effectivePlan && "bg-brand-50/30 text-brand-700",
                      )}
                    >
                      {q.values[plan].toLocaleString("en-IN")}
                    </td>
                  ))}
                </tr>
              ))}
              {matrixQuery.data.matrix.features.map((f) => (
                <tr key={f.key} className="bg-white">
                  <td className="px-3.5 py-2 font-medium text-slate-700">{f.label}</td>
                  {matrixQuery.data!.matrix.plans.map((plan) => (
                    <td
                      key={plan}
                      className={cx(
                        "px-3 py-2 text-center",
                        plan === effectivePlan && "bg-brand-50/30",
                      )}
                    >
                      {f.availability[plan] ? (
                        <Check className="mx-auto size-4 text-emerald-600" />
                      ) : (
                        <Minus className="mx-auto size-3.5 text-slate-300" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
