import { useQuery } from "@tanstack/react-query";
import { Award, ChevronDown, ChevronUp, Download, FileText, Printer, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Spinner, Textarea, errorText, useToast } from "./ui";

interface ReputationEngineScore {
  id: string;
  label: string;
  score: number;
  weightPct: number;
  summary: string;
}

interface ReputationExecutiveReport {
  business: {
    name: string;
    category: string | null;
    city: string | null;
    googleMapsUrl: string | null;
  };
  generatedAt: string;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  statusLabel: string;
  engines: ReputationEngineScore[];
  highlights: string[];
  risks: string[];
  nextActions: string[];
  health: {
    totalReviews: number;
    avgRating: number | null;
    replyRatePct: number;
    positivePct: number;
    urgentUnrepliedCount: number;
  };
  sla: {
    compliancePct: number;
    breachedCount: number;
  };
  platforms: {
    activePlatformsCount: number;
  };
  velocity: {
    last30d: number;
    momentum: string;
    monthlyTarget: number;
    goalProgressPct: number;
  };
  benchmark: {
    hasSnapshot: boolean;
    yourVolumeRank: number;
    totalEntities: number;
  };
}

interface BrandingForm {
  agencyName: string;
  agencyTagline: string;
  agencyWebsite: string;
  accentColor: string;
  preparedFor: string;
  executiveNote: string;
  hideDepioroBranding: boolean;
}

const DEFAULT_BRANDING: BrandingForm = {
  agencyName: "",
  agencyTagline: "",
  agencyWebsite: "",
  accentColor: "#4F46E5",
  preparedFor: "",
  executiveNote: "",
  hideDepioroBranding: false,
};

export function ReputationExecutiveReportCard() {
  const toast = useToast();
  const [showBranding, setShowBranding] = useState(false);
  const [branding, setBranding] = useState<BrandingForm>(DEFAULT_BRANDING);
  const [exporting, setExporting] = useState<"html" | "md" | "print" | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-reviews-executive-report"],
    queryFn: () => api<{ report: ReputationExecutiveReport }>("/ai/reviews/executive-report"),
  });

  const runExport = async (mode: "html" | "md" | "print") => {
    setExporting(mode);
    try {
      const format = mode === "md" ? "md" : "html";
      const token = tokenStore.get();
      const res = await apiFetch("/api/ai/reviews/executive-report/export", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          format,
          branding: {
            agencyName: branding.agencyName.trim() || null,
            agencyTagline: branding.agencyTagline.trim() || null,
            agencyWebsite: branding.agencyWebsite.trim() || null,
            accentColor: branding.accentColor.trim() || null,
            preparedFor: branding.preparedFor.trim() || null,
            executiveNote: branding.executiveNote.trim() || null,
            hideDepioroBranding: branding.hideDepioroBranding,
          },
        }),
      });
      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }

      const text = await res.text();
      if (mode === "print") {
        const w = window.open("", "_blank", "noopener,noreferrer");
        if (!w) {
          toast(tr("Please allow pop-ups to print or save as PDF"), "error");
          return;
        }
        w.document.open();
        w.document.write(text);
        w.document.close();
        setTimeout(() => w.print(), 250);
        toast(tr("Print / Save as PDF view opened"));
        return;
      }

      const mime = format === "md" ? "text/markdown;charset=utf-8" : "text/html;charset=utf-8";
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = (data?.report.business.name || "business")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      a.href = url;
      a.download = `${slug || "business"}-reputation-executive-report.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(format === "md" ? tr("Markdown report downloaded") : tr("White-label HTML report downloaded"));
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(null);
    }
  };

  if (isLoading) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const report = data?.report;
  if (!report) return null;

  const gradeColor: "green" | "brand" | "amber" | "red" =
    report.overallScore >= 80
      ? "green"
      : report.overallScore >= 65
        ? "brand"
        : report.overallScore >= 50
          ? "amber"
          : "red";

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Award className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">{tr("Executive Reputation Report")}</h2>
              <Badge color={gradeColor}>
                {report.overallScore}/100 · {tr("Grade")} {report.grade}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              {report.statusLabel} · {tr("Synthesizes sentiment, SLA, velocity, platforms, funnel & social proof")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowBranding((v) => !v)}
          >
            <SlidersHorizontal className="size-3.5" />
            {tr("White-Label")}
            {showBranding ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => runExport("md")} loading={exporting === "md"}>
            <FileText className="size-3.5" /> {tr("Markdown")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => runExport("html")} loading={exporting === "html"}>
            <Download className="size-3.5" /> {tr("HTML")}
          </Button>
          <Button size="sm" onClick={() => runExport("print")} loading={exporting === "print"}>
            <Printer className="size-3.5" /> {tr("Print / PDF")}
          </Button>
        </div>
      </div>

      {/* Top 4 KPI strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Avg Rating")}</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900">
            {report.health.avgRating != null ? `${report.health.avgRating.toFixed(1)}★` : "—"}
          </p>
          <p className="text-[11px] text-slate-500">{report.health.totalReviews} {tr("total reviews")}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("30d Velocity")}</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900">{report.velocity.last30d}/mo</p>
          <p className="text-[11px] text-slate-500">
            {report.velocity.goalProgressPct}% {tr("of goal")} ({report.velocity.monthlyTarget})
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Reply & SLA")}</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900">{report.health.replyRatePct}%</p>
          <p className="text-[11px] text-slate-500">{report.sla.compliancePct}% {tr("SLA compliant")}</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Local Rank")}</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900">
            {report.benchmark.hasSnapshot ? `#${report.benchmark.yourVolumeRank}/${report.benchmark.totalEntities}` : "—"}
          </p>
          <p className="text-[11px] text-slate-500">{report.platforms.activePlatformsCount} {tr("active channels")}</p>
        </div>
      </div>

      {/* 5-Pillar Scorecard */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {report.engines.map((e) => (
          <div key={e.id} className="rounded-xl border border-slate-200/80 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-slate-800">{e.label}</span>
              <span className="text-xs font-extrabold text-indigo-600">{e.score}</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: `${e.score}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">{e.summary}</p>
          </div>
        ))}
      </div>

      {/* Highlights, Risks & 30-Day Actions */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
            <Sparkles className="size-3.5" /> {tr("Key Highlights")}
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
            {report.highlights.slice(0, 3).map((h, i) => (
              <li key={i} className="flex gap-1.5">
                <span className="text-emerald-600">•</span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
            <ShieldCheck className="size-3.5" /> {tr("Risks & Gaps")}
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
            {report.risks.length > 0 ? (
              report.risks.slice(0, 3).map((r, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="text-amber-600">•</span>
                  <span>{r}</span>
                </li>
              ))
            ) : (
              <li className="text-emerald-700">{tr("No critical reputation risks detected.")}</li>
            )}
          </ul>
        </div>

        <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-3.5">
          <p className="text-xs font-bold text-indigo-900">{tr("Recommended 30-Day Actions")}</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs text-slate-700">
            {report.nextActions.slice(0, 3).map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
        </div>
      </div>

      {/* Collapsible White-Label Agency Branding Drawer */}
      {showBranding && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-600">
            {tr("White-Label Client Export Branding")}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label={tr("Agency / Brand Name")}>
              <Input
                value={branding.agencyName}
                onChange={(e) => setBranding({ ...branding, agencyName: e.target.value })}
                placeholder="e.g. GrowthPulse Digital"
              />
            </Field>
            <Field label={tr("Report Tagline")}>
              <Input
                value={branding.agencyTagline}
                onChange={(e) => setBranding({ ...branding, agencyTagline: e.target.value })}
                placeholder="Executive Reputation Audit"
              />
            </Field>
            <Field label={tr("Prepared For (Client)")}>
              <Input
                value={branding.preparedFor}
                onChange={(e) => setBranding({ ...branding, preparedFor: e.target.value })}
                placeholder="e.g. Rahul Sharma, Founder"
              />
            </Field>
            <Field label={tr("Agency Website")}>
              <Input
                value={branding.agencyWebsite}
                onChange={(e) => setBranding({ ...branding, agencyWebsite: e.target.value })}
                placeholder="https://youragency.com"
              />
            </Field>
            <Field label={tr("Accent Hex Color")}>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={branding.accentColor}
                  onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })}
                  className="h-9 w-11 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                />
                <Input
                  value={branding.accentColor}
                  onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })}
                  placeholder="#4F46E5"
                />
              </div>
            </Field>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={branding.hideDepioroBranding}
                  onChange={(e) => setBranding({ ...branding, hideDepioroBranding: e.target.checked })}
                  className="size-4 rounded border-slate-300 text-indigo-600"
                />
                {tr("Hide DEPIORO AI footer branding")}
              </label>
            </div>
          </div>
          <div className="mt-3">
            <Field label={tr("Executive Summary Note (optional)")}>
              <Textarea
                value={branding.executiveNote}
                onChange={(e) => setBranding({ ...branding, executiveNote: e.target.value })}
                placeholder={tr("Add a personalized note for your client or management team...")}
                className="min-h-16 bg-white text-xs"
              />
            </Field>
          </div>
        </div>
      )}
    </Card>
  );
}
