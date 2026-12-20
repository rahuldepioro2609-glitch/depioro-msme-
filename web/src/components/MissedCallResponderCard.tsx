import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  Download,
  MessageSquareText,
  PhoneMissed,
  Play,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, Toggle, cx, errorText, useToast } from "./ui";
import { api, post, put, apiFetch } from "../lib/api";
import { timeAgo } from "../lib/format";

type ResponderLanguage = "HINGLISH" | "ENGLISH" | "HINDI";

interface ResponderConfig {
  businessHoursStartIst: number;
  businessHoursEndIst: number;
  missedCall: {
    enabled: boolean;
    cooldownMinutes: number;
    autoCreateCrmLead: boolean;
    notifyOwner: boolean;
    language: ResponderLanguage;
    inHoursTemplate: string;
    afterHoursTemplate: string;
  };
  abandonedInquiry: {
    enabled: boolean;
    staleMinutes: number;
    lookbackDays: number;
    respectQuietHours: boolean;
    language: ResponderLanguage;
    template: string;
  };
}

interface PendingAbandoned {
  leadId: string;
  contactName: string;
  contactPhone: string;
  source: string;
  createdAt: string;
  staleMinutesElapsed: number;
  renderedMessage: string;
}

interface ResponderEvent {
  id: string;
  kind: "MISSED_CALL" | "ABANDONED_INQUIRY";
  contactName: string;
  contactPhone: string;
  leadId?: string | null;
  status: "SENT" | "SUPPRESSED_COOLDOWN" | "DISABLED" | "DRY_RUN";
  isAfterHours?: boolean;
  message: string;
  reason?: string;
  createdAt: string;
}

interface ResponderPayload {
  config: ResponderConfig;
  hoursStatus: { withinHours: boolean; istHour: number };
  summary: {
    missedCallEnabled: boolean;
    abandonedEnabled: boolean;
    missedCallSent: number;
    missedCallSuppressed: number;
    abandonedRecovered: number;
    pendingAbandonedCount: number;
  };
  pendingAbandoned: PendingAbandoned[];
  recentEvents: ResponderEvent[];
  defaultTemplates: {
    missedCallInHours: Record<ResponderLanguage, string>;
    missedCallAfterHours: Record<ResponderLanguage, string>;
    abandonedInquiry: Record<ResponderLanguage, string>;
  };
}

export function MissedCallResponderCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["workflows-responder"],
    queryFn: () => api<ResponderPayload>("/workflows/responder"),
  });

  const [draft, setDraft] = useState<ResponderConfig | null>(null);
  const [callerPhone, setCallerPhone] = useState("9876543210");
  const [callerName, setCallerName] = useState("Rohan Verma");
  const [lastPreview, setLastPreview] = useState<ResponderEvent | null>(null);

  useEffect(() => {
    if (data?.config) setDraft(data.config);
  }, [data?.config]);

  const saveConfig = useMutation({
    mutationFn: (cfg: ResponderConfig) => put("/workflows/responder/config", cfg),
    onSuccess: () => {
      toast("Missed-call & abandoned inquiry settings saved");
      qc.invalidateQueries({ queryKey: ["workflows-responder"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const triggerMissedCall = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<{ dryRun: boolean; event: ResponderEvent; leadId: string | null }>(
        "/workflows/responder/missed-call",
        { callerPhone, callerName, dryRun },
      ),
    onSuccess: (res) => {
      setLastPreview(res.event);
      if (res.dryRun) {
        toast("Dry-run preview generated (no message sent)");
      } else if (res.event.status === "SENT") {
        toast(`Instant WhatsApp text-back sent to ${res.event.contactPhone}`);
        qc.invalidateQueries({ queryKey: ["workflows-responder"] });
      } else {
        toast(res.event.reason ?? `Responder status: ${res.event.status}`, "error");
        qc.invalidateQueries({ queryKey: ["workflows-responder"] });
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const recoverAbandoned = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<{ dryRun: boolean; recoveredCount: number; skippedAlreadyRecovered: number; events: ResponderEvent[] }>(
        "/workflows/responder/recover-abandoned",
        { dryRun, maxBatch: 25 },
      ),
    onSuccess: (res) => {
      if (res.dryRun) {
        toast(`Preview: ${res.recoveredCount} abandoned inquiry nudge(s) ready`);
        if (res.events[0]) setLastPreview(res.events[0]);
      } else {
        toast(`Recovered ${res.recoveredCount} abandoned inquiry lead(s) via WhatsApp`);
        qc.invalidateQueries({ queryKey: ["workflows-responder"] });
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const token = localStorage.getItem("depioro_token") || localStorage.getItem("token") || "";
      const res = await apiFetch("/api/workflows/responder/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-responder-events.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data || !draft) return <Spinner />;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>IST Routing Mode</span>
            <Clock className="size-4 text-brand-600" />
          </div>
          <p className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">
            {data.hoursStatus.withinHours ? "In-Hours" : "After-Hours"}
          </p>
          <p className="text-xs text-slate-500">
            {draft.businessHoursStartIst}:00–{draft.businessHoursEndIst}:00 IST (now {data.hoursStatus.istHour}:00)
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Missed-Call Text-Backs</span>
            <PhoneMissed className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.missedCallSent}
          </p>
          <p className="text-xs text-slate-500">
            {draft.missedCall.enabled ? "Auto-responder active" : "Paused"}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Cooldown Suppressed</span>
            <ShieldCheck className="size-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.missedCallSuppressed}
          </p>
          <p className="text-xs text-slate-500">
            {draft.missedCall.cooldownMinutes}m anti-spam window
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pending Stale Leads</span>
            <RefreshCw className="size-4 text-rose-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.pendingAbandonedCount}
          </p>
          <p className="text-xs text-slate-500">
            Uncontacted &gt; {draft.abandonedInquiry.staleMinutes}m
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Inquiries Recovered</span>
            <UserCheck className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.abandonedRecovered}
          </p>
          <p className="text-xs text-slate-500">One-time recovery nudges</p>
        </Card>
      </div>

      {/* Config Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Missed-Call Instant Text-Back */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <PhoneMissed className="size-4 text-brand-600" />
                Missed-Call Instant Text-Back
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Automatically send a Hinglish/English/Hindi WhatsApp reply when a customer call is missed.
              </p>
            </div>
            <Toggle
              checked={draft.missedCall.enabled}
              onChange={(enabled) =>
                setDraft({ ...draft, missedCall: { ...draft.missedCall, enabled } })
              }
            />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Open Hour (IST)">
              <Input
                type="number"
                min={0}
                max={22}
                value={draft.businessHoursStartIst}
                onChange={(e) =>
                  setDraft({ ...draft, businessHoursStartIst: Number(e.target.value) || 0 })
                }
              />
            </Field>
            <Field label="Close Hour (IST)">
              <Input
                type="number"
                min={1}
                max={24}
                value={draft.businessHoursEndIst}
                onChange={(e) =>
                  setDraft({ ...draft, businessHoursEndIst: Number(e.target.value) || 21 })
                }
              />
            </Field>
            <Field label="Cooldown (mins)">
              <Input
                type="number"
                min={5}
                max={1440}
                value={draft.missedCall.cooldownMinutes}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    missedCall: { ...draft.missedCall, cooldownMinutes: Number(e.target.value) || 30 },
                  })
                }
              />
            </Field>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Template Language">
              <Select
                value={draft.missedCall.language}
                onChange={(e) => {
                  const lang = e.target.value as ResponderLanguage;
                  setDraft({
                    ...draft,
                    missedCall: {
                      ...draft.missedCall,
                      language: lang,
                      inHoursTemplate: data.defaultTemplates.missedCallInHours[lang],
                      afterHoursTemplate: data.defaultTemplates.missedCallAfterHours[lang],
                    },
                  });
                }}
              >
                <option value="HINGLISH">Hinglish</option>
                <option value="ENGLISH">English</option>
                <option value="HINDI">Hindi</option>
              </Select>
            </Field>
            <div className="flex flex-col justify-end gap-2 pb-1 text-xs text-slate-600 dark:text-slate-300">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-600"
                  checked={draft.missedCall.autoCreateCrmLead}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      missedCall: { ...draft.missedCall, autoCreateCrmLead: e.target.checked },
                    })
                  }
                />
                Auto-create HOT CRM lead
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-600"
                  checked={draft.missedCall.notifyOwner}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      missedCall: { ...draft.missedCall, notifyOwner: e.target.checked },
                    })
                  }
                />
                Notify owner in workspace alerts
              </label>
            </div>
          </div>

          <div className="mt-3 space-y-3">
            <Field label="In-Hours WhatsApp Template" hint="Tokens: {{contactName}}, {{businessName}}, {{storeUrl}}">
              <textarea
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                value={draft.missedCall.inHoursTemplate}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    missedCall: { ...draft.missedCall, inHoursTemplate: e.target.value },
                  })
                }
              />
            </Field>
            <Field label="After-Hours WhatsApp Template">
              <textarea
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                value={draft.missedCall.afterHoursTemplate}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    missedCall: { ...draft.missedCall, afterHoursTemplate: e.target.value },
                  })
                }
              />
            </Field>
          </div>
        </Card>

        {/* Abandoned Inquiry Auto-Recovery */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <MessageSquareText className="size-4 text-indigo-600" />
                Abandoned Inquiry Auto-Recovery
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Re-engage open CRM inquiries that haven&apos;t been contacted within your response SLA.
              </p>
            </div>
            <Toggle
              checked={draft.abandonedInquiry.enabled}
              onChange={(enabled) =>
                setDraft({ ...draft, abandonedInquiry: { ...draft.abandonedInquiry, enabled } })
              }
            />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Stale SLA (mins)">
              <Input
                type="number"
                min={15}
                max={10080}
                value={draft.abandonedInquiry.staleMinutes}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    abandonedInquiry: {
                      ...draft.abandonedInquiry,
                      staleMinutes: Number(e.target.value) || 120,
                    },
                  })
                }
              />
            </Field>
            <Field label="Lookback (days)">
              <Input
                type="number"
                min={1}
                max={30}
                value={draft.abandonedInquiry.lookbackDays}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    abandonedInquiry: {
                      ...draft.abandonedInquiry,
                      lookbackDays: Number(e.target.value) || 7,
                    },
                  })
                }
              />
            </Field>
            <Field label="Language">
              <Select
                value={draft.abandonedInquiry.language}
                onChange={(e) => {
                  const lang = e.target.value as ResponderLanguage;
                  setDraft({
                    ...draft,
                    abandonedInquiry: {
                      ...draft.abandonedInquiry,
                      language: lang,
                      template: data.defaultTemplates.abandonedInquiry[lang],
                    },
                  });
                }}
              >
                <option value="HINGLISH">Hinglish</option>
                <option value="ENGLISH">English</option>
                <option value="HINDI">Hindi</option>
              </Select>
            </Field>
          </div>

          <div className="mt-3">
            <Field label="Abandoned Inquiry Follow-Up Template" hint="Sent once per uncontacted open lead">
              <textarea
                rows={3}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                value={draft.abandonedInquiry.template}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    abandonedInquiry: { ...draft.abandonedInquiry, template: e.target.value },
                  })
                }
              />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                className="size-4 accent-brand-600"
                checked={draft.abandonedInquiry.respectQuietHours}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    abandonedInquiry: {
                      ...draft.abandonedInquiry,
                      respectQuietHours: e.target.checked,
                    },
                  })
                }
              />
              Respect IST quiet hours (9 PM–9 AM)
            </label>
            <Button
              size="sm"
              onClick={() => saveConfig.mutate(draft)}
              loading={saveConfig.isPending}
            >
              <Save className="size-3.5" /> Save Settings
            </Button>
          </div>
        </Card>
      </div>

      {/* Live Missed-Call Simulator + Pending Abandoned Queue */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-base font-semibold">Log / Test Missed Call</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Simulate an incoming missed call or log a real missed call to trigger instant WhatsApp text-back.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Caller Phone">
              <Input
                value={callerPhone}
                onChange={(e) => setCallerPhone(e.target.value)}
                placeholder="9876543210"
              />
            </Field>
            <Field label="Caller Name (Optional)">
              <Input
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                placeholder="Customer Name"
              />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => triggerMissedCall.mutate(true)}
              loading={triggerMissedCall.isPending}
            >
              <Play className="size-3.5" /> Dry-Run Preview
            </Button>
            <Button
              size="sm"
              onClick={() => triggerMissedCall.mutate(false)}
              loading={triggerMissedCall.isPending}
            >
              <Send className="size-3.5" /> Trigger Text-Back
            </Button>
          </div>

          {lastPreview && (
            <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/50 p-3 text-xs dark:border-brand-900 dark:bg-brand-950/30">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-brand-700 dark:text-brand-300">
                  {lastPreview.kind === "MISSED_CALL" ? "Missed-Call Preview" : "Abandoned Nudge Preview"}
                </span>
                <Badge color={lastPreview.status === "SENT" ? "green" : lastPreview.status === "DRY_RUN" ? "blue" : "amber"}>
                  {lastPreview.status}
                </Badge>
              </div>
              <p className="mt-1.5 whitespace-pre-line text-slate-700 dark:text-slate-200">
                {lastPreview.message}
              </p>
              {lastPreview.reason && (
                <p className="mt-1 text-amber-700 dark:text-amber-300">{lastPreview.reason}</p>
              )}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Pending Abandoned Inquiries</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Open leads with no response yet beyond {draft.abandonedInquiry.staleMinutes} minutes.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => recoverAbandoned.mutate(true)}
                loading={recoverAbandoned.isPending}
                disabled={data.pendingAbandoned.length === 0}
              >
                Preview
              </Button>
              <Button
                size="sm"
                onClick={() => recoverAbandoned.mutate(false)}
                loading={recoverAbandoned.isPending}
                disabled={data.pendingAbandoned.length === 0}
              >
                <Send className="size-3.5" /> Recover All Due ({data.pendingAbandoned.length})
              </Button>
            </div>
          </div>

          {data.pendingAbandoned.length === 0 ? (
            <p className="mt-6 rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-800/50">
              No stale uncontacted inquiries right now. All open CRM leads are within SLA.
            </p>
          ) : (
            <ul className="mt-3 max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.pendingAbandoned.map((lead) => (
                <li key={lead.leadId} className="py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {lead.contactName}
                    </span>
                    <Badge color="amber">{lead.staleMinutesElapsed}m waiting</Badge>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                    <span>{lead.contactPhone}</span>
                    <span>•</span>
                    <span>{lead.source}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Recent Responder Events Log */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Recent Auto-Responder Activity</h3>
            <p className="text-xs text-slate-500">
              Audit trail of missed-call text-backs, cooldown suppressions, and abandoned inquiry recoveries.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>

        {data.recentEvents.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No missed-call or abandoned inquiry events logged yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recentEvents.map((ev) => (
              <li key={ev.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge color={ev.kind === "MISSED_CALL" ? "brand" : "blue"}>
                    {ev.kind === "MISSED_CALL" ? "Missed Call" : "Abandoned Inquiry"}
                  </Badge>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {ev.contactName}
                  </span>
                  <span className="text-slate-500">{ev.contactPhone}</span>
                  <Badge
                    color={
                      ev.status === "SENT"
                        ? "green"
                        : ev.status === "SUPPRESSED_COOLDOWN"
                          ? "amber"
                          : "gray"
                    }
                  >
                    {ev.status}
                  </Badge>
                  {ev.isAfterHours && <Badge color="amber">After-Hours</Badge>}
                  <span className={cx("ml-auto text-slate-400")}>{timeAgo(ev.createdAt)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
                  {ev.message}
                </p>
                {ev.reason && <p className="mt-0.5 text-xs text-amber-600">{ev.reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
