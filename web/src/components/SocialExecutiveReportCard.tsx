import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, Download, FileText, Printer, Sliders } from "lucide-react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { Badge, Button, Card, Input, useToast } from "./ui";

interface SocialPillar {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  pct: number;
  summary: string;
}

interface SocialExecutiveReportResponse {
  generatedAt: string;
  businessName: string;
  city: string | null;
  windowDays: number;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  pillars: SocialPillar[];
  kpis: {
    publishedCount: number;
    scheduledCount: number;
    failedCount: number;
    totalReach: number;
    totalEngagements: number;
    avgEngagementRatePct: number;
    reachDeltaPct: number;
    inboxResponseRatePct: number;
    inboxHighIntentLeads: number;
    evergreenRecycledCount: number;
  };
  highlights: string[];
  risks: string[];
  nextActions: string[];
}

export function SocialExecutiveReportCard() {
  const toast = useToast();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [showBranding, setShowBranding] = useState(false);
  const [agencyName, setAgencyName] = useState("DEPIORO AI");
  const [accentColor, setAccentColor] = useState("#7657F6");
  const [executiveNote, setExecutiveNote] = useState("");
  const [hideDepioroBranding, setHideDepioroBranding] = useState(false);
  const [exporting, setExporting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["meta-social-executive-report", days],
    queryFn: () => api<SocialExecutiveReportResponse>(`/meta-social/executive-report?days=${days}`),
  });

  const exportReport = async (format: "html" | "md" | "print") => {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/meta-social/executive-report/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          days,
          format: format === "md" ? "md" : "html",
          branding: { agencyName, accentColor, executiveNote, hideDepioroBranding },
        }),
      });
      if (!res.ok) throw new Error("Export failed");
      const text = await res.text();

      if (format === "print") {
        const win = window.open("", "_blank", "noopener,noreferrer");
        if (win) {
          win.document.open();
          win.document.write(text);
          win.document.close();
          setTimeout(() => win.print(), 250);
        }
        toast("Opened print/PDF view", "success");
        return;
      }

      const blob = new Blob([text], {
        type: format === "md" ? "text/markdown;charset=utf-8" : "text/html;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-social-executive-report-${days}d.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast(`Exported ${format.toUpperCase()} executive report`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Export failed", "error");
    } finally {
      setExporting(false);
    }
  };

  const gradeColor =
    data?.grade === "A+" || data?.grade === "A"
      ? "green"
      : data?.grade === "B"
        ? "indigo"
        : data?.grade === "C"
          ? "amber"
          : "red";

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Social Media Executive Report & White-Label Export
            </h3>
            {data && (
              <Badge color={gradeColor}>
                {data.overallScore}/100 · Grade {data.grade}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Unified 5-pillar executive scorecard synthesizing Meta security, queue health, reach ROI, inbox triage, and evergreen optimization — ready for client PDF/HTML/Markdown delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                days === d
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {d}d
            </button>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setShowBranding((v) => !v)}>
            <Sliders className="w-3.5 h-3.5 mr-1" /> White-Label
          </Button>
          <Button size="sm" variant="brand" onClick={() => exportReport("print")} disabled={exporting}>
            <Printer className="w-3.5 h-3.5 mr-1" /> Print / PDF
          </Button>
          <Button size="sm" variant="secondary" onClick={() => exportReport("html")} disabled={exporting}>
            <Download className="w-3.5 h-3.5 mr-1" /> HTML
          </Button>
          <Button size="sm" variant="secondary" onClick={() => exportReport("md")} disabled={exporting}>
            <FileText className="w-3.5 h-3.5 mr-1" /> MD
          </Button>
        </div>
      </div>

      {showBranding && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Agency / Brand Name</label>
            <Input value={agencyName} onChange={(e) => setAgencyName(e.target.value)} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Accent Hex Color</label>
            <Input value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Executive Note</label>
            <Input
              placeholder="Optional client commentary"
              value={executiveNote}
              onChange={(e) => setExecutiveNote(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={hideDepioroBranding}
              onChange={(e) => setHideDepioroBranding(e.target.checked)}
              className="rounded border-slate-300 text-brand-600"
            />
            Hide Depioro Footer
          </label>
        </div>
      )}

      {isLoading || !data ? (
        <div className="text-xs text-slate-500">Compiling 5-pillar social executive scorecard…</div>
      ) : (
        <>
          {/* 5-Pillar Scorecard */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {data.pillars.map((p) => (
              <div
                key={p.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 bg-slate-50/50 dark:bg-slate-900/30"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span className="truncate">{p.label}</span>
                  <span>
                    {p.score}/{p.maxScore}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${p.pct}%` }} />
                </div>
                <div className="text-[11px] text-slate-500 leading-snug">{p.summary}</div>
              </div>
            ))}
          </div>

          {/* Highlights & Next Actions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-1">
              <div className="font-semibold text-emerald-800 dark:text-emerald-300">Highlights</div>
              {data.highlights.length ? (
                data.highlights.map((h, i) => (
                  <div key={i} className="text-emerald-900/90 dark:text-emerald-200">
                    • {h}
                  </div>
                ))
              ) : (
                <div className="text-slate-500">Publish and sync insights to surface highlights.</div>
              )}
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-1">
              <div className="font-semibold text-amber-800 dark:text-amber-300">Priority Next Actions</div>
              {[...data.risks, ...data.nextActions].slice(0, 4).map((a, i) => (
                <div key={i} className="text-amber-900/90 dark:text-amber-200">
                  • {a}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
