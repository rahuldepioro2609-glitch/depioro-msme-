import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Gauge, Lock, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { Badge, Card, cx } from "./ui";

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
  minPlan: string;
  enabled: boolean;
  overridden: boolean;
}

interface EntitlementSnapshot {
  businessId: string;
  planCode: string;
  planName: string;
  subscriptionStatus: string;
  aiCredits: number;
  features: FeatureEntitlement[];
  quotas: {
    members: QuotaUsageStatus;
    apiKeys: QuotaUsageStatus;
    webhooks: QuotaUsageStatus;
    businesses: QuotaUsageStatus;
    monthlyCredits: number;
  };
}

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
          {status.used} / {status.limit}
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div className={cx("h-full rounded-full transition-all", tone)} style={{ width: `${status.percentUsed}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] text-slate-500">
        {status.exceeded ? "Quota reached — upgrade to expand" : `${status.remaining} remaining on current plan`}
      </p>
    </div>
  );
}

export function WorkspaceEntitlementsCard() {
  const business = useBusiness();
  const query = useQuery({
    queryKey: ["workspace-entitlements", business.id],
    queryFn: () => api<EntitlementSnapshot>("/business/entitlements"),
  });

  if (query.isLoading || !query.data) return null;

  const snap = query.data;

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Gauge className="size-4.5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900">Plan Entitlements & Live Quotas</h2>
            <p className="text-xs text-slate-500">
              Real-time workspace limits and feature flags enforced for your <strong>{snap.planName}</strong> plan.
            </p>
          </div>
        </div>
        <Badge color="brand">{snap.planCode}</Badge>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <QuotaBar label="Team Members & Invites" status={snap.quotas.members} />
        <QuotaBar label="Active API Keys" status={snap.quotas.apiKeys} />
        <QuotaBar label="Outbound Webhooks" status={snap.quotas.webhooks} />
        <QuotaBar label="Business Profiles" status={snap.quotas.businesses} />
      </div>

      <div className="mt-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Workspace Feature Flags</h3>
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {snap.features.map((feat) => (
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
    </Card>
  );
}
