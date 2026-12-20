import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flame,
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { api, del, patch, post, put, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Contact360Panel } from "./Contact360Panel";
import { CrmLeadCaptureCard } from "./CrmLeadCaptureCard";
import { CrmLeadScoringCard } from "./CrmLeadScoringCard";
import { CrmSegmentsCard } from "./CrmSegmentsCard";
import { CrmFollowUpTasksCard } from "./CrmFollowUpTasksCard";
import { CrmImportDedupeCard } from "./CrmImportDedupeCard";
import { CrmRevenueAttributionCard } from "./CrmRevenueAttributionCard";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Textarea, errorText, useToast } from "./ui";

interface CrmStage {
  id: string;
  name: string;
  slug: string;
  position: number;
  color: string;
  winProbability: number;
  isWon: boolean;
  isLost: boolean;
}

interface CrmTag {
  id: string;
  name: string;
  color: string;
  description: string | null;
}

interface CrmLead {
  id: string;
  pipelineId: string;
  stageId: string;
  customerId: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string;
  status: string;
  temperature: string;
  estimatedValuePaise: number;
  score: number;
  tags: string[];
  notes: string | null;
  nextFollowUpAt: string | null;
  lastContactedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stage: CrmStage;
  customer: { id: string; name: string; phone: string | null; balance: number } | null;
  _count: { activities: number };
}

interface CrmLeadDetail extends CrmLead {
  activities: Array<{
    id: string;
    type: string;
    title: string;
    body: string | null;
    createdAt: string;
  }>;
}

interface KanbanColumn {
  stageId: string;
  name: string;
  slug: string;
  position: number;
  color: string;
  winProbability: number;
  isWon: boolean;
  isLost: boolean;
  count: number;
  totalValuePaise: number;
  weightedValuePaise: number;
  hotCount: number;
  overdueCount: number;
  leads: CrmLead[];
}

interface CrmBootstrapResponse {
  activePipeline: { id: string; name: string; stages: CrmStage[] };
  tags: CrmTag[];
  leads: CrmLead[];
  summary: {
    totalLeads: number;
    openLeads: number;
    wonLeads: number;
    lostLeads: number;
    hotLeads: number;
    openPipelineValuePaise: number;
    weightedForecastPaise: number;
    wonValuePaise: number;
    winRatePct: number;
    avgLeadScore: number;
    stages: Array<{
      stageId: string;
      name: string;
      color: string;
      count: number;
      totalValuePaise: number;
    }>;
  };
  sources: string[];
  temperatures: string[];
}

interface CrmBoardResponse {
  pipeline: { id: string; name: string; stages: CrmStage[] };
  columns: KanbanColumn[];
  leads: CrmLead[];
  summary: CrmBootstrapResponse["summary"];
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

function isOverdue(lead: CrmLead): boolean {
  if (lead.status !== "OPEN" || !lead.nextFollowUpAt) return false;
  return Date.parse(lead.nextFollowUpAt) < Date.now();
}

export function CrmFoundationCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const [crmSection, setCrmSection] = useState<"pipeline" | "capture" | "scoring" | "segments" | "tasks" | "import" | "attribution">("pipeline");
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [q, setQ] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [tempFilter, setTempFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [sortBy, setSortBy] = useState("UPDATED_DESC");

  const [newLeadStageId, setNewLeadStageId] = useState<string | null>(null);
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [showStagesModal, setShowStagesModal] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  // Drag & drop state for Kanban
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

  // Bulk selection state for List View
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTargetStageId, setBulkTargetStageId] = useState("");

  const { data: bootData } = useQuery({
    queryKey: ["crm-bootstrap"],
    queryFn: () => api<CrmBootstrapResponse>("/crm/bootstrap"),
  });

  const boardParams = new URLSearchParams();
  if (q.trim()) boardParams.set("q", q.trim());
  if (stageFilter && viewMode === "list") boardParams.set("stageId", stageFilter);
  if (tempFilter) boardParams.set("temperature", tempFilter);
  if (sourceFilter) boardParams.set("source", sourceFilter);
  if (sortBy) boardParams.set("sortBy", sortBy);

  const { data: boardData, isLoading } = useQuery({
    queryKey: ["crm-board", q, viewMode === "list" ? stageFilter : "", tempFilter, sourceFilter, sortBy],
    queryFn: () => api<CrmBoardResponse>(`/crm/board?${boardParams.toString()}`),
  });

  const { data: detailData } = useQuery({
    queryKey: ["crm-lead", selectedLeadId],
    queryFn: () => api<{ lead: CrmLeadDetail }>(`/crm/leads/${selectedLeadId}`),
    enabled: Boolean(selectedLeadId),
  });

  const invalidateCrm = () => {
    qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
    qc.invalidateQueries({ queryKey: ["crm-board"] });
    if (selectedLeadId) qc.invalidateQueries({ queryKey: ["crm-lead", selectedLeadId] });
  };

  const moveStage = useMutation({
    mutationFn: ({ leadId, stageId }: { leadId: string; stageId: string }) =>
      patch(`/crm/leads/${leadId}`, { stageId }),
    onSuccess: () => {
      invalidateCrm();
      toast(tr("Deal stage updated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const bulkMove = useMutation({
    mutationFn: ({ leadIds, stageId }: { leadIds: string[]; stageId: string }) =>
      post<{ movedCount: number; skippedCount: number }>("/crm/leads/bulk-move", { leadIds, stageId }),
    onSuccess: (res) => {
      setSelectedIds([]);
      invalidateCrm();
      toast(tr("{n} deals moved", { n: res.movedCount }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteLead = useMutation({
    mutationFn: (leadId: string) => del(`/crm/leads/${leadId}`),
    onSuccess: () => {
      setSelectedLeadId(null);
      invalidateCrm();
      toast(tr("Lead removed"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const res = await apiFetch("/api/crm/leads/export", { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-crm-leads.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const stages = boardData?.pipeline.stages ?? bootData?.activePipeline.stages ?? [];
  const tags = bootData?.tags ?? [];
  const summary = boardData?.summary ?? bootData?.summary;
  const columns = boardData?.columns ?? [];
  const leads = boardData?.leads ?? [];
  const allSelected = leads.length > 0 && selectedIds.length === leads.length;

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : leads.map((l) => l.id));
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDropOnStage = (targetStageId: string) => {
    setDragOverStageId(null);
    if (!canWrite || !draggingLeadId) return;
    const dragged = leads.find((l) => l.id === draggingLeadId);
    setDraggingLeadId(null);
    if (!dragged || dragged.stageId === targetStageId) return;
    moveStage.mutate({ leadId: dragged.id, stageId: targetStageId });
  };

  return (
    <div className="space-y-4">
      {/* Top-level CRM Workspace Switcher */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setCrmSection("pipeline")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "pipeline" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("Deal Pipeline")}
        </button>
        <button
          type="button"
          onClick={() => setCrmSection("capture")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "capture" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("Multi-Channel Lead Capture")}
        </button>
        <button
          type="button"
          onClick={() => setCrmSection("scoring")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "scoring" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("AI Lead Scoring")}
        </button>
        <button
          type="button"
          onClick={() => setCrmSection("segments")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "segments" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("Smart Segments")}
        </button>
        <button
          type="button"
          onClick={() => setCrmSection("tasks")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "tasks" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("Follow-Ups & Calendar")}
        </button>
        <button
          type="button"
          onClick={() => setCrmSection("import")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "import" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("Import & Dedupe")}
        </button>
        <button
          type="button"
          onClick={() => setCrmSection("attribution")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            crmSection === "attribution" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          {tr("Revenue Attribution")}
        </button>
      </div>

      {crmSection === "capture" ? (
        <CrmLeadCaptureCard />
      ) : crmSection === "scoring" ? (
        <CrmLeadScoringCard />
      ) : crmSection === "segments" ? (
        <CrmSegmentsCard />
      ) : crmSection === "tasks" ? (
        <CrmFollowUpTasksCard />
      ) : crmSection === "import" ? (
        <CrmImportDedupeCard />
      ) : crmSection === "attribution" ? (
        <CrmRevenueAttributionCard />
      ) : (
        <>
      {/* Pipeline KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Total Deals")}</span>
            <Users className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.totalLeads ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.openLeads ?? 0} {tr("open")} · {summary?.wonLeads ?? 0} {tr("won")}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Open Pipeline")}</span>
            <TrendingUp className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatInr(summary?.openPipelineValuePaise ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Weighted")}: {formatInr(summary?.weightedForecastPaise ?? 0)}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Won Revenue")}</span>
            <UserCheck className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {formatInr(summary?.wonValuePaise ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Win rate")}: {summary?.winRatePct ?? 0}%
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Hot Deals")}</span>
            <Flame className="size-4 text-rose-500" />
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary?.hotLeads ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Avg Score")}: {summary?.avgLeadScore ?? 0}/100
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Pipeline & Tags")}</span>
            <Tag className="size-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{stages.length} {tr("stages")}</p>
          <div className="mt-0.5 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowTagsModal(true)}
              className="text-xs font-medium text-brand-600 hover:underline"
            >
              {tags.length} {tr("tags")}
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={() => setShowStagesModal(true)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
              >
                {tr("Configure stages")}
              </button>
            )}
          </div>
        </Card>
      </div>

      {/* Controls Bar: View Toggle + Filters + Actions */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Kanban vs List View Toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "kanban"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <LayoutGrid className="size-3.5" /> {tr("Kanban Board")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "list"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <List className="size-3.5" /> {tr("List View")}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <Button variant="secondary" size="sm" onClick={() => setShowStagesModal(true)}>
                <SlidersHorizontal className="size-3.5" /> {tr("Stages")}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="size-3.5" /> {tr("Export CSV")}
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => setNewLeadStageId(stages[0]?.id ?? "")}>
                <Plus className="size-3.5" /> {tr("Add Deal")}
              </Button>
            )}
          </div>
        </div>

        {/* Search, Temp, Source & Sort */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr("Search deal, phone, email, company, or #tag...")}
              className="pl-9"
            />
          </div>
          <Select value={tempFilter} onChange={(e) => setTempFilter(e.target.value)} className="w-32">
            <option value="">{tr("All Temps")}</option>
            <option value="HOT">HOT</option>
            <option value="WARM">WARM</option>
            <option value="COLD">COLD</option>
          </Select>
          <Select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="w-36">
            <option value="">{tr("All Sources")}</option>
            {(bootData?.sources ?? ["MANUAL", "WHATSAPP", "WEB_STORE", "GBP", "SOCIAL", "REFERRAL"]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="w-40">
            <option value="UPDATED_DESC">{tr("Recently Updated")}</option>
            <option value="VALUE_DESC">{tr("Highest Value")}</option>
            <option value="SCORE_DESC">{tr("Highest Score")}</option>
            <option value="FOLLOWUP_ASC">{tr("Follow-up Due")}</option>
            <option value="CREATED_DESC">{tr("Newest First")}</option>
          </Select>
        </div>

        {/* Stage Pills (List View quick filter) */}
        {viewMode === "list" && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setStageFilter("")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                !stageFilter ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {tr("All Stages")} ({summary?.totalLeads ?? 0})
            </button>
            {(summary?.stages ?? []).map((st) => (
              <button
                key={st.stageId}
                type="button"
                onClick={() => setStageFilter(stageFilter === st.stageId ? "" : st.stageId)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                  stageFilter === st.stageId
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <span className="size-2 rounded-full" style={{ backgroundColor: st.color }} />
                {st.name} ({st.count})
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Bulk Action Bar (List View) */}
      {viewMode === "list" && canWrite && selectedIds.length > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-brand-200 bg-brand-50/70 p-3">
          <span className="text-xs font-semibold text-brand-900">
            {tr("{n} deals selected", { n: selectedIds.length })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={bulkTargetStageId}
              onChange={(e) => setBulkTargetStageId(e.target.value)}
              className="h-8 w-44 text-xs"
            >
              <option value="">{tr("Move to stage...")}</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.winProbability}%)
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={!bulkTargetStageId || bulkMove.isPending}
              loading={bulkMove.isPending}
              onClick={() => bulkMove.mutate({ leadIds: selectedIds, stageId: bulkTargetStageId })}
            >
              {tr("Move Selected")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
              {tr("Clear")}
            </Button>
          </div>
        </Card>
      )}

      {/* Main Content: Kanban Board or List View */}
      {isLoading ? (
        <Card className="p-6 text-center text-sm text-slate-500">{tr("Loading CRM pipeline...")}</Card>
      ) : viewMode === "kanban" ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {columns.map((col, colIdx) => {
            const isDropTarget = dragOverStageId === col.stageId;
            return (
              <div
                key={col.stageId}
                onDragOver={(e) => {
                  if (!canWrite) return;
                  e.preventDefault();
                  if (dragOverStageId !== col.stageId) setDragOverStageId(col.stageId);
                }}
                onDragLeave={() => {
                  if (dragOverStageId === col.stageId) setDragOverStageId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnStage(col.stageId);
                }}
                className={`flex min-w-[285px] max-w-[310px] shrink-0 flex-col rounded-2xl border transition ${
                  isDropTarget
                    ? "border-brand-500 bg-brand-50/50 ring-2 ring-brand-200"
                    : "border-slate-200 bg-slate-50/80"
                }`}
              >
                {/* Column Header */}
                <div className="rounded-t-2xl border-b border-slate-200 bg-white p-3">
                  <div className="mb-2 h-1 w-full rounded-full" style={{ backgroundColor: col.color }} />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-slate-900">{col.name}</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {col.count}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-slate-500">{col.winProbability}%</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{formatInr(col.totalValuePaise)}</span>
                    <span className="text-slate-500">
                      {tr("Wtd")}: {formatInr(col.weightedValuePaise)}
                    </span>
                  </div>
                  {col.overdueCount > 0 && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-rose-600">
                      <Clock className="size-3" /> {col.overdueCount} {tr("overdue follow-up")}
                    </p>
                  )}
                </div>

                {/* Column Cards */}
                <div className="flex-1 space-y-2.5 p-2.5">
                  {col.leads.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                      {tr("Drop deal here")}
                    </div>
                  ) : (
                    col.leads.map((lead) => {
                      const overdue = isOverdue(lead);
                      const prevStage = colIdx > 0 ? columns[colIdx - 1] : null;
                      const nextStage = colIdx < columns.length - 1 ? columns[colIdx + 1] : null;

                      return (
                        <div
                          key={lead.id}
                          draggable={canWrite}
                          onDragStart={() => setDraggingLeadId(lead.id)}
                          onDragEnd={() => {
                            setDraggingLeadId(null);
                            setDragOverStageId(null);
                          }}
                          onClick={() => setSelectedLeadId(lead.id)}
                          className={`group cursor-pointer rounded-xl border bg-white p-3 shadow-xs transition hover:border-brand-300 hover:shadow-sm ${
                            draggingLeadId === lead.id ? "opacity-50" : "border-slate-200"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{lead.name}</p>
                              <p className="truncate text-xs text-slate-500">
                                {lead.company || lead.phone || lead.email || tr("No contact")}
                              </p>
                            </div>
                            <Badge
                              color={
                                lead.temperature === "HOT"
                                  ? "red"
                                  : lead.temperature === "WARM"
                                  ? "amber"
                                  : "slate"
                              }
                            >
                              {lead.temperature} · {lead.score}
                            </Badge>
                          </div>

                          <div className="mt-2 flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900">
                              {formatInr(lead.estimatedValuePaise)}
                            </span>
                            <Badge color="brand">{lead.source}</Badge>
                          </div>

                          {(lead.tags.length > 0 || overdue || lead.customer) && (
                            <div className="mt-2 flex flex-wrap items-center gap-1">
                              {overdue && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                                  <Clock className="size-2.5" /> {tr("Overdue")}
                                </span>
                              )}
                              {lead.customer && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  <UserCheck className="size-2.5" /> {tr("Customer")}
                                </span>
                              )}
                              {lead.tags.slice(0, 2).map((t) => (
                                <span
                                  key={t}
                                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                                >
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}

                          <div
                            className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs text-slate-500"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="inline-flex items-center gap-1">
                              <Activity className="size-3" /> {lead._count.activities}
                            </span>
                            {canWrite && (
                              <div className="inline-flex items-center gap-1">
                                {prevStage && (
                                  <button
                                    type="button"
                                    title={tr("Move to {s}", { s: prevStage.name })}
                                    onClick={() => moveStage.mutate({ leadId: lead.id, stageId: prevStage.stageId })}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                                  >
                                    <ChevronLeft className="size-3.5" />
                                  </button>
                                )}
                                {nextStage && (
                                  <button
                                    type="button"
                                    title={tr("Move to {s}", { s: nextStage.name })}
                                    onClick={() => moveStage.mutate({ leadId: lead.id, stageId: nextStage.stageId })}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                                  >
                                    <ChevronRight className="size-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Column Quick Add */}
                {canWrite && (
                  <div className="p-2 pt-0">
                    <button
                      type="button"
                      onClick={() => setNewLeadStageId(col.stageId)}
                      className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 py-2 text-xs font-medium text-slate-600 transition hover:border-brand-400 hover:bg-white hover:text-brand-700"
                    >
                      <Plus className="size-3.5" /> {tr("Add Deal")}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : leads.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title={tr("No deals match your filters")}
          text={tr("Add a new deal or clear your search/stage filters.")}
          action={
            canWrite ? (
              <Button onClick={() => setNewLeadStageId(stages[0]?.id ?? "")}>
                <Plus className="size-4" /> {tr("Add Deal")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  {canWrite && (
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label={tr("Select all deals")}
                        className="size-4 rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">{tr("Deal / Lead")}</th>
                  <th className="px-4 py-3">{tr("Stage")}</th>
                  <th className="px-4 py-3">{tr("Value")}</th>
                  <th className="px-4 py-3">{tr("Score")}</th>
                  <th className="px-4 py-3">{tr("Source & Tags")}</th>
                  <th className="px-4 py-3 text-right">{tr("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => setSelectedLeadId(lead.id)}
                    className="cursor-pointer transition hover:bg-slate-50"
                  >
                    {canWrite && (
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(lead.id)}
                          onChange={() => toggleSelectOne(lead.id)}
                          aria-label={`Select ${lead.name}`}
                          className="size-4 rounded border-slate-300"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{lead.name}</p>
                      <p className="text-xs text-slate-500">
                        {lead.phone ?? lead.email ?? tr("No contact")}
                        {lead.company ? ` · ${lead.company}` : ""}
                      </p>
                      {lead.customer && (
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <UserCheck className="size-3" /> {tr("Linked Customer")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <Select
                        value={lead.stageId}
                        disabled={!canWrite || moveStage.isPending}
                        onChange={(e) => moveStage.mutate({ leadId: lead.id, stageId: e.target.value })}
                        className="h-8 w-44 text-xs"
                      >
                        {stages.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.winProbability}%)
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatInr(lead.estimatedValuePaise)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <Badge
                          color={
                            lead.temperature === "HOT"
                              ? "red"
                              : lead.temperature === "WARM"
                              ? "amber"
                              : "slate"
                          }
                        >
                          {lead.temperature}
                        </Badge>
                        <span className="text-xs font-medium text-slate-600">{lead.score}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge color="brand">{lead.source}</Badge>
                        {lead.tags.slice(0, 3).map((t) => (
                          <Badge key={t} color="slate">
                            #{t}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="sm" onClick={() => setSelectedLeadId(lead.id)}>
                        <Activity className="size-3.5" /> {lead._count.activities}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {newLeadStageId !== null && (
        <NewLeadModal
          stages={stages}
          initialStageId={newLeadStageId || stages[0]?.id || ""}
          sources={bootData?.sources ?? ["MANUAL", "WHATSAPP", "WEB_STORE", "GBP", "REFERRAL"]}
          onSaved={invalidateCrm}
          onClose={() => setNewLeadStageId(null)}
        />
      )}

      {showTagsModal && (
        <ManageTagsModal tags={tags} canWrite={canWrite} onSaved={invalidateCrm} onClose={() => setShowTagsModal(false)} />
      )}

      {showStagesModal && (boardData?.pipeline.id || bootData?.activePipeline.id) && (
        <ManageStagesModal
          pipelineId={(boardData?.pipeline.id || bootData?.activePipeline.id)!}
          stages={stages}
          onSaved={invalidateCrm}
          onClose={() => setShowStagesModal(false)}
        />
      )}

      {selectedLeadId && detailData?.lead && (
        <LeadDetailModal
          lead={detailData.lead}
          stages={stages}
          canWrite={canWrite}
          onMoveStage={(stageId) => moveStage.mutate({ leadId: detailData.lead.id, stageId })}
          onDelete={() => deleteLead.mutate(detailData.lead.id)}
          onSaved={invalidateCrm}
          onClose={() => setSelectedLeadId(null)}
        />
      )}
        </>
      )}
    </div>
  );
}

function NewLeadModal({
  stages,
  initialStageId,
  sources,
  onSaved,
  onClose,
}: {
  stages: CrmStage[];
  initialStageId: string;
  sources: string[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    company: "",
    source: "WHATSAPP",
    stageId: initialStageId || stages[0]?.id || "",
    estimatedValueInr: "",
    tags: "",
    notes: "",
  });

  const save = useMutation({
    mutationFn: () =>
      post("/crm/leads", {
        name: form.name,
        phone: form.phone || null,
        email: form.email || null,
        company: form.company || null,
        source: form.source,
        stageId: form.stageId || undefined,
        estimatedValuePaise: Math.max(0, Math.round((Number(form.estimatedValueInr) || 0) * 100)),
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        notes: form.notes || null,
      }),
    onSuccess: () => {
      onSaved();
      toast(tr("Deal added to pipeline"));
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal open onClose={onClose} title={tr("Add CRM Deal")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-3"
      >
        <Field label={tr("Lead / Deal Name")}>
          <Input required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tr("Mobile / WhatsApp")}>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="9876543210" />
          </Field>
          <Field label={tr("Email")}>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tr("Company / Shop")}>
            <Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
          </Field>
          <Field label={tr("Estimated Deal Value (₹)")}>
            <Input
              type="number"
              min="0"
              value={form.estimatedValueInr}
              onChange={(e) => setForm({ ...form, estimatedValueInr: e.target.value })}
              placeholder="15000"
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tr("Source")}>
            <Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Pipeline Stage")}>
            <Select value={form.stageId} onChange={(e) => setForm({ ...form, stageId: e.target.value })}>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={tr("Tags (comma separated)")}>
          <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="vip, wholesale" />
        </Field>
        <Field label={tr("Notes")}>
          <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
        </Field>
        <Button type="submit" className="w-full" loading={save.isPending}>
          {tr("Create Deal")}
        </Button>
      </form>
    </Modal>
  );
}

function ManageStagesModal({
  pipelineId,
  stages,
  onSaved,
  onClose,
}: {
  pipelineId: string;
  stages: CrmStage[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#6366F1");
  const [winProbability, setWinProbability] = useState("60");

  const addStage = useMutation({
    mutationFn: () =>
      post(`/crm/pipelines/${pipelineId}/stages`, {
        name,
        color,
        winProbability: Math.min(100, Math.max(0, Number(winProbability) || 50)),
      }),
    onSuccess: () => {
      setName("");
      onSaved();
      toast(tr("Pipeline stage added"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const reorder = useMutation({
    mutationFn: (orderedStageIds: string[]) =>
      put(`/crm/pipelines/${pipelineId}/stages/reorder`, { orderedStageIds }),
    onSuccess: () => {
      onSaved();
      toast(tr("Stages reordered"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const moveOrder = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= stages.length) return;
    const ids = stages.map((s) => s.id);
    const [item] = ids.splice(idx, 1);
    ids.splice(targetIdx, 0, item);
    reorder.mutate(ids);
  };

  return (
    <Modal open onClose={onClose} title={tr("Configure Pipeline Stages")}>
      <div className="space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addStage.mutate();
          }}
          className="grid gap-2 sm:grid-cols-[1fr_72px_56px_auto]"
        >
          <Input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr("New stage (e.g. Demo Booked)")}
          />
          <Input
            type="number"
            min="0"
            max="100"
            value={winProbability}
            onChange={(e) => setWinProbability(e.target.value)}
            title={tr("Win Probability %")}
          />
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-full cursor-pointer rounded-lg border border-slate-200 p-1"
          />
          <Button type="submit" loading={addStage.isPending}>
            {tr("Add")}
          </Button>
        </form>

        <div className="max-h-72 space-y-1.5 overflow-y-auto">
          {stages.map((st, idx) => (
            <div
              key={st.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="size-3 rounded-full" style={{ backgroundColor: st.color }} />
                <span className="font-semibold text-slate-900">{st.name}</span>
                <span className="text-slate-500">({st.winProbability}%)</span>
                {st.isWon && <Badge color="green">WON</Badge>}
                {st.isLost && <Badge color="red">LOST</Badge>}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0 || reorder.isPending}
                  onClick={() => moveOrder(idx, -1)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                  title={tr("Move up")}
                >
                  <ArrowUp className="size-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === stages.length - 1 || reorder.isPending}
                  onClick={() => moveOrder(idx, 1)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                  title={tr("Move down")}
                >
                  <ArrowDown className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function LeadDetailModal({
  lead,
  stages,
  canWrite,
  onMoveStage,
  onDelete,
  onSaved,
  onClose,
}: {
  lead: CrmLeadDetail;
  stages: CrmStage[];
  canWrite: boolean;
  onMoveStage: (stageId: string) => void;
  onDelete: () => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [modalTab, setModalTab] = useState<"activities" | "360">("activities");
  const [actType, setActType] = useState("NOTE");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const addActivity = useMutation({
    mutationFn: () => post(`/crm/leads/${lead.id}/activities`, { type: actType, title, body: body || null }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      onSaved();
      toast(tr("Activity logged"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal open onClose={onClose} title={lead.name}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
          <div>
            <p className="text-xs text-slate-500">
              {lead.phone ?? tr("No phone")} {lead.email ? `· ${lead.email}` : ""}
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {formatInr(lead.estimatedValuePaise)} · Score {lead.score}/100 ({lead.temperature})
            </p>
          </div>
          <Select
            value={lead.stageId}
            disabled={!canWrite}
            onChange={(e) => onMoveStage(e.target.value)}
            className="w-44 text-xs"
          >
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>

        {/* Activities | 360° Profile Tabs */}
        <div className="flex gap-1 border-b border-slate-200 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setModalTab("activities")}
            className={`-mb-px border-b-2 px-3 py-2 transition ${
              modalTab === "activities"
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {tr("Activities")} ({lead.activities.length})
          </button>
          <button
            type="button"
            onClick={() => setModalTab("360")}
            className={`-mb-px border-b-2 px-3 py-2 transition ${
              modalTab === "360"
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {tr("360° Profile")}
          </button>
        </div>

        {modalTab === "360" ? (
          <div className="max-h-[60vh] overflow-y-auto pr-1">
            <Contact360Panel contactId={lead.id} leadIdForLinking={lead.id} />
          </div>
        ) : (
          <>
            {canWrite && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addActivity.mutate();
                }}
                className="space-y-2 rounded-xl border border-slate-200 p-3"
              >
                <div className="flex gap-2">
                  <Select value={actType} onChange={(e) => setActType(e.target.value)} className="w-32 text-xs">
                    <option value="NOTE">NOTE</option>
                    <option value="CALL">CALL</option>
                    <option value="WHATSAPP">WHATSAPP</option>
                    <option value="EMAIL">EMAIL</option>
                    <option value="TASK">TASK</option>
                  </Select>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={tr("Log call outcome, quote sent, or follow-up note...")}
                    className="flex-1"
                  />
                </div>
                <div className="flex gap-2">
                  <Input
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={tr("Optional details...")}
                    className="flex-1"
                  />
                  <Button type="submit" size="sm" loading={addActivity.isPending}>
                    {tr("Log")}
                  </Button>
                </div>
              </form>
            )}

            <div className="max-h-60 space-y-2 overflow-y-auto">
              {lead.activities.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-100 bg-white p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <Badge color="brand">{a.type}</Badge>
                    <span className="text-slate-400">{new Date(a.createdAt).toLocaleString("en-IN")}</span>
                  </div>
                  <p className="mt-1 font-semibold text-slate-800">{a.title}</p>
                  {a.body && <p className="mt-0.5 text-slate-600">{a.body}</p>}
                </div>
              ))}
            </div>
          </>
        )}

        {canWrite && (
          <div className="flex justify-end border-t border-slate-100 pt-3">
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600"
              onClick={() => confirm(tr("Delete this deal?")) && onDelete()}
            >
              <Trash2 className="size-4" /> {tr("Delete Deal")}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function ManageTagsModal({
  tags,
  canWrite,
  onSaved,
  onClose,
}: {
  tags: CrmTag[];
  canWrite: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#7657F6");

  const addTag = useMutation({
    mutationFn: () => post("/crm/tags", { name, color }),
    onSuccess: () => {
      setName("");
      onSaved();
      toast(tr("CRM tag saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeTag = useMutation({
    mutationFn: (id: string) => del(`/crm/tags/${id}`),
    onSuccess: () => {
      onSaved();
      toast(tr("Tag removed"));
    },
  });

  return (
    <Modal open onClose={onClose} title={tr("CRM Tags")}>
      <div className="space-y-4">
        {canWrite && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addTag.mutate();
            }}
            className="flex gap-2"
          >
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr("New tag (e.g. wholesale)")}
              className="flex-1"
            />
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-12 cursor-pointer rounded-lg border border-slate-200 p-1"
            />
            <Button type="submit" loading={addTag.isPending}>
              {tr("Add")}
            </Button>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium"
            >
              <span className="size-2.5 rounded-full" style={{ backgroundColor: t.color }} />
              #{t.name}
              {canWrite && (
                <button
                  type="button"
                  onClick={() => removeTag.mutate(t.id)}
                  className="ml-1 text-slate-400 hover:text-red-600"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      </div>
    </Modal>
  );
}
