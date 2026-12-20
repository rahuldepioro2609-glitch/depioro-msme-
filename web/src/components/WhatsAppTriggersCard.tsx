import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Package,
  Play,
  Receipt,
  Save,
  Send,
  ShieldCheck,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { api, post, put, downloadFromApi } from "../lib/api";
import { dateIN } from "../lib/format";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Spinner, Textarea, cx, errorText, useToast } from "./ui";

type TriggerKey =
  | "ORDER_CONFIRMED"
  | "ORDER_STATUS_UPDATE"
  | "INVOICE_ISSUED"
  | "PAYMENT_RECEIPT"
  | "KHATA_DUE_REMINDER"
  | "LOW_STOCK_OWNER_ALERT";

interface TriggerRule {
  key: TriggerKey;
  title: string;
  description: string;
  audience: "CUSTOMER" | "OWNER";
  enabled: boolean;
  template: string;
  availableTokens: string[];
  respectQuietHours: boolean;
  respectOptOut: boolean;
  cooldownHours: number;
  minAmountPaise: number;
  ownerPhone: string | null;
  sentCount: number;
  lastTriggeredAt: string | null;
  updatedAt: string;
}

interface TransactionalLogRow {
  id: string;
  kind: string;
  to: string;
  status: string;
  provider: string;
  body: string;
  error: string | null;
  createdAt: string;
}

interface TriggersResponse {
  summary: {
    totalTriggers: number;
    enabledCount: number;
    totalSentCount: number;
    customerTriggersEnabled: number;
    ownerTriggersEnabled: number;
  };
  quietHours: { inQuietHours: boolean; istHour: number; nextWindowLabel: string };
  candidates: {
    pendingKhataCount: number;
    pendingKhataTotalPaise: number;
    lowStockCount: number;
    recentOrders24h: number;
    recentInvoices24h: number;
  };
  defaultOwnerPhone: string | null;
  triggers: TriggerRule[];
  recentLogs: TransactionalLogRow[];
}

const TRIGGER_ICONS: Record<TriggerKey, typeof Bell> = {
  ORDER_CONFIRMED: ShoppingBag,
  ORDER_STATUS_UPDATE: Package,
  INVOICE_ISSUED: Receipt,
  PAYMENT_RECEIPT: CheckCircle2,
  KHATA_DUE_REMINDER: Wallet,
  LOW_STOCK_OWNER_ALERT: AlertTriangle,
};

function formatInr(paise: number) {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function WhatsAppTriggersCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editingKey, setEditingKey] = useState<TriggerKey | null>(null);
  const [draft, setDraft] = useState<{
    template: string;
    respectQuietHours: boolean;
    respectOptOut: boolean;
    cooldownHours: number;
    minAmountRupees: number;
    ownerPhone: string;
  } | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-triggers"],
    queryFn: () => api<TriggersResponse>("/whatsapp/triggers"),
  });

  const saveTrigger = useMutation({
    mutationFn: (payload: { key: TriggerKey; body: Record<string, unknown> }) =>
      put<{ ok: boolean }>(`/whatsapp/triggers/${payload.key}`, payload.body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-triggers"] });
      toast(tr("Trigger settings saved"), "success");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const previewTrigger = useMutation({
    mutationFn: (payload: { key: TriggerKey; template?: string }) =>
      post<{ renderedBody: string; quietHours: { inQuietHours: boolean } }>(
        `/whatsapp/triggers/${payload.key}/preview`,
        { template: payload.template },
      ),
    onSuccess: (res) => {
      setPreviewText(res.renderedBody);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const sendTest = useMutation({
    mutationFn: (payload: { key: TriggerKey; phone: string; template?: string }) =>
      post<{ ok: boolean; renderedBody: string; result: { provider: string; error?: string } }>(
        `/whatsapp/triggers/${payload.key}/test`,
        { phone: payload.phone, template: payload.template },
      ),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["whatsapp-triggers"] });
      if (res.ok) {
        toast(tr("Test alert sent via {p}", { p: res.result.provider }), "success");
      } else {
        toast(res.result.error || tr("Test send failed"), "error");
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runDue = useMutation({
    mutationFn: () =>
      post<{
        ok: boolean;
        khataSent: number;
        khataSkipped: number;
        lowStockSent: number;
        lowStockSkipped: number;
      }>("/whatsapp/triggers/run-due", {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["whatsapp-triggers"] });
      toast(
        tr("Dispatched {k} Khata reminders & {s} low-stock alerts", {
          k: res.khataSent,
          s: res.lowStockSent,
        }),
        "success",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const openEditor = (rule: TriggerRule) => {
    if (editingKey === rule.key) {
      setEditingKey(null);
      setDraft(null);
      setPreviewText(null);
      return;
    }
    setEditingKey(rule.key);
    setPreviewText(null);
    setDraft({
      template: rule.template,
      respectQuietHours: rule.respectQuietHours,
      respectOptOut: rule.respectOptOut,
      cooldownHours: rule.cooldownHours,
      minAmountRupees: Math.round(rule.minAmountPaise / 100),
      ownerPhone: rule.ownerPhone || data?.defaultOwnerPhone || "",
    });
  };

  if (isLoading) return <Spinner />;
  if (!data) return null;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Active Auto-Alerts")}</p>
          <p className="mt-1 text-2xl font-bold text-[#10172D]">
            {data.summary.enabledCount} / {data.summary.totalTriggers}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.summary.customerTriggersEnabled} {tr("customer")} · {data.summary.ownerTriggersEnabled} {tr("owner")}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Automated Alerts Sent")}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{data.summary.totalSentCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.candidates.recentOrders24h} {tr("orders")} · {data.candidates.recentInvoices24h} {tr("bills (24h)")}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Pending Khata Dues")}</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{data.candidates.pendingKhataCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatInr(data.candidates.pendingKhataTotalPaise)} {tr("receivable")}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Low-Stock Products")}</p>
          <p className="mt-1 text-2xl font-bold text-rose-700">{data.candidates.lowStockCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("At or below reorder level")}</p>
        </Card>
      </div>

      {/* Action & IST Guardrail Bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <BellRing className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#10172D]">{tr("Transactional WhatsApp Automation")}</h3>
              <Badge color={data.quietHours.inQuietHours ? "amber" : "green"}>
                <Clock className="mr-1 inline size-3" />
                {data.quietHours.inQuietHours
                  ? tr("IST Quiet Hours Active ({h}:00)", { h: data.quietHours.istHour })
                  : tr("IST Active Window ({h}:00)", { h: data.quietHours.istHour })}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Automatically respects STOP opt-outs, IST quiet hours, and cooldown windows.")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => runDue.mutate()}
            loading={runDue.isPending}
          >
            <Play className="size-3.5" /> {tr("Run Due Reminders & Stock Alerts")}
          </Button>
          <button type="button" onClick={() => void downloadFromApi("/api/whatsapp/triggers/logs/export")} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> {tr("Export Logs CSV")}
          </button>
        </div>
      </Card>

      {/* Trigger Cards Grid */}
      <div className="grid gap-3 lg:grid-cols-2">
        {data.triggers.map((rule) => {
          const Icon = TRIGGER_ICONS[rule.key] ?? Bell;
          const isEditing = editingKey === rule.key && draft !== null;

          return (
            <Card key={rule.key} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={cx(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl",
                      rule.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400",
                    )}
                  >
                    <Icon className="size-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-sm font-semibold text-[#10172D]">{rule.title}</h4>
                      <Badge color={rule.audience === "OWNER" ? "indigo" : "slate"}>
                        {rule.audience === "OWNER" ? tr("Owner") : tr("Customer")}
                      </Badge>
                      <Badge color={rule.enabled ? "green" : "gray"}>
                        {rule.enabled ? tr("ON") : tr("OFF")}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{rule.description}</p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={rule.enabled ? "secondary" : "primary"}
                  onClick={() =>
                    saveTrigger.mutate({
                      key: rule.key,
                      body: { enabled: !rule.enabled },
                    })
                  }
                >
                  {rule.enabled ? tr("Pause") : tr("Enable")}
                </Button>
              </div>

              <p className="mt-3 line-clamp-2 rounded-xl bg-[#e7fbe9] p-2.5 text-xs text-slate-700">
                {rule.template}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    {tr("Sent")}: <strong className="text-slate-700">{rule.sentCount}</strong>
                  </span>
                  {rule.cooldownHours > 0 && (
                    <span>· {tr("Cooldown")}: {rule.cooldownHours}h</span>
                  )}
                  {rule.key === "KHATA_DUE_REMINDER" && (
                    <span>· {tr("Min Due")}: {formatInr(rule.minAmountPaise)}</span>
                  )}
                  {rule.respectQuietHours && (
                    <span className="inline-flex items-center gap-1 text-indigo-600">
                      <ShieldCheck className="size-3" /> {tr("IST Quiet Hours")}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openEditor(rule)}
                  className="font-semibold text-[#7657F6] hover:underline"
                >
                  {isEditing ? tr("Close editor") : tr("Configure & Test")}
                </button>
              </div>

              {isEditing && draft && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                  <Field label={tr("Message Template")}>
                    <Textarea
                      value={draft.template}
                      onChange={(e) => setDraft({ ...draft, template: e.target.value })}
                      className="min-h-24 text-xs"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {rule.availableTokens.map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              template: `${draft.template}${draft.template.endsWith(" ") ? "" : " "}${tok}`,
                            })
                          }
                          className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-slate-200"
                        >
                          {tok}
                        </button>
                      ))}
                    </div>
                  </Field>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={tr("Cooldown (hours)")}>
                      <Input
                        type="number"
                        min={0}
                        max={720}
                        value={draft.cooldownHours}
                        onChange={(e) =>
                          setDraft({ ...draft, cooldownHours: Math.max(0, Number(e.target.value) || 0) })
                        }
                      />
                    </Field>
                    {rule.key === "KHATA_DUE_REMINDER" && (
                      <Field label={tr("Minimum Due (₹)")}>
                        <Input
                          type="number"
                          min={0}
                          max={1000000}
                          value={draft.minAmountRupees}
                          onChange={(e) =>
                            setDraft({ ...draft, minAmountRupees: Math.max(0, Number(e.target.value) || 0) })
                          }
                        />
                      </Field>
                    )}
                    {rule.audience === "OWNER" && (
                      <Field label={tr("Owner WhatsApp Number")}>
                        <Input
                          value={draft.ownerPhone}
                          onChange={(e) => setDraft({ ...draft, ownerPhone: e.target.value })}
                          placeholder="9876543210"
                        />
                      </Field>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={draft.respectQuietHours}
                        onChange={(e) => setDraft({ ...draft, respectQuietHours: e.target.checked })}
                      />
                      {tr("Pause during IST Quiet Hours")}
                    </label>
                    {rule.audience === "CUSTOMER" && (
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={draft.respectOptOut}
                          onChange={(e) => setDraft({ ...draft, respectOptOut: e.target.checked })}
                        />
                        {tr("Respect STOP Opt-Outs")}
                      </label>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        saveTrigger.mutate({
                          key: rule.key,
                          body: {
                            template: draft.template,
                            respectQuietHours: draft.respectQuietHours,
                            respectOptOut: draft.respectOptOut,
                            cooldownHours: draft.cooldownHours,
                            minAmountPaise: draft.minAmountRupees * 100,
                            ownerPhone: rule.audience === "OWNER" ? draft.ownerPhone || null : null,
                          },
                        })
                      }
                      loading={saveTrigger.isPending}
                    >
                      <Save className="size-3.5" /> {tr("Save Rule")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => previewTrigger.mutate({ key: rule.key, template: draft.template })}
                      loading={previewTrigger.isPending}
                    >
                      <Eye className="size-3.5" /> {tr("Live Preview")}
                    </Button>
                  </div>

                  {previewText && (
                    <div className="rounded-xl border border-emerald-200 bg-[#e7fbe9] p-3 text-xs text-slate-800">
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                        {tr("Rendered Preview")}
                      </p>
                      <p className="whitespace-pre-line">{previewText}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
                    <div className="flex-1 min-w-[160px]">
                      <Field label={tr("Send Test Alert To")}>
                        <Input
                          value={testPhone}
                          onChange={(e) => setTestPhone(e.target.value)}
                          placeholder="9876543210"
                        />
                      </Field>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={testPhone.trim().length < 8}
                      loading={sendTest.isPending}
                      onClick={() =>
                        sendTest.mutate({
                          key: rule.key,
                          phone: testPhone.trim(),
                          template: draft.template,
                        })
                      }
                    >
                      <Send className="size-3.5" /> {tr("Send Test")}
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Recent Automated Logs */}
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-[#10172D]">{tr("Recent Automated Transactional Alerts")}</h4>
          <span className="text-xs text-slate-500">{data.recentLogs.length} {tr("recent entries")}</span>
        </div>
        {data.recentLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {tr("No automated transactional alerts sent yet. Send a test or run due reminders above.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2 pr-3 font-medium">{tr("Time")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Trigger")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Recipient")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Status")}</th>
                  <th className="py-2 font-medium">{tr("Message")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap py-2 pr-3 text-slate-500">{dateIN(log.createdAt, true)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 font-mono text-[11px] text-slate-700">
                      {log.kind.replace("TRANSACTIONAL_", "")}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-slate-700">{log.to}</td>
                    <td className="whitespace-nowrap py-2 pr-3">
                      <Badge color={log.status === "SENT" ? "green" : "red"}>{log.status}</Badge>
                    </td>
                    <td className="max-w-md truncate py-2 text-slate-600" title={log.body}>
                      {log.body}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
