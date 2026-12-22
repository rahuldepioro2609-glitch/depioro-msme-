import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, BellRing, CalendarDays, FileText, Gift, GitBranch, MessageCircle, PackageSearch, PhoneCall, PhoneMissed, Play, Receipt, ShieldAlert, ShieldCheck, ShoppingBag, Zap } from "lucide-react";
import { useState } from "react";
import { AutomationAnalyticsCard } from "../components/AutomationAnalyticsCard";
import { AutomationGuardrailsCard } from "../components/AutomationGuardrailsCard";
import { LeadDripSequencesCard } from "../components/LeadDripSequencesCard";
import { LowRatingRecoveryCard } from "../components/LowRatingRecoveryCard";
import { MissedCallResponderCard } from "../components/MissedCallResponderCard";
import { OccasionJourneysCard } from "../components/OccasionJourneysCard";
import { Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Toggle, cx, errorText, useToast } from "../components/ui";
import { WorkflowEngineCard } from "../components/WorkflowEngineCard";
import { api, post, put } from "../lib/api";
import { dateIN, prettyPhone, timeAgo, toRupeeInput, toPaise } from "../lib/format";
import type { AutomationRule, MessageLog } from "../lib/types";

const ICONS = { PAYMENT_REMINDER: BellRing, INVOICE_WHATSAPP: FileText, PAYMENT_RECEIPT: Receipt, ORDER_UPDATES: ShoppingBag, LOW_STOCK_ALERT: PackageSearch, DAILY_REPORT: CalendarDays };

export function AutomationPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [section, setSection] = useState<"workflows" | "journeys" | "recovery" | "analytics">("workflows");
  const [workflowView, setWorkflowView] = useState<"engine" | "rules">("engine");
  const [journeyView, setJourneyView] = useState<"occasions" | "drips">("occasions");
  const [recoveryView, setRecoveryView] = useState<"responder" | "lowrating">("responder");
  const [analyticsView, setAnalyticsView] = useState<"funnel" | "guardrails">("funnel");
  const { data, isLoading } = useQuery({ queryKey: ["automations"], queryFn: () => api<{ rules: AutomationRule[]; providers: { whatsapp: string; voice: string } }>("/automations") });
  const [channel, setChannel] = useState<"" | "WHATSAPP" | "CALL">("");
  const { data: messages } = useQuery({ queryKey: ["messages", channel], queryFn: () => api<MessageLog[]>(`/messages${channel ? `?channel=${channel}` : ""}`) });

  const update = useMutation({
    mutationFn: ({ type, body }: { type: string; body: Partial<Pick<AutomationRule, "enabled" | "config">> }) => put(`/automations/${type}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["automations"] }),
    onError: (e) => toast(errorText(e), "error"),
  });
  const runNow = useMutation({
    mutationFn: () => post<{ checked: number; whatsapp: number; calls: number; failed: number }>("/automations/PAYMENT_REMINDER/run"),
    onSuccess: (r) => {
      toast(`${r.checked} customers checked: ${r.whatsapp} WhatsApp, ${r.calls} calls`);
      qc.invalidateQueries({ queryKey: ["messages"] });
      qc.invalidateQueries({ queryKey: ["automations"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const live = { whatsapp: data.providers.whatsapp !== "mock", voice: data.providers.voice !== "mock" };

  return (
    <>
      <PageHeader title="Automation" subtitle="Event-driven marketing workflows, WhatsApp journeys & automated reminders." />

      <div className="mb-4 flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["workflows", "Workflows & Rules", Zap],
            ["journeys", "Customer Journeys", Gift],
            ["recovery", "Recovery & Alerts", PhoneMissed],
            ["analytics", "Analytics & Guardrails", BarChart3],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {section === "journeys" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["occasions", "Occasion Auto-Offers", Gift],
                ["drips", "Drip Sequences", GitBranch],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setJourneyView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  journeyView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {journeyView === "occasions" ? <OccasionJourneysCard /> : <LeadDripSequencesCard />}
        </div>
      ) : section === "recovery" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["responder", "Missed-Call & Recovery", PhoneMissed],
                ["lowrating", "Low-Rating Recovery", ShieldAlert],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRecoveryView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  recoveryView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {recoveryView === "responder" ? <MissedCallResponderCard /> : <LowRatingRecoveryCard />}
        </div>
      ) : section === "analytics" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["funnel", "Analytics & Funnel", BarChart3],
                ["guardrails", "Guardrails & Caps", ShieldCheck],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAnalyticsView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  analyticsView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {analyticsView === "funnel" ? <AutomationAnalyticsCard /> : <AutomationGuardrailsCard />}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["engine", "Event Workflows", Zap],
                ["rules", "Core Rules & Logs", BellRing],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setWorkflowView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  workflowView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {workflowView === "engine" ? (
            <WorkflowEngineCard />
          ) : (
            <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <ProviderCard icon={<MessageCircle className="size-5" />} title="WhatsApp" live={live.whatsapp} liveText="Connected to WhatsApp Business Cloud API" mockText="Test mode: messages are logged, not delivered. Add WhatsApp Cloud API keys in server/.env to go live." />
        <ProviderCard icon={<PhoneCall className="size-5" />} title="Automated calls" live={live.voice} liveText="Connected to Twilio voice (Hindi text-to-speech)" mockText="Test mode: calls are logged, not placed. Add Twilio keys in server/.env to go live." />
      </div>

      <div className="space-y-3">
        {data.rules.map((r) => {
          const Icon = ICONS[r.type];
          return (
            <Card key={r.id} className="p-5">
              <div className="flex items-start gap-4">
                <div className={cx("flex size-11 shrink-0 items-center justify-center rounded-xl", r.enabled ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-400")}>
                  <Icon className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{r.title}</h3>
                      <p className="mt-0.5 text-sm text-slate-500">{r.description}</p>
                    </div>
                    <Toggle checked={r.enabled} onChange={(enabled) => update.mutate({ type: r.type, body: { enabled } })} />
                  </div>
                  {r.type === "PAYMENT_REMINDER" && <ReminderConfig rule={r} onSave={(config) => update.mutate({ type: r.type, body: { config } }, { onSuccess: () => toast("Reminder settings saved") })} onRun={() => runNow.mutate()} running={runNow.isPending} />}
                  {r.type === "ORDER_UPDATES" && (
                    <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
                      <input type="checkbox" className="size-4 accent-brand-600" checked={r.config.notifyOwner !== false} onChange={(e) => update.mutate({ type: r.type, body: { config: { notifyOwner: e.target.checked } } })} />
                      Also alert me on WhatsApp for every new order
                    </label>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mb-3 mt-8 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Message & call log</h2>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
          {(
            [
              ["", "All"],
              ["WHATSAPP", "WhatsApp"],
              ["CALL", "Calls"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setChannel(k)} className={cx("rounded-lg px-3 py-1", channel === k ? "bg-white shadow-sm" : "text-slate-600")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <Card>
        {!messages?.length ? (
          <p className="p-8 text-center text-sm text-slate-500">No messages yet</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {messages.map((m) => (
              <li key={m.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge color={m.channel === "CALL" ? "blue" : "green"}>
                    {m.channel === "CALL" ? <PhoneCall className="size-3" /> : <MessageCircle className="size-3" />}
                    {m.channel === "CALL" ? "Call" : "WhatsApp"}
                  </Badge>
                  <span className="font-semibold text-slate-700">{m.customer?.name ?? prettyPhone(m.to)}</span>
                  <span className="text-slate-500">{m.kind.toLowerCase().replace("_", " ")}</span>
                  {m.automated && <Badge color="brand">auto</Badge>}
                  {m.status === "FAILED" ? <Badge color="red">failed</Badge> : <Badge>{m.provider === "mock" ? "test" : m.status.toLowerCase()}</Badge>}
                  <span className="ml-auto text-slate-400" title={dateIN(m.createdAt, true)}>
                    {timeAgo(m.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-sm text-slate-600">{m.body}</p>
                {m.error && <p className="mt-1 text-xs text-red-600">{m.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
            </>
          )}
        </div>
      )}
    </>
  );
}

function ProviderCard({ icon, title, live, liveText, mockText }: { icon: React.ReactNode; title: string; live: boolean; liveText: string; mockText: string }) {
  return (
    <Card className={cx("flex items-start gap-3 p-4", live ? "border-emerald-200 bg-emerald-50/50" : "border-amber-200 bg-amber-50/50")}>
      <div className={cx("flex size-10 shrink-0 items-center justify-center rounded-xl text-white", live ? "bg-emerald-600" : "bg-amber-500")}>{icon}</div>
      <div>
        <p className="flex items-center gap-2 font-semibold">
          {title} <Badge color={live ? "green" : "amber"}>{live ? "Live" : "Test mode"}</Badge>
        </p>
        <p className="mt-0.5 text-xs text-slate-600">{live ? liveText : mockText}</p>
      </div>
    </Card>
  );
}

function ReminderConfig({ rule, onSave, onRun, running }: { rule: AutomationRule; onSave: (c: AutomationRule["config"]) => void; onRun: () => void; running: boolean }) {
  const [c, setC] = useState({
    minDue: toRupeeInput(rule.config.minDue ?? 50000),
    everyDays: String(rule.config.everyDays ?? 3),
    channel: rule.config.channel ?? "WHATSAPP",
    callAfter: String(rule.config.callAfter ?? 2),
  });
  return (
    <div className="mt-4 rounded-xl bg-slate-50 p-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Minimum due (₹)">
          <Input inputMode="numeric" value={c.minDue} onChange={(e) => setC({ ...c, minDue: e.target.value.replace(/[^\d.]/g, "") })} />
        </Field>
        <Field label="Remind every (days)">
          <Input inputMode="numeric" value={c.everyDays} onChange={(e) => setC({ ...c, everyDays: e.target.value.replace(/\D/g, "") })} />
        </Field>
        <Field label="First reminder via">
          <Select value={c.channel} onChange={(e) => setC({ ...c, channel: e.target.value as "WHATSAPP" | "CALL" })}>
            <option value="WHATSAPP">WhatsApp</option>
            <option value="CALL">Voice call</option>
          </Select>
        </Field>
        <Field label="Call after N reminders" hint="0 = never call">
          <Input inputMode="numeric" value={c.callAfter} disabled={c.channel === "CALL"} onChange={(e) => setC({ ...c, callAfter: e.target.value.replace(/\D/g, "") })} />
        </Field>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Runs automatically every 15 minutes between 9 AM and 8 PM (IST).{rule.lastRunAt ? ` Last run ${timeAgo(rule.lastRunAt)}.` : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onSave({ minDue: toPaise(c.minDue), everyDays: Math.max(1, Number(c.everyDays) || 1), channel: c.channel, callAfter: Number(c.callAfter) || 0 })}>
          Save settings
        </Button>
        <Button size="sm" variant="secondary" onClick={onRun} loading={running}>
          <Play className="size-3.5" /> Run now
        </Button>
      </div>
    </div>
  );
}
