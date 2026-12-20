import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Clock,
  Download,
  LifeBuoy,
  MessageSquareText,
  Plus,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  StatCard,
  Textarea,
  cx,
  errorText,
  useToast,
} from "./ui";
import { api, del, patch, post, put, apiFetch } from "../lib/api";
import { dateIN } from "../lib/format";
import type { SupportTicketT, TicketPriority, TicketStatus } from "../lib/types";

type SlaState = "MET" | "ON_TRACK" | "AT_RISK" | "BREACHED";

type SupportSlaPolicy = Record<
  TicketPriority,
  { firstResponseMinutes: number; resolutionMinutes: number }
>;

interface CannedReply {
  id: string;
  title: string;
  category: string;
  shortcut: string;
  body: string;
  updatedAt: string;
}

interface EnrichedTicket extends SupportTicketT {
  sla: {
    priority: TicketPriority;
    firstResponseDueAt: string;
    resolutionDueAt: string;
    firstRespondedAt: string | null;
    firstResponseElapsedMinutes: number | null;
    resolutionElapsedMinutes: number | null;
    firstResponseStatus: SlaState;
    resolutionStatus: SlaState;
    remainingMinutes: number | null;
    breached: boolean;
    isAtRisk: boolean;
    overallStatus: SlaState;
  };
  routing: {
    suggestedPriority: TicketPriority;
    queueTeam: string;
    reason: string;
    escalated: boolean;
  };
  assignedToId: string | null;
}

interface DeskPayload {
  policy: SupportSlaPolicy;
  summary: {
    total: number;
    open: number;
    inProgress: number;
    waitingCustomer: number;
    resolved: number;
    slaBreached: number;
    slaAtRisk: number;
    slaCompliancePct: number;
    avgFirstResponseMinutes: number | null;
    unassignedCount: number;
    byPriority: Record<TicketPriority, number>;
  };
  cannedReplies: CannedReply[];
  agents: { id: string; name: string | null; email: string | null; phone: string | null; role: string }[];
  tickets: EnrichedTicket[];
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) return "Closed";
  const abs = Math.abs(minutes);
  const label = abs >= 1440 ? `${Math.round(abs / 1440)}d` : abs >= 60 ? `${Math.floor(abs / 60)}h ${abs % 60}m` : `${abs}m`;
  return minutes < 0 ? `${label} overdue` : `${label} left`;
}

function slaBadgeColor(state: SlaState): "green" | "amber" | "red" | "gray" {
  if (state === "BREACHED") return "red";
  if (state === "AT_RISK") return "amber";
  if (state === "MET" || state === "ON_TRACK") return "green";
  return "gray";
}

function renderTemplate(template: string, ticket: SupportTicketT | undefined): string {
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, ticket?.user?.name?.trim() || "there")
    .replace(/\{\{\s*business\s*\}\}/gi, ticket?.business?.name?.trim() || "your business")
    .replace(/\{\{\s*ticketNumber\s*\}\}/gi, ticket?.ticketNumber?.trim() || "your ticket");
}

export function AdminSupportDeskCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [slaFilter, setSlaFilter] = useState<"ALL" | "BREACHED" | "AT_RISK" | "UNASSIGNED">("ALL");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyDraft, setPolicyDraft] = useState<SupportSlaPolicy | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const [cannedOpen, setCannedOpen] = useState(false);
  const [newCanned, setNewCanned] = useState({ title: "", category: "GENERAL", shortcut: "", body: "" });
  const [savingCanned, setSavingCanned] = useState(false);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (statusFilter) p.set("status", statusFilter);
    if (priorityFilter) p.set("priority", priorityFilter);
    if (slaFilter !== "ALL") p.set("sla", slaFilter);
    if (search.trim()) p.set("q", search.trim());
    const s = p.toString();
    return s ? `?${s}` : "";
  }, [statusFilter, priorityFilter, slaFilter, search]);

  const deskQ = useQuery({
    queryKey: ["admin-support-desk", qs],
    queryFn: () => api<DeskPayload>(`/admin/support/desk${qs}`),
    refetchInterval: 30_000,
  });

  const activeSummaryTicket = useMemo(() => {
    const list = deskQ.data?.tickets ?? [];
    if (!list.length) return undefined;
    return list.find((t) => t.id === selectedId) ?? list[0];
  }, [deskQ.data?.tickets, selectedId]);

  const activeId = activeSummaryTicket?.id ?? null;

  const detailQ = useQuery({
    queryKey: ["admin-support-detail", activeId],
    queryFn: () => api<SupportTicketT>(`/admin/support/${activeId}`),
    enabled: Boolean(activeId),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["admin-support-desk"] }),
      qc.invalidateQueries({ queryKey: ["admin-support"] }),
      activeId ? qc.invalidateQueries({ queryKey: ["admin-support-detail", activeId] }) : Promise.resolve(),
    ]);
  }

  async function updateTicket(body: { status?: TicketStatus; priority?: TicketPriority; assignedToId?: string | null }) {
    if (!activeId) return;
    try {
      await patch(`/admin/support/${activeId}`, body);
      toast("Ticket updated");
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function applyAutoRoute() {
    if (!activeId) return;
    setRoutingBusy(true);
    try {
      const res = await post<{ routing: { queueTeam: string; suggestedPriority: TicketPriority } }>(
        `/admin/support/${activeId}/apply-routing`,
        {},
      );
      toast(`Routed to ${res.routing.queueTeam} (${res.routing.suggestedPriority})`);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setRoutingBusy(false);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !reply.trim()) return;
    setSending(true);
    try {
      await post(`/admin/support/${activeId}/messages`, { body: reply.trim(), isInternal });
      setReply("");
      setIsInternal(false);
      toast(isInternal ? "Internal note saved" : "Reply sent to customer");
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSending(false);
    }
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!policyDraft) return;
    setSavingPolicy(true);
    try {
      await put("/admin/support/sla-policy", policyDraft);
      toast("SLA policy saved");
      setPolicyOpen(false);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleCreateCanned(e: React.FormEvent) {
    e.preventDefault();
    setSavingCanned(true);
    try {
      await post("/admin/support/canned-replies", newCanned);
      toast("Canned reply saved");
      setNewCanned({ title: "", category: "GENERAL", shortcut: "", body: "" });
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingCanned(false);
    }
  }

  async function handleDeleteCanned(id: string) {
    try {
      await del(`/admin/support/canned-replies/${id}`);
      toast("Canned reply deleted");
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch("/api/admin/support/export", { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-support-desk.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Support desk CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  const data = deskQ.data;
  const summary = data?.summary;
  const active = detailQ.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Support Desk & SLA Center</h2>
          <p className="text-xs text-slate-500">Live SLA timers, priority routing, canned replies, and internal notes.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setPolicyDraft(data?.policy ?? null);
              setPolicyOpen(true);
            }}
            disabled={!data}
          >
            <Settings2 className="size-4" /> SLA Policy
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setCannedOpen(true)}>
            <MessageSquareText className="size-4" /> Canned Replies
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportCsv} loading={exporting}>
            <Download className="size-4" /> Export CSV
          </Button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="SLA Compliance"
            value={`${summary.slaCompliancePct}%`}
            hint={`${summary.total} total tickets`}
            tone={summary.slaBreached > 0 ? "brand" : "got"}
          />
          <StatCard
            label="SLA Breached / At Risk"
            value={`${summary.slaBreached} / ${summary.slaAtRisk}`}
            hint={`${summary.unassignedCount} unassigned open`}
            tone={summary.slaBreached > 0 ? "brand" : undefined}
          />
          <StatCard
            label="Avg First Response"
            value={summary.avgFirstResponseMinutes === null ? "—" : `${summary.avgFirstResponseMinutes}m`}
            hint={`${summary.waitingCustomer} waiting customer`}
          />
          <StatCard
            label="Open Queue"
            value={String(summary.open + summary.inProgress)}
            hint={`${summary.byPriority.URGENT} urgent · ${summary.byPriority.HIGH} high`}
          />
        </div>
      )}

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "BREACHED", "AT_RISK", "UNASSIGNED"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setSlaFilter(f)}
                className={cx(
                  "rounded-full px-3 py-1 text-xs font-semibold transition",
                  slaFilter === f ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                {f === "ALL" ? "All Tickets" : f === "AT_RISK" ? "At Risk" : f === "BREACHED" ? "SLA Breached" : "Unassigned"}
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <label className="relative w-48">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                className="py-1 pl-8 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ticket, customer"
              />
            </label>
            <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="w-32 py-1 text-xs">
              <option value="">All Priorities</option>
              <option value="URGENT">URGENT</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </Select>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-40 py-1 text-xs">
              <option value="">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="WAITING_FOR_CUSTOMER">WAITING_FOR_CUSTOMER</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </Select>
          </div>
        </div>
      </Card>

      {deskQ.isLoading ? (
        <Spinner />
      ) : !data?.tickets.length ? (
        <Card>
          <EmptyState
            icon={<LifeBuoy className="size-6" />}
            title="No matching support tickets"
            text="Adjust your SLA, status, or priority filters to view other tickets."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="max-h-[620px] divide-y divide-slate-100 overflow-y-auto">
            {data.tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={cx("w-full px-4 py-3 text-left transition hover:bg-slate-50", activeId === t.id && "bg-brand-50/70")}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-brand-700">{t.ticketNumber}</span>
                  <Badge color={slaBadgeColor(t.sla.overallStatus)}>{t.sla.overallStatus}</Badge>
                </div>
                <p className="mt-1 line-clamp-1 text-sm font-semibold text-slate-900">{t.subject}</p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
                  <span>{t.user?.name || t.user?.email || t.user?.phone || "Customer"}</span>
                  <span className={cx("flex items-center gap-1 font-medium", t.sla.breached ? "text-red-600" : t.sla.isAtRisk ? "text-amber-600" : "text-slate-500")}>
                    <Clock className="size-3" /> {formatDuration(t.sla.remainingMinutes)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                  <Badge color={t.priority === "URGENT" ? "red" : t.priority === "HIGH" ? "amber" : "gray"}>{t.priority}</Badge>
                  <span className="truncate text-slate-400">{t.routing.queueTeam}</span>
                </div>
              </button>
            ))}
          </Card>

          <Card className="p-5 lg:col-span-2">
            {detailQ.isLoading || !active || !activeSummaryTicket ? (
              <Spinner />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-700">{active.ticketNumber}</span>
                      <Badge color={slaBadgeColor(activeSummaryTicket.sla.overallStatus)}>
                        SLA: {activeSummaryTicket.sla.overallStatus} ({formatDuration(activeSummaryTicket.sla.remainingMinutes)})
                      </Badge>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900">{active.subject}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Queue: <strong>{activeSummaryTicket.routing.queueTeam}</strong> · {active.category}
                      {active.business?.name ? ` · ${active.business.name}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Select
                      value={active.priority}
                      onChange={(e) => updateTicket({ priority: e.target.value as TicketPriority })}
                      className="w-28 py-1 text-xs"
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </Select>
                    <Select
                      value={active.status}
                      onChange={(e) => updateTicket({ status: e.target.value as TicketStatus })}
                      className="w-40 py-1 text-xs"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="WAITING_FOR_CUSTOMER">WAITING_FOR_CUSTOMER</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="CLOSED">CLOSED</option>
                    </Select>
                    <Select
                      value={activeSummaryTicket.assignedToId ?? ""}
                      onChange={(e) => updateTicket({ assignedToId: e.target.value || null })}
                      className="w-36 py-1 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {data.agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name || a.email || a.phone || a.role}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {activeSummaryTicket.routing.escalated && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="size-4 shrink-0" />
                      Suggested escalation to <strong>{activeSummaryTicket.routing.suggestedPriority}</strong> ({activeSummaryTicket.routing.reason})
                    </span>
                    <Button size="sm" variant="secondary" onClick={applyAutoRoute} loading={routingBusy}>
                      <Sparkles className="size-3.5" /> Auto-Route
                    </Button>
                  </div>
                )}

                <div className="max-h-72 space-y-2.5 overflow-y-auto">
                  {(active.messages ?? []).map((m) => (
                    <div
                      key={m.id}
                      className={cx(
                        "rounded-xl p-3 text-sm",
                        m.isInternal
                          ? "border border-amber-200 bg-amber-50"
                          : m.isAdmin
                            ? "border border-brand-200 bg-brand-50/50"
                            : "bg-slate-50",
                      )}
                    >
                      <div className="mb-1 flex justify-between text-xs text-slate-500">
                        <span className="font-bold">
                          {m.isInternal ? "Internal Note (Hidden from customer)" : m.isAdmin ? "Support Reply" : "Customer"}
                        </span>
                        <span>{dateIN(m.createdAt, true)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-800">{m.body}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={sendReply} className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">Insert canned reply:</span>
                    <Select
                      value=""
                      onChange={(e) => {
                        const found = data.cannedReplies.find((c) => c.id === e.target.value);
                        if (found) setReply(renderTemplate(found.body, active));
                      }}
                      className="w-60 py-1 text-xs"
                    >
                      <option value="">Choose template...</option>
                      {data.cannedReplies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.shortcut} — {c.title}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <Textarea
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder={isInternal ? "Write private internal note for team..." : "Write customer reply..."}
                    className="min-h-20"
                    required
                  />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
                      Internal note only (not sent to customer)
                    </label>
                    <Button type="submit" loading={sending}>
                      <Send className="size-4" /> {isInternal ? "Save Note" : "Send Reply"}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal open={policyOpen} onClose={() => setPolicyOpen(false)} title="SLA Target Policy (Minutes)">
        {policyDraft && (
          <form onSubmit={handleSavePolicy} className="space-y-3">
            {(["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
              <div key={p} className="grid grid-cols-3 items-center gap-3 rounded-xl bg-slate-50 p-3">
                <span className="text-xs font-bold text-slate-800">{p}</span>
                <Field label="First Response">
                  <Input
                    type="number"
                    min={5}
                    max={10080}
                    value={policyDraft[p].firstResponseMinutes}
                    onChange={(e) =>
                      setPolicyDraft({
                        ...policyDraft,
                        [p]: { ...policyDraft[p], firstResponseMinutes: Number(e.target.value) },
                      })
                    }
                  />
                </Field>
                <Field label="Resolution">
                  <Input
                    type="number"
                    min={5}
                    max={43200}
                    value={policyDraft[p].resolutionMinutes}
                    onChange={(e) =>
                      setPolicyDraft({
                        ...policyDraft,
                        [p]: { ...policyDraft[p], resolutionMinutes: Number(e.target.value) },
                      })
                    }
                  />
                </Field>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setPolicyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingPolicy}>
                Save SLA Policy
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={cannedOpen} onClose={() => setCannedOpen(false)} title="Manage Canned Replies">
        <div className="space-y-4">
          <form onSubmit={handleCreateCanned} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={newCanned.title}
                onChange={(e) => setNewCanned({ ...newCanned, title: e.target.value })}
                placeholder="Template title"
                required
              />
              <Input
                value={newCanned.shortcut}
                onChange={(e) => setNewCanned({ ...newCanned, shortcut: e.target.value })}
                placeholder="/shortcut"
              />
            </div>
            <Select
              value={newCanned.category}
              onChange={(e) => setNewCanned({ ...newCanned, category: e.target.value })}
              className="py-1.5 text-xs"
            >
              <option value="GENERAL">GENERAL</option>
              <option value="BILLING">BILLING</option>
              <option value="INTEGRATIONS">INTEGRATIONS</option>
              <option value="BUG">BUG</option>
              <option value="FEATURE">FEATURE</option>
            </Select>
            <Textarea
              value={newCanned.body}
              onChange={(e) => setNewCanned({ ...newCanned, body: e.target.value })}
              placeholder="Use {{name}}, {{business}}, {{ticketNumber}}"
              className="min-h-20 text-xs"
              required
            />
            <Button type="submit" size="sm" loading={savingCanned}>
              <Plus className="size-3.5" /> Add Template
            </Button>
          </form>

          <div className="max-h-60 space-y-2 overflow-y-auto">
            {(data?.cannedReplies ?? []).map((c) => (
              <div key={c.id} className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-brand-700">{c.shortcut}</span>
                    <span className="font-semibold text-slate-900">{c.title}</span>
                    <Badge color="gray">{c.category}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-slate-600">{c.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteCanned(c.id)}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Delete ${c.title}`}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
