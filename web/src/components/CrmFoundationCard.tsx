import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Download,
  Flame,
  Plus,
  Search,
  Tag,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { api, del, patch, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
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

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function CrmFoundationCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const [q, setQ] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [tempFilter, setTempFilter] = useState("");
  const [showNewLead, setShowNewLead] = useState(false);
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["crm-bootstrap"],
    queryFn: () => api<CrmBootstrapResponse>("/crm/bootstrap"),
  });

  const { data: detailData } = useQuery({
    queryKey: ["crm-lead", selectedLeadId],
    queryFn: () => api<{ lead: CrmLeadDetail }>(`/crm/leads/${selectedLeadId}`),
    enabled: Boolean(selectedLeadId),
  });

  const moveStage = useMutation({
    mutationFn: ({ leadId, stageId }: { leadId: string; stageId: string }) =>
      patch(`/crm/leads/${leadId}`, { stageId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      if (selectedLeadId) qc.invalidateQueries({ queryKey: ["crm-lead", selectedLeadId] });
      toast(tr("Lead stage updated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteLead = useMutation({
    mutationFn: (leadId: string) => del(`/crm/leads/${leadId}`),
    onSuccess: () => {
      setSelectedLeadId(null);
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      toast(tr("Lead removed"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const res = await fetch("/api/crm/leads/export", { credentials: "include" });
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

  const stages = data?.activePipeline.stages ?? [];
  const tags = data?.tags ?? [];
  const summary = data?.summary;
  const filteredLeads = (data?.leads ?? []).filter((l) => {
    if (stageFilter && l.stageId !== stageFilter) return false;
    if (tempFilter && l.temperature !== tempFilter) return false;
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      const hay = `${l.name} ${l.phone ?? ""} ${l.email ?? ""} ${l.company ?? ""}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {/* Pipeline KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Total Leads")}</span>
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
            <span>{tr("Hot Leads")}</span>
            <Flame className="size-4 text-rose-500" />
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary?.hotLeads ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Avg Score")}: {summary?.avgLeadScore ?? 0}/100
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{tr("Active Tags")}</span>
            <Tag className="size-4 text-amber-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{tags.length}</p>
          <button
            type="button"
            onClick={() => setShowTagsModal(true)}
            className="mt-0.5 text-xs font-medium text-brand-600 hover:underline"
          >
            {tr("Manage tags")}
          </button>
        </Card>
      </div>

      {/* Stage Filter Strip + Actions */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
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

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleExportCsv}>
              <Download className="size-3.5" /> {tr("Export CSV")}
            </Button>
            {canWrite && (
              <Button size="sm" onClick={() => setShowNewLead(true)}>
                <Plus className="size-3.5" /> {tr("Add Lead")}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr("Search lead name, phone, email, or company...")}
              className="pl-9"
            />
          </div>
          <Select
            value={tempFilter}
            onChange={(e) => setTempFilter(e.target.value)}
            className="w-36"
          >
            <option value="">{tr("All Temps")}</option>
            <option value="HOT">HOT</option>
            <option value="WARM">WARM</option>
            <option value="COLD">COLD</option>
          </Select>
        </div>
      </Card>

      {/* Leads List */}
      {isLoading ? (
        <Card className="p-6 text-center text-sm text-slate-500">{tr("Loading CRM pipeline...")}</Card>
      ) : filteredLeads.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title={tr("No leads in this view")}
          text={tr("Add your first inquiry to track deal value, stage progress, and follow-up activities.")}
          action={
            canWrite ? (
              <Button onClick={() => setShowNewLead(true)}>
                <Plus className="size-4" /> {tr("Add Lead")}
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
                  <th className="px-4 py-3">{tr("Lead")}</th>
                  <th className="px-4 py-3">{tr("Stage")}</th>
                  <th className="px-4 py-3">{tr("Value")}</th>
                  <th className="px-4 py-3">{tr("Score")}</th>
                  <th className="px-4 py-3">{tr("Source & Tags")}</th>
                  <th className="px-4 py-3 text-right">{tr("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => setSelectedLeadId(lead.id)}
                    className="cursor-pointer transition hover:bg-slate-50"
                  >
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
                        className="h-8 w-40 text-xs"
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

      {showNewLead && (
        <NewLeadModal
          stages={stages}
          sources={data?.sources ?? ["MANUAL", "WHATSAPP", "WEB_STORE", "GBP", "REFERRAL"]}
          onClose={() => setShowNewLead(false)}
        />
      )}

      {showTagsModal && <ManageTagsModal tags={tags} canWrite={canWrite} onClose={() => setShowTagsModal(false)} />}

      {selectedLeadId && detailData?.lead && (
        <LeadDetailModal
          lead={detailData.lead}
          stages={stages}
          canWrite={canWrite}
          onMoveStage={(stageId) => moveStage.mutate({ leadId: detailData.lead.id, stageId })}
          onDelete={() => deleteLead.mutate(detailData.lead.id)}
          onClose={() => setSelectedLeadId(null)}
        />
      )}
    </div>
  );
}

function NewLeadModal({
  stages,
  sources,
  onClose,
}: {
  stages: CrmStage[];
  sources: string[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    company: "",
    source: "WHATSAPP",
    stageId: stages[0]?.id ?? "",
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
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      toast(tr("Lead added to pipeline"));
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal open onClose={onClose} title={tr("Add CRM Lead")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-3"
      >
        <Field label={tr("Lead Name")}>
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
          {tr("Create Lead")}
        </Button>
      </form>
    </Modal>
  );
}

function LeadDetailModal({
  lead,
  stages,
  canWrite,
  onMoveStage,
  onDelete,
  onClose,
}: {
  lead: CrmLeadDetail;
  stages: CrmStage[];
  canWrite: boolean;
  onMoveStage: (stageId: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [actType, setActType] = useState("NOTE");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  const addActivity = useMutation({
    mutationFn: () => post(`/crm/leads/${lead.id}/activities`, { type: actType, title, body: body || null }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      qc.invalidateQueries({ queryKey: ["crm-lead", lead.id] });
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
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

        {canWrite && (
          <div className="flex justify-end border-t border-slate-100 pt-3">
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600"
              onClick={() => confirm(tr("Delete this lead?")) && onDelete()}
            >
              <Trash2 className="size-4" /> {tr("Delete Lead")}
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
  onClose,
}: {
  tags: CrmTag[];
  canWrite: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState("#7657F6");

  const addTag = useMutation({
    mutationFn: () => post("/crm/tags", { name, color }),
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      toast(tr("CRM tag saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeTag = useMutation({
    mutationFn: (id: string) => del(`/crm/tags/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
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
