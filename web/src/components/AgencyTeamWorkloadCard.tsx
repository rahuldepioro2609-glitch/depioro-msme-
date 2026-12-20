import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Download,
  RefreshCw,
  Scale,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { Alert, Badge, Button, Card } from "./ui";

type WorkloadStatus = "UNDERUTILIZED" | "BALANCED" | "HIGH" | "OVERLOADED";
type ClientPriority = "LOW" | "STANDARD" | "HIGH" | "VIP";
type TeamSpecialty =
  | "ACCOUNT_MANAGER"
  | "LOCAL_SEO"
  | "CONTENT_SOCIAL"
  | "REPUTATION"
  | "ADS_GROWTH"
  | "CLIENT_SUCCESS";

interface TeamClientInput {
  businessId: string;
  name: string;
  city: string | null;
  groupName: string;
  clientCode: string;
  tier: string;
  status: string;
  monthlyRetainerPaise: number;
}

interface ClientAssignment {
  businessId: string;
  assigneeUserId: string;
  backupUserId: string | null;
  priority: ClientPriority;
  estimatedHoursPerWeek: number;
  notes: string;
  assignedAt: string;
  assignedBy: string;
}

interface MemberWorkloadSnapshot {
  userId: string;
  name: string;
  email: string;
  role: string;
  specialty: TeamSpecialty;
  maxClients: number;
  maxHoursPerWeek: number;
  isActive: boolean;
  assignedClientsCount: number;
  backupClientsCount: number;
  estimatedHoursUsed: number;
  clientSlotPct: number;
  hoursPct: number;
  utilizationPct: number;
  availableSlots: number;
  status: WorkloadStatus;
  retainerManagedPaise: number;
}

interface TeamWorkloadSummary {
  totalMembers: number;
  activeMembers: number;
  totalCapacitySlots: number;
  totalClients: number;
  assignedClientsCount: number;
  unassignedClientsCount: number;
  overloadedCount: number;
  underutilizedCount: number;
  avgUtilizationPct: number;
  totalRetainerManagedPaise: number;
}

interface RebalanceSuggestion {
  businessId: string;
  businessName: string;
  reason: "UNASSIGNED" | "OVERLOAD_RELIEF";
  fromUserId: string | null;
  fromUserName: string | null;
  toUserId: string;
  toUserName: string;
  priority: ClientPriority;
  estimatedHoursPerWeek: number;
}

interface RebalanceLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  movedCount: number;
  summary: string;
}

interface WorkloadResponse {
  ok: boolean;
  members: Array<{ userId: string; name: string; email: string; role: string }>;
  clients: TeamClientInput[];
  workloads: MemberWorkloadSnapshot[];
  summary: TeamWorkloadSummary;
  unassignedClients: TeamClientInput[];
  suggestions: RebalanceSuggestion[];
  assignments: ClientAssignment[];
  rebalanceHistory: RebalanceLogEntry[];
  specialties: TeamSpecialty[];
  priorities: ClientPriority[];
}

const STATUS_BADGE: Record<WorkloadStatus, { label: string; color: "blue" | "green" | "amber" | "red" }> = {
  UNDERUTILIZED: { label: "Underutilized", color: "blue" },
  BALANCED: { label: "Balanced", color: "green" },
  HIGH: { label: "High Load", color: "amber" },
  OVERLOADED: { label: "Overloaded", color: "red" },
};

const PRIORITY_BADGE: Record<ClientPriority, "gray" | "blue" | "amber" | "brand"> = {
  LOW: "gray",
  STANDARD: "blue",
  HIGH: "amber",
  VIP: "brand",
};

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function AgencyTeamWorkloadCard() {
  const [data, setData] = useState<WorkloadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [assignBizId, setAssignBizId] = useState("");
  const [assignUserId, setAssignUserId] = useState("");
  const [backupUserId, setBackupUserId] = useState("");
  const [priority, setPriority] = useState<ClientPriority>("STANDARD");
  const [estHours, setEstHours] = useState("3");

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [capMaxClients, setCapMaxClients] = useState("8");
  const [capMaxHours, setCapMaxHours] = useState("40");
  const [capSpecialty, setCapSpecialty] = useState<TeamSpecialty>("ACCOUNT_MANAGER");
  const [capActive, setCapActive] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<WorkloadResponse>("/agency/team-workload");
      setData(res);
      if (res.clients.length > 0 && !assignBizId) {
        setAssignBizId(res.unassignedClients[0]?.businessId ?? res.clients[0].businessId);
      }
      if (res.members.length > 0 && !assignUserId) {
        setAssignUserId(res.members[0].userId);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load team workload.");
    } finally {
      setLoading(false);
    }
  }, [assignBizId, assignUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const assignmentByBiz = useMemo(() => {
    const map = new Map<string, ClientAssignment>();
    for (const a of data?.assignments ?? []) map.set(a.businessId, a);
    return map;
  }, [data?.assignments]);

  const memberById = useMemo(() => {
    const map = new Map<string, MemberWorkloadSnapshot>();
    for (const w of data?.workloads ?? []) map.set(w.userId, w);
    return map;
  }, [data?.workloads]);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignBizId || !assignUserId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<WorkloadResponse>("/agency/team-workload/assign", {
        method: "POST",
        body: {
          businessId: assignBizId,
          assigneeUserId: assignUserId,
          backupUserId: backupUserId && backupUserId !== assignUserId ? backupUserId : null,
          priority,
          estimatedHoursPerWeek: Math.max(0.5, Math.min(40, Number(estHours) || 3)),
        },
      });
      setData(res);
      setNotice("Client assignment saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign client.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUnassign(businessId: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<WorkloadResponse>(`/agency/team-workload/assign/${encodeURIComponent(businessId)}`, {
        method: "DELETE",
      });
      setData(res);
      setNotice("Client unassigned.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unassign client.");
    } finally {
      setSaving(false);
    }
  }

  function startEditCapacity(m: MemberWorkloadSnapshot) {
    setEditingUserId(m.userId);
    setCapMaxClients(String(m.maxClients));
    setCapMaxHours(String(m.maxHoursPerWeek));
    setCapSpecialty(m.specialty);
    setCapActive(m.isActive);
  }

  async function handleSaveCapacity() {
    if (!editingUserId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<WorkloadResponse>("/agency/team-workload/capacity", {
        method: "PUT",
        body: {
          userId: editingUserId,
          specialty: capSpecialty,
          maxClients: Math.max(1, Math.min(100, Number(capMaxClients) || 8)),
          maxHoursPerWeek: Math.max(5, Math.min(80, Number(capMaxHours) || 40)),
          isActive: capActive,
        },
      });
      setData(res);
      setEditingUserId(null);
      setNotice("Team member capacity updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update capacity.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAutoRebalance() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api<WorkloadResponse & { movedCount: number }>("/agency/team-workload/auto-rebalance", {
        method: "POST",
      });
      setData(res);
      setNotice(
        res.movedCount > 0
          ? `Smart rebalance applied ${res.movedCount} client move${res.movedCount === 1 ? "" : "s"}.`
          : "Team workload is already balanced.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auto-rebalance failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleExportCsv() {
    try {
      const token = tokenStore.get();
      const resp = await apiFetch("/api/agency/team-workload/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!resp.ok) throw new Error("Export failed");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-team-workload.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export CSV.");
    }
  }

  if (loading && !data) {
    return (
      <Card className="p-6 text-sm text-slate-500">Loading agency team workload and client assignments...</Card>
    );
  }

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Users className="size-4 text-brand-600" /> Agency Team Workload &amp; Client Assignment
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Balance account manager capacity, track weekly hours budgets, assign primary/backup owners, and auto-rebalance overloaded portfolios.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleExportCsv()}>
              <Download className="size-3.5" /> Export CSV
            </Button>
            {(data?.suggestions.length ?? 0) > 0 && (
              <Button variant="brand" size="sm" onClick={() => void handleAutoRebalance()} disabled={saving}>
                <Sparkles className="size-3.5" /> Auto-Rebalance ({data?.suggestions.length})
              </Button>
            )}
          </div>
        </div>

        {summary && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Active Team Members</div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {summary.activeMembers} / {summary.totalMembers}
              </div>
              <div className="text-[11px] text-slate-500">{summary.totalCapacitySlots} total client slots</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Clients Assigned</div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {summary.assignedClientsCount} / {summary.totalClients}
              </div>
              <div className="text-[11px] text-slate-500">
                {summary.unassignedClientsCount > 0 ? `${summary.unassignedClientsCount} unassigned` : "All covered"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Avg Utilization</div>
              <div className="mt-1 text-lg font-bold text-slate-900">{summary.avgUtilizationPct}%</div>
              <div className="text-[11px] text-slate-500">Target band: 40%–80%</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Overloaded Staff</div>
              <div
                className={`mt-1 text-lg font-bold ${summary.overloadedCount > 0 ? "text-red-600" : "text-emerald-600"}`}
              >
                {summary.overloadedCount}
              </div>
              <div className="text-[11px] text-slate-500">{summary.underutilizedCount} underutilized</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Retainer Managed</div>
              <div className="mt-1 text-lg font-bold text-slate-900">{formatInr(summary.totalRetainerManagedPaise)}</div>
              <div className="text-[11px] text-slate-500">Assigned monthly MRR</div>
            </div>
          </div>
        )}
      </Card>

      {(data?.suggestions.length ?? 0) > 0 && (
        <Card className="border-amber-200 bg-amber-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <Scale className="size-4 text-amber-600" /> Recommended Rebalances ({data?.suggestions.length})
            </div>
            <Button variant="brand" size="sm" onClick={() => void handleAutoRebalance()} disabled={saving}>
              <Sparkles className="size-3.5" /> Apply All Recommendations
            </Button>
          </div>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {data?.suggestions.slice(0, 6).map((s) => (
              <div
                key={`${s.businessId}-${s.toUserId}`}
                className="flex items-center justify-between rounded-lg border border-amber-200/80 bg-white px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">{s.businessName}</span>
                  <span className="mx-1.5 text-slate-400">→</span>
                  <span className="font-medium text-brand-700">{s.toUserName}</span>
                  {s.fromUserName && <span className="text-slate-500"> (from {s.fromUserName})</span>}
                </div>
                <Badge color={s.reason === "OVERLOAD_RELIEF" ? "red" : "amber"}>
                  {s.reason === "OVERLOAD_RELIEF" ? "Overload Relief" : "Unassigned"}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Briefcase className="size-4 text-slate-600" /> Team Capacity &amp; Utilization
        </h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {(data?.workloads ?? []).map((m) => {
            const badge = STATUS_BADGE[m.status];
            const barColor =
              m.status === "OVERLOADED"
                ? "bg-red-500"
                : m.status === "HIGH"
                  ? "bg-amber-500"
                  : m.status === "BALANCED"
                    ? "bg-emerald-500"
                    : "bg-blue-500";
            const isEditing = editingUserId === m.userId;

            return (
              <div key={m.userId} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">{m.name}</div>
                    <div className="truncate text-[11px] text-slate-500">
                      {m.role} · {m.specialty.replace(/_/g, " ")}
                    </div>
                  </div>
                  <Badge color={m.isActive ? badge.color : "gray"}>{m.isActive ? badge.label : "Paused"}</Badge>
                </div>

                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Clients: <strong>{m.assignedClientsCount}</strong> / {m.maxClients}
                      {m.backupClientsCount > 0 ? ` (+${m.backupClientsCount} backup)` : ""}
                    </span>
                    <span className="font-semibold text-slate-900">{m.utilizationPct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(100, m.utilizationPct)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>
                      Hours: {m.estimatedHoursUsed}h / {m.maxHoursPerWeek}h
                    </span>
                    <span>MRR: {formatInr(m.retainerManagedPaise)}</span>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">Specialty</label>
                      <select
                        value={capSpecialty}
                        onChange={(e) => setCapSpecialty(e.target.value as TeamSpecialty)}
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      >
                        {(data?.specialties ?? []).map((sp) => (
                          <option key={sp} value={sp}>
                            {sp.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Max Clients</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={capMaxClients}
                          onChange={(e) => setCapMaxClients(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">Hours / Wk</label>
                        <input
                          type="number"
                          min={5}
                          max={80}
                          value={capMaxHours}
                          onChange={(e) => setCapMaxHours(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input type="checkbox" checked={capActive} onChange={(e) => setCapActive(e.target.checked)} />
                      Active for auto-assignment
                    </label>
                    <div className="flex gap-2">
                      <Button variant="brand" size="sm" onClick={() => void handleSaveCapacity()} disabled={saving}>
                        Save
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditingUserId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => startEditCapacity(m)}
                      className="text-xs font-medium text-brand-600 hover:underline"
                    >
                      Edit Capacity
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <UserPlus className="size-4 text-brand-600" /> Assign Client Workspace
        </h3>
        <form onSubmit={(e) => void handleAssign(e)} className="mt-3 grid gap-3 md:grid-cols-6">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Client Workspace</label>
            <select
              value={assignBizId}
              onChange={(e) => setAssignBizId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              required
            >
              {(data?.clients ?? []).map((c) => (
                <option key={c.businessId} value={c.businessId}>
                  {c.name} ({c.groupName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Primary Owner</label>
            <select
              value={assignUserId}
              onChange={(e) => setAssignUserId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              required
            >
              {(data?.members ?? []).map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Backup Owner</label>
            <select
              value={backupUserId}
              onChange={(e) => setBackupUserId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">None</option>
              {(data?.members ?? [])
                .filter((m) => m.userId !== assignUserId)
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as ClientPriority)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              {(data?.priorities ?? []).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <div className="w-20">
              <label className="mb-1 block text-xs font-medium text-slate-600">Hrs/Wk</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="40"
                value={estHours}
                onChange={(e) => setEstHours(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2 py-2 text-xs"
              />
            </div>
            <Button type="submit" variant="brand" size="sm" disabled={saving || !assignBizId || !assignUserId}>
              Assign
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-slate-900">Client Assignment Matrix</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">Client</th>
                <th className="py-2 pr-3 font-medium">Group / Tier</th>
                <th className="py-2 pr-3 font-medium">Retainer</th>
                <th className="py-2 pr-3 font-medium">Primary Owner</th>
                <th className="py-2 pr-3 font-medium">Backup</th>
                <th className="py-2 pr-3 font-medium">Priority</th>
                <th className="py-2 pr-3 font-medium">Hrs/Wk</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.clients ?? []).map((c) => {
                const a = assignmentByBiz.get(c.businessId);
                const primary = a ? memberById.get(a.assigneeUserId) : undefined;
                const backup = a?.backupUserId ? memberById.get(a.backupUserId) : undefined;
                return (
                  <tr key={c.businessId} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.city || c.clientCode}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {c.groupName} · <span className="text-[11px] uppercase">{c.tier}</span>
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{formatInr(c.monthlyRetainerPaise)}</td>
                    <td className="py-2.5 pr-3">
                      {primary ? (
                        <div>
                          <div className="font-medium text-slate-900">{primary.name}</div>
                          <div className="text-[11px] text-slate-500">{primary.utilizationPct}% load</div>
                        </div>
                      ) : (
                        <Badge color="amber">
                          <AlertTriangle className="mr-1 inline size-3" /> Unassigned
                        </Badge>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">{backup?.name ?? "—"}</td>
                    <td className="py-2.5 pr-3">
                      {a ? <Badge color={PRIORITY_BADGE[a.priority]}>{a.priority}</Badge> : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{a ? `${a.estimatedHoursPerWeek}h` : "—"}</td>
                    <td className="py-2.5 text-right">
                      {a ? (
                        <button
                          type="button"
                          onClick={() => void handleUnassign(c.businessId)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                          disabled={saving}
                        >
                          <Trash2 className="size-3" /> Unassign
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAssignBizId(c.businessId)}
                          className="text-[11px] font-medium text-brand-600 hover:underline"
                        >
                          Select
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {(data?.rebalanceHistory.length ?? 0) > 0 && (
        <Card className="p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CheckCircle2 className="size-4 text-emerald-600" /> Recent Rebalance History
          </h3>
          <div className="mt-3 space-y-2">
            {data?.rebalanceHistory.slice(0, 6).map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-medium text-slate-800">{h.summary}</span>
                <span className="text-[11px] text-slate-500">
                  {h.actorName} · {new Date(h.timestamp).toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
