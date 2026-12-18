import { AlertTriangle, CheckCircle2, Mail, Phone, Printer, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Badge, Button, Card } from "../components/ui";

interface PublicAuditResponse {
  ok: boolean;
  audit: {
    id: string;
    businessName: string;
    category: string;
    city: string;
    viewCount: number;
    createdAt: string;
    evaluation: {
      overallScore: number;
      grade: string;
      opportunityLevel: "HIGH" | "MEDIUM" | "LOW";
      pillars: {
        key: string;
        label: string;
        score: number;
        maxScore: number;
        status: "STRONG" | "AVERAGE" | "WEAK";
        finding: string;
      }[];
      criticalGaps: string[];
      quickWins: string[];
      estimatedMonthlyRevenueLiftPaise: number;
      recommendedRetainerPaise: number;
    };
  };
  branding: {
    brandName: string;
    tagline: string;
    logoUrl: string;
    primaryColor: string;
    supportEmail: string;
    supportPhone: string;
    hideDepioroBranding: boolean;
  };
}

function fmtInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function PublicProspectAuditPage() {
  const { slug } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";

  const [data, setData] = useState<PublicAuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/public/audit/${encodeURIComponent(slug ?? "")}?token=${encodeURIComponent(token)}`,
        );
        const json = (await res.json()) as PublicAuditResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Unable to load audit report.");
        if (active) setData(json);
      } catch (e: unknown) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load audit report.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug, token]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-sm text-slate-500">
        Loading your Local Growth Audit Report…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <Card className="max-w-md space-y-3 p-6 text-center">
          <AlertTriangle className="mx-auto size-8 text-rose-500" />
          <h1 className="text-lg font-bold text-slate-900">Audit Link Unavailable</h1>
          <p className="text-sm text-slate-600">{error || "This report link is invalid or has expired."}</p>
        </Card>
      </div>
    );
  }

  const { audit, branding } = data;
  const primary = /^#[0-9a-fA-F]{6}$/.test(branding.primaryColor) ? branding.primaryColor : "#4f46e5";
  const score = audit.evaluation.overallScore;
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (score / 100) * circ;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* White-Label Header */}
        <div
          className="rounded-2xl p-6 text-white shadow-sm sm:p-8"
          style={{ backgroundColor: primary }}
        >
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/85">
                {branding.logoUrl && (
                  <img
                    src={branding.logoUrl}
                    alt={branding.brandName}
                    className="h-6 w-auto rounded bg-white/95 px-1.5 py-0.5"
                  />
                )}
                <span>{branding.brandName} · Local Growth Audit</span>
              </div>
              <h1 className="text-2xl font-bold sm:text-3xl">{audit.businessName}</h1>
              <p className="text-sm text-white/90">
                {audit.category} · {audit.city}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <svg width="108" height="108" viewBox="0 0 108 108">
                <circle cx="54" cy="54" r={radius} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="8" />
                <circle
                  cx="54"
                  cy="54"
                  r={radius}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="8"
                  strokeDasharray={circ.toFixed(1)}
                  strokeDashoffset={offset.toFixed(1)}
                  strokeLinecap="round"
                  transform="rotate(-90 54 54)"
                />
                <text x="54" y="51" textAnchor="middle" fill="#ffffff" fontSize="22" fontWeight="700">
                  {score}
                </text>
                <text x="54" y="68" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="600">
                  Grade {audit.evaluation.grade}
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* Value Highlights */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">Growth Opportunity</p>
            <div className="mt-1.5">
              <Badge
                color={
                  audit.evaluation.opportunityLevel === "HIGH"
                    ? "red"
                    : audit.evaluation.opportunityLevel === "MEDIUM"
                      ? "amber"
                      : "green"
                }
              >
                {audit.evaluation.opportunityLevel} IMPACT
              </Badge>
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Est. Monthly Discovery Lift</span>
              <TrendingUp className="size-4 text-emerald-600" />
            </div>
            <p className="mt-1 text-xl font-bold text-emerald-700">
              +{fmtInr(audit.evaluation.estimatedMonthlyRevenueLiftPaise)}/mo
            </p>
          </Card>
          <Card className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Print / Save Report</p>
              <p className="mt-0.5 text-xs text-slate-400">A4 Executive PDF</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer className="size-3.5" /> Print PDF
            </Button>
          </Card>
        </div>

        {/* 5-Pillar Scorecard */}
        <Card className="space-y-4 p-6">
          <h2 className="text-base font-semibold text-slate-900">5-Pillar Local Presence Scorecard</h2>
          <div className="space-y-4">
            {audit.evaluation.pillars.map((p) => {
              const pct = Math.round((p.score / p.maxScore) * 100);
              const barClass =
                p.status === "STRONG"
                  ? "bg-emerald-500"
                  : p.status === "AVERAGE"
                    ? "bg-amber-500"
                    : "bg-rose-500";
              return (
                <div key={p.key} className="space-y-1">
                  <div className="flex items-center justify-between text-sm font-medium text-slate-900">
                    <span>{p.label}</span>
                    <span className="font-mono text-xs text-slate-600">
                      {p.score} / {p.maxScore} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-xs text-slate-500">{p.finding}</p>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Gaps & 30-Day Quick Wins */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-3 border-rose-200 bg-rose-50/50 p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-900">
              <AlertTriangle className="size-4 text-rose-600" /> Critical Growth Gaps
            </h3>
            <ul className="space-y-2 text-xs text-rose-800">
              {audit.evaluation.criticalGaps.length > 0 ? (
                audit.evaluation.criticalGaps.map((g, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 size-1.5 shrink-0 rounded-full bg-rose-500" />
                    <span>{g}</span>
                  </li>
                ))
              ) : (
                <li>No critical gaps detected — focus on defending Top-3 rankings.</li>
              )}
            </ul>
          </Card>

          <Card className="space-y-3 border-emerald-200 bg-emerald-50/50 p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="size-4 text-emerald-600" /> 30-Day Quick-Win Roadmap
            </h3>
            <ul className="space-y-2 text-xs text-emerald-900">
              {audit.evaluation.quickWins.map((w, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-emerald-600" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        {/* Agency Consultation CTA Footer */}
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Ready to unlock +{fmtInr(audit.evaluation.estimatedMonthlyRevenueLiftPaise)}/mo in local demand?
            </p>
            <p className="text-xs text-slate-500">
              Prepared by {branding.brandName}
              {branding.hideDepioroBranding ? "" : " · Powered by DEPIORO AI"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {branding.supportPhone && (
              <a
                href={`tel:${branding.supportPhone}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Phone className="size-3.5" /> {branding.supportPhone}
              </a>
            )}
            {branding.supportEmail && (
              <a
                href={`mailto:${branding.supportEmail}?subject=${encodeURIComponent(`Growth Audit Follow-Up: ${audit.businessName}`)}`}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
                style={{ backgroundColor: primary }}
              >
                <Mail className="size-3.5" /> Book Strategy Call
              </a>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
