import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unplug,
} from "lucide-react";
import { useState } from "react";
import { api, del, patch, post, put } from "../lib/api";
import { Badge, Button, Card, Field, Input, Select, Spinner, Textarea, errorText, useToast } from "./ui";

interface WhatsAppStatusPayload {
  connection: {
    provider: string;
    mode: "workspace" | "platform";
    connectionState: "MOCK_MODE" | "DISCONNECTED" | "NEEDS_PHONE_ID" | "RECONNECT_REQUIRED" | "CONNECTED";
    tokenEncryption: "NONE" | "ENCRYPTED" | "PLAINTEXT_LEGACY";
    hasWorkspaceToken: boolean;
    hasPlatformToken: boolean;
    phoneNumberId: string | null;
    wabaId: string | null;
    displayPhone: string | null;
    verifiedName: string | null;
    apiVersion: string;
    defaultTemplateName: string | null;
    defaultTemplateLang: string;
    lastHealthCheckAt: string | null;
    lastHealthOk: boolean | null;
    lastHealthError: string | null;
    supportedApiVersions: string[];
  };
  webhook: {
    callbackUrl: string;
    hmacVerificationEnabled: boolean;
    verifyTokenConfigured: boolean;
    idempotentDedupEnabled: boolean;
    score: number;
    issues: string[];
  };
  templatesSummary: {
    total: number;
    approved: number;
    draft: number;
    submitted: number;
    rejected: number;
    byCategory: Record<string, number>;
  };
}

interface WhatsAppTemplateItem {
  id: string;
  name: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  language: string;
  status: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED" | "PAUSED";
  headerText: string | null;
  bodyText: string;
  footerText: string | null;
  sampleParams: string[];
  variableCount: number;
  updatedAt: string;
}

interface TemplatesPayload {
  summary: WhatsAppStatusPayload["templatesSummary"];
  templates: WhatsAppTemplateItem[];
}

const STATE_BADGE: Record<WhatsAppStatusPayload["connection"]["connectionState"], { label: string; color: "green" | "amber" | "red" | "blue" | "slate" }> = {
  CONNECTED: { label: "Connected", color: "green" },
  MOCK_MODE: { label: "Sandbox / Mock Mode", color: "blue" },
  NEEDS_PHONE_ID: { label: "Needs Phone ID", color: "amber" },
  RECONNECT_REQUIRED: { label: "Reconnect Required", color: "red" },
  DISCONNECTED: { label: "Disconnected", color: "slate" },
};

const TPL_STATUS_COLOR: Record<WhatsAppTemplateItem["status"], "green" | "amber" | "red" | "blue" | "slate"> = {
  APPROVED: "green",
  SUBMITTED: "blue",
  DRAFT: "slate",
  PAUSED: "amber",
  REJECTED: "red",
};

function previewBody(body: string, params: string[]) {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n) => {
    const val = params[Number(n) - 1];
    return val?.trim() ? val.trim() : `{{${n}}}`;
  });
}

export function WhatsAppCloudCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ["whatsapp-cloud-status"],
    queryFn: () => api<WhatsAppStatusPayload>("/whatsapp/status"),
  });
  const { data: tplData, isLoading: tplLoading } = useQuery({
    queryKey: ["whatsapp-templates"],
    queryFn: () => api<TemplatesPayload>("/whatsapp/templates"),
  });

  const [showConfigForm, setShowConfigForm] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [wabaId, setWabaId] = useState("");
  const [apiVersion, setApiVersion] = useState("v21.0");
  const [defaultTemplateName, setDefaultTemplateName] = useState("");

  const [showNewTpl, setShowNewTpl] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplCategory, setTplCategory] = useState<"UTILITY" | "MARKETING" | "AUTHENTICATION">("UTILITY");
  const [tplHeader, setTplHeader] = useState("");
  const [tplBody, setTplBody] = useState("Namaste {{1}} ji! Your update from {{2}} is ready.");
  const [tplFooter, setTplFooter] = useState("");
  const [tplSamples, setTplSamples] = useState("Rahul, Our Store");

  const [testPhones, setTestPhones] = useState<Record<string, string>>({});

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["whatsapp-cloud-status"] });
    qc.invalidateQueries({ queryKey: ["whatsapp-templates"] });
  };

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/whatsapp/config", {
        ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
        ...(phoneNumberId.trim() ? { phoneNumberId: phoneNumberId.trim() } : {}),
        ...(wabaId.trim() ? { wabaId: wabaId.trim() } : {}),
        apiVersion,
        defaultTemplateName: defaultTemplateName.trim() || null,
      }),
    onSuccess: () => {
      toast("WhatsApp Cloud credentials encrypted & saved", "success");
      setAccessToken("");
      setShowConfigForm(false);
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const checkHealth = useMutation({
    mutationFn: () => post<{ health: { ok: boolean; displayPhone?: string; error?: string } }>("/whatsapp/health/check"),
    onSuccess: (res) => {
      if (res.health.ok) {
        toast(`WhatsApp Cloud healthy${res.health.displayPhone ? ` (${res.health.displayPhone})` : ""}`, "success");
      } else {
        toast(res.health.error ?? "Health check failed", "error");
      }
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const disconnect = useMutation({
    mutationFn: () => post("/whatsapp/disconnect"),
    onSuccess: () => {
      toast("Workspace WhatsApp credentials cleared", "success");
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const seedTemplates = useMutation({
    mutationFn: () => post<{ addedCount: number }>("/whatsapp/templates/seed"),
    onSuccess: (r) => {
      toast(r.addedCount > 0 ? `Added ${r.addedCount} Indian MSME starter templates` : "All starter templates already exist", "success");
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const createTemplate = useMutation({
    mutationFn: () =>
      post("/whatsapp/templates", {
        name: tplName,
        category: tplCategory,
        headerText: tplHeader.trim() || null,
        bodyText: tplBody,
        footerText: tplFooter.trim() || null,
        sampleParams: tplSamples
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast("WhatsApp template created", "success");
      setTplName("");
      setTplHeader("");
      setTplFooter("");
      setShowNewTpl(false);
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ id, status: nextStatus }: { id: string; status: WhatsAppTemplateItem["status"] }) =>
      patch(`/whatsapp/templates/${id}`, { status: nextStatus }),
    onSuccess: () => {
      toast("Template status updated", "success");
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeTemplate = useMutation({
    mutationFn: (id: string) => del(`/whatsapp/templates/${id}`),
    onSuccess: () => {
      toast("Template deleted", "success");
      refreshAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const testSend = useMutation({
    mutationFn: ({ id, phone }: { id: string; phone: string }) =>
      post<{ ok: boolean; result: { provider: string; error?: string } }>(`/whatsapp/templates/${id}/test`, { phone }),
    onSuccess: (r) => {
      if (r.ok) {
        toast(`Test template sent via ${r.result.provider}`, "success");
      } else {
        toast(r.result.error ?? "Test send failed", "error");
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (statusLoading) return <Spinner />;

  const conn = status?.connection;
  const hook = status?.webhook;
  const badge = conn ? STATE_BADGE[conn.connectionState] : STATE_BADGE.DISCONNECTED;

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#10172D]">WhatsApp Business Cloud API &amp; Webhook Security</h2>
              <Badge color={badge.color}>{badge.label}</Badge>
              {conn?.tokenEncryption === "ENCRYPTED" && (
                <Badge color="indigo">
                  <Lock className="mr-1 inline size-3" /> AES-256-GCM
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {conn?.verifiedName ? `${conn.verifiedName} · ` : ""}
              {conn?.displayPhone ? `${conn.displayPhone} · ` : ""}
              Graph {conn?.apiVersion ?? "v21.0"} · Mode: {conn?.mode === "workspace" ? "Workspace Credentials" : "Platform Default"}
            </p>
            {conn?.lastHealthError && (
              <p className="mt-1 text-xs font-medium text-red-600">{conn.lastHealthError}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setShowConfigForm((v) => !v)}>
              <KeyRound className="size-3.5" /> {showConfigForm ? "Hide Credentials" : "Configure Cloud API"}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => checkHealth.mutate()} loading={checkHealth.isPending}>
              <RefreshCw className="size-3.5" /> Verify Health
            </Button>
            {conn?.hasWorkspaceToken && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => confirm("Clear workspace WhatsApp credentials?") && disconnect.mutate()}
                loading={disconnect.isPending}
              >
                <Unplug className="size-3.5" /> Disconnect
              </Button>
            )}
          </div>
        </div>

        {hook && (
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Webhook Readiness</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-[#10172D]">
                <ShieldCheck className="size-4 text-emerald-600" /> {hook.score}/100
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                HMAC-SHA256: {hook.hmacVerificationEnabled ? "Active" : "Env not set"} · Dedup: Active
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Meta Webhook Callback URL</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200">
                  {hook.callbackUrl}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(hook.callbackUrl);
                    toast("Webhook URL copied", "success");
                  }}
                >
                  <Copy className="size-3.5" /> Copy
                </Button>
              </div>
              {hook.issues.length > 0 && (
                <p className="mt-1.5 text-[11px] text-amber-700">{hook.issues[0]}</p>
              )}
            </div>
          </div>
        )}

        {showConfigForm && (
          <div className="mt-4 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
            <p className="text-xs font-semibold text-indigo-950">
              Workspace WhatsApp Cloud Credentials (encrypted at rest with AES-256-GCM; tokens are never echoed back)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Permanent System User Access Token">
                <Input
                  type="password"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder={conn?.hasWorkspaceToken ? "Saved (enter new token to rotate)" : "EAA..."}
                />
              </Field>
              <Field label="Phone Number ID">
                <Input
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                  placeholder={conn?.phoneNumberId ?? "e.g. 109876543210987"}
                />
              </Field>
              <Field label="WABA ID (optional)">
                <Input
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                  placeholder={conn?.wabaId ?? "e.g. 101234567890123"}
                />
              </Field>
              <Field label="Graph API Version">
                <Select value={apiVersion} onChange={(e) => setApiVersion(e.target.value)}>
                  {(conn?.supportedApiVersions ?? ["v21.0", "v20.0", "v19.0"]).map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Default Fallback Template Name (optional)">
                <Input
                  value={defaultTemplateName}
                  onChange={(e) => setDefaultTemplateName(e.target.value)}
                  placeholder={conn?.defaultTemplateName ?? "e.g. order_confirmation_in"}
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowConfigForm(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
                <Lock className="size-3.5" /> Encrypt &amp; Save
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#10172D]">Meta WhatsApp Template Registry</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {tplData?.summary.total ?? 0} templates · {tplData?.summary.approved ?? 0} approved ·{" "}
              {tplData?.summary.draft ?? 0} draft
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => seedTemplates.mutate()} loading={seedTemplates.isPending}>
              <Sparkles className="size-3.5" /> Seed MSME Starters
            </Button>
            <Button size="sm" onClick={() => setShowNewTpl((v) => !v)}>
              <Plus className="size-3.5" /> {showNewTpl ? "Close Form" : "New Template"}
            </Button>
          </div>
        </div>

        {showNewTpl && (
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Template Name (snake_case)">
                <Input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="order_ready_pickup" />
              </Field>
              <Field label="Category">
                <Select
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value as "UTILITY" | "MARKETING" | "AUTHENTICATION")}
                >
                  <option value="UTILITY">Utility (Orders / Dues)</option>
                  <option value="MARKETING">Marketing (Offers / Reviews)</option>
                  <option value="AUTHENTICATION">Authentication (OTP)</option>
                </Select>
              </Field>
              <Field label="Header (optional, max 60)">
                <Input value={tplHeader} onChange={(e) => setTplHeader(e.target.value)} placeholder="Order Ready" />
              </Field>
            </div>
            <Field label="Body (use sequential {{1}}, {{2}} variables)">
              <Textarea value={tplBody} onChange={(e) => setTplBody(e.target.value)} className="min-h-20" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Sample Params (comma-separated)">
                <Input value={tplSamples} onChange={(e) => setTplSamples(e.target.value)} placeholder="Rahul, ORD-101" />
              </Field>
              <Field label="Footer (optional, max 60)">
                <Input value={tplFooter} onChange={(e) => setTplFooter(e.target.value)} placeholder="Reply STOP to opt out" />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowNewTpl(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => createTemplate.mutate()} loading={createTemplate.isPending} disabled={!tplName.trim() || tplBody.trim().length < 10}>
                Save Template
              </Button>
            </div>
          </div>
        )}

        {tplLoading ? (
          <Spinner />
        ) : !tplData?.templates.length ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No WhatsApp templates registered yet. Click <strong>Seed MSME Starters</strong> to load 4 ready Indian business templates.
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {tplData.templates.map((t) => (
              <div key={t.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <code className="text-xs font-bold text-[#10172D]">{t.name}</code>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {t.category} · {t.language} · {t.variableCount} var{t.variableCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Badge color={TPL_STATUS_COLOR[t.status]}>{t.status}</Badge>
                </div>

                <div className="mt-2.5 flex-1 rounded-xl bg-[#e7fbe9] p-3 text-xs text-slate-800">
                  {t.headerText && <p className="mb-1 font-bold text-slate-900">{t.headerText}</p>}
                  <p className="whitespace-pre-line">{previewBody(t.bodyText, t.sampleParams)}</p>
                  {t.footerText && <p className="mt-1.5 text-[10px] text-slate-500">{t.footerText}</p>}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input
                    value={testPhones[t.id] ?? ""}
                    onChange={(e) => setTestPhones((p) => ({ ...p, [t.id]: e.target.value }))}
                    placeholder="Test 10-digit phone"
                    className="h-8 flex-1 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => testSend.mutate({ id: t.id, phone: testPhones[t.id] ?? "" })}
                    loading={testSend.isPending && testSend.variables?.id === t.id}
                    disabled={(testPhones[t.id] ?? "").trim().length < 10}
                  >
                    <Send className="size-3" /> Test
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      toggleStatus.mutate({
                        id: t.id,
                        status: t.status === "APPROVED" ? "DRAFT" : "APPROVED",
                      })
                    }
                    title="Toggle Approved status"
                  >
                    <CheckCircle2 className="size-3" /> {t.status === "APPROVED" ? "Draft" : "Approve"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => confirm(`Delete template "${t.name}"?`) && removeTemplate.mutate(t.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    title="Delete template"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
