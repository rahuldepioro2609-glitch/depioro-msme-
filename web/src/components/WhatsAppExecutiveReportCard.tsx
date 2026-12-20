import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, FileText, Palette, Printer, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Spinner, Textarea, cx, errorText, useToast } from "./ui";
import { api, tokenStore, apiFetch } from "../lib/api";

interface CommPillar {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  pct: number;
  summary: string;
}

interface CommExecutiveReportData {
  generatedAt: string;
  businessName: string;
  city: string | null;
  windowDays: number;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  pillars: CommPillar[];
  kpis: {
    totalOutbound: number;
    deliveryRatePct: number;
    replyRatePct: number;
    attributedRevenuePaise: number;
    estimatedSpendPaise: number;
    roiMultiple: number;
    complianceScore: number;
    optOutCount: number;
    activeChatbotFlows: number;
    activeTransactionalTriggers: number;
    commerceReadinessScore: number;
    inboxActive24hWindows: number;
  };
  channels: Array<{
    channel: string;
    sent: number;
    failed: number;
    deliveryRatePct: number;
    estimatedSpendPaise: number;
  }>;
  topCampaigns: Array<{
    id: string;
    name: string;
    channel: string;
    sentCount: number;
    attributedOrders: number;
    attributedRevenuePaise: number;
    roiMultiple: number;
  }>;
  highlights: string[];
  risks: string[];
  nextActions: string[];
  branding: {
    agencyName: string;
    accentColor: string;
    executiveNote: string;
    hideDepioroBranding: boolean;
  };
}

function inr(paise: number): string {
  return `₹${(Math.round(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function WhatsAppExecutiveReportCard() {
  const toast = useToast();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [showBranding, setShowBranding] = useState(false);
  const [agencyName, setAgencyName] = useState("DEPIORO AI");
  const [accentColor, setAccentColor] = useState("#128C7E");
  const [executiveNote, setExecutiveNote] = useState("");
  const [hideDepioroBranding, setHideDepioroBranding] = useState(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["whatsapp-executive-report", days],
    queryFn: () => api<CommExecutiveReportData>(`/whatsapp/executive-report?days=${days}`),
  });

  const exportReport = useMutation({
    mutationFn: async (mode: "print" | "html" | "markdown") => {
      const format = mode === "markdown" ? "markdown" : "html";
      const token = tokenStore.get();
      const res = await apiFetch("/api/whatsapp/executive-report/export", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          days,
          format,
          branding: {
            agencyName,
            accentColor,
            executiveNote,
            hideDepioroBranding,
          },
        }),
      });
      if (!res.ok) {
        throw new Error(`Export failed (${res.status})`);
      }
      const text = await res.text();
      if (mode === "print") {
        const win = window.open("", "_blank", "noopener,noreferrer");
        if (!win) throw new Error("Popup blocked — allow popups to print PDF.");
        win.document.open();
        win.document.write(text);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 300);
        return mode;
      }
      const blob = new Blob([text], {
        type: format === "markdown" ? "text/markdown;charset=utf-8" : "text/html;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `comm-executive-report-${days}d.${format === "markdown" ? "md" : "html"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return mode;
    },
    onSuccess: (mode) => {
      toast(
        mode === "print"
          ? "Print/PDF view opened"
          : mode === "markdown"
            ? "Markdown report downloaded"
            : "White-label HTML report downloaded",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <Card className="p-6">
        <Spinner />
      </Card>
    );
  }

  const dashOffset = Math.round(251.2 * (1 - data.overallScore / 100));
  const gradeColor =
    data.overallScore >= 80
      ? "green"
      : data.overallScore >= 65
        ? "blue"
        : data.overallScore >= 50
          ? "amber"
          : "red";

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <svg width="84" height="84" viewBox="0 0 100 100" className="shrink-0">
              <circle cx="50" cy="50" r="40" fill="none" stroke="#e2e8f0" strokeWidth="10" />
              <circle
                cx="50"
                cy="50"
                r="40"
                fill="none"
                stroke={accentColor}
                strokeWidth="10"
                strokeDasharray="251.2"
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                transform="rotate(-90 50 50)"
              />
              <text x="50" y="48" textAnchor="middle" fontSize="22" fontWeight="700" fill="#0f172a">
                {data.overallScore}
              </text>
              <text x="50" y="65" textAnchor="middle" fontSize="12" fontWeight="600" fill={accentColor}>
                {data.grade}
              </text>
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">Executive Communication Report</h2>
                <Badge color={gradeColor}>Grade {data.grade}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Unified 5-pillar WhatsApp, SMS &amp; Voice executive scorecard for {data.businessName}
                {data.city ? ` (${data.city})` : ""} · Last {data.windowDays} days
              </p>
              <div className="mt-2 inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
                {([7, 30, 90] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setDays(w)}
                    className={cx(
                      "rounded-md px-3 py-1 transition",
                      days === w ? "bg-white text-slate-900 shadow-sm" : "text-slate-600",
                    )}
                  >
                    {w}d
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setShowBranding((s) => !s)}>
              <Palette className="size-3.5" /> White-Label Branding
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => exportReport.mutate("markdown")}
              loading={exportReport.isPending && exportReport.variables === "markdown"}
            >
              <FileText className="size-3.5" /> Markdown
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => exportReport.mutate("html")}
              loading={exportReport.isPending && exportReport.variables === "html"}
            >
              <Download className="size-3.5" /> HTML
            </Button>
            <Button
              size="sm"
              onClick={() => exportReport.mutate("print")}
              loading={exportReport.isPending && exportReport.variables === "print"}
            >
              <Printer className="size-3.5" /> Print / PDF
            </Button>
          </div>
        </div>

        {showBranding && (
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
            <Field label="Agency / Preparer Name">
              <Input
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                maxLength={64}
                placeholder="e.g. Malwa Growth Agency"
              />
            </Field>
            <Field label="Brand Accent Color (#RRGGBB)">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : "#128C7E"}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                />
                <Input
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  maxLength={7}
                  placeholder="#128C7E"
                />
              </div>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Executive Summary Note (optional)">
                <Textarea
                  value={executiveNote}
                  onChange={(e) => setExecutiveNote(e.target.value)}
                  maxLength={400}
                  className="min-h-16"
                  placeholder="Optional note shown at the top of the exported client report..."
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={hideDepioroBranding}
                onChange={(e) => setHideDepioroBranding(e.target.checked)}
                className="size-4 rounded border-slate-300"
              />
              Hide &ldquo;Powered by DEPIORO AI&rdquo; footer (full white-label agency mode)
            </label>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Delivery Rate ({days}d)</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{data.kpis.deliveryRatePct}%</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.kpis.totalOutbound.toLocaleString("en-IN")} outbound msgs
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Customer Reply Rate</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{data.kpis.replyRatePct}%</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.kpis.inboxActive24hWindows} active 24h windows
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Attributed Broadcast Revenue</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {inr(data.kpis.attributedRevenuePaise)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.kpis.roiMultiple}x ROAS · {inr(data.kpis.estimatedSpendPaise)} est. spend
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Compliance &amp; Commerce</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{data.kpis.complianceScore}/100</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.kpis.optOutCount} STOP opt-outs · Commerce {data.kpis.commerceReadinessScore}/100
          </p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="size-4 text-emerald-600" /> 5-Pillar Communication Health Scorecard
          </h3>
          <Button size="sm" variant="secondary" onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
        </div>
        <div className="space-y-3">
          {data.pillars.map((p) => (
            <div key={p.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                <span>{p.label}</span>
                <span>
                  {p.score}/{p.maxScore} ({p.pct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${p.pct}%`, backgroundColor: accentColor }}
                />
              </div>
              <p className="text-xs text-slate-500">{p.summary}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Sparkles className="size-4 text-emerald-600" /> Key Highlights
          </h3>
          {data.highlights.length ? (
            <ul className="space-y-2 text-xs text-slate-700">
              {data.highlights.map((h, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">
              Send broadcasts or enable automations to generate executive highlights.
            </p>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertTriangle className="size-4 text-amber-500" /> Risks &amp; Priority Next Actions
          </h3>
          {data.risks.length || data.nextActions.length ? (
            <ul className="space-y-2 text-xs text-slate-700">
              {data.risks.map((r, i) => (
                <li key={`r-${i}`} className="flex items-start gap-2 text-red-700">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-red-500" />
                  <span>{r}</span>
                </li>
              ))}
              {data.nextActions.map((a, i) => (
                <li key={`a-${i}`} className="flex items-start gap-2">
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-slate-400" />
                  <span>{a}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-emerald-700">All communication pillars are healthy.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
