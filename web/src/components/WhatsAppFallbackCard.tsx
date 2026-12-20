import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  MessageCircle,
  PhoneCall,
  Play,
  RefreshCw,
  Save,
  ShieldAlert,
  Smartphone,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, post, put, downloadFromApi } from "../lib/api";
import { dateIN } from "../lib/format";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, Spinner, Textarea, cx, errorText, useToast } from "./ui";

type CommChannel = "WHATSAPP" | "SMS" | "CALL";
type RoutingMode = "RELIABILITY_FIRST" | "COST_OPTIMIZED" | "URGENT_ESCALATION";

interface FallbackPolicy {
  enabled: boolean;
  mode: RoutingMode;
  channelOrder: CommChannel[];
  enabledChannels: Record<CommChannel, boolean>;
  maxRetriesPerChannel: number;
  retryBackoffSeconds: number;
  maxCostPerMessagePaise: number;
  costPaise: Record<CommChannel, number>;
  respectQuietHoursForVoice: boolean;
  updatedAt: string;
}

interface ChannelHealthRow {
  channel: CommChannel;
  sent: number;
  failed: number;
  total: number;
  deliveryRatePct: number;
  estimatedSpendPaise: number;
}

interface FailedLogRow {
  id: string;
  channel: string;
  kind: string;
  to: string;
  body: string;
  provider: string;
  error: string | null;
  createdAt: string;
}

interface FallbackOverviewResponse {
  policy: FallbackPolicy;
  quietHours: { inQuietHours: boolean; istHour: number };
  providers: { whatsapp: string; sms: string; voice: string };
  health: {
    overallDeliveryRatePct: number;
    totalSent: number;
    totalFailed: number;
    totalSpendPaise: number;
    channels: ChannelHealthRow[];
  };
  recentFailed: FailedLogRow[];
}

interface DispatchResult {
  delivered: boolean;
  finalChannel: CommChannel | null;
  finalProvider: string | null;
  fallbackTriggered: boolean;
  totalCostPaise: number;
  attempts: {
    channel: CommChannel;
    attempt: number;
    ok: boolean;
    provider: string;
    error?: string | null;
    costPaise: number;
  }[];
  skipped: { channel: CommChannel; reason: string; detail: string }[];
}

const CHANNEL_META: Record<CommChannel, { label: string; icon: typeof MessageCircle; hint: string }> = {
  WHATSAPP: { label: "WhatsApp", icon: MessageCircle, hint: "Meta Cloud API / Template" },
  SMS: { label: "SMS", icon: Smartphone, hint: "DLT / Twilio SMS Failover" },
  CALL: { label: "Voice Call", icon: PhoneCall, hint: "Automated Hindi TTS Call" },
};

function fmtRs(paise: number) {
  return `₹${(paise / 100).toFixed(2)}`;
}

export function WhatsAppFallbackCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-fallback"],
    queryFn: () => api<FallbackOverviewResponse>("/whatsapp/fallback"),
  });

  const [policy, setPolicy] = useState<FallbackPolicy | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState(
    "Namaste ji! Your order is ready for pickup. Thank you for shopping with us.",
  );
  const [simulateWaFail, setSimulateWaFail] = useState(true);
  const [isUrgent, setIsUrgent] = useState(false);
  const [lastDispatch, setLastDispatch] = useState<DispatchResult | null>(null);

  useEffect(() => {
    if (data?.policy) setPolicy(data.policy);
  }, [data?.policy]);

  const savePolicy = useMutation({
    mutationFn: (next: FallbackPolicy) => put<{ ok: boolean; policy: FallbackPolicy }>("/whatsapp/fallback/policy", next),
    onSuccess: (res) => {
      setPolicy(res.policy);
      qc.invalidateQueries({ queryKey: ["whatsapp-fallback"] });
      toast(tr("Multi-channel routing policy saved"), "success");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const testDispatch = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; result: DispatchResult }>("/whatsapp/fallback/test-dispatch", {
        phone: testPhone.trim(),
        message: testMessage.trim(),
        isUrgent,
        simulateFailChannels: simulateWaFail ? ["WHATSAPP"] : [],
      }),
    onSuccess: (res) => {
      setLastDispatch(res.result);
      qc.invalidateQueries({ queryKey: ["whatsapp-fallback"] });
      toast(
        res.result.delivered
          ? tr("Delivered via {ch}", { ch: res.result.finalChannel ?? "" })
          : tr("All channels failed"),
        res.result.delivered ? "success" : "error",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const retryFailed = useMutation({
    mutationFn: (logId: string) => post<{ ok: boolean; result: DispatchResult }>(`/whatsapp/fallback/retry/${logId}`, {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["whatsapp-fallback"] });
      toast(
        res.result.delivered
          ? tr("Recovered via {ch}", { ch: res.result.finalChannel ?? "" })
          : tr("Failover retry failed"),
        res.result.delivered ? "success" : "error",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const moveChannel = (idx: number, dir: -1 | 1) => {
    if (!policy) return;
    const target = idx + dir;
    if (target < 0 || target >= policy.channelOrder.length) return;
    const nextOrder = [...policy.channelOrder];
    const tmp = nextOrder[idx];
    nextOrder[idx] = nextOrder[target];
    nextOrder[target] = tmp;
    setPolicy({ ...policy, channelOrder: nextOrder });
  };

  if (isLoading || !data || !policy) return <Spinner />;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("30d Delivery Reliability")}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{data.health.overallDeliveryRatePct}%</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.health.totalSent} {tr("sent")} · {data.health.totalFailed} {tr("failed")}
          </p>
        </Card>
        {data.health.channels.map((ch) => (
          <Card key={ch.channel} className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">{CHANNEL_META[ch.channel].label}</p>
              <Badge color={ch.deliveryRatePct >= 90 ? "green" : ch.deliveryRatePct >= 70 ? "amber" : "red"}>
                {ch.deliveryRatePct}%
              </Badge>
            </div>
            <p className="mt-1 text-xl font-bold text-[#10172D]">{ch.sent} {tr("sent")}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Est. spend")}: {fmtRs(ch.estimatedSpendPaise)}
            </p>
          </Card>
        ))}
      </div>

      {/* Policy & Failover Cascade Config */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#10172D]">{tr("Failover & Cost Routing Policy")}</h3>
              <p className="text-xs text-slate-500">
                {tr("Configure automatic WhatsApp → SMS → Voice Call failover order and spend caps.")}
              </p>
            </div>
            <Badge color={data.quietHours.inQuietHours ? "amber" : "green"}>
              <Clock className="mr-1 inline size-3" />
              {data.quietHours.inQuietHours
                ? tr("IST Quiet ({h}:00)", { h: data.quietHours.istHour })
                : tr("IST Active ({h}:00)", { h: data.quietHours.istHour })}
            </Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tr("Routing Mode")}>
              <Select
                value={policy.mode}
                onChange={(e) => setPolicy({ ...policy, mode: e.target.value as RoutingMode })}
              >
                <option value="RELIABILITY_FIRST">{tr("Reliability First (Custom Order)")}</option>
                <option value="COST_OPTIMIZED">{tr("Cost Optimized (Cheapest First)")}</option>
                <option value="URGENT_ESCALATION">{tr("Urgent Escalation (WA → Call → SMS)")}</option>
              </Select>
            </Field>
            <Field label={tr("Retries Per Channel (0–3)")}>
              <Input
                type="number"
                min={0}
                max={3}
                value={policy.maxRetriesPerChannel}
                onChange={(e) =>
                  setPolicy({ ...policy, maxRetriesPerChannel: Math.min(3, Math.max(0, Number(e.target.value) || 0)) })
                }
              />
            </Field>
            <Field label={tr("Max Budget / Message (paise)")}>
              <Input
                type="number"
                min={0}
                max={50000}
                value={policy.maxCostPerMessagePaise}
                onChange={(e) =>
                  setPolicy({ ...policy, maxCostPerMessagePaise: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </Field>
            <Field label={tr("Retry Backoff (seconds)")}>
              <Input
                type="number"
                min={15}
                max={3600}
                value={policy.retryBackoffSeconds}
                onChange={(e) =>
                  setPolicy({ ...policy, retryBackoffSeconds: Math.max(15, Number(e.target.value) || 60) })
                }
              />
            </Field>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">{tr("Channel Priority & Unit Cost (paise)")}</p>
            {policy.channelOrder.map((ch, idx) => {
              const Icon = CHANNEL_META[ch].icon;
              return (
                <div
                  key={ch}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-5 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                      {idx + 1}
                    </span>
                    <Icon className="size-4 text-slate-600" />
                    <div>
                      <p className="text-xs font-semibold text-[#10172D]">{CHANNEL_META[ch].label}</p>
                      <p className="text-[11px] text-slate-500">
                        {CHANNEL_META[ch].hint} ·{" "}
                        {ch === "WHATSAPP" ? data.providers.whatsapp : ch === "SMS" ? data.providers.sms : data.providers.voice}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={policy.costPaise[ch]}
                      onChange={(e) =>
                        setPolicy({
                          ...policy,
                          costPaise: { ...policy.costPaise, [ch]: Math.max(0, Number(e.target.value) || 0) },
                        })
                      }
                      className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-xs"
                      title={tr("Cost in paise")}
                    />
                    <span className="text-[11px] text-slate-500">p</span>
                    <label className="flex items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={policy.enabledChannels[ch]}
                        onChange={(e) =>
                          setPolicy({
                            ...policy,
                            enabledChannels: { ...policy.enabledChannels, [ch]: e.target.checked },
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => moveChannel(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                      title={tr("Move up")}
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveChannel(idx, 1)}
                      disabled={idx === policy.channelOrder.length - 1}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                      title={tr("Move down")}
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={policy.enabled}
                onChange={(e) => setPolicy({ ...policy, enabled: e.target.checked })}
              />
              {tr("Enable Multi-Channel Failover")}
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={policy.respectQuietHoursForVoice}
                onChange={(e) => setPolicy({ ...policy, respectQuietHoursForVoice: e.target.checked })}
              />
              {tr("Block Voice Calls During IST Quiet Hours")}
            </label>
          </div>

          <Button onClick={() => savePolicy.mutate(policy)} loading={savePolicy.isPending}>
            <Save className="size-4" /> {tr("Save Routing Policy")}
          </Button>
        </Card>

        {/* Live Failover Tester */}
        <Card className="space-y-4 p-4">
          <div className="flex items-center gap-2">
            <Zap className="size-4 text-[#7657F6]" />
            <h3 className="text-sm font-semibold text-[#10172D]">{tr("Live Failover Simulator & Test Dispatch")}</h3>
          </div>
          <p className="text-xs text-slate-500">
            {tr("Test your WhatsApp → SMS → Voice cascade. Simulate a WhatsApp failure to verify automatic SMS/Call fallback.")}
          </p>

          <Field label={tr("Recipient Phone (10-digit Indian)")}>
            <Input
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="9876543210"
            />
          </Field>
          <Field label={tr("Test Message / Voice Script")}>
            <Textarea
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              className="min-h-20 text-xs"
            />
          </Field>
          <div className="flex flex-wrap gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={simulateWaFail}
                onChange={(e) => setSimulateWaFail(e.target.checked)}
              />
              {tr("Simulate WhatsApp outage (trigger failover)")}
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={isUrgent}
                onChange={(e) => setIsUrgent(e.target.checked)}
              />
              {tr("Mark as Urgent")}
            </label>
          </div>

          <Button
            onClick={() => testDispatch.mutate()}
            loading={testDispatch.isPending}
            disabled={testPhone.trim().length < 8 || testMessage.trim().length < 5}
          >
            <Play className="size-4" /> {tr("Run Failover Test")}
          </Button>

          {lastDispatch && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#10172D]">
                  {lastDispatch.delivered
                    ? tr("Delivered via {ch}", { ch: lastDispatch.finalChannel ?? "" })
                    : tr("Delivery Failed")}
                </span>
                <div className="flex items-center gap-1.5">
                  {lastDispatch.fallbackTriggered && <Badge color="indigo">{tr("Failover Triggered")}</Badge>}
                  <Badge color={lastDispatch.delivered ? "green" : "red"}>
                    {fmtRs(lastDispatch.totalCostPaise)}
                  </Badge>
                </div>
              </div>
              <ul className="space-y-1">
                {lastDispatch.attempts.map((a, i) => (
                  <li key={i} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5">
                    <span className="font-mono text-[11px]">
                      #{a.attempt} {a.channel} ({a.provider})
                    </span>
                    <span className={cx("font-semibold", a.ok ? "text-emerald-700" : "text-rose-600")}>
                      {a.ok ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="size-3" /> SENT
                        </span>
                      ) : (
                        a.error || "FAILED"
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {/* Failed Messages Recovery Queue */}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-rose-600" />
            <h4 className="text-sm font-semibold text-[#10172D]">{tr("Failed Deliveries Recovery Queue")}</h4>
          </div>
          <button type="button" onClick={() => void downloadFromApi("/api/whatsapp/fallback/export")} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> {tr("Export 30d Logs CSV")}
          </button>
        </div>
        {data.recentFailed.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {tr("No failed messages in the recovery queue. All channels are healthy.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2 pr-3 font-medium">{tr("Time")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Channel")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Recipient")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Error")}</th>
                  <th className="py-2 text-right font-medium">{tr("Action")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentFailed.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap py-2 pr-3 text-slate-500">{dateIN(row.createdAt, true)}</td>
                    <td className="whitespace-nowrap py-2 pr-3">
                      <Badge color="red">{row.channel}</Badge>
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-slate-700">{row.to}</td>
                    <td className="max-w-xs truncate py-2 pr-3 text-rose-600" title={row.error ?? ""}>
                      {row.error || tr("Provider error")}
                    </td>
                    <td className="whitespace-nowrap py-2 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={retryFailed.isPending && retryFailed.variables === row.id}
                        onClick={() => retryFailed.mutate(row.id)}
                      >
                        <RefreshCw className="size-3" /> {tr("Retry Failover")}
                      </Button>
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
