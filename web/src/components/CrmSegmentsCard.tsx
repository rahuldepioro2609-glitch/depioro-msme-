import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Filter, Phone, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { api, del, post, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, errorText, useToast } from "./ui";

interface SegmentRuleConditions {
  recordTypes?: Array<"LEAD" | "CUSTOMER">;
  temperatures?: Array<"HOT" | "WARM" | "COLD">;
  sources?: string[];
  statuses?: Array<"OPEN" | "WON" | "LOST">;
  tags?: string[];
  minValuePaise?: number | null;
  minScore?: number | null;
  hasPhone?: boolean | null;
  hasDueBalance?: boolean | null;
  inactiveDaysMin?: number | null;
}

interface SegmentSummary {
  segment: {
    id: string;
    name: string;
    description: string;
    color: string;
    matchMode: "ALL" | "ANY";
    conditions: SegmentRuleConditions;
    isBuiltIn: boolean;
  };
  memberCount: number;
  reachablePhoneCount: number;
  reachablePct: number;
  totalValuePaise: number;
  totalDueBalancePaise: number;
  hotCount: number;
  avgScore: number;
  sampleMembers: Array<{
    key: string;
    name: string;
    recordType: string;
    phone: string | null;
    temperature: string | null;
    score: number;
    estimatedValuePaise: number;
    dueBalancePaise: number;
  }>;
}

interface SegmentsResponse {
  totalUniqueContacts: number;
  segments: SegmentSummary[];
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function CrmSegmentsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const { data, isLoading } = useQuery({
    queryKey: ["crm-segments"],
    queryFn: () => api<SegmentsResponse>("/crm/segments"),
  });

  const [showBuilder, setShowBuilder] = useState(false);
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    description: "",
    color: "#7657F6",
    matchMode: "ALL" as "ALL" | "ANY",
    temperature: "",
    status: "",
    source: "",
    tag: "",
    minValueInr: "",
    minScore: "",
    inactiveDaysMin: "",
    hasPhone: false,
    hasDueBalance: false,
  });

  const buildConditions = (): SegmentRuleConditions => ({
    ...(form.temperature ? { temperatures: [form.temperature as "HOT" | "WARM" | "COLD"] } : {}),
    ...(form.status ? { statuses: [form.status as "OPEN" | "WON" | "LOST"] } : {}),
    ...(form.source ? { sources: [form.source] } : {}),
    ...(form.tag.trim() ? { tags: [form.tag.trim().toLowerCase()] } : {}),
    ...(form.minValueInr ? { minValuePaise: Math.max(0, Math.round(Number(form.minValueInr) * 100)) } : {}),
    ...(form.minScore ? { minScore: Math.min(100, Math.max(0, Number(form.minScore))) } : {}),
    ...(form.inactiveDaysMin ? { inactiveDaysMin: Math.max(1, Number(form.inactiveDaysMin)) } : {}),
    ...(form.hasPhone ? { hasPhone: true } : {}),
    ...(form.hasDueBalance ? { hasDueBalance: true } : {}),
  });

  const createSegment = useMutation({
    mutationFn: () =>
      post("/crm/segments", {
        name: form.name,
        description: form.description || "Custom smart audience segment",
        color: form.color,
        matchMode: form.matchMode,
        conditions: buildConditions(),
      }),
    onSuccess: () => {
      setShowBuilder(false);
      setForm({
        name: "",
        description: "",
        color: "#7657F6",
        matchMode: "ALL",
        temperature: "",
        status: "",
        source: "",
        tag: "",
        minValueInr: "",
        minScore: "",
        inactiveDaysMin: "",
        hasPhone: false,
        hasDueBalance: false,
      });
      qc.invalidateQueries({ queryKey: ["crm-segments"] });
      toast(tr("Smart segment created"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteSegment = useMutation({
    mutationFn: (id: string) => del(`/crm/segments/${id}`),
    onSuccess: () => {
      setSelectedSegId(null);
      qc.invalidateQueries({ queryKey: ["crm-segments"] });
      toast(tr("Segment deleted"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExport = async (segmentId: string, name: string) => {
    try {
      const res = await apiFetch(`/api/crm/segments/${segmentId}/export`, { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-segment-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data) {
    return <Card className="p-6 text-center text-sm text-slate-500">{tr("Loading smart audience segments...")}</Card>;
  }

  const activeSeg = data.segments.find((s) => s.segment.id === selectedSegId) ?? data.segments[0] ?? null;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Filter className="size-4 text-brand-600" /> {tr("Smart Audience Segmentation")}
          </h3>
          <p className="text-xs text-slate-500">
            {tr("Deduplicated across {n} unique leads & customers for targeted WhatsApp broadcasts and follow-ups.", {
              n: data.totalUniqueContacts,
            })}
          </p>
        </div>
        {canWrite && (
          <Button size="sm" onClick={() => setShowBuilder(!showBuilder)}>
            <Plus className="size-3.5" /> {showBuilder ? tr("Close Builder") : tr("New Custom Segment")}
          </Button>
        )}
      </Card>

      {/* Custom Segment Builder */}
      {showBuilder && canWrite && (
        <Card className="border-brand-200 bg-brand-50/40 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createSegment.mutate();
            }}
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tr("Segment Name")}>
                <Input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Indore Diwali VIPs"
                />
              </Field>
              <Field label={tr("Description")}>
                <Input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Hot buyers for festive offers"
                />
              </Field>
              <Field label={tr("Rule Match")}>
                <Select
                  value={form.matchMode}
                  onChange={(e) => setForm({ ...form, matchMode: e.target.value as "ALL" | "ANY" })}
                >
                  <option value="ALL">Match ALL conditions (AND)</option>
                  <option value="ANY">Match ANY condition (OR)</option>
                </Select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={tr("Temperature")}>
                <Select value={form.temperature} onChange={(e) => setForm({ ...form, temperature: e.target.value })}>
                  <option value="">Any</option>
                  <option value="HOT">HOT</option>
                  <option value="WARM">WARM</option>
                  <option value="COLD">COLD</option>
                </Select>
              </Field>
              <Field label={tr("Deal Status")}>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="">Any</option>
                  <option value="OPEN">OPEN</option>
                  <option value="WON">WON</option>
                  <option value="LOST">LOST</option>
                </Select>
              </Field>
              <Field label={tr("Source")}>
                <Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                  <option value="">Any</option>
                  <option value="WHATSAPP">WHATSAPP</option>
                  <option value="WEB_STORE">WEB_STORE</option>
                  <option value="GBP">GBP</option>
                  <option value="SOCIAL">SOCIAL</option>
                  <option value="REFERRAL">REFERRAL</option>
                </Select>
              </Field>
              <Field label={tr("Contains Tag")}>
                <Input value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} placeholder="vip" />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tr("Min Value (₹)")}>
                <Input
                  type="number"
                  min="0"
                  value={form.minValueInr}
                  onChange={(e) => setForm({ ...form, minValueInr: e.target.value })}
                  placeholder="10000"
                />
              </Field>
              <Field label={tr("Min Score")}>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={form.minScore}
                  onChange={(e) => setForm({ ...form, minScore: e.target.value })}
                  placeholder="60"
                />
              </Field>
              <Field label={tr("Inactive Days >=")}>
                <Input
                  type="number"
                  min="1"
                  value={form.inactiveDaysMin}
                  onChange={(e) => setForm({ ...form, inactiveDaysMin: e.target.value })}
                  placeholder="5"
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.hasPhone}
                    onChange={(e) => setForm({ ...form, hasPhone: e.target.checked })}
                  />
                  <span>{tr("Has WhatsApp / Mobile")}</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={form.hasDueBalance}
                    onChange={(e) => setForm({ ...form, hasDueBalance: e.target.checked })}
                  />
                  <span>{tr("Has Pending Khata Due")}</span>
                </label>
              </div>
              <Button type="submit" size="sm" loading={createSegment.isPending}>
                {tr("Save Smart Segment")}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Segment Cards Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.segments.map((s) => {
          const isSelected = activeSeg?.segment.id === s.segment.id;
          return (
            <div
              key={s.segment.id}
              onClick={() => setSelectedSegId(s.segment.id)}
              className={`cursor-pointer rounded-2xl border bg-white p-4 transition ${
                isSelected ? "border-brand-500 ring-2 ring-brand-100" : "border-slate-200 hover:border-brand-300"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.segment.color }} />
                  <p className="truncate text-sm font-bold text-slate-900">{s.segment.name}</p>
                </div>
                <Badge color={s.segment.isBuiltIn ? "slate" : "brand"}>
                  {s.segment.isBuiltIn ? "AUTO" : "CUSTOM"}
                </Badge>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-slate-500">{s.segment.description}</p>
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                  <Users className="size-3.5 text-brand-600" /> {s.memberCount} {tr("contacts")}
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <Phone className="size-3" /> {s.reachablePct}% {tr("reachable")}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                <span>{tr("Value")}: {formatInr(s.totalValuePaise)}</span>
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => handleExport(s.segment.id, s.segment.name)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    title={tr("Export Segment CSV")}
                  >
                    <Download className="size-3.5" />
                  </button>
                  {canWrite && !s.segment.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => confirm(tr("Delete this segment?")) && deleteSegment.mutate(s.segment.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title={tr("Delete Segment")}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Segment Preview */}
      {activeSeg && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                {activeSeg.segment.name} — {activeSeg.memberCount} {tr("matching contacts")}
              </h4>
              <p className="text-xs text-slate-500">
                {tr("Match mode")}: {activeSeg.segment.matchMode} · {tr("Avg score")}: {activeSeg.avgScore}/100 ·{" "}
                {tr("Khata due")}: {formatInr(activeSeg.totalDueBalancePaise)}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExport(activeSeg.segment.id, activeSeg.segment.name)}
            >
              <Download className="size-3.5" /> {tr("Export Audience CSV")}
            </Button>
          </div>
          {activeSeg.sampleMembers.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-500">{tr("No contacts currently match this segment.")}</p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {activeSeg.sampleMembers.map((m) => (
                <div key={m.key} className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-900">{m.name}</span>
                    <Badge color="brand">{m.recordType}</Badge>
                  </div>
                  <p className="mt-0.5 text-slate-500">{m.phone ?? tr("No phone")} · Score {m.score}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {m.estimatedValuePaise > 0 ? `Deal: ${formatInr(m.estimatedValuePaise)}` : ""}
                    {m.dueBalancePaise > 0 ? `${m.estimatedValuePaise > 0 ? " · " : ""}Due: ${formatInr(m.dueBalancePaise)}` : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
