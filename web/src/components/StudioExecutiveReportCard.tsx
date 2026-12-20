import { useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronDown, ChevronUp, Copy, Download, FileText, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Input, Spinner, cx, errorText, useToast } from "./ui";
import { api, csrfStore, tokenStore, apiFetch } from "../lib/api";

interface StudioHealthPillar {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

interface DistributionRow {
  key: string;
  label: string;
  count: number;
  sharePct: number;
}

interface WeeklyVelocityBucket {
  weekLabel: string;
  startDate: string;
  totalCreated: number;
  published: number;
}

interface StudioExecutiveReport {
  businessName: string;
  city: string | null;
  category: string | null;
  windowDays: 7 | 30 | 90;
  generatedAt: string;
  health: {
    score: number;
    grade: "A" | "B" | "C" | "D";
    pillars: StudioHealthPillar[];
  };
  totals: {
    totalAssetsCreated: number;
    totalPublished: number;
    totalScheduled: number;
    totalDrafts: number;
    totalFailed: number;
    publishSuccessRatePct: number;
    weeklyPublishedAvg: number;
    aiAssistedPct: number;
  };
  channels: {
    social: { total: number; published: number; scheduled: number; drafts: number; failed: number };
    gbp: { total: number; posted: number; scheduled: number; failed: number };
    whatsapp: { total: number; sent: number; drafts: number; messagesDelivered: number; messagesFailed: number };
  };
  brandAlignment: {
    dnaCompletenessScore: number;
    dnaGrade: string;
    avgCaptionBrandScore: number | null;
    auditedPosts: number;
  };
  approvalHealth: {
    inReview: number;
    overdueInReview: number;
    approved: number;
    changesRequested: number;
    slaHours: number;
  };
  studioActivity: {
    totalEvents: number;
    byAction: Record<string, number>;
  };
  pillarMix: DistributionRow[];
  languageMix: DistributionRow[];
  weeklyVelocity: WeeklyVelocityBucket[];
  recommendations: string[];
}

interface StudioReportResponse {
  report: StudioExecutiveReport;
  windows: number[];
  markdown: string;
}

const GRADE_COLOR = { A: "green", B: "blue", C: "amber", D: "red" } as const;

export function StudioExecutiveReportCard() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [agencyName, setAgencyName] = useState("");
  const [preparedFor, setPreparedFor] = useState("");
  const [notes, setNotes] = useState("");
  const [exporting, setExporting] = useState<string | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["ai-studio-report", days],
    queryFn: () => api<StudioReportResponse>(`/ai/studio-report?days=${days}`),
  });

  const report = data?.report;

  const downloadExport = async (output: "print-html" | "csv" | "markdown") => {
    setExporting(output);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = tokenStore.get();
      const csrf = csrfStore.get();
      if (token) headers.Authorization = `Bearer ${token}`;
      if (csrf) headers["X-CSRF-Token"] = csrf;

      const res = await apiFetch("/api/ai/studio-report/export", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          days,
          output,
          agencyName: agencyName.trim() || undefined,
          preparedFor: preparedFor.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const ext = output === "csv" ? "csv" : output === "markdown" ? "md" : "html";
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-studio-report-${days}d.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      toast(`Downloaded ${output.toUpperCase()} report`);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(null);
    }
  };

  const maxBucket = Math.max(1, ...(report?.weeklyVelocity.map((w) => Math.max(w.totalCreated, w.published)) ?? [1]));

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <BarChart3 className="size-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900">Content Performance &amp; Studio Executive Report</h2>
              {report && (
                <Badge color={GRADE_COLOR[report.health.grade]}>
                  {report.health.score}/100 · Grade {report.health.grade}
                </Badge>
              )}
              {report && report.approvalHealth.overdueInReview > 0 && (
                <Badge color="red">{report.approvalHealth.overdueInReview} SLA overdue</Badge>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Cross-channel output analytics (Social, GBP, WhatsApp), Brand DNA alignment, content mix health &amp; white-label export
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
            {([7, 30, 90] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={cx("rounded-md px-2 py-1 transition", days === w ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}
              >
                {w}d
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={cx("size-3.5", isFetching && "animate-spin")} />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            {open ? "Hide" : "Open Report"}
          </Button>
        </div>
      </div>

      {open && (
        <div className="mt-5 space-y-5 border-t border-slate-100 pt-5">
          {isLoading || !report ? (
            <Spinner />
          ) : (
            <>
              {/* Top KPIs */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Assets Created ({days}d)</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{report.totals.totalAssetsCreated}</p>
                  <p className="text-xs text-slate-500">
                    {report.totals.totalPublished} published · {report.totals.totalScheduled} scheduled · {report.totals.totalDrafts} drafts
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Weekly Velocity</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{report.totals.weeklyPublishedAvg}/wk</p>
                  <p className="text-xs text-slate-500">
                    {report.totals.publishSuccessRatePct}% publish success · {report.totals.aiAssistedPct}% AI-assisted
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Brand DNA Alignment</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{report.brandAlignment.dnaCompletenessScore}%</p>
                  <p className="text-xs text-slate-500">
                    Grade {report.brandAlignment.dnaGrade}
                    {report.brandAlignment.avgCaptionBrandScore !== null
                      ? ` · Avg caption ${report.brandAlignment.avgCaptionBrandScore}%`
                      : " · No audited posts yet"}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Approval &amp; Studio Ops</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{report.approvalHealth.inReview} in review</p>
                  <p className="text-xs text-slate-500">
                    {report.approvalHealth.overdueInReview} overdue ({report.approvalHealth.slaHours}h SLA) · {report.studioActivity.totalEvents} studio actions
                  </p>
                </div>
              </div>

              {/* 5-Pillar Health Breakdown & Cross-Channel Output */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">5-Pillar Studio Health Breakdown</h3>
                  <div className="mt-3 space-y-3">
                    {report.health.pillars.map((p) => {
                      const pct = Math.round((p.points / p.maxPoints) * 100);
                      return (
                        <div key={p.key}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800">{p.label}</span>
                            <span className="font-semibold text-slate-900">
                              {p.points}/{p.maxPoints}
                            </span>
                          </div>
                          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cx("h-full rounded-full", pct >= 80 ? "bg-emerald-500" : pct >= 55 ? "bg-brand-600" : "bg-amber-500")}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">{p.detail}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-900">Cross-Channel Output</h3>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <p className="text-[11px] font-medium text-slate-500">IG / Facebook</p>
                        <p className="mt-0.5 text-lg font-bold text-slate-900">{report.channels.social.total}</p>
                        <p className="text-[11px] text-emerald-700">{report.channels.social.published} live</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <p className="text-[11px] font-medium text-slate-500">Google Profile</p>
                        <p className="mt-0.5 text-lg font-bold text-slate-900">{report.channels.gbp.total}</p>
                        <p className="text-[11px] text-emerald-700">{report.channels.gbp.posted} posted</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5">
                        <p className="text-[11px] font-medium text-slate-500">WhatsApp</p>
                        <p className="mt-0.5 text-lg font-bold text-slate-900">{report.channels.whatsapp.total}</p>
                        <p className="text-[11px] text-emerald-700">{report.channels.whatsapp.messagesDelivered} msgs</p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-900">Output Velocity Trend</h3>
                    <div className="mt-3 flex items-end gap-2">
                      {report.weeklyVelocity.map((w) => (
                        <div key={w.weekLabel} className="flex flex-1 flex-col items-center gap-1">
                          <div className="flex h-20 w-full items-end justify-center gap-1">
                            <div
                              className="w-3 rounded-t bg-slate-300"
                              style={{ height: `${Math.max(6, Math.round((w.totalCreated / maxBucket) * 100))}%` }}
                              title={`Created: ${w.totalCreated}`}
                            />
                            <div
                              className="w-3 rounded-t bg-brand-600"
                              style={{ height: `${Math.max(6, Math.round((w.published / maxBucket) * 100))}%` }}
                              title={`Published: ${w.published}`}
                            />
                          </div>
                          <span className="text-[10px] font-medium text-slate-500">{w.weekLabel}</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">Gray: Created · Purple: Published / Sent</p>
                  </div>
                </div>
              </div>

              {/* Content Mix & Recommendations */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">Content Pillar &amp; Language Mix</h3>
                  {report.pillarMix.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">No social posts recorded in the last {days} days yet.</p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {report.pillarMix.map((m) => (
                        <div key={m.key} className="flex items-center justify-between text-xs">
                          <span className="text-slate-700">{m.label}</span>
                          <span className="font-semibold text-slate-900">
                            {m.count} ({m.sharePct}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {report.languageMix.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                      {report.languageMix.map((l) => (
                        <Badge key={l.key} color="gray">
                          {l.label}: {l.sharePct}%
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Sparkles className="size-4 text-brand-600" /> Executive Recommendations
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-xs text-slate-700">
                    {report.recommendations.map((rec, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-bold text-brand-600">{i + 1}.</span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* White-Label Export Bar */}
              <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-4">
                <h3 className="text-sm font-semibold text-slate-900">White-Label Executive Export</h3>
                <p className="text-xs text-slate-500">Optional agency/consultant branding for client-ready printable HTML/PDF, CSV, or Markdown reports</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <Input value={agencyName} onChange={(e) => setAgencyName(e.target.value)} placeholder="Agency / Studio name (optional)" />
                  <Input value={preparedFor} onChange={(e) => setPreparedFor(e.target.value)} placeholder="Prepared for (optional)" />
                  <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Executive summary note (optional)" />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => downloadExport("print-html")} loading={exporting === "print-html"}>
                    <FileText className="size-3.5" /> Printable HTML / PDF
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => downloadExport("csv")} loading={exporting === "csv"}>
                    <Download className="size-3.5" /> Export CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      if (data?.markdown) {
                        navigator.clipboard.writeText(data.markdown);
                        toast("Markdown report copied");
                      }
                    }}
                  >
                    <Copy className="size-3.5" /> Copy Markdown
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
