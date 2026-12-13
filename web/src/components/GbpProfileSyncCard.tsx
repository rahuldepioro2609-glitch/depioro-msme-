import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, DownloadCloud, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, cx, errorText, useToast } from "./ui";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import type { Business } from "../lib/types";

interface CompletenessCheck {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  ok: boolean;
  tip: string;
}

interface DriftField {
  field: "name" | "category" | "phone" | "websiteUrl" | "address" | "description";
  label: string;
  localValue: string | null;
  googleValue: string | null;
  status: "MATCH" | "DRIFT" | "MISSING_LOCAL" | "MISSING_GOOGLE";
  importable: boolean;
}

interface ProfileSyncResponse {
  connected: boolean;
  source: "GOOGLE_LIVE" | "LOCAL_PREVIEW";
  checkedAt: string;
  completeness: {
    score: number;
    maxScore: number;
    grade: "EXCELLENT" | "GOOD" | "NEEDS_WORK";
    checks: CompletenessCheck[];
  };
  drift: {
    driftCount: number;
    missingLocalCount: number;
    missingGoogleCount: number;
    fields: DriftField[];
  } | null;
}

const DRIFT_BADGE: Record<DriftField["status"], { label: string; color: "green" | "amber" | "red" | "blue" }> = {
  MATCH: { label: "In Sync", color: "green" },
  DRIFT: { label: "Drift", color: "red" },
  MISSING_LOCAL: { label: "Missing in Depioro", color: "blue" },
  MISSING_GOOGLE: { label: "Missing on Google", color: "amber" },
};

export function GbpProfileSyncCard() {
  const business = useBusiness();
  const { setBusiness, can } = useAuth();
  const canEdit = can("workspace.edit");
  const qc = useQueryClient();
  const toast = useToast();

  const query = useQuery({
    queryKey: ["google-profile-sync", business.id],
    queryFn: () => api<ProfileSyncResponse>("/google/profile-sync"),
  });

  const importFromGoogle = useMutation({
    mutationFn: (fields: string[]) =>
      post<{ ok: boolean; importedFields: string[]; business: Business }>("/google/profile-sync/import", { fields }),
    onSuccess: (res) => {
      setBusiness(res.business);
      qc.invalidateQueries({ queryKey: ["google-profile-sync", business.id] });
      toast(`Synced ${res.importedFields.length} field(s) from Google Business Profile`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (query.isLoading || !query.data) return null;

  const data = query.data;
  const { completeness, drift } = data;
  const importableDiffs = (drift?.fields ?? [])
    .filter((f) => f.importable && (f.status === "DRIFT" || f.status === "MISSING_LOCAL"))
    .map((f) => f.field);

  const barTone =
    completeness.score >= 85 ? "bg-emerald-500" : completeness.score >= 60 ? "bg-amber-500" : "bg-red-500";

  return (
    <Card className="space-y-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-slate-900">GBP Profile Completeness & NAP Drift</h2>
            <Badge color={data.connected ? "green" : "amber"}>
              {data.connected ? "Live Google Sync" : "Local Preview"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.connected
              ? "Compares your live Google Maps listing with your Depioro business profile to catch Name, Address & Phone (NAP) mismatches."
              : "Connect Google Business Profile above to compare live Google Maps fields. Showing your Depioro readiness score below."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void query.refetch()} loading={query.isFetching}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          {data.connected && canEdit && importableDiffs.length > 0 && (
            <Button
              size="sm"
              onClick={() => importFromGoogle.mutate(importableDiffs)}
              loading={importFromGoogle.isPending}
            >
              <DownloadCloud className="size-3.5" /> Sync {importableDiffs.length} from Google
            </Button>
          )}
        </div>
      </div>

      {/* Completeness Score Bar */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-slate-800">Listing Completeness Score</span>
          <span className="font-extrabold text-slate-900">
            {completeness.score} / {completeness.maxScore}
          </span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div className={cx("h-full rounded-full transition-all", barTone)} style={{ width: `${completeness.score}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {completeness.checks.map((c) => (
            <div key={c.key} className="flex items-start gap-2 rounded-lg bg-white px-2.5 py-2 text-xs ring-1 ring-slate-200/70">
              {c.ok ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
              )}
              <div className="min-w-0">
                <p className="font-medium text-slate-800">
                  {c.label} <span className="text-slate-400">({c.points}/{c.maxPoints})</span>
                </p>
                {!c.ok && <p className="mt-0.5 text-[11px] text-slate-500">{c.tip}</p>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* NAP Drift Matrix when live Google connected */}
      {drift && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">NAP & SEO Consistency Check</h3>
            {drift.driftCount === 0 && drift.missingLocalCount === 0 && drift.missingGoogleCount === 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <ShieldCheck className="size-3.5" /> 100% aligned with Google Maps
              </span>
            ) : (
              <span className="text-xs text-slate-500">
                {drift.driftCount} drift · {drift.missingLocalCount} missing in Depioro · {drift.missingGoogleCount} missing on Google
              </span>
            )}
          </div>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {drift.fields.map((f) => {
              const meta = DRIFT_BADGE[f.status];
              return (
                <div key={f.field} className="grid grid-cols-1 gap-2 px-3.5 py-2.5 text-xs sm:grid-cols-12 sm:items-center">
                  <div className="font-semibold text-slate-800 sm:col-span-3">{f.label}</div>
                  <div className="truncate text-slate-600 sm:col-span-3" title={f.localValue ?? ""}>
                    <span className="text-[10px] uppercase text-slate-400 sm:hidden">Depioro: </span>
                    {f.localValue || <span className="italic text-slate-400">Not set</span>}
                  </div>
                  <div className="truncate text-slate-600 sm:col-span-4" title={f.googleValue ?? ""}>
                    <span className="text-[10px] uppercase text-slate-400 sm:hidden">Google: </span>
                    {f.googleValue || <span className="italic text-slate-400">Not set</span>}
                  </div>
                  <div className="sm:col-span-2 sm:text-right">
                    <Badge color={meta.color}>{meta.label}</Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
