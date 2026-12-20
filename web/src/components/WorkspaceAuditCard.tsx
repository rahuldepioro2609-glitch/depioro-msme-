import { useQuery } from "@tanstack/react-query";
import { Download, FileJson, History, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { Button, Card, Input, useToast } from "./ui";

type AuditCategory = "ALL" | "TEAM" | "LIFECYCLE" | "BRANDING" | "BILLING" | "SECURITY";

interface AuditEvent {
  id: string;
  action: string;
  category: string;
  severity: "info" | "warning" | "critical";
  label: string;
  summary: string;
  ip: string | null;
  createdAt: string;
  actor: { id: string; name: string | null; email: string | null; avatarUrl?: string | null } | null;
}

interface AuditResponse {
  items: AuditEvent[];
  nextCursor: string | null;
  total: number;
}

const CATEGORY_TABS: { key: AuditCategory; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "TEAM", label: "Team" },
  { key: "LIFECYCLE", label: "Lifecycle" },
  { key: "BRANDING", label: "Branding" },
  { key: "BILLING", label: "Billing" },
  { key: "SECURITY", label: "Security" },
];

const SEVERITY_BADGE: Record<AuditEvent["severity"], string> = {
  info: "bg-slate-100 text-slate-700",
  warning: "bg-amber-100 text-amber-800",
  critical: "bg-red-100 text-red-700",
};

export function WorkspaceAuditCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const toast = useToast();
  const canViewAudit = can("workspace.team.view");
  const canExportAudit = can("workspace.team.manage");

  const [category, setCategory] = useState<AuditCategory>("ALL");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(15);
  const [exporting, setExporting] = useState<"csv" | "json" | null>(null);

  const query = useQuery({
    queryKey: ["workspace-audit-logs", business.id, category, search, limit],
    queryFn: () => {
      const params = new URLSearchParams({ category, limit: String(limit) });
      if (search.trim()) params.set("search", search.trim());
      return api<AuditResponse>(`/business/audit-logs?${params.toString()}`);
    },
    enabled: canViewAudit,
  });

  if (!canViewAudit) return null;

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  async function handleExport(format: "csv" | "json") {
    setExporting(format);
    try {
      const params = new URLSearchParams({ format, category });
      const token = tokenStore.get();
      const res = await apiFetch(`/api/business/audit-logs/export?${params.toString()}`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to export audit logs");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-audit-${business.storeSlug}-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`Audit log exported as ${format.toUpperCase()}`);
      query.refetch();
    } catch {
      toast("Could not export audit log", "error");
    } finally {
      setExporting(null);
    }
  }

  return (
    <Card className="mt-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <History className="size-5" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">Workspace Audit Log</h2>
            <p className="text-xs text-gray-500">
              Immutable governance trail of team changes, settings updates, ownership transfers, and compliance exports ({total} total).
            </p>
          </div>
        </div>
        {canExportAudit && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" loading={exporting === "csv"} onClick={() => handleExport("csv")}>
              <Download className="size-3.5" /> Export CSV
            </Button>
            <Button variant="secondary" loading={exporting === "json"} onClick={() => handleExport("json")}>
              <FileJson className="size-3.5" /> JSON
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setCategory(t.key);
                setLimit(15);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                category === t.key
                  ? "bg-indigo-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-gray-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action or actor..."
            className="pl-8 text-xs"
          />
        </div>
      </div>

      <div className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200">
        {query.isLoading ? (
          <div className="p-4 text-xs text-gray-500">Loading audit trail...</div>
        ) : items.length === 0 ? (
          <div className="flex items-center gap-2 p-5 text-xs text-gray-500">
            <ShieldCheck className="size-4 text-gray-400" />
            <span>No governance events match the current filter.</span>
          </div>
        ) : (
          items.map((ev) => (
            <div key={ev.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-gray-900">{ev.label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_BADGE[ev.severity]}`}>
                    {ev.category}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-gray-600">{ev.summary}</p>
                <p className="mt-1 text-[11px] text-gray-400">
                  {ev.actor?.email || ev.actor?.name || "System"}
                  {ev.ip ? ` · IP ${ev.ip}` : ""}
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-gray-400">
                {new Date(ev.createdAt).toLocaleString()}
              </span>
            </div>
          ))
        )}
      </div>

      {query.data?.nextCursor && (
        <div className="mt-3 text-center">
          <Button variant="secondary" onClick={() => setLimit((prev) => Math.min(prev + 25, 100))}>
            Load more events
          </Button>
        </div>
      )}
    </Card>
  );
}
