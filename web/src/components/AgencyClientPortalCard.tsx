import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Download, ExternalLink, KeyRound, Pause, Play, ShieldCheck, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Input, Select, Spinner, StatCard, errorText, useToast } from "./ui";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";

interface PortalLink {
  id: string;
  businessId: string;
  businessName: string;
  slug: string;
  label: string;
  tokenPrefix: string;
  enabled: boolean;
  allowApprovals: boolean;
  allowReports: boolean;
  allowReviews: boolean;
  expiresAt: string | null;
  createdAt: string;
  lastAccessedAt: string | null;
}

interface PortalDecision {
  id: string;
  timestamp: string;
  businessId: string;
  postId: string;
  postHeadline: string;
  decision: "APPROVED" | "CHANGES_REQUESTED";
  clientName: string;
  comment: string;
}

interface ClientPortalResponse {
  ok: boolean;
  store: {
    enabled: boolean;
    welcomeMessage: string;
    links: PortalLink[];
    decisions: PortalDecision[];
  };
  summary: {
    totalLinks: number;
    activeLinks: number;
    disabledLinks: number;
    totalDecisions: number;
    approvedCount: number;
    changesRequestedCount: number;
    approvalRatePct: number;
  };
  clients: Array<{ businessId: string; name: string; storeSlug: string }>;
}

export function AgencyClientPortalCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canEdit = can("workspace.edit");
  const qc = useQueryClient();
  const toast = useToast();

  const portalQ = useQuery({
    queryKey: ["agency-client-portal", business.id],
    queryFn: () => api<ClientPortalResponse>("/agency/client-portal"),
  });

  const [selectedBizId, setSelectedBizId] = useState(business.id);
  const [label, setLabel] = useState("Client Stakeholder Portal");
  const [expiresDays, setExpiresDays] = useState("30");
  const [allowReports, setAllowReports] = useState(true);
  const [allowApprovals, setAllowApprovals] = useState(true);
  const [allowReviews, setAllowReviews] = useState(true);
  const [freshPortalUrl, setFreshPortalUrl] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const createM = useMutation({
    mutationFn: () =>
      api<ClientPortalResponse & { portalPath: string }>("/agency/client-portal/links", {
        method: "POST",
        body: {
          businessId: selectedBizId || business.id,
          label,
          expiresInDays: Number(expiresDays) || 30,
          allowReports,
          allowApprovals,
          allowReviews,
        },
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["agency-client-portal", business.id] });
      const fullUrl = `${window.location.origin}${res.portalPath}`;
      setFreshPortalUrl(fullUrl);
      toast("Client portal link generated — copy it now (token shown once)");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  const toggleM = useMutation({
    mutationFn: (p: { linkId: string; enabled: boolean }) =>
      api<ClientPortalResponse>(`/agency/client-portal/links/${p.linkId}`, {
        method: "PATCH",
        body: { enabled: p.enabled },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agency-client-portal", business.id] });
      toast("Portal link status updated");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  const revokeM = useMutation({
    mutationFn: (linkId: string) =>
      api<ClientPortalResponse>(`/agency/client-portal/links/${linkId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agency-client-portal", business.id] });
      toast("Portal link revoked");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  async function handleExportCsv() {
    setExportingCsv(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/client-portal/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-client-portal-audit.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Client portal audit CSV downloaded");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExportingCsv(false);
    }
  }

  if (portalQ.isLoading || !portalQ.data) return <Spinner />;
  const { store, summary, clients } = portalQ.data;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Portal Links"
          value={String(summary.activeLinks)}
          hint={`${summary.totalLinks} total · ${summary.disabledLinks} paused`}
          tone="brand"
          icon={<KeyRound className="size-5" />}
        />
        <StatCard
          label="Client Decisions"
          value={String(summary.totalDecisions)}
          hint={`${summary.approvedCount} approved · ${summary.changesRequestedCount} changes`}
          icon={<CheckCircle2 className="size-5" />}
        />
        <StatCard
          label="Client Approval Rate"
          value={`${summary.approvalRatePct}%`}
          hint="Across content review submissions"
          icon={<ShieldCheck className="size-5" />}
        />
        <StatCard
          label="Eligible Workspaces"
          value={String(clients.length)}
          hint="Scoped strictly to your accessible clients"
          icon={<Users className="size-5" />}
        />
      </div>

      {/* One-Time Generated Portal Link Banner */}
      {freshPortalUrl && (
        <Card className="border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-emerald-900">
              One-Time Client Portal Share Link (SHA-256 hashed on server — copy now)
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(freshPortalUrl);
                  toast("Client portal link copied");
                }}
              >
                <Copy className="size-3.5" /> Copy Link
              </Button>
              <a
                href={freshPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <ExternalLink className="size-3.5" /> Open Portal
              </a>
            </div>
          </div>
          <p className="break-all rounded-lg bg-white px-3 py-2 font-mono text-[11px] text-slate-700">
            {freshPortalUrl}
          </p>
        </Card>
      )}

      {/* Generate Portal Link Form */}
      {canEdit && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900">Issue Scoped Client Portal Access Link</h3>
              <p className="text-xs text-slate-500">
                Clients get a passwordless, white-labeled view to inspect reports, approve upcoming posts, and read reviews.
              </p>
            </div>
            <Button size="sm" variant="secondary" loading={exportingCsv} onClick={handleExportCsv}>
              <Download className="size-3.5" /> Export Audit CSV
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Client Workspace</label>
              <Select value={selectedBizId} onChange={(e) => setSelectedBizId(e.target.value)}>
                {clients.map((c) => (
                  <option key={c.businessId} value={c.businessId}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Stakeholder Label</label>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Expiry (Days)</label>
              <Select value={expiresDays} onChange={(e) => setExpiresDays(e.target.value)}>
                <option value="7">7 Days</option>
                <option value="30">30 Days</option>
                <option value="90">90 Days</option>
                <option value="365">1 Year</option>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={allowReports} onChange={(e) => setAllowReports(e.target.checked)} />
                Executive Reports
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={allowApprovals} onChange={(e) => setAllowApprovals(e.target.checked)} />
                Content Approvals
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={allowReviews} onChange={(e) => setAllowReviews(e.target.checked)} />
                Google Reviews
              </label>
            </div>
            <Button size="sm" variant="brand" loading={createM.isPending} onClick={() => createM.mutate()}>
              <KeyRound className="size-3.5" /> Generate Portal Link
            </Button>
          </div>
        </Card>
      )}

      {/* Issued Links Table */}
      <Card className="p-5">
        <h3 className="mb-3 font-bold text-slate-900">Issued Client Portal Links ({store.links.length})</h3>
        {store.links.length === 0 ? (
          <p className="text-xs text-slate-500">No client portal links issued yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 uppercase text-slate-400">
                  <th className="py-2 pr-3">Workspace & Label</th>
                  <th className="py-2 pr-3">Token Prefix</th>
                  <th className="py-2 pr-3">Modules</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {store.links.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-bold text-slate-900">{l.businessName}</p>
                      <p className="text-[11px] text-slate-500">{l.label}</p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600">{l.tokenPrefix}…</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {l.allowReports && <Badge color="brand">Reports</Badge>}
                        {l.allowApprovals && <Badge color="green">Approvals</Badge>}
                        {l.allowReviews && <Badge color="amber">Reviews</Badge>}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge color={l.enabled ? "green" : "slate"}>{l.enabled ? "ACTIVE" : "PAUSED"}</Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      {canEdit && (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => toggleM.mutate({ linkId: l.id, enabled: !l.enabled })}
                          >
                            {l.enabled ? <Pause className="size-3" /> : <Play className="size-3" />}
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => revokeM.mutate(l.id)}>
                            <Trash2 className="size-3 text-red-600" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Client Approval Decisions Log */}
      {store.decisions.length > 0 && (
        <Card className="p-5 space-y-2.5">
          <h3 className="font-bold text-slate-900">Recent Client Approval Decisions ({store.decisions.length})</h3>
          <div className="space-y-2">
            {store.decisions.slice(0, 10).map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div>
                  <Badge color={d.decision === "APPROVED" ? "green" : "amber"}>{d.decision}</Badge>
                  <span className="ml-2 font-bold text-slate-900">{d.postHeadline}</span>
                  <span className="ml-2 text-slate-600">by {d.clientName}</span>
                  {d.comment && <p className="mt-0.5 text-[11px] text-slate-500">&ldquo;{d.comment}&rdquo;</p>}
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {new Date(d.timestamp).toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
