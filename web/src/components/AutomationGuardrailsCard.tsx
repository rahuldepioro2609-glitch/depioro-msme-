import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Flag,
  Moon,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, Toggle, errorText, useToast } from "./ui";
import { api, del, post, put, apiFetch } from "../lib/api";
import { timeAgo } from "../lib/format";

type GoalExitEvent =
  | "LEAD_WON"
  | "INVOICE_PAID"
  | "ORDER_PLACED"
  | "REVIEW_SUBMITTED"
  | "LEAD_LOST";

interface GuardrailsConfig {
  enabled: boolean;
  maxMessagesPerDay: number;
  maxMessagesPerWeek: number;
  minGapMinutes: number;
  respectQuietHours: boolean;
  quietHoursStartIst: number;
  quietHoursEndIst: number;
  enabledGoalExits: GoalExitEvent[];
}

interface SuppressionEntry {
  phone: string;
  reason: string;
  addedAt: string;
}

interface DecisionLog {
  id: string;
  phone: string;
  contactName: string;
  channel: string;
  status: string;
  reason: string;
  sentLast24h: number;
  sentLast7d: number;
  goalEvent: string | null;
  checkedAt: string;
}

interface GuardrailsPayload {
  config: GuardrailsConfig;
  quietHoursStatus: { inQuietHours: boolean; istHour: number };
  summary: {
    enabled: boolean;
    activeGoalExits: number;
    suppressedCount: number;
    contactsAtDailyCapToday: number;
    automatedSent7d: number;
    blockedChecksCount: number;
    allowedChecksCount: number;
  };
  goalCatalog: Array<{ key: GoalExitEvent; label: string; description: string }>;
  suppressedPhones: SuppressionEntry[];
  recentDecisions: DecisionLog[];
}

export function AutomationGuardrailsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["workflows-guardrails"],
    queryFn: () => api<GuardrailsPayload>("/workflows/guardrails"),
  });

  const [draft, setDraft] = useState<GuardrailsConfig | null>(null);
  const [dndPhone, setDndPhone] = useState("");
  const [dndReason, setDndReason] = useState("Customer requested opt-out");
  const [testPhone, setTestPhone] = useState("");
  const [testName, setTestName] = useState("Sample Contact");
  const [testGoal, setTestGoal] = useState<string>("");

  useEffect(() => {
    if (data?.config) setDraft(data.config);
  }, [data?.config]);

  const saveConfig = useMutation({
    mutationFn: (cfg: GuardrailsConfig) => put("/workflows/guardrails/config", cfg),
    onSuccess: () => {
      toast("Guardrails & frequency caps saved");
      qc.invalidateQueries({ queryKey: ["workflows-guardrails"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const addDnd = useMutation({
    mutationFn: () => post("/workflows/guardrails/suppressions", { phone: dndPhone, reason: dndReason }),
    onSuccess: () => {
      setDndPhone("");
      toast("Number added to DND suppression list");
      qc.invalidateQueries({ queryKey: ["workflows-guardrails"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeDnd = useMutation({
    mutationFn: (phone: string) => del(`/workflows/guardrails/suppressions/${encodeURIComponent(phone)}`),
    onSuccess: () => {
      toast("Number removed from DND list");
      qc.invalidateQueries({ queryKey: ["workflows-guardrails"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runCheck = useMutation({
    mutationFn: () =>
      post<{ allowed: boolean; status: string; reason: string }>("/workflows/guardrails/check", {
        phone: testPhone,
        contactName: testName,
        channel: "WHATSAPP",
        ...(testGoal ? { achievedGoals: [testGoal] } : {}),
      }),
    onSuccess: (res) => {
      toast(res.allowed ? `Allowed: ${res.reason}` : `Blocked (${res.status}): ${res.reason}`);
      qc.invalidateQueries({ queryKey: ["workflows-guardrails"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const token = localStorage.getItem("depioro_token") || localStorage.getItem("token") || "";
      const res = await apiFetch("/api/workflows/guardrails/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-automation-guardrails.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const toggleGoal = (goal: GoalExitEvent) => {
    if (!draft) return;
    const exists = draft.enabledGoalExits.includes(goal);
    setDraft({
      ...draft,
      enabledGoalExits: exists
        ? draft.enabledGoalExits.filter((g) => g !== goal)
        : [...draft.enabledGoalExits, goal],
    });
  };

  if (isLoading || !data || !draft) return <Spinner />;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Daily Cap</span>
            <ShieldCheck className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {draft.maxMessagesPerDay}/day
          </p>
          <p className="text-xs text-slate-500">{draft.maxMessagesPerWeek}/week per contact</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Quiet Hours (IST)</span>
            <Moon className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.quietHoursStatus.inQuietHours ? "Active" : "Open"}
          </p>
          <p className="text-xs text-slate-500">
            {draft.quietHoursStartIst}:00–{draft.quietHoursEndIst}:00 IST
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Goal Exits</span>
            <Flag className="size-4 text-brand-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.activeGoalExits}
          </p>
          <p className="text-xs text-slate-500">Auto-stop triggers</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>DND Registry</span>
            <Ban className="size-4 text-rose-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.suppressedCount}
          </p>
          <p className="text-xs text-slate-500">Suppressed numbers</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Capped Today</span>
            <Clock className="size-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.contactsAtDailyCapToday}
          </p>
          <p className="text-xs text-slate-500">{data.summary.automatedSent7d} auto-sent (7d)</p>
        </Card>
      </div>

      {/* Policy Card */}
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <ShieldCheck className="size-4 text-emerald-600" />
              Global Frequency Capping & Goal-Based Exit Rules
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Protect customers from over-messaging across WhatsApp, SMS, drips, and campaigns while automatically stopping workflows when conversion goals are achieved.
            </p>
          </div>
          <Toggle
            checked={draft.enabled}
            onChange={(enabled) => setDraft({ ...draft, enabled })}
          />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Max / Contact / Day">
            <Input
              type="number"
              min={1}
              max={20}
              value={draft.maxMessagesPerDay}
              onChange={(e) =>
                setDraft({ ...draft, maxMessagesPerDay: Number(e.target.value) || 1 })
              }
            />
          </Field>
          <Field label="Max / Contact / Week">
            <Input
              type="number"
              min={1}
              max={50}
              value={draft.maxMessagesPerWeek}
              onChange={(e) =>
                setDraft({ ...draft, maxMessagesPerWeek: Number(e.target.value) || 1 })
              }
            />
          </Field>
          <Field label="Min Gap (minutes)">
            <Input
              type="number"
              min={0}
              max={1440}
              value={draft.minGapMinutes}
              onChange={(e) =>
                setDraft({ ...draft, minGapMinutes: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </Field>
          <Field label="Quiet Start (IST Hr)">
            <Input
              type="number"
              min={0}
              max={23}
              value={draft.quietHoursStartIst}
              onChange={(e) =>
                setDraft({ ...draft, quietHoursStartIst: Number(e.target.value) || 21 })
              }
            />
          </Field>
          <Field label="Quiet End (IST Hr)">
            <Input
              type="number"
              min={0}
              max={23}
              value={draft.quietHoursEndIst}
              onChange={(e) =>
                setDraft({ ...draft, quietHoursEndIst: Number(e.target.value) || 9 })
              }
            />
          </Field>
        </div>

        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            Goal-Based Exit Conditions (Stop Further Automation Immediately)
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.goalCatalog.map((goal) => {
              const checked = draft.enabledGoalExits.includes(goal.key);
              return (
                <label
                  key={goal.key}
                  className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs transition hover:border-brand-400 dark:border-slate-700"
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-brand-600"
                    checked={checked}
                    onChange={() => toggleGoal(goal.key)}
                  />
                  <span>
                    <span className="block font-semibold text-slate-800 dark:text-slate-100">
                      {goal.label}
                    </span>
                    <span className="text-slate-500">{goal.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={draft.respectQuietHours}
              onChange={(e) => setDraft({ ...draft, respectQuietHours: e.target.checked })}
            />
            Enforce IST overnight quiet hours globally
          </label>
          <Button
            size="sm"
            onClick={() => saveConfig.mutate(draft)}
            loading={saveConfig.isPending}
          >
            <Save className="size-3.5" /> Save Guardrails
          </Button>
        </div>
      </Card>

      {/* DND Registry + Live Eligibility Checker */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-base font-semibold">DND / Suppression Registry</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Blocked phone numbers are skipped by every workflow, drip, and campaign.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Input
              className="min-w-[140px] flex-1"
              placeholder="Phone (e.g. 9876543210)"
              value={dndPhone}
              onChange={(e) => setDndPhone(e.target.value)}
            />
            <Input
              className="min-w-[140px] flex-1"
              placeholder="Reason"
              value={dndReason}
              onChange={(e) => setDndReason(e.target.value)}
            />
            <Button
              size="sm"
              onClick={() => addDnd.mutate()}
              loading={addDnd.isPending}
              disabled={dndPhone.replace(/\D/g, "").length < 10}
            >
              <Plus className="size-3.5" /> Suppress
            </Button>
          </div>

          {data.suppressedPhones.length === 0 ? (
            <p className="mt-4 rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500 dark:bg-slate-800/50">
              No suppressed phone numbers yet.
            </p>
          ) : (
            <ul className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.suppressedPhones.map((entry) => (
                <li key={entry.phone} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{entry.phone}</p>
                    <p className="text-slate-500">{entry.reason}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => removeDnd.mutate(entry.phone)}
                    loading={removeDnd.isPending}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Live Eligibility Tester</h3>
              <p className="text-xs text-slate-500">
                Simulate a send check against caps, DND, IST quiet hours &amp; goal exits.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={handleExportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              placeholder="Phone number"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
            />
            <Input
              placeholder="Contact name"
              value={testName}
              onChange={(e) => setTestName(e.target.value)}
            />
            <Select value={testGoal} onChange={(e) => setTestGoal(e.target.value)}>
              <option value="">No goal achieved</option>
              {data.goalCatalog.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="mt-2">
            <Button
              size="sm"
              onClick={() => runCheck.mutate()}
              loading={runCheck.isPending}
              disabled={testPhone.replace(/\D/g, "").length < 10}
            >
              <Zap className="size-3.5" /> Test Eligibility
            </Button>
          </div>

          <ul className="mt-3 max-h-48 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {data.recentDecisions.length === 0 ? (
              <li className="py-5 text-center text-xs text-slate-500">
                No eligibility checks logged yet.
              </li>
            ) : (
              data.recentDecisions.map((d) => (
                <li key={d.id} className="py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={d.status === "ALLOWED" ? "green" : "amber"}>
                      {d.status === "ALLOWED" ? (
                        <CheckCircle2 className="mr-0.5 size-3" />
                      ) : (
                        <Ban className="mr-0.5 size-3" />
                      )}
                      {d.status}
                    </Badge>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {d.contactName} ({d.phone})
                    </span>
                    <span className="ml-auto text-slate-400">{timeAgo(d.checkedAt)}</span>
                  </div>
                  <p className="mt-0.5 text-slate-500">{d.reason}</p>
                </li>
              ))
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}
