import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BookMarked, CheckCircle2, Copy, Download, ExternalLink, Pencil, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Input, cx, errorText, useToast } from "./ui";
import { api, post, put, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";

type CitationStatus = "NOT_LISTED" | "LISTED" | "NEEDS_FIX" | "VERIFIED";

interface EvaluatedCitation {
  directoryKey: string;
  directoryName: string;
  authority: "HIGH" | "MEDIUM";
  tier: "PRIMARY" | "INDIA_CORE" | "SOCIAL" | "VERTICAL";
  hint: string;
  status: CitationStatus;
  listingUrl: string | null;
  listedName: string | null;
  listedPhone: string | null;
  listedAddress: string | null;
  notes: string | null;
  lastCheckedAt: string | null;
  napScore: number | null;
  mismatches: ("NAME" | "PHONE" | "ADDRESS")[];
}

interface CitationsResponse {
  canonicalNap: {
    name: string;
    phone: string;
    fullAddress: string;
    pincode: string;
    missingFields: string[];
    copyText: string;
  };
  summary: {
    healthScore: number;
    coveragePct: number;
    avgNapScore: number | null;
    totalDirectories: number;
    listedCount: number;
    verifiedCount: number;
    needsFixCount: number;
    missingCount: number;
  };
  directories: EvaluatedCitation[];
}

const STATUS_META: Record<CitationStatus, { label: string; color: "green" | "brand" | "red" | "gray" }> = {
  VERIFIED: { label: "Verified", color: "green" },
  LISTED: { label: "Listed", color: "brand" },
  NEEDS_FIX: { label: "NAP Drift", color: "red" },
  NOT_LISTED: { label: "Not listed", color: "gray" },
};

export function LocalCitationsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    status: "LISTED" as CitationStatus,
    listingUrl: "",
    listedName: "",
    listedPhone: "",
    listedAddress: "",
    notes: "",
  });

  const { data } = useQuery({
    queryKey: ["ai-citations"],
    queryFn: () => api<CitationsResponse>("/ai/citations"),
  });

  const save = useMutation({
    mutationFn: (directoryKey: string) =>
      put(`/ai/citations/${directoryKey}`, {
        status: draft.status,
        listingUrl: draft.listingUrl.trim() || null,
        listedName: draft.listedName.trim() || null,
        listedPhone: draft.listedPhone.trim() || null,
        listedAddress: draft.listedAddress.trim() || null,
        notes: draft.notes.trim() || null,
      }),
    onSuccess: () => {
      toast(tr("Citation updated and NAP checked"), "success");
      setEditingKey(null);
      qc.invalidateQueries({ queryKey: ["ai-citations"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const reaudit = useMutation({
    mutationFn: () => post<{ audited: number; needsFix: number }>("/ai/citations/auto-audit"),
    onSuccess: (r) => {
      toast(tr("Audited {n} citations ({f} need NAP fix)", { n: r.audited, f: r.needsFix }), "success");
      qc.invalidateQueries({ queryKey: ["ai-citations"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (!data) return null;
  const { canonicalNap, summary, directories } = data;
  const scoreColor = summary.healthScore >= 75 ? "green" : summary.healthScore >= 45 ? "amber" : "red";

  const startEdit = (d: EvaluatedCitation) => {
    setEditingKey(d.directoryKey);
    setDraft({
      status: d.status === "NOT_LISTED" ? "LISTED" : d.status,
      listingUrl: d.listingUrl ?? "",
      listedName: d.listedName ?? canonicalNap.name,
      listedPhone: d.listedPhone ?? canonicalNap.phone,
      listedAddress: d.listedAddress ?? canonicalNap.fullAddress,
      notes: d.notes ?? "",
    });
  };

  const downloadCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/ai/citations/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not export citations CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-local-citations.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <BookMarked className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{tr("Local Citations & NAP Consistency Audit")}</h3>
              <Badge color={scoreColor}>{summary.healthScore}/100</Badge>
            </div>
            <p className="text-xs text-slate-500">
              {tr("Keep your Name, Address & Phone identical across Indian & global directories to boost Google Maps trust.")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => reaudit.mutate()} loading={reaudit.isPending}>
            <RefreshCw className="size-3.5" /> {tr("Re-audit NAP")}
          </Button>
          <Button size="sm" variant="secondary" onClick={downloadCsv}>
            <Download className="size-3.5" /> {tr("Export CSV")}
          </Button>
        </div>
      </div>

      {/* Canonical NAP Anchor */}
      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-xs">
          <p className="font-semibold uppercase tracking-wide text-slate-500">{tr("Canonical NAP (Single Source of Truth)")}</p>
          <p className="mt-1 font-bold text-slate-900">{canonicalNap.name}</p>
          <p className="text-slate-600">
            {canonicalNap.fullAddress || tr("Address missing")} · {canonicalNap.phone || tr("Phone missing")}
          </p>
          {canonicalNap.missingFields.length > 0 && (
            <p className="mt-1 text-[11px] font-medium text-amber-700">
              {tr("Missing in Business Profile:")} {canonicalNap.missingFields.join(", ")}
            </p>
          )}
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            navigator.clipboard.writeText(canonicalNap.copyText);
            toast(tr("Canonical NAP copied"), "success");
          }}
        >
          <Copy className="size-3.5" /> {tr("Copy NAP")}
        </Button>
      </div>

      {/* Summary KPI Strip */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
          <p className="text-[11px] text-slate-500">{tr("Directory Coverage")}</p>
          <p className="text-base font-extrabold text-slate-900">
            {summary.listedCount}/{summary.totalDirectories} <span className="text-xs font-semibold text-slate-400">({summary.coveragePct}%)</span>
          </p>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2">
          <p className="text-[11px] text-emerald-700">{tr("Avg NAP Match")}</p>
          <p className="text-base font-extrabold text-emerald-800">{summary.avgNapScore != null ? `${summary.avgNapScore}%` : "—"}</p>
        </div>
        <div className="rounded-xl border border-rose-100 bg-rose-50/40 px-3 py-2">
          <p className="text-[11px] text-rose-700">{tr("NAP Drift / Fix")}</p>
          <p className="text-base font-extrabold text-rose-800">{summary.needsFixCount}</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
          <p className="text-[11px] text-slate-500">{tr("Unclaimed")}</p>
          <p className="text-base font-extrabold text-slate-900">{summary.missingCount}</p>
        </div>
      </div>

      {/* Directory List */}
      <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100">
        {directories.map((d) => {
          const isEditing = editingKey === d.directoryKey;
          const meta = STATUS_META[d.status];
          return (
            <div key={d.directoryKey} className="p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{d.directoryName}</span>
                    <Badge color={d.authority === "HIGH" ? "brand" : "gray"}>{d.authority}</Badge>
                    <Badge color={meta.color}>{tr(meta.label)}</Badge>
                    {d.napScore != null && (
                      <span
                        className={cx(
                          "inline-flex items-center gap-1 text-[11px] font-semibold",
                          d.napScore === 100 ? "text-emerald-700" : "text-rose-700",
                        )}
                      >
                        {d.napScore === 100 ? <ShieldCheck className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                        NAP {d.napScore}%
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{d.hint}</p>
                  {d.mismatches.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {d.mismatches.map((m) => (
                        <span key={m} className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          {m} mismatch
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {d.listingUrl && (
                    <a
                      href={d.listingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <ExternalLink className="size-3" /> {tr("Open")}
                    </a>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => (isEditing ? setEditingKey(null) : startEdit(d))}
                  >
                    <Pencil className="size-3" /> {isEditing ? tr("Cancel") : d.status === "NOT_LISTED" ? tr("Track") : tr("Edit")}
                  </Button>
                </div>
              </div>

              {isEditing && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save.mutate(d.directoryKey);
                  }}
                  className="mt-3 grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2"
                >
                  <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                    {tr("Listing Status")}
                    <select
                      value={draft.status}
                      onChange={(e) => setDraft({ ...draft, status: e.target.value as CitationStatus })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                    >
                      <option value="LISTED">{tr("Listed")}</option>
                      <option value="VERIFIED">{tr("Verified")}</option>
                      <option value="NEEDS_FIX">{tr("Needs NAP Fix")}</option>
                      <option value="NOT_LISTED">{tr("Not Listed")}</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                    {tr("Listing URL (optional)")}
                    <Input
                      value={draft.listingUrl}
                      onChange={(e) => setDraft({ ...draft, listingUrl: e.target.value })}
                      placeholder="https://..."
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                    {tr("Business Name on Directory")}
                    <Input
                      value={draft.listedName}
                      onChange={(e) => setDraft({ ...draft, listedName: e.target.value })}
                      placeholder={canonicalNap.name}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600">
                    {tr("Phone on Directory")}
                    <Input
                      value={draft.listedPhone}
                      onChange={(e) => setDraft({ ...draft, listedPhone: e.target.value })}
                      placeholder={canonicalNap.phone}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 sm:col-span-2">
                    {tr("Address on Directory")}
                    <Input
                      value={draft.listedAddress}
                      onChange={(e) => setDraft({ ...draft, listedAddress: e.target.value })}
                      placeholder={canonicalNap.fullAddress}
                    />
                  </label>
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditingKey(null)}>
                      {tr("Cancel")}
                    </Button>
                    <Button type="submit" size="sm" loading={save.isPending}>
                      <CheckCircle2 className="size-3.5" /> {tr("Save & Check NAP")}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
