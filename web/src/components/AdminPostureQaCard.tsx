import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Download, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Spinner, StatCard, errorText, useToast } from "./ui";
import { api, apiFetch } from "../lib/api";

interface PostureControl {
  id: string;
  phase: string;
  title: string;
  category: string;
  status: "PASS" | "FAIL";
  detail: string;
}

interface QaCheck {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  detail: string;
}

interface PostureResponse {
  posture: {
    score: number;
    grade: string;
    totalControls: number;
    passingControls: number;
    controls: PostureControl[];
  };
  qa: {
    passed: number;
    failed: number;
    total: number;
    checks: QaCheck[];
  };
}

export function AdminPostureQaCard() {
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  const postureQ = useQuery({
    queryKey: ["admin-posture"],
    queryFn: () => api<PostureResponse>("/admin/posture"),
  });

  async function handleExportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch("/api/admin/posture/export", { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-stage16-posture-qa.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Posture & SLA QA CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (postureQ.isLoading) return <Spinner />;
  if (postureQ.error || !postureQ.data) {
    return <p className="text-sm text-red-600">{errorText(postureQ.error)}</p>;
  }

  const { posture, qa } = postureQ.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            Super Admin RBAC, Audit & Support SLA QA
          </h1>
          <p className="text-sm text-slate-500">
            Live Stage 16 verification matrix covering RBAC guards, HMAC impersonation, feature flags, SLA routing, and OWASP CSV safety.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => postureQ.refetch()}>
            <RefreshCw className="size-4" /> Re-run Checks
          </Button>
          <Button size="sm" variant="secondary" loading={exporting} onClick={handleExportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Stage 16 Posture Score"
          value={`${posture.score}/100`}
          hint={`Grade ${posture.grade}`}
          tone="got"
        />
        <StatCard
          label="Active Controls"
          value={`${posture.passingControls}/${posture.totalControls}`}
          hint="P151–P160 verified"
          tone="brand"
        />
        <StatCard
          label="Live QA Checks Passed"
          value={`${qa.passed}/${qa.total}`}
          hint={qa.failed === 0 ? "Zero failures" : `${qa.failed} failed`}
          tone={qa.failed === 0 ? "got" : undefined}
        />
        <StatCard label="CSV Safety" value="OWASP" hint="Formula-injection neutralized" />
      </div>

      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <ShieldCheck className="size-4 text-emerald-600" />
          <h2 className="font-bold text-slate-900">Stage 16 Control Matrix (P151–P160)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                <th className="py-2 pr-3">Phase</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Control</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {posture.controls.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 pr-3 font-mono text-xs font-bold text-brand-700">{c.phase}</td>
                  <td className="py-2.5 pr-3">
                    <Badge color="gray">{c.category}</Badge>
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{c.title}</td>
                  <td className="py-2.5 pr-3">
                    <Badge color={c.status === "PASS" ? "green" : "red"}>{c.status}</Badge>
                  </td>
                  <td className="py-2.5 text-xs text-slate-600">{c.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center gap-2">
          <CheckCircle2 className="size-4 text-brand-600" />
          <h2 className="font-bold text-slate-900">Live Cross-Engine Verification Suite</h2>
        </div>
        <div className="space-y-2">
          {qa.checks.map((q) => (
            <div
              key={q.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
            >
              <div className="flex items-center gap-2.5">
                {q.passed ? (
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="size-4 shrink-0 text-red-500" />
                )}
                <span className="font-semibold text-slate-900">{q.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge color="blue">{q.category}</Badge>
                <span className="font-mono text-[11px] text-slate-500">{q.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
