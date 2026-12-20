import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileText, Mail, Palette, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Badge, Button, Card, Input, Select, Spinner, StatCard, cx, errorText, useToast } from "./ui";

function Label({ children }: { children: ReactNode }) {
  return <label className="mb-1 block text-xs font-medium text-slate-600">{children}</label>;
}
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";

interface WhiteLabelConfig {
  enabled: boolean;
  brandName: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceTheme: "LIGHT" | "SLATE" | "WARM";
  hideDepioroBranding: boolean;
  emailSenderName: string;
  emailSenderAddress: string;
  emailReplyTo: string;
  emailFooterText: string;
  supportUrl: string;
  pdfHeaderStyle: "EXECUTIVE_BANNER" | "MINIMAL_CLEAN" | "DARK_HEADER";
  pdfFooterNote: string;
  updatedAt: string;
}

interface WhiteLabelResponse {
  ok: boolean;
  config: WhiteLabelConfig;
  readiness: {
    score: number;
    grade: string;
    contrastRatio: number;
    contrastPass: boolean;
    readyForClientDelivery: boolean;
    checks: Array<{ key: string; label: string; passed: boolean; detail: string; weight: number }>;
  };
  cssTokens: Record<string, string>;
}

interface EmailPreviewResponse {
  ok: boolean;
  fromHeader: string;
  replyTo: string;
  subject: string;
  html: string;
}

export function AgencyWhiteLabelCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canEdit = can("workspace.edit");
  const qc = useQueryClient();
  const toast = useToast();

  const wlQ = useQuery({
    queryKey: ["agency-white-label", business.id],
    queryFn: () => api<WhiteLabelResponse>("/agency/white-label"),
  });

  const emailQ = useQuery({
    queryKey: ["agency-white-label-email", business.id],
    queryFn: () => api<EmailPreviewResponse>("/agency/white-label/preview-email"),
  });

  const [form, setForm] = useState<WhiteLabelConfig | null>(null);
  const [previewTab, setPreviewTab] = useState<"pdf" | "email" | "checks">("pdf");
  const [openingPdf, setOpeningPdf] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    if (wlQ.data?.config) {
      setForm(wlQ.data.config);
    }
  }, [wlQ.data]);

  const saveM = useMutation({
    mutationFn: (payload: Partial<WhiteLabelConfig>) =>
      api<WhiteLabelResponse>("/agency/white-label", { method: "PUT", body: payload }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agency-white-label", business.id] });
      qc.invalidateQueries({ queryKey: ["agency-white-label-email", business.id] });
      toast("White-label branding saved");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  async function handleOpenBrandedPdf() {
    setOpeningPdf(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/white-label/preview-pdf", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`PDF preview failed (${res.status})`);
      const html = await res.text();
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      toast("Branded PDF report opened — press Print / Save as PDF");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setOpeningPdf(false);
    }
  }

  async function handleExportCsv() {
    setExportingCsv(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/white-label/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-white-label.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("White-label audit CSV downloaded");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExportingCsv(false);
    }
  }

  if (wlQ.isLoading || !wlQ.data || !form) return <Spinner />;
  const { readiness, cssTokens } = wlQ.data;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="White-Label Readiness"
          value={`${readiness.score}/100 (${readiness.grade})`}
          hint={readiness.readyForClientDelivery ? "Ready for client delivery" : "Complete logo & sender setup"}
          tone="brand"
          icon={<ShieldCheck className="size-5" />}
        />
        <StatCard
          label="WCAG Primary Contrast"
          value={`${readiness.contrastRatio.toFixed(2)}:1`}
          hint={readiness.contrastPass ? "Accessible button & header contrast" : "Choose a darker primary color"}
          icon={<Palette className="size-5" />}
        />
        <StatCard
          label="Email Sender Identity"
          value={form.emailSenderAddress ? "Configured" : "Not Set"}
          hint={form.emailSenderAddress || "Add agency sender email"}
          icon={<Mail className="size-5" />}
        />
        <StatCard
          label="Platform Attribution"
          value={form.hideDepioroBranding ? "100% White-Label" : "Co-Branded"}
          hint={`PDF Style: ${form.pdfHeaderStyle.replace(/_/g, " ")}`}
          icon={<Sparkles className="size-5" />}
        />
      </div>

      {/* Main 2-Column Studio */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Brand Configuration Form */}
        <Card className="p-5 space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900">White-Label Brand Identity & Sender</h3>
              <p className="text-xs text-slate-500">
                Customize logo, colors, email sender identity, and A4 client PDF headers across your agency portfolio.
              </p>
            </div>
            <Badge color={form.enabled ? "green" : "slate"}>{form.enabled ? "Active" : "Paused"}</Badge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Agency Brand Name</Label>
              <Input
                value={form.brandName}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                disabled={!canEdit}
              />
            </div>
            <div>
              <Label>Tagline</Label>
              <Input
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                disabled={!canEdit}
              />
            </div>
            <div>
              <Label>Logo URL (PNG/JPEG/WebP)</Label>
              <Input
                placeholder="/api/images/..."
                value={form.logoUrl}
                onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                disabled={!canEdit}
              />
            </div>
            <div>
              <Label>Support Desk URL</Label>
              <Input
                placeholder="support.youragency.in"
                value={form.supportUrl}
                onChange={(e) => setForm({ ...form, supportUrl: e.target.value })}
                disabled={!canEdit}
              />
            </div>
          </div>

          {/* Color Palette */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(
              [
                ["primaryColor", "Primary Color"],
                ["secondaryColor", "Secondary Color"],
                ["accentColor", "Accent Color"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <Label>{label}</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form[key]}
                    disabled={!canEdit}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value.toUpperCase() })}
                    className="h-9 w-10 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5"
                  />
                  <Input
                    value={form[key]}
                    disabled={!canEdit}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Email Sender & PDF Settings */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>Email Sender Name</Label>
              <Input
                value={form.emailSenderName}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, emailSenderName: e.target.value })}
              />
            </div>
            <div>
              <Label>Email Sender Address</Label>
              <Input
                type="email"
                placeholder="reports@youragency.in"
                value={form.emailSenderAddress}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, emailSenderAddress: e.target.value })}
              />
            </div>
            <div>
              <Label>Reply-To Email</Label>
              <Input
                type="email"
                placeholder="support@youragency.in"
                value={form.emailReplyTo}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, emailReplyTo: e.target.value })}
              />
            </div>
            <div>
              <Label>PDF Header Style</Label>
              <Select
                value={form.pdfHeaderStyle}
                disabled={!canEdit}
                onChange={(e) =>
                  setForm({ ...form, pdfHeaderStyle: e.target.value as WhiteLabelConfig["pdfHeaderStyle"] })
                }
              >
                <option value="EXECUTIVE_BANNER">Executive Banner (Primary)</option>
                <option value="DARK_HEADER">Dark Executive Header</option>
                <option value="MINIMAL_CLEAN">Minimal Clean Border</option>
              </Select>
            </div>
            <div>
              <Label>Surface Theme</Label>
              <Select
                value={form.surfaceTheme}
                disabled={!canEdit}
                onChange={(e) =>
                  setForm({ ...form, surfaceTheme: e.target.value as WhiteLabelConfig["surfaceTheme"] })
                }
              >
                <option value="LIGHT">Pure Light</option>
                <option value="SLATE">Enterprise Slate</option>
                <option value="WARM">Warm Ivory</option>
              </Select>
            </div>
            <div>
              <Label>PDF Footer Note</Label>
              <Input
                value={form.pdfFooterNote}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, pdfFooterNote: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label>Email Footer Text</Label>
            <Input
              value={form.emailFooterText}
              disabled={!canEdit}
              onChange={(e) => setForm({ ...form, emailFooterText: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.hideDepioroBranding}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, hideDepioroBranding: e.target.checked })}
                className="rounded border-slate-300"
              />
              Hide &ldquo;Powered by DEPIORO AI&rdquo; on client PDFs & emails
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" loading={exportingCsv} onClick={handleExportCsv}>
                <Download className="size-3.5" /> Export Audit CSV
              </Button>
              <Button size="sm" variant="secondary" loading={openingPdf} onClick={handleOpenBrandedPdf}>
                <FileText className="size-3.5" /> Open Branded PDF
              </Button>
              {canEdit && (
                <Button
                  size="sm"
                  variant="brand"
                  loading={saveM.isPending}
                  onClick={() => saveM.mutate(form)}
                >
                  Save Branding
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Right: Live Preview & Readiness Checklist */}
        <Card className="p-5 space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900">Live Branded Preview</h3>
            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
              {(
                [
                  ["pdf", "PDF Card"],
                  ["email", "Email"],
                  ["checks", "Readiness"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreviewTab(id)}
                  className={cx(
                    "rounded-full px-2.5 py-1 transition",
                    previewTab === id ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {previewTab === "pdf" && (
            <div
              className="overflow-hidden rounded-xl border border-slate-200 shadow-sm"
              style={{ backgroundColor: cssTokens["--wl-surface"] }}
            >
              <div
                className="p-4"
                style={{
                  backgroundColor:
                    form.pdfHeaderStyle === "DARK_HEADER"
                      ? form.secondaryColor
                      : form.pdfHeaderStyle === "MINIMAL_CLEAN"
                        ? "#FFFFFF"
                        : form.primaryColor,
                  color:
                    form.pdfHeaderStyle === "MINIMAL_CLEAN"
                      ? form.secondaryColor
                      : form.pdfHeaderStyle === "DARK_HEADER"
                        ? "#FFFFFF"
                        : cssTokens["--wl-primary-fg"],
                  borderBottom:
                    form.pdfHeaderStyle === "MINIMAL_CLEAN" ? `3px solid ${form.primaryColor}` : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    {form.logoUrl ? (
                      <img src={form.logoUrl} alt={form.brandName} className="h-7 max-w-[140px] object-contain" />
                    ) : (
                      <p className="text-sm font-extrabold tracking-tight">{form.brandName}</p>
                    )}
                    <p className="mt-0.5 text-[11px] opacity-85">{form.tagline}</p>
                  </div>
                  <div className="text-right text-[11px]">
                    <p className="font-bold">Executive Brief</p>
                    <p className="opacity-80">Last 30 Days</p>
                  </div>
                </div>
              </div>
              <div className="p-4 space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <p className="text-[10px] uppercase text-slate-400">Health</p>
                    <p className="text-sm font-extrabold" style={{ color: form.primaryColor }}>
                      91/100
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <p className="text-[10px] uppercase text-slate-400">Revenue</p>
                    <p className="text-sm font-extrabold text-slate-900">₹1,84,500</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <p className="text-[10px] uppercase text-slate-400">Rating</p>
                    <p className="text-sm font-extrabold" style={{ color: form.accentColor }}>
                      4.8★
                    </p>
                  </div>
                </div>
                <div className="border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 flex items-center justify-between">
                  <span className="truncate">{form.pdfFooterNote}</span>
                  {!form.hideDepioroBranding && <span className="shrink-0 text-slate-400">Powered by DEPIORO AI</span>}
                </div>
              </div>
            </div>
          )}

          {previewTab === "email" && (
            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <p>
                  <span className="font-semibold text-slate-500">From:</span>{" "}
                  <span className="font-mono text-slate-800">{emailQ.data?.fromHeader || form.emailSenderName}</span>
                </p>
                <p>
                  <span className="font-semibold text-slate-500">Reply-To:</span>{" "}
                  <span className="font-mono text-slate-800">{emailQ.data?.replyTo || "—"}</span>
                </p>
                <p>
                  <span className="font-semibold text-slate-500">Subject:</span>{" "}
                  <span className="text-slate-800">{emailQ.data?.subject || `${form.brandName} Growth Report`}</span>
                </p>
              </div>
              <div
                className="rounded-xl border border-slate-200 p-4 text-xs"
                style={{ borderTopWidth: 4, borderTopColor: form.primaryColor }}
              >
                <p className="font-bold text-slate-900">{form.brandName}</p>
                <p className="mt-1 text-slate-600">
                  Your automated monthly client reports, alerts, and invites will carry this sender identity and brand
                  palette.
                </p>
                <p className="mt-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                  {form.emailFooterText}
                  {!form.hideDepioroBranding && " · Powered by DEPIORO AI"}
                </p>
              </div>
            </div>
          )}

          {previewTab === "checks" && (
            <div className="space-y-2">
              {readiness.checks.map((c) => (
                <div
                  key={c.key}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                >
                  <div className="flex items-start gap-2">
                    {c.passed ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0 text-amber-500" />
                    )}
                    <div>
                      <p className="font-semibold text-slate-900">{c.label}</p>
                      <p className="text-[11px] text-slate-500">{c.detail}</p>
                    </div>
                  </div>
                  <Badge color={c.passed ? "green" : "amber"}>{c.weight} pts</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
