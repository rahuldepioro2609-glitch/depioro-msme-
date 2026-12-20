import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Building2, Download, Plus, Save, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, Field, Input, Modal, Spinner, StatCard, cx, errorText, useToast } from "./ui";
import { api, del, post, put, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { rupees } from "../lib/format";

type AgencyMode = "AGENCY" | "MULTI_BRANCH" | "FRANCHISE";
type ClientStatus = "ACTIVE" | "ONBOARDING" | "PAUSED" | "AT_RISK";
type ClientTier = "STANDARD" | "GROWTH" | "ENTERPRISE" | "FLAGSHIP";

interface AgencyClientBinding {
  businessId: string;
  clientCode: string;
  groupName: string;
  tier: ClientTier;
  status: ClientStatus;
  monthlyRetainerPaise: number;
  accountManagerName: string;
  notes: string;
  enrolledAt: string;
}

interface EnrichedAgencyClient {
  businessId: string;
  name: string;
  category: string | null;
  city: string | null;
  phone: string;
  storeSlug: string;
  aiCredits: number;
  gbpConnected: boolean;
  planCode: string;
  role: string;
  isOwner: boolean;
  isActiveWorkspace: boolean;
  enrolled: boolean;
  binding: AgencyClientBinding;
}

interface AgencyOverviewResponse {
  ok: boolean;
  state: {
    enabled: boolean;
    groups: string[];
    profile: {
      agencyName: string;
      mode: AgencyMode;
      tagline: string;
      supportEmail: string;
      supportPhone: string;
      maxClients: number;
      autoEnrollOwnedBusinesses: boolean;
    };
  };
  snapshot: {
    agencyName: string;
    mode: AgencyMode;
    maxClients: number;
    kpis: {
      totalAccessibleWorkspaces: number;
      enrolledClients: number;
      activeClients: number;
      onboardingClients: number;
      pausedClients: number;
      atRiskClients: number;
      gbpConnectedCount: number;
      totalAiCredits: number;
      totalMonthlyRetainerPaise: number;
      capacityUsedPct: number;
    };
    groups: Array<{ name: string; count: number; retainerPaise: number; aiCredits: number }>;
    clients: EnrichedAgencyClient[];
  };
}

export function AgencyArchitectureCard() {
  const business = useBusiness();
  const { can, switchBusiness, refresh } = useAuth();
  const canEdit = can("workspace.edit");
  const qc = useQueryClient();
  const toast = useToast();

  const [agencyName, setAgencyName] = useState("");
  const [mode, setMode] = useState<AgencyMode>("AGENCY");
  const [maxClients, setMaxClients] = useState("25");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportPhone, setSupportPhone] = useState("");
  const [groupsCsv, setGroupsCsv] = useState("Headquarters, Retail, Services");
  const [savingProfile, setSavingProfile] = useState(false);

  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("ALL");

  const [editTarget, setEditTarget] = useState<EnrichedAgencyClient | null>(null);
  const [editForm, setEditForm] = useState({
    groupName: "Headquarters",
    tier: "STANDARD" as ClientTier,
    status: "ACTIVE" as ClientStatus,
    retainerInr: "0",
    accountManagerName: "",
    notes: "",
  });
  const [savingClient, setSavingClient] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    category: "Services",
    city: "",
    phone: "",
    groupName: "Headquarters",
    tier: "STANDARD" as ClientTier,
    retainerInr: "0",
    accountManagerName: "",
  });
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);

  const overviewQ = useQuery({
    queryKey: ["agency-overview", business.id],
    queryFn: () => api<AgencyOverviewResponse>("/agency/overview"),
  });

  useEffect(() => {
    if (!overviewQ.data) return;
    const p = overviewQ.data.state.profile;
    setAgencyName(p.agencyName);
    setMode(p.mode);
    setMaxClients(String(p.maxClients));
    setSupportEmail(p.supportEmail);
    setSupportPhone(p.supportPhone);
    setGroupsCsv(overviewQ.data.state.groups.join(", "));
  }, [overviewQ.data]);

  const clients = overviewQ.data?.snapshot.clients ?? [];
  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (groupFilter !== "ALL" && c.binding.groupName !== groupFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.city ?? "").toLowerCase().includes(q) ||
        c.binding.clientCode.toLowerCase().includes(q) ||
        c.binding.accountManagerName.toLowerCase().includes(q)
      );
    });
  }, [clients, search, groupFilter]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const groups = groupsCsv
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await put("/agency/profile", {
        agencyName: agencyName.trim(),
        mode,
        maxClients: Math.max(1, Number(maxClients) || 25),
        supportEmail: supportEmail.trim(),
        supportPhone: supportPhone.trim(),
        groups: groups.length ? groups : ["Headquarters"],
      });
      toast("Agency profile updated");
      await qc.invalidateQueries({ queryKey: ["agency-overview", business.id] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingProfile(false);
    }
  }

  function openEditClient(c: EnrichedAgencyClient) {
    setEditTarget(c);
    setEditForm({
      groupName: c.binding.groupName,
      tier: c.binding.tier,
      status: c.binding.status,
      retainerInr: String(Math.round(c.binding.monthlyRetainerPaise / 100)),
      accountManagerName: c.binding.accountManagerName,
      notes: c.binding.notes,
    });
  }

  async function handleSaveClient(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setSavingClient(true);
    try {
      await post("/agency/clients", {
        businessId: editTarget.businessId,
        groupName: editForm.groupName.trim() || "Headquarters",
        tier: editForm.tier,
        status: editForm.status,
        monthlyRetainerPaise: Math.max(0, Math.round((Number(editForm.retainerInr) || 0) * 100)),
        accountManagerName: editForm.accountManagerName.trim(),
        notes: editForm.notes.trim(),
      });
      toast(`Updated ${editTarget.name}`);
      setEditTarget(null);
      await qc.invalidateQueries({ queryKey: ["agency-overview", business.id] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingClient(false);
    }
  }

  async function handleCreateClientWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      await post("/agency/clients/create-workspace", {
        name: createForm.name.trim(),
        category: createForm.category.trim() || undefined,
        city: createForm.city.trim() || undefined,
        phone: createForm.phone.trim(),
        groupName: createForm.groupName.trim() || "Headquarters",
        tier: createForm.tier,
        monthlyRetainerPaise: Math.max(0, Math.round((Number(createForm.retainerInr) || 0) * 100)),
        accountManagerName: createForm.accountManagerName.trim(),
      });
      toast(`Provisioned workspace "${createForm.name}"`);
      setCreateOpen(false);
      setCreateForm({
        name: "",
        category: "Services",
        city: "",
        phone: "",
        groupName: "Headquarters",
        tier: "STANDARD",
        retainerInr: "0",
        accountManagerName: "",
      });
      await Promise.all([qc.invalidateQueries({ queryKey: ["agency-overview", business.id] }), refresh()]);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setCreating(false);
    }
  }

  async function handleRemoveBinding(businessId: string, name: string) {
    try {
      await del(`/agency/clients/${businessId}`);
      toast(`Removed ${name} binding from directory`);
      await qc.invalidateQueries({ queryKey: ["agency-overview", business.id] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/clients/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-clients.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast("Agency clients CSV downloaded");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (overviewQ.isLoading || !overviewQ.data) {
    return <Spinner />;
  }

  const snap = overviewQ.data.snapshot;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Enrolled Clients / Branches"
          value={`${snap.kpis.enrolledClients} / ${snap.maxClients}`}
          hint={`${snap.kpis.capacityUsedPct}% capacity · ${snap.mode.replace("_", " ")}`}
          tone="brand"
          icon={<Building2 className="size-5" />}
        />
        <StatCard
          label="Active / Onboarding"
          value={`${snap.kpis.activeClients} / ${snap.kpis.onboardingClients}`}
          hint={`${snap.kpis.gbpConnectedCount} GBP connected`}
        />
        <StatCard
          label="Combined AI Credits"
          value={snap.kpis.totalAiCredits.toLocaleString("en-IN")}
          hint={`Across ${snap.kpis.totalAccessibleWorkspaces} workspace(s)`}
        />
        <StatCard
          label="Monthly Retainer MRR"
          value={rupees(snap.kpis.totalMonthlyRetainerPaise, { decimals: false })}
          hint={snap.kpis.atRiskClients > 0 ? `${snap.kpis.atRiskClients} at-risk account(s)` : "All accounts healthy"}
        />
      </div>

      {/* Agency Profile Config */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900">Agency & Multi-Branch Architecture</h2>
            <p className="text-xs text-slate-500">
              Configure your operating mode, client capacity, and regional/vertical groups across workspaces.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" loading={exporting} onClick={handleExportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
            {canEdit && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="size-3.5" /> New Client Workspace
              </Button>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Agency / Group Name">
            <Input value={agencyName} onChange={(e) => setAgencyName(e.target.value)} disabled={!canEdit} />
          </Field>
          <Field label="Operating Mode">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as AgencyMode)}
              disabled={!canEdit}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="AGENCY">Marketing Agency (Multi-Client)</option>
              <option value="MULTI_BRANCH">Multi-Branch Business</option>
              <option value="FRANCHISE">Franchise Network</option>
            </select>
          </Field>
          <Field label="Max Client Workspaces">
            <Input type="number" min={1} max={500} value={maxClients} onChange={(e) => setMaxClients(e.target.value)} disabled={!canEdit} />
          </Field>
          <Field label="Support Email">
            <Input value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} disabled={!canEdit} placeholder="agency@domain.com" />
          </Field>
          <Field label="Support Phone">
            <Input value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} disabled={!canEdit} placeholder="+919876543210" />
          </Field>
          <Field label="Client Groups (comma-separated)">
            <Input value={groupsCsv} onChange={(e) => setGroupsCsv(e.target.value)} disabled={!canEdit} />
          </Field>
          {canEdit && (
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
              <Button type="submit" size="sm" loading={savingProfile}>
                <Save className="size-3.5" /> Save Agency Profile
              </Button>
            </div>
          )}
        </form>
      </Card>

      {/* Client Workspace Directory */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-slate-900">Client & Branch Workspaces ({filteredClients.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search workspace, code, city..."
                className="rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800"
              />
            </div>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Groups</option>
              {snap.groups.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name} ({g.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 uppercase text-slate-400">
                <th className="py-2 pr-3">Workspace</th>
                <th className="py-2 pr-3">Code & Group</th>
                <th className="py-2 pr-3">Status & Tier</th>
                <th className="py-2 pr-3">Plan / Credits</th>
                <th className="py-2 pr-3">Retainer</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClients.map((c) => (
                <tr key={c.businessId} className={cx(c.isActiveWorkspace && "bg-brand-50/40")}>
                  <td className="py-2.5 pr-3">
                    <p className="font-bold text-slate-900">
                      {c.name} {c.isActiveWorkspace && <Badge color="brand">Active</Badge>}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {[c.city, c.category].filter(Boolean).join(" · ") || "India"} · Role: {c.role}
                    </p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <p className="font-mono font-semibold text-slate-800">{c.binding.clientCode}</p>
                    <p className="text-[11px] text-slate-500">{c.binding.groupName}</p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge color={c.binding.status === "ACTIVE" ? "green" : c.binding.status === "AT_RISK" ? "red" : "amber"}>
                        {c.binding.status}
                      </Badge>
                      <Badge color="slate">{c.binding.tier}</Badge>
                    </div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-slate-800">{c.planCode}</p>
                    <p className="text-[11px] text-slate-500">{c.aiCredits} AI credits</p>
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-slate-800">
                    {rupees(c.binding.monthlyRetainerPaise, { decimals: false })}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!c.isActiveWorkspace && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await switchBusiness(c.businessId);
                            toast(`Switched to ${c.name}`);
                          }}
                        >
                          <ArrowRightLeft className="size-3" /> Switch
                        </Button>
                      )}
                      {canEdit && (
                        <Button size="sm" variant="secondary" onClick={() => openEditClient(c)}>
                          Edit
                        </Button>
                      )}
                      {canEdit && c.enrolled && !c.isActiveWorkspace && (
                        <Button size="sm" variant="ghost" onClick={() => handleRemoveBinding(c.businessId, c.name)}>
                          <Trash2 className="size-3.5 text-red-500" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Edit Client Binding Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Client Binding — ${editTarget?.name ?? ""}`}>
        <form onSubmit={handleSaveClient} className="space-y-3">
          <Field label="Group">
            <Input value={editForm.groupName} onChange={(e) => setEditForm({ ...editForm, groupName: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tier">
              <select
                value={editForm.tier}
                onChange={(e) => setEditForm({ ...editForm, tier: e.target.value as ClientTier })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="STANDARD">Standard</option>
                <option value="GROWTH">Growth</option>
                <option value="ENTERPRISE">Enterprise</option>
                <option value="FLAGSHIP">Flagship</option>
              </select>
            </Field>
            <Field label="Status">
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as ClientStatus })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="ACTIVE">Active</option>
                <option value="ONBOARDING">Onboarding</option>
                <option value="PAUSED">Paused</option>
                <option value="AT_RISK">At Risk</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monthly Retainer (INR)">
              <Input type="number" min={0} value={editForm.retainerInr} onChange={(e) => setEditForm({ ...editForm, retainerInr: e.target.value })} />
            </Field>
            <Field label="Account Manager">
              <Input value={editForm.accountManagerName} onChange={(e) => setEditForm({ ...editForm, accountManagerName: e.target.value })} />
            </Field>
          </div>
          <Field label="Notes">
            <Input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button type="submit" loading={savingClient}>Save Binding</Button>
          </div>
        </form>
      </Modal>

      {/* Provision New Client Workspace Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Provision New Client / Branch Workspace">
        <form onSubmit={handleCreateClientWorkspace} className="space-y-3">
          <Field label="Workspace Name *">
            <Input required value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} placeholder="e.g. Smile Dental — Vijay Nagar" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <Input value={createForm.category} onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })} />
            </Field>
            <Field label="City">
              <Input value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} placeholder="Indore" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Business Mobile *">
              <Input required value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="+919876543210" />
            </Field>
            <Field label="Group">
              <Input value={createForm.groupName} onChange={(e) => setCreateForm({ ...createForm, groupName: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monthly Retainer (INR)">
              <Input type="number" min={0} value={createForm.retainerInr} onChange={(e) => setCreateForm({ ...createForm, retainerInr: e.target.value })} />
            </Field>
            <Field label="Account Manager">
              <Input value={createForm.accountManagerName} onChange={(e) => setCreateForm({ ...createForm, accountManagerName: e.target.value })} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" loading={creating}>Provision Workspace</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
