import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Download, Globe, Lock, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Input, Select, Spinner, StatCard, errorText, useToast } from "./ui";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";

interface RequiredDnsRecord {
  type: "CNAME" | "TXT";
  host: string;
  value: string;
  ttl: number;
  purpose: string;
}

interface DomainState {
  enabled: boolean;
  primaryDomain: string;
  status: "UNCONFIGURED" | "PENDING_DNS" | "DNS_VERIFIED" | "SSL_PROVISIONING" | "ACTIVE" | "ERROR";
  sslMode: "MANAGED_LETS_ENCRYPT" | "CLOUDFLARE_EDGE" | "CUSTOM_PROXY";
  sslStatus: "NOT_ISSUED" | "PROVISIONING" | "ACTIVE" | "EXPIRING_SOON" | "ERROR";
  sslIssuedAt: string | null;
  sslExpiresAt: string | null;
  forceHttps: boolean;
  hstsEnabled: boolean;
  verificationToken: string;
  cnameTarget: string;
  dnsRecords: RequiredDnsRecord[];
  lastCheckedAt: string | null;
  lastError: string | null;
  history: Array<{ id: string; timestamp: string; action: string; status: string; detail: string }>;
}

interface DomainResponse {
  ok: boolean;
  state: DomainState;
  cnameTarget: string;
}

interface TenantResolveResponse {
  ok: boolean;
  matched: boolean;
  hostname: string;
  sslStatus?: string;
  branding?: {
    brandName: string;
    primaryColor: string;
    hideDepioroBranding: boolean;
  };
}

export function AgencyCustomDomainCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canEdit = can("workspace.edit");
  const qc = useQueryClient();
  const toast = useToast();

  const domQ = useQuery({
    queryKey: ["agency-domain", business.id],
    queryFn: () => api<DomainResponse>("/agency/domain"),
  });

  const [hostname, setHostname] = useState("");
  const [sslMode, setSslMode] = useState<DomainState["sslMode"]>("MANAGED_LETS_ENCRYPT");
  const [forceHttps, setForceHttps] = useState(true);
  const [hstsEnabled, setHstsEnabled] = useState(false);
  const [resolveResult, setResolveResult] = useState<TenantResolveResponse | null>(null);
  const [testingResolve, setTestingResolve] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    if (domQ.data?.state) {
      setHostname(domQ.data.state.primaryDomain);
      setSslMode(domQ.data.state.sslMode);
      setForceHttps(domQ.data.state.forceHttps);
      setHstsEnabled(domQ.data.state.hstsEnabled);
    }
  }, [domQ.data]);

  const saveM = useMutation({
    mutationFn: () =>
      api<DomainResponse>("/agency/domain", {
        method: "PUT",
        body: { primaryDomain: hostname, sslMode, forceHttps, hstsEnabled },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agency-domain", business.id] });
      toast("Custom domain saved — add the CNAME & TXT records below");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  const verifyM = useMutation({
    mutationFn: (simulateVerified: boolean) =>
      api<DomainResponse & { verification: { summary: string; verified: boolean } }>("/agency/domain/verify", {
        method: "POST",
        body: { simulateVerified },
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["agency-domain", business.id] });
      toast(res.verification.summary, res.verification.verified ? "success" : "error");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  const removeM = useMutation({
    mutationFn: () => api<DomainResponse>("/agency/domain", { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agency-domain", business.id] });
      setResolveResult(null);
      toast("Custom domain binding removed");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  async function handleTestTenantResolve() {
    if (!domQ.data?.state.primaryDomain) return;
    setTestingResolve(true);
    try {
      const res = await api<TenantResolveResponse>(
        `/public/tenant-resolve?host=${encodeURIComponent(domQ.data.state.primaryDomain)}`,
      );
      setResolveResult(res);
      toast(
        res.matched
          ? `Tenant resolved -> ${res.branding?.brandName ?? "Active"}`
          : "Domain not yet active for tenant resolution",
        res.matched ? "success" : "error",
      );
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setTestingResolve(false);
    }
  }

  async function handleExportCsv() {
    setExportingCsv(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/domain/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-domain-audit.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Custom domain DNS & SSL audit CSV downloaded");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExportingCsv(false);
    }
  }

  function copyText(text: string, label: string) {
    navigator.clipboard.writeText(text);
    toast(`${label} copied`);
  }

  if (domQ.isLoading || !domQ.data) return <Spinner />;
  const s = domQ.data.state;
  const statusColor = s.status === "ACTIVE" ? "green" : s.status === "PENDING_DNS" ? "amber" : s.status === "ERROR" ? "red" : "slate";

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Custom Domain Status"
          value={s.status.replace(/_/g, " ")}
          hint={s.primaryDomain || "No custom domain bound"}
          tone="brand"
          icon={<Globe className="size-5" />}
        />
        <StatCard
          label="TLS / SSL Certificate"
          value={s.sslStatus.replace(/_/g, " ")}
          hint={s.sslExpiresAt ? `Expires ${new Date(s.sslExpiresAt).toLocaleDateString("en-IN")}` : s.sslMode.replace(/_/g, " ")}
          icon={<Lock className="size-5" />}
        />
        <StatCard
          label="Transport Security"
          value={s.forceHttps ? (s.hstsEnabled ? "HTTPS + HSTS" : "HTTPS Forced") : "Standard"}
          hint={`Edge Target: ${s.cnameTarget}`}
          icon={<ShieldCheck className="size-5" />}
        />
        <StatCard
          label="DNS Verification Records"
          value={`${s.dnsRecords.length} Required`}
          hint={s.lastCheckedAt ? `Checked ${new Date(s.lastCheckedAt).toLocaleTimeString("en-IN")}` : "Not checked yet"}
          icon={<CheckCircle2 className="size-5" />}
        />
      </div>

      {/* Domain Configuration Form */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900">Bind Custom Agency Hostname & SSL Policy</h3>
            <p className="text-xs text-slate-500">
              Serve client portals and white-label reports under your own domain (e.g. <code>portal.youragency.in</code>).
            </p>
          </div>
          <Badge color={statusColor}>{s.status.replace(/_/g, " ")}</Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">Custom Agency Hostname (FQDN)</label>
            <Input
              placeholder="portal.youragency.in"
              value={hostname}
              disabled={!canEdit}
              onChange={(e) => setHostname(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">SSL Provisioning Mode</label>
            <Select
              value={sslMode}
              disabled={!canEdit}
              onChange={(e) => setSslMode(e.target.value as DomainState["sslMode"])}
            >
              <option value="MANAGED_LETS_ENCRYPT">Managed Let&apos;s Encrypt TLS</option>
              <option value="CLOUDFLARE_EDGE">Cloudflare Edge SSL</option>
              <option value="CUSTOM_PROXY">Custom Reverse Proxy TLS</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={forceHttps}
                disabled={!canEdit}
                onChange={(e) => setForceHttps(e.target.checked)}
                className="rounded border-slate-300"
              />
              Force HTTPS redirect
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={hstsEnabled}
                disabled={!canEdit}
                onChange={(e) => setHstsEnabled(e.target.checked)}
                className="rounded border-slate-300"
              />
              Enable HSTS preload header
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" loading={exportingCsv} onClick={handleExportCsv}>
              <Download className="size-3.5" /> Export Audit CSV
            </Button>
            {canEdit && s.primaryDomain && (
              <Button size="sm" variant="secondary" loading={removeM.isPending} onClick={() => removeM.mutate()}>
                <Trash2 className="size-3.5" /> Remove
              </Button>
            )}
            {canEdit && (
              <Button
                size="sm"
                variant="brand"
                loading={saveM.isPending}
                disabled={!hostname.trim()}
                onClick={() => saveM.mutate()}
              >
                Save Domain
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Required DNS Records & Verification */}
      {s.dnsRecords.length > 0 && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900">Required DNS Records</h3>
              <p className="text-xs text-slate-500">Add both records in your DNS provider, then click Verify DNS.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={verifyM.isPending}
                    onClick={() => verifyM.mutate(false)}
                  >
                    <RefreshCw className="size-3.5" /> Verify Live DNS
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={verifyM.isPending}
                    onClick={() => verifyM.mutate(true)}
                  >
                    <CheckCircle2 className="size-3.5" /> Sandbox Verify & Activate SSL
                  </Button>
                </>
              )}
              <Button size="sm" variant="secondary" loading={testingResolve} onClick={handleTestTenantResolve}>
                <Globe className="size-3.5" /> Test Tenant Resolution
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 uppercase text-slate-400">
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Host / Name</th>
                  <th className="py-2 pr-3">Target / Value</th>
                  <th className="py-2 pr-3">TTL</th>
                  <th className="py-2 text-right">Copy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {s.dnsRecords.map((r) => (
                  <tr key={`${r.type}-${r.host}`}>
                    <td className="py-2.5 pr-3">
                      <Badge color="brand">{r.type}</Badge>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-800">{r.host}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-700 break-all">{r.value}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{r.ttl}s</td>
                    <td className="py-2.5 text-right">
                      <Button size="sm" variant="secondary" onClick={() => copyText(r.value, `${r.type} value`)}>
                        <Copy className="size-3" /> Copy
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {resolveResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  Public Tenant Resolution Preview ({resolveResult.hostname})
                </span>
                <Badge color={resolveResult.matched ? "green" : "amber"}>
                  {resolveResult.matched ? "MATCHED" : "NOT ACTIVE"}
                </Badge>
              </div>
              {resolveResult.matched && resolveResult.branding && (
                <p className="mt-1 text-slate-600">
                  Resolved Brand: <strong>{resolveResult.branding.brandName}</strong> · Primary{" "}
                  <code>{resolveResult.branding.primaryColor}</code> · SSL <strong>{resolveResult.sslStatus}</strong> ·{" "}
                  {resolveResult.branding.hideDepioroBranding ? "100% White-Label" : "Co-Branded"}
                </p>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Verification History */}
      {s.history.length > 0 && (
        <Card className="p-5 space-y-2.5">
          <h3 className="font-bold text-slate-900">Recent DNS & SSL Events</h3>
          <div className="space-y-2">
            {s.history.slice(0, 8).map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-slate-800">{h.action}</span>
                  <span className="ml-2 text-slate-600">{h.detail}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-400">
                  {new Date(h.timestamp).toLocaleString("en-IN")}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
