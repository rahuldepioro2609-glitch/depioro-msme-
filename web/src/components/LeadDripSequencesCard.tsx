import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Download,
  GitBranch,
  LogOut,
  Play,
  Plus,
  Send,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, cx, errorText, useToast } from "./ui";
import { api, del, post, apiFetch } from "../lib/api";
import { timeAgo } from "../lib/format";

type DripLanguage = "HINGLISH" | "ENGLISH" | "HINDI";
type DripChannel = "WHATSAPP" | "SMS";

interface DripStep {
  id: string;
  order: number;
  title: string;
  delayHours: number;
  channel: DripChannel;
  message: string;
}

interface DripSequence {
  id: string;
  name: string;
  description: string;
  language: DripLanguage;
  enabled: boolean;
  exitOnWon: boolean;
  exitOnLost: boolean;
  respectQuietHours: boolean;
  steps: DripStep[];
  createdAt: string;
}

interface DripEnrollment {
  id: string;
  sequenceId: string;
  leadId: string;
  contactName: string;
  contactPhone: string;
  status: string;
  currentStepIndex: number;
  enrolledAt: string;
  lastSentAt: string | null;
}

interface DripLog {
  id: string;
  sequenceId: string;
  sequenceName: string;
  contactName: string;
  contactPhone: string;
  stepOrder: number;
  stepTitle: string;
  channel: DripChannel;
  message: string;
  status: "SENT" | "DRY_RUN" | "AUTO_EXITED" | "SKIPPED_QUIET_HOURS";
  sentAt: string;
}

interface DripsPayload {
  config: { sequences: DripSequence[] };
  summary: {
    totalSequences: number;
    activeSequences: number;
    activeEnrollments: number;
    completedEnrollments: number;
    exitedOnGoal: number;
    messagesSent: number;
    dueNowCount: number;
  };
  dueDispatches: Array<{
    enrollmentId: string;
    sequenceName: string;
    contactName: string;
    contactPhone: string;
    stepOrder: number;
    stepTitle: string;
    channel: DripChannel;
    message: string;
  }>;
  autoExitsPending: Array<{
    enrollmentId: string;
    contactName: string;
    newStatus: string;
    reason: string;
  }>;
  skippedQuietHours: number;
  activeEnrollments: DripEnrollment[];
  availableLeads: Array<{
    id: string;
    name: string;
    phone: string | null;
    source: string;
  }>;
  recentLogs: DripLog[];
}

export function LeadDripSequencesCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["workflows-drips"],
    queryFn: () => api<DripsPayload>("/workflows/drips"),
  });

  const [selectedSeqId, setSelectedSeqId] = useState<string>("");
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [showNewSeq, setShowNewSeq] = useState(false);
  const [newSeqName, setNewSeqName] = useState("");
  const [newSeqLang, setNewSeqLang] = useState<DripLanguage>("HINGLISH");
  const [newStepTitle, setNewStepTitle] = useState("Instant Welcome");
  const [newStepDelay, setNewStepDelay] = useState("0");
  const [newStepChannel, setNewStepChannel] = useState<DripChannel>("WHATSAPP");
  const [newStepMessage, setNewStepMessage] = useState(
    "Namaste {{contactName}}! {{businessName}} mein aapka swagat hai. Details ke liye reply karein!",
  );

  const activeSeqId = selectedSeqId || data?.config.sequences[0]?.id || "";

  const createSequence = useMutation({
    mutationFn: () =>
      post("/workflows/drips/sequences", {
        name: newSeqName.trim(),
        language: newSeqLang,
        enabled: true,
        exitOnWon: true,
        exitOnLost: true,
        respectQuietHours: true,
        steps: [
          {
            title: newStepTitle.trim() || "Step 1",
            delayHours: Math.max(0, Number(newStepDelay) || 0),
            channel: newStepChannel,
            message: newStepMessage.trim(),
          },
        ],
      }),
    onSuccess: () => {
      toast("Drip sequence created");
      setNewSeqName("");
      setShowNewSeq(false);
      qc.invalidateQueries({ queryKey: ["workflows-drips"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteSequence = useMutation({
    mutationFn: (id: string) => del(`/workflows/drips/sequences/${id}`),
    onSuccess: () => {
      toast("Drip sequence deleted");
      setSelectedSeqId("");
      qc.invalidateQueries({ queryKey: ["workflows-drips"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const enrollLeads = useMutation({
    mutationFn: () =>
      post<{ enrolledCount: number; skippedDuplicate: number }>(
        "/workflows/drips/enroll",
        { sequenceId: activeSeqId, leadIds: selectedLeadIds },
      ),
    onSuccess: (res) => {
      toast(
        `Enrolled ${res.enrolledCount} lead(s)${res.skippedDuplicate ? ` (${res.skippedDuplicate} already active)` : ""}`,
      );
      setSelectedLeadIds([]);
      qc.invalidateQueries({ queryKey: ["workflows-drips"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const exitEnrollment = useMutation({
    mutationFn: (enrollmentId: string) =>
      post(`/workflows/drips/enrollments/${enrollmentId}/exit`),
    onSuccess: () => {
      toast("Lead exited from drip sequence");
      qc.invalidateQueries({ queryKey: ["workflows-drips"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runDrips = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<{ dispatchedCount: number; autoExitedCount: number; skippedQuietHours: number }>(
        "/workflows/drips/run",
        { dryRun, ignoreQuietHours: dryRun },
      ),
    onSuccess: (res, dryRun) => {
      if (dryRun) {
        toast(`Preview: ${res.dispatchedCount} step(s) due, ${res.autoExitedCount} auto-exit(s)`);
      } else {
        toast(
          `Sent ${res.dispatchedCount} drip message(s), auto-exited ${res.autoExitedCount} lead(s)`,
        );
        qc.invalidateQueries({ queryKey: ["workflows-drips"] });
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const token = localStorage.getItem("depioro_token") || localStorage.getItem("token") || "";
      const res = await apiFetch("/api/workflows/drips/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-drip-sequences.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data) return <Spinner />;

  const toggleLead = (id: string) =>
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Sequences</span>
            <GitBranch className="size-4 text-brand-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.activeSequences}
          </p>
          <p className="text-xs text-slate-500">{data.summary.totalSequences} total configured</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Active Enrollments</span>
            <UserPlus className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.activeEnrollments}
          </p>
          <p className="text-xs text-slate-500">{data.summary.completedEnrollments} completed</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Steps Due Now</span>
            <Clock className="size-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.dueNowCount}
          </p>
          <p className="text-xs text-slate-500">
            {data.skippedQuietHours > 0
              ? `${data.skippedQuietHours} waiting quiet hours`
              : "Ready to dispatch"}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Goal Auto-Exits</span>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.exitedOnGoal}
          </p>
          <p className="text-xs text-slate-500">Stopped on WON / LOST</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Drip Messages Sent</span>
            <Send className="size-4 text-sky-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.messagesSent}
          </p>
          <p className="text-xs text-slate-500">WhatsApp & SMS touches</p>
        </Card>
      </div>

      {/* Sequences Catalog + Actions */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Nurture Drip Sequences</h3>
            <p className="text-xs text-slate-500">
              Multi-step timed follow-ups that automatically stop once a lead converts to WON or LOST.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setShowNewSeq((v) => !v)}>
              <Plus className="size-3.5" /> New Sequence
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => runDrips.mutate(true)}
              loading={runDrips.isPending}
            >
              <Play className="size-3.5" /> Dry-Run Due
            </Button>
            <Button
              size="sm"
              onClick={() => runDrips.mutate(false)}
              loading={runDrips.isPending}
              disabled={data.dueDispatches.length === 0 && data.autoExitsPending.length === 0}
            >
              <Send className="size-3.5" /> Run Due ({data.dueDispatches.length})
            </Button>
          </div>
        </div>

        {showNewSeq && (
          <div className="mb-4 rounded-xl border border-brand-200 bg-brand-50/40 p-4 dark:border-brand-900 dark:bg-brand-950/20">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Sequence Name">
                <Input
                  value={newSeqName}
                  onChange={(e) => setNewSeqName(e.target.value)}
                  placeholder="e.g. Festival Re-Engagement"
                />
              </Field>
              <Field label="Language">
                <Select
                  value={newSeqLang}
                  onChange={(e) => setNewSeqLang(e.target.value as DripLanguage)}
                >
                  <option value="HINGLISH">Hinglish</option>
                  <option value="ENGLISH">English</option>
                  <option value="HINDI">Hindi</option>
                </Select>
              </Field>
              <Field label="First Step Channel">
                <Select
                  value={newStepChannel}
                  onChange={(e) => setNewStepChannel(e.target.value as DripChannel)}
                >
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="SMS">SMS</option>
                </Select>
              </Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field label="Step 1 Title">
                <Input
                  value={newStepTitle}
                  onChange={(e) => setNewStepTitle(e.target.value)}
                />
              </Field>
              <Field label="Delay (hours)">
                <Input
                  type="number"
                  min={0}
                  max={2160}
                  value={newStepDelay}
                  onChange={(e) => setNewStepDelay(e.target.value)}
                />
              </Field>
            </div>
            <div className="mt-3">
              <Field label="Step 1 Message" hint="Tokens: {{contactName}}, {{businessName}}, {{storeUrl}}">
                <textarea
                  rows={2}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  value={newStepMessage}
                  onChange={(e) => setNewStepMessage(e.target.value)}
                />
              </Field>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowNewSeq(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => createSequence.mutate()}
                loading={createSequence.isPending}
                disabled={!newSeqName.trim() || !newStepMessage.trim()}
              >
                Create Sequence
              </Button>
            </div>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {data.config.sequences.map((seq) => (
            <div
              key={seq.id}
              onClick={() => setSelectedSeqId(seq.id)}
              className={cx(
                "cursor-pointer rounded-xl border p-4 transition",
                activeSeqId === seq.id
                  ? "border-brand-500 bg-brand-50/40 dark:border-brand-500 dark:bg-brand-950/20"
                  : "border-slate-200 hover:border-slate-300 dark:border-slate-800",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-white">{seq.name}</h4>
                  <p className="mt-0.5 text-xs text-slate-500">{seq.description || "Custom drip sequence"}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge color="brand">{seq.language}</Badge>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSequence.mutate(seq.id);
                    }}
                    className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Delete sequence"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-3 space-y-1.5">
                {seq.steps.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1.5 text-xs dark:bg-slate-900/70"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      #{st.order} {st.title}
                    </span>
                    <span className="text-slate-500">
                      {st.delayHours === 0 ? "Immediate" : `+${st.delayHours}h`} • {st.channel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Enroll Leads + Active Enrollments */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Enroll Open CRM Leads</h3>
              <p className="text-xs text-slate-500">
                Select open leads with valid phones to enroll into the selected sequence.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => enrollLeads.mutate()}
              loading={enrollLeads.isPending}
              disabled={!activeSeqId || selectedLeadIds.length === 0}
            >
              <UserPlus className="size-3.5" /> Enroll ({selectedLeadIds.length})
            </Button>
          </div>
          {data.availableLeads.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-800/50">
              No open CRM leads with phone numbers found.
            </p>
          ) : (
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.availableLeads.map((lead) => (
                <li key={lead.id} className="flex items-center gap-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={selectedLeadIds.includes(lead.id)}
                    onChange={() => toggleLead(lead.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {lead.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {lead.phone} • {lead.source}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-semibold">Active Enrollments</h3>
          <p className="mb-3 text-xs text-slate-500">
            Leads currently moving through automated nurture sequences.
          </p>
          {data.activeEnrollments.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-800/50">
              No active drip enrollments yet.
            </p>
          ) : (
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.activeEnrollments.map((enr) => {
                const seq = data.config.sequences.find((s) => s.id === enr.sequenceId);
                return (
                  <li key={enr.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                        {enr.contactName}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {seq?.name ?? enr.sequenceId} • Step {enr.currentStepIndex + 1}/
                        {seq?.steps.length ?? "?"}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => exitEnrollment.mutate(enr.id)}
                      loading={exitEnrollment.isPending}
                    >
                      <LogOut className="size-3" /> Exit
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Recent Logs */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Drip Dispatch & Auto-Exit Log</h3>
            <p className="text-xs text-slate-500">
              Chronological history of sent sequence steps and automatic goal exits.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>

        {data.recentLogs.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No drip activity logged yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recentLogs.map((log) => (
              <li key={log.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge color={log.channel === "WHATSAPP" ? "green" : "blue"}>
                    {log.channel}
                  </Badge>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {log.contactName}
                  </span>
                  <span className="text-slate-500">
                    {log.sequenceName} • {log.stepTitle}
                  </span>
                  <Badge
                    color={
                      log.status === "SENT"
                        ? "green"
                        : log.status === "AUTO_EXITED"
                          ? "brand"
                          : "amber"
                    }
                  >
                    {log.status}
                  </Badge>
                  <span className="ml-auto text-slate-400">{timeAgo(log.sentAt)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
                  {log.message}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
