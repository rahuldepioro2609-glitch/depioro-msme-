import { CheckCircle2, Download, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { Alert, Badge, Button, Card } from "./ui";

interface AgencyControlCheck {
  phase: string;
  key: string;
  title: string;
  status: "ACTIVE" | "DEGRADED";
  summary: string;
}

interface AgencyQaCheckResult {
  id: string;
  category: "TENANT_ISOLATION" | "BULK_SAFETY" | "TOKEN_CRYPTO" | "XSS_AND_CSV";
  title: string;
  passed: boolean;
  detail: string;
}

interface AgencyPostureResponse {
  ok: boolean;
  posture: {
    stage: string;
    score: number;
    maxScore: number;
    status: "HEALTHY" | "ATTENTION";
    controlsPassed: number;
    controlsTotal: number;
    capabilities: {
      bulkBatchMaxLocations: number;
      bulkOperationTypes: number;
      seatTiers: number;
      teamSpecialties: number;
      clientPriorities: number;
      hashedTokenFlows: number;
    };
    controls: AgencyControlCheck[];
    evaluatedAt: string;
  };
  qa: {
    passed: number;
    total: number;
    allPassed: boolean;
    checks: AgencyQaCheckResult[];
  };
}

export function AgencyPostureQaCard() {
  const [data, setData] = useState<AgencyPostureResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<AgencyPostureResponse>("/agency/posture");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Stage 15 posture report.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleExport() {
    try {
      const token = tokenStore.get();
      const resp = await apiFetch("/api/agency/posture/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!resp.ok) throw new Error("Export failed");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-stage15-agency-posture-qa.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export QA CSV.");
    }
  }

  if (loading && !data) {
    return <Card className="p-6 text-sm text-slate-500">Running Stage 15 agency isolation and bulk QA checks...</Card>;
  }

  const posture = data?.posture;
  const qa = data?.qa;

  return (
    <div className="space-y-6">
      {error && <Alert tone="danger">{error}</Alert>}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <ShieldCheck className="size-4 text-emerald-600" /> Agency Isolation &amp; Bulk Operations QA
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Live Stage 15 posture scorecard and automated runtime checks verifying tenant isolation, bulk batch safety, token hashing, and XSS/CSV hygiene.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className="size-3.5" /> Re-Run QA
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleExport()}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        {posture && qa && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Stage 15 Posture</div>
              <div className="mt-1 text-xl font-bold text-emerald-700">
                {posture.score}/{posture.maxScore}
              </div>
              <div className="text-[11px] text-slate-500">{posture.status}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Controls Active</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {posture.controlsPassed}/{posture.controlsTotal}
              </div>
              <div className="text-[11px] text-slate-500">P141–P150 complete</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Runtime QA Suite</div>
              <div className={`mt-1 text-xl font-bold ${qa.allPassed ? "text-emerald-700" : "text-red-600"}`}>
                {qa.passed}/{qa.total}
              </div>
              <div className="text-[11px] text-slate-500">{qa.allPassed ? "All checks passed" : "Attention needed"}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] font-medium text-slate-500">Bulk Batch Cap</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {posture.capabilities.bulkBatchMaxLocations} locs
              </div>
              <div className="text-[11px] text-slate-500">{posture.capabilities.bulkOperationTypes} operations</div>
            </div>
          </div>
        )}
      </Card>

      {qa && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900">Automated Isolation &amp; Safety Checks</h3>
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            {qa.checks.map((check) => (
              <div
                key={check.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs"
              >
                <div className="flex items-start gap-2">
                  {check.passed ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
                  )}
                  <div>
                    <div className="font-semibold text-slate-900">{check.title}</div>
                    <div className="text-[11px] text-slate-500">{check.detail}</div>
                  </div>
                </div>
                <Badge color={check.passed ? "green" : "red"}>{check.category.replace(/_/g, " ")}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {posture && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900">Stage 15 Control Matrix (P141–P150)</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Phase</th>
                  <th className="py-2 pr-3 font-medium">Control</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {posture.controls.map((c) => (
                  <tr key={c.key} className="hover:bg-slate-50">
                    <td className="py-2 pr-3 font-semibold text-slate-900">{c.phase}</td>
                    <td className="py-2 pr-3 font-medium text-slate-800">{c.title}</td>
                    <td className="py-2 pr-3">
                      <Badge color={c.status === "ACTIVE" ? "green" : "amber"}>{c.status}</Badge>
                    </td>
                    <td className="py-2 text-slate-600">{c.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
