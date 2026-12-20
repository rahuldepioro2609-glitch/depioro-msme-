import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, FileText, Printer, RefreshCw, SlidersHorizontal, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Spinner, Textarea, Toggle, cx, errorText, useToast } from "./ui";

interface ExecutiveScoreDimension {
  key: string;
  label: string;
  score: number;
  weightPct: number;
  summary: string;
}

interface LocalSeoExecutiveReportPayload {
  report: {
    generatedAt: string;
    executiveScore: number;
    executiveGrade: "A+" | "A" | "B" | "C" | "D";
    executiveLabel: string;
    scoreBreakdown: ExecutiveScoreDimension[];
    highlights: string[];
    risks: string[];
    business: {
      name: string;
      city: string | null;
      category: string | null;
    };
    audit: { score: number; passedChecks: number; totalChecks: number };
    citations: { healthScore: number; needsFixCount: number };
    schema: { score: number; schemaType: string };
    geoGrid: { latestSolv: number; latestGridSize: number } | null;
    keywords: { total: number; top3: number; avgRank: number | null };
    actionPlan: { completedTasks: number; totalTasks: number; completionPct: number };
  };
}

const ACCENT_PRESETS = ["#4F46E5", "#0EA5E9", "#10B981", "#F59E0B", "#E11D48", "#0F172A"];

export function LocalSeoExecutiveReportCard() {
  const toast = useToast();
  const [showBranding, setShowBranding] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [branding, setBranding] = useState({
    agencyName: "",
    agencyTagline: "",
    agencyWebsite: "",
    accentColor: "#4F46E5",
    preparedFor: "",
    executiveNote: "",
    hideDepioroBranding: false,
  });

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["local-seo-executive-report"],
    queryFn: () => api<LocalSeoExecutiveReportPayload>("/ai/local-seo/executive-report"),
  });

  const fetchExportPayload = async (format: "html" | "md") => {
    const token = tokenStore.get();
    const res = await apiFetch("/api/ai/local-seo/executive-report/export", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        format,
        branding: {
          agencyName: branding.agencyName || undefined,
          agencyTagline: branding.agencyTagline || undefined,
          agencyWebsite: branding.agencyWebsite || undefined,
          accentColor: branding.accentColor || undefined,
          preparedFor: branding.preparedFor || undefined,
          executiveNote: branding.executiveNote || undefined,
          hideDepioroBranding: branding.hideDepioroBranding,
        },
      }),
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => "Export failed");
      throw new Error(msg || "Export failed");
    }
    return res.text();
  };

  const handleDownload = async (format: "html" | "md") => {
    setExporting(format);
    try {
      const content = await fetchExportPayload(format);
      const mime = format === "html" ? "text/html;charset=utf-8" : "text/markdown;charset=utf-8";
      const slug =
        (data?.report.business.name ?? "business")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "business";
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-local-seo-executive-report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast(format === "html" ? tr("White-label HTML report downloaded") : tr("Markdown executive report downloaded"), "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(null);
    }
  };

  const handlePrintPdf = async () => {
    setExporting("print");
    try {
      const html = await fetchExportPayload("html");
      const win = window.open("", "_blank", "noopener,noreferrer");
      if (!win) {
        toast(tr("Pop-up blocked. Use Download HTML and print from your browser."), "error");
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          // User can trigger browser print manually
        }
      }, 250);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(null);
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const { report } = data;
  const gradeColor =
    report.executiveScore >= 80 ? "green" : report.executiveScore >= 65 ? "brand" : report.executiveScore >= 50 ? "amber" : "red";

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("Executive Local SEO Report & White-Label Export")}</h2>
            <Badge color={gradeColor}>
              {report.executiveScore}/100 · {tr("Grade")} {report.executiveGrade}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {report.executiveLabel} · {tr("Unified 6-engine client report across Audit, Citations, Schema, Geo-Grid, Keywords & Competitors.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button size="sm" variant="ghost" onClick={() => refetch()} loading={isFetching}>
            <RefreshCw className="size-3.5" /> {tr("Refresh")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setShowBranding((v) => !v)}>
            <SlidersHorizontal className="size-3.5" /> {tr("White-Label")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleDownload("md")} loading={exporting === "md"}>
            <Download className="size-3.5" /> MD
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleDownload("html")} loading={exporting === "html"}>
            <Download className="size-3.5" /> HTML
          </Button>
          <Button size="sm" onClick={handlePrintPdf} loading={exporting === "print"}>
            <Printer className="size-3.5" /> {tr("Print / PDF")}
          </Button>
        </div>
      </div>

      {showBranding && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {tr("White-Label Agency & Client Branding")}
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span>{tr("Hide DEPIORO AI footer")}</span>
              <Toggle
                checked={branding.hideDepioroBranding}
                onChange={(v) => setBranding((b) => ({ ...b, hideDepioroBranding: v }))}
              />
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label={tr("Agency / Brand Name")}>
              <Input
                placeholder="DEPIORO AI"
                value={branding.agencyName}
                onChange={(e) => setBranding((b) => ({ ...b, agencyName: e.target.value }))}
              />
            </Field>
            <Field label={tr("Prepared For (Client Name)")}>
              <Input
                placeholder={tr("e.g. Store Owner / Management")}
                value={branding.preparedFor}
                onChange={(e) => setBranding((b) => ({ ...b, preparedFor: e.target.value }))}
              />
            </Field>
            <Field label={tr("Agency Website (optional)")}>
              <Input
                placeholder="https://youragency.com"
                value={branding.agencyWebsite}
                onChange={(e) => setBranding((b) => ({ ...b, agencyWebsite: e.target.value }))}
              />
            </Field>
            <Field label={tr("Report Tagline")}>
              <Input
                placeholder={tr("Local SEO Performance & Growth Report")}
                value={branding.agencyTagline}
                onChange={(e) => setBranding((b) => ({ ...b, agencyTagline: e.target.value }))}
              />
            </Field>
            <Field label={tr("Brand Accent Color")}>
              <div className="flex items-center gap-1.5">
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => setBranding((b) => ({ ...b, accentColor: hex }))}
                    className={cx(
                      "size-6 rounded-full border-2 transition",
                      branding.accentColor.toUpperCase() === hex ? "scale-110 border-slate-900" : "border-white shadow-sm",
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <Input
                  value={branding.accentColor}
                  onChange={(e) => setBranding((b) => ({ ...b, accentColor: e.target.value }))}
                  className="ml-1 h-8 w-24 font-mono text-xs"
                />
              </div>
            </Field>
            <Field label={tr("Executive Note (optional)")} className="sm:col-span-2 lg:col-span-3">
              <Textarea
                rows={2}
                placeholder={tr("Add a custom monthly summary or next-step note for the client...")}
                value={branding.executiveNote}
                onChange={(e) => setBranding((b) => ({ ...b, executiveNote: e.target.value }))}
              />
            </Field>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {report.scoreBreakdown.map((dim) => (
          <div key={dim.key} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">{dim.label}</span>
              <span className="font-bold text-slate-900">{dim.score}/100</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={cx(
                  "h-full rounded-full transition-all",
                  dim.score >= 75 ? "bg-emerald-500" : dim.score >= 50 ? "bg-brand-500" : "bg-amber-500",
                )}
                style={{ width: `${dim.score}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span className="truncate">{dim.summary}</span>
              <span className="shrink-0 font-medium text-slate-400">{dim.weightPct}%</span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <Sparkles className="size-3.5" /> {tr("Key Wins & Highlights")}
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
            {(report.highlights.length > 0
              ? report.highlights
              : [tr("Initial baseline captured; complete Week 1 quick wins to boost visibility.")]
            ).map((h, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <AlertTriangle className="size-3.5" /> {tr("Priority Risks & Gaps")}
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
            {(report.risks.length > 0 ? report.risks : [tr("No critical Local SEO risks detected.")]).map((r, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
