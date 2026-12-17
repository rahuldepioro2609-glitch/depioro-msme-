import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlarmClock,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { api, del, patch, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, EmptyState, Field, Input, Select, errorText, useToast } from "./ui";

interface FollowUpTask {
  id: string;
  leadId: string | null;
  leadName: string | null;
  leadPhone: string | null;
  title: string;
  type: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  status: "PENDING" | "COMPLETED" | "CANCELLED";
  dueAt: string;
  durationMinutes: number;
  reminderMinutesBefore: number;
  notes: string | null;
  assigneeName: string | null;
  createdAt: string;
  completedAt: string | null;
  bucket: "OVERDUE" | "TODAY" | "UPCOMING" | "COMPLETED";
  isOverdue: boolean;
  googleCalendarUrl: string;
  outlookCalendarUrl: string;
  whatsappUrl: string | null;
}

interface TasksResponse {
  tasks: FollowUpTask[];
  summary: {
    totalTasks: number;
    pendingCount: number;
    overdueCount: number;
    dueTodayCount: number;
    upcomingCount: number;
    completedCount: number;
    highPriorityPendingCount: number;
    completionRatePct: number;
  };
  calendarFeedUrl: string;
  taskTypes: string[];
  priorities: string[];
  leads: Array<{ id: string; name: string; phone: string | null; nextFollowUpAt: string | null }>;
}

function defaultDueLocal(): string {
  const d = new Date(Date.now() + 2 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CrmFollowUpTasksCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const [bucket, setBucket] = useState<"PENDING" | "OVERDUE" | "TODAY" | "UPCOMING" | "COMPLETED" | "ALL">("PENDING");
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState("");
  const [leadId, setLeadId] = useState("");
  const [type, setType] = useState("CALL");
  const [priority, setPriority] = useState("HIGH");
  const [dueLocal, setDueLocal] = useState(defaultDueLocal);
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [notes, setNotes] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["crm-tasks", bucket],
    queryFn: () => api<TasksResponse>(`/crm/tasks?bucket=${bucket}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["crm-tasks"] });
    qc.invalidateQueries({ queryKey: ["crm-board"] });
    qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
  };

  const createTask = useMutation({
    mutationFn: () =>
      post("/crm/tasks", {
        title,
        leadId: leadId || null,
        type,
        priority,
        dueAt: new Date(dueLocal).toISOString(),
        durationMinutes: Number(durationMinutes) || 30,
        notes: notes || null,
      }),
    onSuccess: () => {
      setTitle("");
      setNotes("");
      setLeadId("");
      setDueLocal(defaultDueLocal());
      setShowCreate(false);
      invalidate();
      toast(tr("Follow-up task scheduled"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const updateTask = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      patch(`/crm/tasks/${id}`, payload),
    onSuccess: () => {
      invalidate();
      toast(tr("Task updated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteTask = useMutation({
    mutationFn: (id: string) => del(`/crm/tasks/${id}`),
    onSuccess: () => {
      invalidate();
      toast(tr("Task deleted"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const syncFromLeads = useMutation({
    mutationFn: () => post<{ importedCount: number }>("/crm/tasks/sync-from-leads", {}),
    onSuccess: (res) => {
      invalidate();
      toast(
        res.importedCount > 0
          ? tr("Synced {n} lead follow-ups", { n: res.importedCount })
          : tr("All lead follow-ups are already in sync"),
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const rotateToken = useMutation({
    mutationFn: () => post<{ calendarFeedUrl: string }>("/crm/tasks/calendar/rotate-token", {}),
    onSuccess: () => {
      invalidate();
      toast(tr("Calendar feed token rotated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const downloadFile = async (urlPath: string, filename: string) => {
    try {
      const res = await fetch(`/api${urlPath}`, { credentials: "include" });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const copyFeedUrl = async () => {
    if (!data?.calendarFeedUrl) return;
    try {
      await navigator.clipboard.writeText(data.calendarFeedUrl);
      toast(tr("Live .ICS calendar subscription URL copied"));
    } catch {
      toast(tr("Could not copy URL"), "error");
    }
  };

  const summary = data?.summary;
  const tasks = data?.tasks ?? [];
  const leads = data?.leads ?? [];

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Overdue Follow-Ups")}</span>
            <AlarmClock className="size-4 text-rose-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary?.overdueCount ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.highPriorityPendingCount ?? 0} {tr("high priority pending")}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Due Today (IST)")}</span>
            <Clock className="size-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-amber-700">{summary?.dueTodayCount ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.upcomingCount ?? 0} {tr("upcoming")}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Completed Tasks")}</span>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{summary?.completedCount ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Completion rate")}: {summary?.completionRatePct ?? 0}%
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Calendar Sync")}</span>
            <CalendarCheck className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-sm font-semibold text-slate-900">{tr("Google · Apple · Outlook")}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={copyFeedUrl}
              className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
            >
              <Copy className="size-3" /> {tr("Copy .ICS Feed")}
            </button>
            <button
              type="button"
              onClick={() => downloadFile("/crm/tasks/calendar.ics", "depioro-crm-followups.ics")}
              className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
            >
              <Download className="size-3" /> .ICS
            </button>
          </div>
        </Card>
      </div>

      {/* Controls & Calendar Sync Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["PENDING", tr("Pending"), summary?.pendingCount ?? 0],
                ["OVERDUE", tr("Overdue"), summary?.overdueCount ?? 0],
                ["TODAY", tr("Today"), summary?.dueTodayCount ?? 0],
                ["UPCOMING", tr("Upcoming"), summary?.upcomingCount ?? 0],
                ["COMPLETED", tr("Completed"), summary?.completedCount ?? 0],
                ["ALL", tr("All"), summary?.totalTasks ?? 0],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBucket(key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  bucket === key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label} ({count})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={syncFromLeads.isPending}
                  onClick={() => syncFromLeads.mutate()}
                >
                  <RefreshCw className="size-3.5" /> {tr("Sync Lead Dates")}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={rotateToken.isPending}
                  onClick={() =>
                    confirm(tr("Rotate private calendar feed token? Existing calendar subscriptions will need the new URL.")) &&
                    rotateToken.mutate()
                  }
                >
                  <RotateCcw className="size-3.5" /> {tr("Rotate Feed Key")}
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => downloadFile("/crm/tasks/export", "depioro-crm-followup-tasks.csv")}
            >
              <Download className="size-3.5" /> {tr("Export CSV")}
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
                <Plus className="size-3.5" /> {tr("Schedule Follow-Up")}
              </Button>
            )}
          </div>
        </div>

        {/* Inline Task Scheduler */}
        {showCreate && canWrite && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTask.mutate();
            }}
            className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label={tr("Task Title")}>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={tr("e.g. Call Ramesh for GST invoice confirmation")}
                />
              </Field>
              <Field label={tr("Linked CRM Deal (Optional)")}>
                <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                  <option value="">{tr("Standalone task")}</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} {l.phone ? `(${l.phone})` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={tr("Due Date & Time")}>
                <Input type="datetime-local" required value={dueLocal} onChange={(e) => setDueLocal(e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label={tr("Type")}>
                <Select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="CALL">CALL</option>
                  <option value="WHATSAPP">WHATSAPP</option>
                  <option value="MEETING">MEETING</option>
                  <option value="SITE_VISIT">SITE_VISIT</option>
                  <option value="QUOTE_SEND">QUOTE_SEND</option>
                  <option value="PAYMENT_FOLLOWUP">PAYMENT_FOLLOWUP</option>
                </Select>
              </Field>
              <Field label={tr("Priority")}>
                <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </Select>
              </Field>
              <Field label={tr("Duration (min)")}>
                <Input
                  type="number"
                  min="10"
                  max="240"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                />
              </Field>
              <Field label={tr("Notes")}>
                <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("Optional reminder note...")} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
                {tr("Cancel")}
              </Button>
              <Button type="submit" size="sm" loading={createTask.isPending}>
                {tr("Save Follow-Up")}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Task List */}
      {isLoading ? (
        <Card className="p-6 text-center text-sm text-slate-500">{tr("Loading follow-up tasks...")}</Card>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<Calendar className="size-6" />}
          title={tr("No follow-up tasks in this view")}
          text={tr("Schedule a call, WhatsApp check-in, or site visit and sync it to Google or Apple Calendar.")}
          action={
            canWrite ? (
              <Button onClick={() => setShowCreate(true)}>
                <Plus className="size-4" /> {tr("Schedule Follow-Up")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-2.5">
          {tasks.map((task) => (
            <Card
              key={task.id}
              className={`p-4 transition ${
                task.isOverdue ? "border-rose-200 bg-rose-50/30" : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={task.isOverdue ? "red" : task.bucket === "TODAY" ? "amber" : task.status === "COMPLETED" ? "green" : "brand"}>
                      {task.bucket}
                    </Badge>
                    <Badge color="slate">{task.type}</Badge>
                    <Badge color={task.priority === "HIGH" ? "red" : task.priority === "MEDIUM" ? "amber" : "slate"}>
                      {task.priority}
                    </Badge>
                    <span className="text-xs font-medium text-slate-500">
                      {new Date(task.dueAt).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}{" "}
                      · {task.durationMinutes}m
                    </span>
                  </div>

                  <p
                    className={`mt-1.5 text-sm font-semibold ${
                      task.status === "COMPLETED" ? "text-slate-400 line-through" : "text-slate-900"
                    }`}
                  >
                    {task.title}
                  </p>

                  {(task.leadName || task.notes) && (
                    <p className="mt-0.5 text-xs text-slate-600">
                      {task.leadName && (
                        <span className="font-semibold text-slate-800">
                          {task.leadName}
                          {task.leadPhone ? ` (${task.leadPhone})` : ""}
                        </span>
                      )}
                      {task.leadName && task.notes ? " · " : ""}
                      {task.notes}
                    </p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {canWrite && task.status === "PENDING" && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => updateTask.mutate({ id: task.id, payload: { status: "COMPLETED" } })}
                      >
                        <CheckCircle2 className="size-3.5" /> {tr("Done")}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        title={tr("Snooze +2 hours")}
                        onClick={() => updateTask.mutate({ id: task.id, payload: { snoozeHours: 2 } })}
                      >
                        +2h
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        title={tr("Snooze +1 day")}
                        onClick={() => updateTask.mutate({ id: task.id, payload: { snoozeHours: 24 } })}
                      >
                        +1d
                      </Button>
                    </>
                  )}

                  {canWrite && task.status === "COMPLETED" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => updateTask.mutate({ id: task.id, payload: { status: "PENDING" } })}
                    >
                      {tr("Reopen")}
                    </Button>
                  )}

                  {task.whatsappUrl && (
                    <a
                      href={task.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <MessageCircle className="size-3.5" /> WA
                    </a>
                  )}

                  <a
                    href={task.googleCalendarUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="size-3" /> Google Cal
                  </a>

                  <a
                    href={task.outlookCalendarUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="size-3" /> Outlook
                  </a>

                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => deleteTask.mutate(task.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title={tr("Delete task")}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
