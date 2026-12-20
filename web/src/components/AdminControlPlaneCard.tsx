import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, ShieldAlert, SlidersHorizontal, UserCog, XCircle } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { api, post, apiFetch } from "../lib/api";
import { dateIN, prettyPhone } from "../lib/format";
import type { PlanCode } from "../lib/types";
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
  cx,
  errorText,
  useToast,
} from "./ui";

interface TenantRow {
  id: string;
  name: string;
  city: string | null;
  category: string | null;
  phone: string;
  storeSlug: string;
  aiCredits: number;
  planCode: PlanCode;
  subscriptionStatus: "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELLED";
  archivedAt: string | null;
  featureOverrides: Record<string, boolean>;
  createdAt: string;
  owner: { id: string; name: string | null; email: string | null; phone: string | null; role: string; suspended: boolean };
  googleConnected: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
  counts: { customers: number; products: number; orders: number; reviews: number; messages: number; posts: number };
  health: { score: number; grade: "A" | "B" | "C" | "D"; flags: string[]; isAtRisk: boolean };
}

interface TenantsResponse {
  total: number;
  summary: {
    totalTenants: number;
    activeTenants: number;
    archivedTenants: number;
    paidTenants: number;
    atRiskTenants: number;
    lowCreditTenants: number;
  };
  rows: TenantRow[];
}

interface ImpersonationSession {
  sessionId: string;
  actorLabel: string;
  targetBusinessId: string;
  targetBusinessName: string;
  reason: string;
  ttlMinutes: number;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  active: boolean;
}

const GRADE_COLOR: Record<"A" | "B" | "C" | "D", "green" | "brand" | "amber" | "red"> = {
  A: "green",
  B: "brand",
  C: "amber",
  D: "red",
};

export function AdminControlPlaneCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const [healthFilter, setHealthFilter] = useState("ALL");
  const [planFilter, setPlanFilter] = useState("");
  const [overrideTarget, setOverrideTarget] = useState<TenantRow | null>(null);
  const [impersonateTarget, setImpersonateTarget] = useState<TenantRow | null>(null);
  const [issuedToken, setIssuedToken] = useState<{ token: string; session: ImpersonationSession } | null>(null);

  const tenantsQ = useQuery({
    queryKey: ["admin-control-tenants", search, healthFilter, planFilter],
    queryFn: () =>
      api<TenantsResponse>(
        `/admin/tenants?take=50&q=${encodeURIComponent(search)}&health=${encodeURIComponent(healthFilter)}&plan=${encodeURIComponent(planFilter)}`,
      ),
  });

  const impQ = useQuery({
    queryKey: ["admin-impersonations"],
    queryFn: () => api<{ total: number; activeCount: number; sessions: ImpersonationSession[] }>("/admin/impersonations"),
  });

  async function handleExportCsv() {
    try {
      const res = await apiFetch(`/api/admin/tenants/export?health=${encodeURIComponent(healthFilter)}&plan=${encodeURIComponent(planFilter)}`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Failed to export tenant directory CSV");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-tenant-directory.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Tenant directory CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function revokeSession(sessionId: string) {
    try {
      await post(`/admin/impersonations/${sessionId}/revoke`, {});
      toast("Impersonation session revoked");
      if (issuedToken?.session.sessionId === sessionId) setIssuedToken(null);
      await qc.invalidateQueries({ queryKey: ["admin-impersonations"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  const s = tenantsQ.data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Super Admin Control Plane</h1>
          <p className="text-sm text-slate-500">
            Tenant health directory, audited plan &amp; credit overrides, and time-boxed impersonation sessions.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={handleExportCsv}>
          <Download className="size-4" /> Export CSV
        </Button>
      </div>

      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Total Tenants" value={String(s.totalTenants)} hint={`${s.activeTenants} active`} />
          <StatCard label="Paid Workspaces" value={String(s.paidTenants)} tone="brand" />
          <StatCard label="At-Risk Tenants" value={String(s.atRiskTenants)} tone={s.atRiskTenants > 0 ? "gave" : "got"} />
          <StatCard label="Low AI Credits" value={String(s.lowCreditTenants)} hint="<= 10 credits" />
          <StatCard label="Active Impersonations" value={String(impQ.data?.activeCount ?? 0)} hint="Audited TTL sessions" />
        </div>
      )}

      {issuedToken && (
        <Alert tone="warning" title={`Active impersonation session: ${issuedToken.session.targetBusinessName}`}>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <code className="max-w-full truncate rounded bg-white/80 px-2 py-1 font-mono text-slate-800">{issuedToken.token}</code>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(issuedToken.token);
                toast("Impersonation token copied");
              }}
            >
              <Copy className="size-3.5" /> Copy Token
            </Button>
            <Button size="sm" variant="danger" onClick={() => revokeSession(issuedToken.session.sessionId)}>
              <XCircle className="size-3.5" /> Revoke Now
            </Button>
            <span className="text-slate-600">Expires {dateIN(issuedToken.session.expiresAt, true)}</span>
          </div>
        </Alert>
      )}

      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2.5">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tenant, city, slug, email, phone..."
            className="w-full sm:w-72"
          />
          <Select value={healthFilter} onChange={(e) => setHealthFilter(e.target.value)} className="w-40">
            <option value="ALL">All Health</option>
            <option value="ACTIVE">Active Only</option>
            <option value="AT_RISK">At Risk</option>
            <option value="LOW_CREDITS">Low Credits</option>
            <option value="PAID">Paid Plans</option>
            <option value="FREE">Free Plan</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} className="w-40">
            <option value="">All Plans</option>
            <option value="FREE">FREE</option>
            <option value="STARTER">STARTER</option>
            <option value="PROFESSIONAL">PROFESSIONAL</option>
            <option value="BUSINESS">BUSINESS</option>
          </Select>
          <span className="ml-auto text-xs font-semibold text-slate-500">{tenantsQ.data?.total ?? 0} matching</span>
        </div>

        {tenantsQ.isLoading ? (
          <Spinner />
        ) : !tenantsQ.data?.rows.length ? (
          <EmptyState icon={<ShieldAlert className="size-6" />} title="No matching tenants" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <th className="py-2 pr-3">Tenant</th>
                  <th className="py-2 pr-3">Owner</th>
                  <th className="py-2 pr-3">Plan &amp; Credits</th>
                  <th className="py-2 pr-3">Health</th>
                  <th className="py-2 pr-3">Channels</th>
                  <th className="py-2 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenantsQ.data.rows.map((t) => (
                  <tr key={t.id} className={cx(t.archivedAt && "opacity-60")}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{t.name}</p>
                      <p className="text-xs text-slate-500">
                        {[t.city, t.category, `/s/${t.storeSlug}`].filter(Boolean).join(" · ")}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">
                      <p className="font-medium text-slate-800">{t.owner.name || "Unnamed"}</p>
                      <p>{t.owner.email || prettyPhone(t.owner.phone)}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      <div className="flex items-center gap-1.5">
                        <Badge color={t.planCode === "FREE" ? "gray" : "brand"}>{t.planCode}</Badge>
                        <Badge color={t.subscriptionStatus === "ACTIVE" ? "green" : t.subscriptionStatus === "PAST_DUE" ? "red" : "amber"}>
                          {t.subscriptionStatus}
                        </Badge>
                      </div>
                      <p className={cx("mt-1 font-semibold", t.aiCredits <= 10 ? "text-red-600" : "text-slate-600")}>
                        {t.aiCredits} credits
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      <Badge color={GRADE_COLOR[t.health.grade]}>
                        {t.health.grade} · {t.health.score}
                      </Badge>
                      {t.health.flags.length > 0 && (
                        <p className="mt-1 text-[11px] text-amber-700">{t.health.flags.slice(0, 2).join(", ")}</p>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-500">
                      {[
                        t.googleConnected ? "GBP" : null,
                        t.facebookConnected ? "FB" : null,
                        t.instagramConnected ? "IG" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "None"}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setOverrideTarget(t)}>
                          <SlidersHorizontal className="size-3.5" /> Override
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={t.owner.role === "SUPER_ADMIN"}
                          onClick={() => setImpersonateTarget(t)}
                        >
                          <UserCog className="size-3.5" /> Impersonate
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 font-bold text-slate-900">Recent Impersonation Sessions</h2>
        {impQ.isLoading ? (
          <Spinner />
        ) : !impQ.data?.sessions.length ? (
          <p className="text-sm text-slate-500">No impersonation sessions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 uppercase text-slate-400">
                  <th className="py-2 pr-3">Session</th>
                  <th className="py-2 pr-3">Admin</th>
                  <th className="py-2 pr-3">Target Workspace</th>
                  <th className="py-2 pr-3">Reason</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {impQ.data.sessions.slice(0, 12).map((sess) => (
                  <tr key={sess.sessionId}>
                    <td className="py-2 pr-3 font-mono font-semibold text-slate-700">{sess.sessionId}</td>
                    <td className="py-2 pr-3 text-slate-700">{sess.actorLabel}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">{sess.targetBusinessName}</td>
                    <td className="max-w-xs truncate py-2 pr-3 text-slate-600">{sess.reason}</td>
                    <td className="py-2 pr-3">
                      <Badge color={sess.active ? "amber" : sess.revokedAt ? "gray" : "green"}>
                        {sess.active ? "ACTIVE" : sess.revokedAt ? "REVOKED" : "EXPIRED"}
                      </Badge>
                    </td>
                    <td className="py-2 text-right">
                      {sess.active ? (
                        <Button size="sm" variant="danger" onClick={() => revokeSession(sess.sessionId)}>
                          Revoke
                        </Button>
                      ) : (
                        <span className="text-slate-400">{dateIN(sess.expiresAt, true)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {overrideTarget && (
        <TenantOverrideModal
          tenant={overrideTarget}
          onClose={() => setOverrideTarget(null)}
          onSaved={async () => {
            setOverrideTarget(null);
            await qc.invalidateQueries({ queryKey: ["admin-control-tenants"] });
          }}
        />
      )}

      {impersonateTarget && (
        <ImpersonateModal
          tenant={impersonateTarget}
          onClose={() => setImpersonateTarget(null)}
          onIssued={async (payload) => {
            setImpersonateTarget(null);
            setIssuedToken(payload);
            await qc.invalidateQueries({ queryKey: ["admin-impersonations"] });
          }}
        />
      )}
    </div>
  );
}

function TenantOverrideModal({
  tenant,
  onClose,
  onSaved,
}: {
  tenant: TenantRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [planCode, setPlanCode] = useState<PlanCode>(tenant.planCode);
  const [status, setStatus] = useState(tenant.subscriptionStatus);
  const [creditDelta, setCreditDelta] = useState("0");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await post(`/admin/tenants/${tenant.id}/override`, {
        planCode,
        status,
        creditDelta: Number(creditDelta) || 0,
        reason,
      });
      toast(`Applied audited override for ${tenant.name}`);
      onSaved();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Override: ${tenant.name}`}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Plan Tier">
            <Select value={planCode} onChange={(e) => setPlanCode(e.target.value as PlanCode)}>
              <option value="FREE">FREE</option>
              <option value="STARTER">STARTER</option>
              <option value="PROFESSIONAL">PROFESSIONAL</option>
              <option value="BUSINESS">BUSINESS</option>
            </Select>
          </Field>
          <Field label="Subscription Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value as TenantRow["subscriptionStatus"])}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="TRIALING">TRIALING</option>
              <option value="PAST_DUE">PAST_DUE</option>
              <option value="CANCELLED">CANCELLED</option>
            </Select>
          </Field>
        </div>
        <Field label="AI Credit Adjustment (+/-)" hint={`Current balance: ${tenant.aiCredits} credits`}>
          <Input type="number" value={creditDelta} onChange={(e) => setCreditDelta(e.target.value)} />
        </Field>
        <Field label="Mandatory Audit Reason (min 6 chars)">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Approved enterprise pilot upgrade per Ticket #SUP-1042"
            required
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Apply Audited Override
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ImpersonateModal({
  tenant,
  onClose,
  onIssued,
}: {
  tenant: TenantRow;
  onClose: () => void;
  onIssued: (data: { token: string; session: ImpersonationSession }) => void;
}) {
  const toast = useToast();
  const [ttlMinutes, setTtlMinutes] = useState("30");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await post<{ token: string; session: ImpersonationSession }>(`/admin/tenants/${tenant.id}/impersonate`, {
        reason,
        ttlMinutes: Number(ttlMinutes),
      });
      toast(`Started ${ttlMinutes}m audited impersonation session`);
      onIssued(res);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Impersonate: ${tenant.name}`}>
      <form onSubmit={submit} className="space-y-3">
        <Alert tone="warning" title="Audited action">
          Impersonation issues a short-lived HMAC-signed token scoped to this workspace and writes an immutable AuditLog entry.
        </Alert>
        <Field label="Session TTL">
          <Select value={ttlMinutes} onChange={(e) => setTtlMinutes(e.target.value)}>
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
            <option value="60">60 minutes (max)</option>
          </Select>
        </Field>
        <Field label="Mandatory Audit Reason (min 8 chars)">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Investigating GBP sync issue for ticket #SUP-1042"
            required
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Start Impersonation
          </Button>
        </div>
      </form>
    </Modal>
  );
}
