import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitMerge,
  RefreshCw,
  Upload,
} from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { api, post, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, EmptyState, Field, Input, Select, Textarea, errorText, useToast } from "./ui";

interface ColumnMapping {
  name: string | null;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string | null;
  estimatedValueInr: string | null;
  tags: string | null;
  notes: string | null;
}

interface PreviewRow {
  rowNumber: number;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string;
  estimatedValuePaise: number;
  tags: string[];
  status: "READY_NEW" | "DUPLICATE_EXISTING" | "DUPLICATE_IN_FILE" | "INVALID";
  error: string | null;
  matchedLeadName: string | null;
  matchReason: "PHONE" | "EMAIL" | null;
}

interface PreviewResponse {
  delimiter: string;
  headers: string[];
  mapping: ColumnMapping;
  totalRows: number;
  truncated: boolean;
  readyNewCount: number;
  duplicateExistingCount: number;
  duplicateInFileCount: number;
  invalidCount: number;
  rows: PreviewRow[];
  stages: Array<{ id: string; name: string }>;
}

interface DuplicateCluster {
  clusterKey: string;
  matchType: "PHONE" | "EMAIL";
  matchValue: string;
  primaryLead: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    status: string;
    score: number;
    estimatedValuePaise: number;
  };
  duplicateLeads: Array<{
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    status: string;
    score: number;
    estimatedValuePaise: number;
  }>;
  mergedTags: string[];
  combinedValuePaise: number;
}

interface DuplicatesResponse {
  totalLeadsScanned: number;
  clusterCount: number;
  totalDuplicateRecords: number;
  clusters: DuplicateCluster[];
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function CrmImportDedupeCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const [subTab, setSubTab] = useState<"import" | "duplicates">("import");
  const [rawText, setRawText] = useState("");
  const [defaultSource, setDefaultSource] = useState("IMPORT");
  const [defaultTags, setDefaultTags] = useState("imported");
  const [dedupePolicy, setDedupePolicy] = useState<"SKIP" | "MERGE" | "CREATE_ANYWAY">("SKIP");
  const [targetStageId, setTargetStageId] = useState("");
  const [mappingOverrides, setMappingOverrides] = useState<Partial<ColumnMapping>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);

  const { data: dupData, isLoading: loadingDups, refetch: refetchDups } = useQuery({
    queryKey: ["crm-duplicates"],
    queryFn: () => api<DuplicatesResponse>("/crm/duplicates"),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["crm-duplicates"] });
    qc.invalidateQueries({ queryKey: ["crm-board"] });
    qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
    qc.invalidateQueries({ queryKey: ["crm-segments"] });
  };

  const runPreview = useMutation({
    mutationFn: (overrides?: Partial<ColumnMapping>) =>
      post<PreviewResponse>("/crm/import/preview", {
        rawText,
        defaultSource,
        defaultTags: defaultTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        mappingOverrides: overrides ?? mappingOverrides,
      }),
    onSuccess: (res) => {
      setPreview(res);
      if (!targetStageId && res.stages[0]) setTargetStageId(res.stages[0].id);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const commitImport = useMutation({
    mutationFn: () =>
      post<{ createdCount: number; mergedCount: number; skippedCount: number; invalidCount: number }>(
        "/crm/import/commit",
        {
          rawText,
          defaultSource,
          defaultTags: defaultTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          dedupePolicy,
          stageId: targetStageId || undefined,
          mappingOverrides,
        },
      ),
    onSuccess: (res) => {
      toast(
        tr("Import complete: {c} created, {m} merged, {s} skipped", {
          c: res.createdCount,
          m: res.mergedCount,
          s: res.skippedCount,
        }),
      );
      setPreview(null);
      setRawText("");
      setMappingOverrides({});
      invalidateAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const mergeCluster = useMutation({
    mutationFn: ({
      primaryLeadId,
      duplicateLeadIds,
      sumEstimatedValue,
    }: {
      primaryLeadId: string;
      duplicateLeadIds: string[];
      sumEstimatedValue: boolean;
    }) =>
      post<{ mergedCount: number }>("/crm/duplicates/merge", {
        primaryLeadId,
        duplicateLeadIds,
        sumEstimatedValue,
      }),
    onSuccess: (res) => {
      toast(tr("Merged {n} duplicate lead(s) cleanly", { n: res.mergedCount }));
      invalidateAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      toast(tr("File too large (max 2 MB CSV/TSV)"), "error");
      return;
    }
    const text = await file.text();
    setRawText(text);
    setMappingOverrides({});
    setPreview(null);
    toast(tr("Loaded {f} — click Preview & Dedupe", { f: file.name }));
  };

  const downloadTemplate = async () => {
    try {
      const res = await apiFetch("/api/crm/import/template", { credentials: "include" });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-crm-import-template.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const updateMapping = (field: keyof ColumnMapping, value: string) => {
    const next = { ...mappingOverrides, [field]: value || null };
    setMappingOverrides(next);
    if (rawText.trim()) runPreview.mutate(next);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setSubTab("import")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subTab === "import" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileSpreadsheet className="size-3.5" /> {tr("CSV / Excel Bulk Import")}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("duplicates")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subTab === "duplicates" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <GitMerge className="size-3.5" /> {tr("Duplicate Scanner")} ({dupData?.clusterCount ?? 0})
          </button>
        </div>

        <Button variant="secondary" size="sm" onClick={downloadTemplate}>
          <Download className="size-3.5" /> {tr("Sample CSV Template")}
        </Button>
      </div>

      {subTab === "import" ? (
        <>
          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{tr("Upload CSV or Paste from Excel / Google Sheets")}</h3>
                <p className="text-xs text-slate-500">
                  {tr("Supports comma, tab (Excel copy-paste), and semicolon sheets up to 500 rows with automatic Indian phone normalization & 3-way deduplication.")}
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="size-3.5" />
                {tr("Choose .CSV / .TSV File")}
                <input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            <Textarea
              rows={6}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setPreview(null);
              }}
              placeholder={tr(
                "Paste rows directly from Excel / Google Sheets or upload a .csv file...\nName,Phone,Email,Company,Value (INR),Source,Tags\nRamesh Gupta,9876543210,ramesh@shop.in,Gupta Traders,45000,WHATSAPP,wholesale",
              )}
              className="font-mono text-xs"
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tr("Default Source")}>
                <Select value={defaultSource} onChange={(e) => setDefaultSource(e.target.value)}>
                  <option value="IMPORT">IMPORT</option>
                  <option value="WHATSAPP">WHATSAPP</option>
                  <option value="GBP">GBP</option>
                  <option value="WEB_STORE">WEB_STORE</option>
                  <option value="SOCIAL">SOCIAL</option>
                  <option value="REFERRAL">REFERRAL</option>
                  <option value="WALK_IN">WALK_IN</option>
                  <option value="MANUAL">MANUAL</option>
                </Select>
              </Field>
              <Field label={tr("Default Tags (comma separated)")}>
                <Input value={defaultTags} onChange={(e) => setDefaultTags(e.target.value)} placeholder="imported, diwali-list" />
              </Field>
              <Field label={tr("Duplicate Conflict Policy")}>
                <Select value={dedupePolicy} onChange={(e) => setDedupePolicy(e.target.value as "SKIP" | "MERGE" | "CREATE_ANYWAY")}>
                  <option value="SKIP">{tr("Skip Existing Duplicates (Safe)")}</option>
                  <option value="MERGE">{tr("Merge & Enrich Existing Leads")}</option>
                  <option value="CREATE_ANYWAY">{tr("Create Duplicate Deals Anyway")}</option>
                </Select>
              </Field>
            </div>

            <div className="flex justify-end">
              <Button
                disabled={!rawText.trim() || runPreview.isPending}
                loading={runPreview.isPending}
                onClick={() => runPreview.mutate(mappingOverrides)}
              >
                <FileSpreadsheet className="size-4" /> {tr("Preview & Detect Duplicates")}
              </Button>
            </div>
          </Card>

          {preview && (
            <Card className="p-4 space-y-4">
              {/* Preview KPI strip */}
              <div className="grid gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl bg-emerald-50 p-3">
                  <p className="text-[11px] font-semibold text-emerald-700">{tr("Ready New Leads")}</p>
                  <p className="text-xl font-bold text-emerald-900">{preview.readyNewCount}</p>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <p className="text-[11px] font-semibold text-amber-700">{tr("Existing CRM Matches")}</p>
                  <p className="text-xl font-bold text-amber-900">{preview.duplicateExistingCount}</p>
                </div>
                <div className="rounded-xl bg-slate-100 p-3">
                  <p className="text-[11px] font-semibold text-slate-600">{tr("In-File Duplicates")}</p>
                  <p className="text-xl font-bold text-slate-900">{preview.duplicateInFileCount}</p>
                </div>
                <div className="rounded-xl bg-rose-50 p-3">
                  <p className="text-[11px] font-semibold text-rose-700">{tr("Invalid Rows")}</p>
                  <p className="text-xl font-bold text-rose-900">{preview.invalidCount}</p>
                </div>
              </div>

              {/* Interactive Column Mapping */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="mb-2 text-xs font-bold text-slate-800">{tr("Column Mapping (Auto-Detected)")}</p>
                <div className="grid gap-2 sm:grid-cols-4">
                  {(
                    [
                      ["name", tr("Name *")],
                      ["phone", tr("Phone")],
                      ["email", tr("Email")],
                      ["company", tr("Company")],
                      ["estimatedValueInr", tr("Value (INR)")],
                      ["source", tr("Source")],
                      ["tags", tr("Tags")],
                      ["notes", tr("Notes")],
                    ] as Array<[keyof ColumnMapping, string]>
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">{label}</label>
                      <Select
                        value={preview.mapping[field] ?? ""}
                        onChange={(e) => updateMapping(field, e.target.value)}
                        className="h-8 text-xs"
                      >
                        <option value="">{tr("— Ignore —")}</option>
                        {preview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Commit bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-brand-900">{tr("Target Stage:")}</span>
                  <Select
                    value={targetStageId}
                    onChange={(e) => setTargetStageId(e.target.value)}
                    className="h-8 w-44 text-xs"
                  >
                    {preview.stages.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </Select>
                </div>
                {canWrite && (
                  <Button
                    disabled={
                      commitImport.isPending ||
                      (preview.readyNewCount === 0 && (dedupePolicy === "SKIP" || preview.duplicateExistingCount === 0))
                    }
                    loading={commitImport.isPending}
                    onClick={() => commitImport.mutate()}
                  >
                    <CheckCircle2 className="size-4" /> {tr("Commit Import")}
                  </Button>
                )}
              </div>

              {/* Preview Table (first 25 rows) */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">{tr("Status")}</th>
                      <th className="px-3 py-2">{tr("Name & Company")}</th>
                      <th className="px-3 py-2">{tr("Phone / Email")}</th>
                      <th className="px-3 py-2">{tr("Value")}</th>
                      <th className="px-3 py-2">{tr("Notes / Match")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.slice(0, 25).map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-3 py-2 text-slate-400">{r.rowNumber}</td>
                        <td className="px-3 py-2">
                          <Badge
                            color={
                              r.status === "READY_NEW"
                                ? "green"
                                : r.status === "DUPLICATE_EXISTING"
                                ? "amber"
                                : r.status === "INVALID"
                                ? "red"
                                : "slate"
                            }
                          >
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-900">{r.name}</p>
                          {r.company && <p className="text-[11px] text-slate-500">{r.company}</p>}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <p>{r.phone ?? "—"}</p>
                          {r.email && <p className="text-[11px] text-slate-500">{r.email}</p>}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {formatInr(r.estimatedValuePaise)}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {r.error ? (
                            <span className="text-rose-600">{r.error}</span>
                          ) : r.matchedLeadName ? (
                            <span>
                              {tr("Matches")} <strong>{r.matchedLeadName}</strong> ({r.matchReason})
                            </span>
                          ) : r.status === "DUPLICATE_IN_FILE" ? (
                            <span>{tr("Duplicate {r} in file", { r: r.matchReason ?? "" })}</span>
                          ) : (
                            <span>{r.tags.map((t) => `#${t}`).join(" ")}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      ) : (
        /* Duplicate Scanner Tab */
        <Card className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{tr("Workspace CRM Duplicate Scanner")}</h3>
              <p className="text-xs text-slate-500">
                {tr("Scanned {n} leads · {c} duplicate clusters found", {
                  n: dupData?.totalLeadsScanned ?? 0,
                  c: dupData?.clusterCount ?? 0,
                })}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => refetchDups()}>
              <RefreshCw className="size-3.5" /> {tr("Rescan")}
            </Button>
          </div>

          {loadingDups ? (
            <p className="py-6 text-center text-sm text-slate-500">{tr("Scanning leads for duplicates...")}</p>
          ) : !dupData || dupData.clusters.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="size-6 text-emerald-600" />}
              title={tr("Zero duplicate leads found")}
              text={tr("Your CRM pipeline has clean, unique phone numbers and email addresses.")}
            />
          ) : (
            <div className="space-y-3">
              {dupData.clusters.map((cluster) => (
                <div key={cluster.clusterKey} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-amber-600" />
                      <span className="text-xs font-bold text-slate-900">
                        {cluster.matchType}: {cluster.matchValue}
                      </span>
                      <Badge color="amber">
                        {cluster.duplicateLeads.length + 1} {tr("records")}
                      </Badge>
                    </div>
                    {canWrite && (
                      <Button
                        size="sm"
                        loading={mergeCluster.isPending}
                        onClick={() =>
                          mergeCluster.mutate({
                            primaryLeadId: cluster.primaryLead.id,
                            duplicateLeadIds: cluster.duplicateLeads.map((d) => d.id),
                            sumEstimatedValue: false,
                          })
                        }
                      >
                        <GitMerge className="size-3.5" /> {tr("Merge into Primary")}
                      </Button>
                    )}
                  </div>

                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-emerald-200 bg-white p-2.5 text-xs">
                      <Badge color="green">{tr("PRIMARY (KEEP)")}</Badge>
                      <p className="mt-1 font-semibold text-slate-900">{cluster.primaryLead.name}</p>
                      <p className="text-slate-500">
                        {cluster.primaryLead.status} · Score {cluster.primaryLead.score} ·{" "}
                        {formatInr(cluster.primaryLead.estimatedValuePaise)}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      {cluster.duplicateLeads.map((dup) => (
                        <div key={dup.id} className="rounded-lg border border-slate-200 bg-white p-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-slate-800">{dup.name}</span>
                            <Badge color="slate">{tr("MERGE & REMOVE")}</Badge>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {dup.status} · Score {dup.score} · {formatInr(dup.estimatedValuePaise)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
