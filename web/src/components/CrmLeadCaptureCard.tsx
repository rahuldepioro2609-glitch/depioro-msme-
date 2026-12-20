import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  MapPin,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Send,
  Sparkles,
  Store,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, post, put, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, Textarea, errorText, useToast } from "./ui";

type CaptureChannel = "WEB_FORM" | "MICROSITE" | "WHATSAPP" | "GBP" | "LEAD_ADS";

interface CaptureConfig {
  enabled: boolean;
  autoCreateCustomer: boolean;
  notifyOwner: boolean;
  dedupeOpenLeads: boolean;
  defaultStageSlug: string;
  webhookSecret: string;
  channels: Record<CaptureChannel, { enabled: boolean; defaultTags: string[] }>;
}

interface CaptureChannelMetric {
  channel: CaptureChannel;
  label: string;
  enabled: boolean;
  totalLeads: number;
  openLeads: number;
  wonLeads: number;
  conversionRatePct: number;
  pipelineValuePaise: number;
  wonValuePaise: number;
}

interface CaptureResponse {
  config: CaptureConfig;
  stages: Array<{ id: string; name: string; slug: string; color: string }>;
  summary: {
    totalCapturedLeads: number;
    last30DaysCaptured: number;
    totalCapturedValuePaise: number;
    overallConversionPct: number;
    channels: CaptureChannelMetric[];
  };
  snippets: {
    micrositeUrl: string;
    webFormEndpoint: string;
    webhookEndpoint: string;
    htmlFormSnippet: string;
    webhookCurlExample: string;
  };
  recentCaptured: Array<{
    id: string;
    name: string;
    phone: string | null;
    source: string;
    status: string;
    estimatedValuePaise: number;
    tags: string[];
    createdAt: string;
    stage: { name: string; color: string };
  }>;
}

const CHANNEL_ICON: Record<CaptureChannel, typeof Globe> = {
  WEB_FORM: Globe,
  MICROSITE: Store,
  WHATSAPP: MessageCircle,
  GBP: MapPin,
  LEAD_ADS: Megaphone,
};

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function CrmLeadCaptureCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const { data, isLoading } = useQuery({
    queryKey: ["crm-capture"],
    queryFn: () => api<CaptureResponse>("/crm/capture"),
  });

  const [draft, setDraft] = useState<CaptureConfig | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [snippetTab, setSnippetTab] = useState<"html" | "curl">("html");
  const [testForm, setTestForm] = useState({
    channel: "LEAD_ADS" as CaptureChannel,
    name: "",
    phone: "",
    email: "",
    productInterest: "",
    estimatedValueInr: "15000",
    utmCampaign: "local_promo",
  });

  useEffect(() => {
    if (data?.config && !draft) {
      setDraft(data.config);
    }
  }, [data?.config, draft]);

  const activeCfg = draft ?? data?.config;

  const saveConfig = useMutation({
    mutationFn: (payload: Record<string, unknown>) => put<{ config: CaptureConfig }>("/crm/capture/config", payload),
    onSuccess: (res) => {
      setDraft(res.config);
      qc.invalidateQueries({ queryKey: ["crm-capture"] });
      toast(tr("Lead capture settings saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const testCapture = useMutation({
    mutationFn: () =>
      post<{ deduplicated: boolean }>("/crm/capture/test", {
        channel: testForm.channel,
        name: testForm.name,
        phone: testForm.phone || null,
        email: testForm.email || null,
        productInterest: testForm.productInterest || null,
        estimatedValuePaise: Math.max(0, Math.round((Number(testForm.estimatedValueInr) || 0) * 100)),
        utmCampaign: testForm.utmCampaign || null,
      }),
    onSuccess: (res) => {
      setTestForm({ ...testForm, name: "", phone: "", email: "", productInterest: "" });
      qc.invalidateQueries({ queryKey: ["crm-capture"] });
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      toast(res.deduplicated ? tr("Existing open lead updated (+5 score)") : tr("Test lead captured into CRM"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      toast(tr("Copied to clipboard"));
    } catch {
      toast(tr("Copy failed"), "error");
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await apiFetch("/api/crm/capture/export", { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-crm-capture-channels.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data || !activeCfg) {
    return <Card className="p-6 text-center text-sm text-slate-500">{tr("Loading multi-channel lead capture...")}</Card>;
  }

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Total Captured Leads")}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{data.summary.totalCapturedLeads}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.summary.last30DaysCaptured} {tr("in last 30 days")}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Captured Pipeline Value")}</p>
          <p className="mt-1 text-2xl font-bold text-indigo-700">{formatInr(data.summary.totalCapturedValuePaise)}</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("Across 5 capture channels")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Overall Win Conversion")}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{data.summary.overallConversionPct}%</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("Captured leads closed won")}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">{tr("Master Capture Switch")}</p>
            <Badge color={activeCfg.enabled ? "green" : "slate"}>{activeCfg.enabled ? "ACTIVE" : "PAUSED"}</Badge>
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {data.summary.channels.filter((c) => c.enabled).length} / 5 {tr("channels live")}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="size-3.5" /> {tr("Export CSV")}
            </Button>
          </div>
        </Card>
      </div>

      {/* 5-Channel Performance & Toggles */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{tr("5-Channel Capture Performance & Routing")}</h3>
            <p className="text-xs text-slate-500">
              {tr("Toggle channels, inspect conversion rates, and route inbound enquiries directly into your pipeline.")}
            </p>
          </div>
          {canWrite && (
            <Button
              size="sm"
              loading={saveConfig.isPending}
              onClick={() => saveConfig.mutate(activeCfg as unknown as Record<string, unknown>)}
            >
              {tr("Save Routing Rules")}
            </Button>
          )}
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">{tr("Channel")}</th>
                <th className="px-3 py-2.5">{tr("Status")}</th>
                <th className="px-3 py-2.5">{tr("Leads")}</th>
                <th className="px-3 py-2.5">{tr("Open / Won")}</th>
                <th className="px-3 py-2.5">{tr("Win %")}</th>
                <th className="px-3 py-2.5">{tr("Pipeline Value")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.summary.channels.map((ch) => {
                const Icon = CHANNEL_ICON[ch.channel];
                const isEnabled = activeCfg.channels[ch.channel].enabled;
                return (
                  <tr key={ch.channel} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="flex size-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                          <Icon className="size-3.5" />
                        </span>
                        <div>
                          <p className="font-semibold text-slate-900">{ch.label}</p>
                          <p className="text-[11px] text-slate-400">{ch.channel}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() =>
                          setDraft({
                            ...activeCfg,
                            channels: {
                              ...activeCfg.channels,
                              [ch.channel]: {
                                ...activeCfg.channels[ch.channel],
                                enabled: !isEnabled,
                              },
                            },
                          })
                        }
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          isEnabled
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                        }`}
                      >
                        {isEnabled ? tr("Enabled") : tr("Paused")}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{ch.totalLeads}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {ch.openLeads} / <span className="font-semibold text-emerald-700">{ch.wonLeads}</span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-800">{ch.conversionRatePct}%</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{formatInr(ch.pipelineValuePaise)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Automation & Dedupe Toggles */}
        <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={activeCfg.enabled}
              onChange={(e) => setDraft({ ...activeCfg, enabled: e.target.checked })}
            />
            <span className="font-medium text-slate-800">{tr("Enable Lead Capture")}</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={activeCfg.dedupeOpenLeads}
              onChange={(e) => setDraft({ ...activeCfg, dedupeOpenLeads: e.target.checked })}
            />
            <span className="font-medium text-slate-800">{tr("Deduplicate Open Leads")}</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={activeCfg.autoCreateCustomer}
              onChange={(e) => setDraft({ ...activeCfg, autoCreateCustomer: e.target.checked })}
            />
            <span className="font-medium text-slate-800">{tr("Auto-Create Customer")}</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 p-2.5 text-xs">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={activeCfg.notifyOwner}
              onChange={(e) => setDraft({ ...activeCfg, notifyOwner: e.target.checked })}
            />
            <span className="font-medium text-slate-800">{tr("Notify Owner on Lead")}</span>
          </label>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={tr("Default Landing Stage")}>
            <Select
              disabled={!canWrite}
              value={activeCfg.defaultStageSlug}
              onChange={(e) => setDraft({ ...activeCfg, defaultStageSlug: e.target.value })}
            >
              {data.stages.map((s) => (
                <option key={s.id} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Webhook Capture Secret (X-Depioro-Capture-Key)")}>
            <div className="flex gap-2">
              <Input readOnly value={activeCfg.webhookSecret} className="font-mono text-xs" />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => copyText("secret", activeCfg.webhookSecret)}
              >
                {copiedKey === "secret" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </Button>
              {canWrite && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={saveConfig.isPending}
                  onClick={() => saveConfig.mutate({ rotateSecret: true })}
                  title={tr("Rotate Secret")}
                >
                  <RefreshCw className="size-3.5" />
                </Button>
              )}
            </div>
          </Field>
        </div>
      </Card>

      {/* Embed Snippets & Test Capture Simulator */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Code2 className="size-4 text-brand-600" /> {tr("Microsite, Web Form & Ad Webhook Snippets")}
            </h3>
            <a
              href={data.snippets.micrositeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
            >
              {tr("Open Microsite Form")} <ExternalLink className="size-3" />
            </a>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setSnippetTab("html")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                snippetTab === "html" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {tr("Website HTML Form")}
            </button>
            <button
              type="button"
              onClick={() => setSnippetTab("curl")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                snippetTab === "curl" ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {tr("Lead Ads / GBP Webhook")}
            </button>
          </div>

          <div className="mt-3 space-y-2">
            <Textarea
              readOnly
              rows={7}
              value={snippetTab === "html" ? data.snippets.htmlFormSnippet : data.snippets.webhookCurlExample}
              className="font-mono text-[11px]"
            />
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <KeyRound className="size-3" />{" "}
                {snippetTab === "html" ? data.snippets.webFormEndpoint : data.snippets.webhookEndpoint}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  copyText(
                    snippetTab,
                    snippetTab === "html" ? data.snippets.htmlFormSnippet : data.snippets.webhookCurlExample,
                  )
                }
              >
                {copiedKey === snippetTab ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{" "}
                {tr("Copy Snippet")}
              </Button>
            </div>
          </div>
        </Card>

        {/* Test Lead Capture Simulator */}
        <Card className="p-4">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Sparkles className="size-4 text-amber-500" /> {tr("Test Multi-Channel Capture")}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Simulate an inbound enquiry from any channel to verify deduplication, scoring, and pipeline routing.")}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              testCapture.mutate();
            }}
            className="mt-3 space-y-2.5"
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label={tr("Channel")}>
                <Select
                  value={testForm.channel}
                  onChange={(e) => setTestForm({ ...testForm, channel: e.target.value as CaptureChannel })}
                >
                  <option value="LEAD_ADS">Meta / Google Lead Ads</option>
                  <option value="WEB_FORM">Website Embed Form</option>
                  <option value="MICROSITE">Depioro Microsite</option>
                  <option value="WHATSAPP">WhatsApp Inbound</option>
                  <option value="GBP">Google Business Profile</option>
                </Select>
              </Field>
              <Field label={tr("Lead Name")}>
                <Input
                  required
                  value={testForm.name}
                  onChange={(e) => setTestForm({ ...testForm, name: e.target.value })}
                  placeholder="Aarav Mehta"
                />
              </Field>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label={tr("Mobile / WhatsApp")}>
                <Input
                  value={testForm.phone}
                  onChange={(e) => setTestForm({ ...testForm, phone: e.target.value })}
                  placeholder="9876543210"
                />
              </Field>
              <Field label={tr("Estimated Value (₹)")}>
                <Input
                  type="number"
                  min="0"
                  value={testForm.estimatedValueInr}
                  onChange={(e) => setTestForm({ ...testForm, estimatedValueInr: e.target.value })}
                />
              </Field>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Field label={tr("Product / Service Interest")}>
                <Input
                  value={testForm.productInterest}
                  onChange={(e) => setTestForm({ ...testForm, productInterest: e.target.value })}
                  placeholder="Bulk Festive Hamper"
                />
              </Field>
              <Field label={tr("UTM Campaign")}>
                <Input
                  value={testForm.utmCampaign}
                  onChange={(e) => setTestForm({ ...testForm, utmCampaign: e.target.value })}
                />
              </Field>
            </div>
            {canWrite && (
              <Button type="submit" className="w-full" loading={testCapture.isPending}>
                <Send className="size-3.5" /> {tr("Capture Test Lead")}
              </Button>
            )}
          </form>
        </Card>
      </div>

      {/* Recent Captured Leads */}
      {data.recentCaptured.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-bold text-slate-900">{tr("Recent Captured Leads")}</h3>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.recentCaptured.slice(0, 6).map((lead) => (
              <div key={lead.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-slate-900">{lead.name}</span>
                  <Badge color="brand">{lead.source}</Badge>
                </div>
                <p className="mt-0.5 text-slate-500">
                  {lead.phone ?? tr("No phone")} · {formatInr(lead.estimatedValuePaise)}
                </p>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-700">{lead.stage.name}</span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(lead.createdAt).toLocaleDateString("en-IN")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
