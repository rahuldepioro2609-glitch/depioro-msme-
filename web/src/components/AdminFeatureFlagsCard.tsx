import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Flag, FlaskConical, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, del, patch, post, apiFetch } from "../lib/api";
import { dateIN } from "../lib/format";
import {
  Alert,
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
  Toggle,
  cx,
  errorText,
  useToast,
} from "./ui";

const PLAN_OPTIONS = ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"] as const;

interface FeatureFlagRecord {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  rolloutPercentage: number;
  targetPlans: string[];
  allowBusinessIds: string[];
  denyBusinessIds: string[];
  updatedAt: string;
  updatedById: string | null;
}

interface FlagsResponse {
  summary: {
    total: number;
    enabled: number;
    disabled: number;
    staged: number;
    fullRollout: number;
  };
  flags: FeatureFlagRecord[];
}

interface EvalResult {
  key: string;
  businessId: string;
  planCode: string;
  enabled: boolean;
  bucket: number;
  reason: string;
}

export function AdminFeatureFlagsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<FeatureFlagRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [evalTarget, setEvalTarget] = useState<FeatureFlagRecord | null>(null);
  const [exporting, setExporting] = useState(false);

  const flagsQ = useQuery({
    queryKey: ["admin-feature-flags"],
    queryFn: () => api<FlagsResponse>("/admin/feature-flags"),
  });

  async function toggleEnabled(flag: FeatureFlagRecord, next: boolean) {
    try {
      await patch(`/admin/feature-flags/${encodeURIComponent(flag.key)}`, { enabled: next });
      toast(`${flag.name} ${next ? "enabled" : "killed (OFF)"}`);
      await qc.invalidateQueries({ queryKey: ["admin-feature-flags"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function removeFlag(flag: FeatureFlagRecord) {
    try {
      await del(`/admin/feature-flags/${encodeURIComponent(flag.key)}`);
      toast(`Deleted flag ${flag.key}`);
      await qc.invalidateQueries({ queryKey: ["admin-feature-flags"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch("/api/admin/feature-flags/export", { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-feature-flags.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("Feature flags CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  const s = flagsQ.data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Feature Flags & Staged Rollouts</h1>
          <p className="text-xs text-slate-500">
            Instant kill switches, deterministic percentage rollouts, plan targeting, and tenant allow/deny overrides.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={exportCsv} loading={exporting}>
            <Download className="size-3.5" /> Export CSV
          </Button>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" /> New Flag
          </Button>
        </div>
      </div>

      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total Flags" value={String(s.total)} />
          <StatCard label="Full Rollout (100%)" value={String(s.fullRollout)} tone="got" />
          <StatCard label="Staged Rollout" value={String(s.staged)} tone="brand" hint="1%–99% sticky bucket" />
          <StatCard label="Kill-Switched Off" value={String(s.disabled)} tone={s.disabled > 0 ? "gave" : "got"} />
        </div>
      )}

      <Card className="p-5">
        {flagsQ.isLoading ? (
          <Spinner />
        ) : flagsQ.error ? (
          <p className="text-sm text-red-600">{errorText(flagsQ.error)}</p>
        ) : !flagsQ.data?.flags.length ? (
          <EmptyState icon={<Flag className="size-6" />} title="No feature flags configured" />
        ) : (
          <div className="divide-y divide-slate-100">
            {flagsQ.data.flags.map((f) => (
              <div key={f.key} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{f.name}</span>
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">{f.key}</code>
                    <Badge color={!f.enabled ? "red" : f.rolloutPercentage >= 100 ? "green" : "brand"}>
                      {!f.enabled ? "KILLED" : `${f.rolloutPercentage}% rollout`}
                    </Badge>
                    {f.targetPlans.length > 0 ? (
                      f.targetPlans.map((p) => (
                        <Badge key={p} color="gray">
                          {p}
                        </Badge>
                      ))
                    ) : (
                      <Badge color="gray">ALL PLANS</Badge>
                    )}
                  </div>
                  {f.description && <p className="text-xs text-slate-600">{f.description}</p>}
                  <p className="text-[11px] text-slate-400">
                    Allow IDs: {f.allowBusinessIds.length} · Deny IDs: {f.denyBusinessIds.length} · Updated {dateIN(f.updatedAt, true)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Toggle checked={f.enabled} onChange={(v) => toggleEnabled(f, v)} />
                  <Button size="sm" variant="secondary" onClick={() => setEvalTarget(f)}>
                    <FlaskConical className="size-3.5" /> Test
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(f)}>
                    <SlidersHorizontal className="size-3.5" /> Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => removeFlag(f)} aria-label={`Delete ${f.key}`}>
                    <Trash2 className="size-3.5 text-red-500" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {creating && (
        <FlagFormModal
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await qc.invalidateQueries({ queryKey: ["admin-feature-flags"] });
          }}
        />
      )}

      {editing && (
        <FlagFormModal
          existing={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await qc.invalidateQueries({ queryKey: ["admin-feature-flags"] });
          }}
        />
      )}

      {evalTarget && <FlagEvaluateModal flag={evalTarget} onClose={() => setEvalTarget(null)} />}
    </div>
  );
}

function FlagFormModal({
  existing,
  onClose,
  onSaved,
}: {
  existing?: FeatureFlagRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [key, setKey] = useState(existing?.key ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [rolloutPercentage, setRolloutPercentage] = useState(existing?.rolloutPercentage ?? 100);
  const [targetPlans, setTargetPlans] = useState<string[]>(existing?.targetPlans ?? []);
  const [allowRaw, setAllowRaw] = useState((existing?.allowBusinessIds ?? []).join(", "));
  const [denyRaw, setDenyRaw] = useState((existing?.denyBusinessIds ?? []).join(", "));
  const [saving, setSaving] = useState(false);

  function togglePlan(plan: string) {
    setTargetPlans((prev) => (prev.includes(plan) ? prev.filter((p) => p !== plan) : [...prev, plan]));
  }

  function splitIds(raw: string): string[] {
    return raw
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        description,
        enabled,
        rolloutPercentage: Number(rolloutPercentage),
        targetPlans,
        allowBusinessIds: splitIds(allowRaw),
        denyBusinessIds: splitIds(denyRaw),
      };
      if (existing) {
        await patch(`/admin/feature-flags/${encodeURIComponent(existing.key)}`, payload);
        toast(`Updated flag ${existing.key}`);
      } else {
        await post("/admin/feature-flags", { key, ...payload });
        toast(`Created flag ${key}`);
      }
      onSaved();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={existing ? `Edit Flag: ${existing.key}` : "Create Feature Flag"}>
      <form onSubmit={submit} className="space-y-3">
        {!existing && (
          <Field label="Flag Key (lowercase snake_case)">
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="e.g., voice_ai_reminders" required />
          </Field>
        )}
        <Field label="Display Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this flag gates..." />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Rollout Percentage (${rolloutPercentage}%)`}>
            <input
              type="range"
              min={0}
              max={100}
              value={rolloutPercentage}
              onChange={(e) => setRolloutPercentage(Number(e.target.value))}
              className="mt-2 w-full accent-brand-600"
            />
          </Field>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span className="text-sm font-medium text-slate-700">Master Switch</span>
            <Toggle checked={enabled} onChange={setEnabled} />
          </div>
        </div>
        <Field label="Target Plans (empty = all plans)">
          <div className="flex flex-wrap gap-2">
            {PLAN_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => togglePlan(p)}
                className={cx(
                  "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                  targetPlans.includes(p)
                    ? "border-brand-600 bg-brand-50 text-brand-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Allow Business IDs (comma or newline separated)">
          <Input value={allowRaw} onChange={(e) => setAllowRaw(e.target.value)} placeholder="biz_1, biz_2" />
        </Field>
        <Field label="Deny Business IDs (comma or newline separated)">
          <Input value={denyRaw} onChange={(e) => setDenyRaw(e.target.value)} placeholder="biz_9" />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {existing ? "Save Changes" : "Create Flag"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function FlagEvaluateModal({ flag, onClose }: { flag: FeatureFlagRecord; onClose: () => void }) {
  const toast = useToast();
  const [businessId, setBusinessId] = useState("");
  const [planCode, setPlanCode] = useState("");
  const [result, setResult] = useState<EvalResult | null>(null);
  const [running, setRunning] = useState(false);

  async function runEval(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId.trim()) return;
    setRunning(true);
    try {
      const res = await post<EvalResult>(`/admin/feature-flags/${encodeURIComponent(flag.key)}/evaluate`, {
        businessId: businessId.trim(),
        ...(planCode ? { planCode } : {}),
      });
      setResult(res);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Evaluate Flag: ${flag.key}`}>
      <form onSubmit={runEval} className="space-y-3">
        <Field label="Business ID">
          <Input value={businessId} onChange={(e) => setBusinessId(e.target.value)} placeholder="Enter tenant business ID" required />
        </Field>
        <Field label="Plan Override (optional — auto-detected from DB if blank)">
          <Select value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
            <option value="">Auto-detect from database</option>
            {PLAN_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </Field>
        {result && (
          <Alert tone={result.enabled ? "success" : "warning"} title={result.enabled ? "ENABLED for this tenant" : "DISABLED for this tenant"}>
            <p className="mt-1 text-xs">
              Plan: <strong>{result.planCode}</strong> · Sticky Bucket: <strong>{result.bucket}/99</strong> · Reason:{" "}
              <strong>{result.reason}</strong>
            </p>
          </Alert>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" loading={running}>
            Run Evaluation
          </Button>
        </div>
      </form>
    </Modal>
  );
}
