import { useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Download, ShieldCheck, Smartphone } from "lucide-react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { rupees } from "../lib/format";
import { Badge, Button, Card, Spinner, cx, errorText, useToast } from "./ui";

interface AnnualWebsiteAppPerk {
  eligible: boolean;
  freeWebsiteStorefront: boolean;
  freeCustomDomain: boolean;
  freeInstallablePwaApp: boolean;
  websitePath: string | null;
  reason: string;
  upgradeCtaPath: string | null;
}

interface ScaleGuardrails {
  monthlyAiCredits: number;
  maxAiRequestsPerMinute: number;
  maxApiRequestsPerMinute: number;
  maxConcurrentJobs: number;
}

interface BillingPortalResponse {
  snapshot: {
    healthScore: number;
    statusLabel: "HEALTHY" | "ATTENTION" | "ACTION_REQUIRED";
    attentionReasons: string[];
    currentPlanName: string;
    billingCycle: string;
    aiCredits: number;
    monthlyCredits: number;
    paidInvoicesCount: number;
    totalSpentPaise: number;
    trialActive: boolean;
    referralCode: string;
    mobileParity: {
      checkoutEnabled: boolean;
      promoRedeemEnabled: boolean;
      topupEnabled: boolean;
      invoiceViewerEnabled: boolean;
    };
  };
  annualWebsiteAppPerk?: AnnualWebsiteAppPerk;
  scaleGuardrails?: ScaleGuardrails;
}

export function BillingPortalSummaryCard() {
  const business = useBusiness();
  const toast = useToast();

  const q = useQuery({
    queryKey: ["billing-portal", business.id],
    queryFn: () => api<BillingPortalResponse>("/billing/portal"),
  });

  async function handleExport() {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/billing/portal/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-billing-portal-summary.csv";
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
      <Card className="p-4">
        <Spinner />
      </Card>
    );
  }

  const s = q.data.snapshot;
  const perk = q.data.annualWebsiteAppPerk;
  const guardrails = q.data.scaleGuardrails;
  const tone =
    s.statusLabel === "HEALTHY"
      ? "border-emerald-200 bg-emerald-50/60"
      : s.statusLabel === "ATTENTION"
        ? "border-amber-200 bg-amber-50/60"
        : "border-red-200 bg-red-50/60";

  return (
    <Card className={cx("p-4", tone)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-white shadow-sm">
            {s.statusLabel === "HEALTHY" ? (
              <ShieldCheck className="size-5 text-emerald-600" />
            ) : (
              <AlertCircle className={cx("size-5", s.statusLabel === "ATTENTION" ? "text-amber-600" : "text-red-600")} />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">Self-Serve Billing Portal</h2>
              <Badge color={s.statusLabel === "HEALTHY" ? "green" : s.statusLabel === "ATTENTION" ? "amber" : "red"}>
                Health {s.healthScore}/100
              </Badge>
              {s.mobileParity.checkoutEnabled && (
                <Badge color="brand">
                  <Smartphone className="mr-1 inline size-3" /> Mobile Checkout Parity
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {s.paidInvoicesCount} paid invoice{s.paidInvoicesCount === 1 ? "" : "s"} · Total INR spend{" "}
              <strong>{rupees(s.totalSpentPaise, { decimals: false })}</strong> · Referral{" "}
              <code className="font-mono font-semibold text-slate-800">{s.referralCode}</code>
            </p>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={handleExport}>
          <Download className="size-3.5" /> Export Portal CSV
        </Button>
      </div>

      {(perk || guardrails) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/5 bg-white/80 px-3 py-2.5 text-xs">
          {perk && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge color={perk.eligible ? "green" : "amber"}>
                {perk.eligible ? "1-Year Bonus Unlocked" : "1-Year Bonus"}
              </Badge>
              <span className="text-slate-700">{perk.reason}</span>
              {perk.eligible && perk.websitePath && (
                <a
                  href={perk.websitePath}
                  className="font-semibold text-emerald-700 underline hover:text-emerald-900"
                >
                  Open Website ({perk.websitePath})
                </a>
              )}
            </div>
          )}
          {guardrails && (
            <span className="font-mono text-[11px] text-slate-500">
              {guardrails.monthlyAiCredits} cr/mo · {guardrails.maxAiRequestsPerMinute} AI rpm · {guardrails.maxApiRequestsPerMinute} API rpm
            </span>
          )}
        </div>
      )}

      {s.attentionReasons.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-black/5 pt-2.5 text-xs text-slate-700">
          {s.attentionReasons.map((r) => (
            <li key={r} className="flex items-center gap-1.5">
              <AlertCircle className="size-3.5 shrink-0 text-amber-600" />
              <span>{r}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2.5 flex items-center gap-1.5 border-t border-emerald-200/60 pt-2 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="size-3.5" /> All billing, credit, promo, and mobile checkout systems are healthy.
        </p>
      )}
    </Card>
  );
}
