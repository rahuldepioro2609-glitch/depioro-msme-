import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Download,
  RefreshCw,
  Save,
  TrendingUp,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { Badge, Button, Card, Input, cx } from "./ui";

type SeatTier = "STARTER_SEAT" | "GROWTH_SEAT" | "ENTERPRISE_SEAT";

interface SeatTierPricing {
  tier: SeatTier;
  label: string;
  wholesalePaise: number;
  defaultRetailPaise: number;
  recommendedMonthlyCredits: number;
}

interface SubAccountSeatRow {
  businessId: string;
  name: string;
  city: string | null;
  groupName: string;
  planCode: string;
  aiCredits: number;
  isMasterWorkspace: boolean;
  seatTier: SeatTier;
  monthlyCreditCap: number;
  billingActive: boolean;
  wholesalePaise: number;
  retailPaise: number;
  marginPaise: number;
  lowCreditAlert: boolean;
}

interface AgencyCreditTransferRecord {
  id: string;
  timestamp: string;
  direction: "ALLOCATE" | "RECLAIM";
  sourceBusinessId: string;
  sourceBusinessName: string;
  targetBusinessId: string;
  targetBusinessName: string;
  amount: number;
  actorName: string;
  note: string;
}

interface AgencyCreditSeatsPolicy {
  includedSeats: number;
  lowCreditThreshold: number;
  autoAlertOnLowCredits: boolean;
  tierWholesalePaise: Record<SeatTier, number>;
  tierRetailPaise: Record<SeatTier, number>;
}

interface AgencyCreditSeatsSummary {
  masterWorkspaceCredits: number;
  subAccountTotalCredits: number;
  totalPortfolioCredits: number;
  totalSubAccounts: number;
  activeBillableSeats: number;
  includedSeats: number;
  overageSeats: number;
  lowCreditSubAccounts: number;
  monthlyWholesaleCostPaise: number;
  monthlyClientBillablePaise: number;
  monthlyGrossMarginPaise: number;
  grossMarginPct: number;
  totalCreditsAllocated: number;
  totalCreditsReclaimed: number;
  rows: SubAccountSeatRow[];
}

interface CreditsSeatsResponse {
  ok: boolean;
  pricing: Record<SeatTier, SeatTierPricing>;
  state: {
    policy: AgencyCreditSeatsPolicy;
    transfers: AgencyCreditTransferRecord[];
    updatedAt: string;
  };
  summary: AgencyCreditSeatsSummary;
}

function fmtInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function AgencyCreditSeatsCard() {
  const [data, setData] = useState<CreditsSeatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Credit transfer form
  const [targetBizId, setTargetBizId] = useState("");
  const [amount, setAmount] = useState("50");
  const [note, setNote] = useState("");
  const [transferring, setTransferring] = useState(false);

  // Policy form
  const [includedSeats, setIncludedSeats] = useState("3");
  const [lowThreshold, setLowThreshold] = useState("25");
  const [starterRetailInr, setStarterRetailInr] = useState("1499");
  const [growthRetailInr, setGrowthRetailInr] = useState("2999");
  const [enterpriseRetailInr, setEnterpriseRetailInr] = useState("5999");
  const [savingPolicy, setSavingPolicy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<CreditsSeatsResponse>("/agency/credits-seats");
      setData(res);
      setIncludedSeats(String(res.state.policy.includedSeats));
      setLowThreshold(String(res.state.policy.lowCreditThreshold));
      setStarterRetailInr(String(Math.round(res.state.policy.tierRetailPaise.STARTER_SEAT / 100)));
      setGrowthRetailInr(String(Math.round(res.state.policy.tierRetailPaise.GROWTH_SEAT / 100)));
      setEnterpriseRetailInr(String(Math.round(res.state.policy.tierRetailPaise.ENTERPRISE_SEAT / 100)));
      setTargetBizId((prev) => {
        if (prev && res.summary.rows.some((r) => !r.isMasterWorkspace && r.businessId === prev)) {
          return prev;
        }
        return res.summary.rows.find((r) => !r.isMasterWorkspace)?.businessId ?? "";
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load credit allocation & seat billing.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleTransfer = async (direction: "ALLOCATE" | "RECLAIM", overrideBizId?: string, overrideAmt?: number) => {
    const bizId = overrideBizId ?? targetBizId;
    const qty = overrideAmt ?? Math.round(Number(amount));
    if (!bizId) {
      setError("Select a sub-account workspace first.");
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      setError("Enter a valid positive integer credit amount.");
      return;
    }

    setError(null);
    setNotice(null);
    setTransferring(true);
    try {
      const endpoint = direction === "ALLOCATE" ? "/agency/credits-seats/allocate" : "/agency/credits-seats/reclaim";
      const res = await api<CreditsSeatsResponse & { transfer: AgencyCreditTransferRecord }>(endpoint, {
        method: "POST",
        body: {
          targetBusinessId: bizId,
          amount: qty,
          note: note.trim() || undefined,
        },
      });
      setData(res);
      setNote("");
      setNotice(
        direction === "ALLOCATE"
          ? `Allocated ${qty} AI credits to ${res.transfer.targetBusinessName}.`
          : `Reclaimed ${qty} AI credits from ${res.transfer.sourceBusinessName} back to agency pool.`,
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Credit transfer failed.");
    } finally {
      setTransferring(false);
    }
  };

  const handleSavePolicy = async () => {
    setError(null);
    setNotice(null);
    setSavingPolicy(true);
    try {
      const res = await api<CreditsSeatsResponse>("/agency/credits-seats/policy", {
        method: "PUT",
        body: {
          includedSeats: Math.max(0, Math.round(Number(includedSeats) || 0)),
          lowCreditThreshold: Math.max(0, Math.round(Number(lowThreshold) || 0)),
          tierRetailPaise: {
            STARTER_SEAT: Math.max(0, Math.round((Number(starterRetailInr) || 0) * 100)),
            GROWTH_SEAT: Math.max(0, Math.round((Number(growthRetailInr) || 0) * 100)),
            ENTERPRISE_SEAT: Math.max(0, Math.round((Number(enterpriseRetailInr) || 0) * 100)),
          },
        },
      });
      setData(res);
      setNotice("Agency seat billing & low-credit alert policy saved.");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save seat policy.");
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSeatTierChange = async (businessId: string, seatTier: SeatTier, billingActive: boolean) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api<CreditsSeatsResponse>("/agency/credits-seats/policy", {
        method: "PUT",
        body: {
          seatUpdate: { businessId, seatTier, billingActive },
        },
      });
      setData(res);
      setNotice("Sub-account seat tier updated.");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to update sub-account seat tier.");
    }
  };

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/credits-seats/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const text = await res.text();
      const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-credits-seats.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "CSV export failed.");
    }
  };

  if (loading && !data) {
    return <Card className="p-6 text-sm text-slate-500">Loading agency credit pool & seat billing…</Card>;
  }

  const summary = data?.summary;
  const subAccounts = (summary?.rows ?? []).filter((r) => !r.isMasterWorkspace);

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Agency Master Pool</span>
            <Coins className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {(summary?.masterWorkspaceCredits ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            +{(summary?.subAccountTotalCredits ?? 0).toLocaleString("en-IN")} across sub-accounts
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Billable Seats</span>
            <Users className="size-4 text-slate-500" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.activeBillableSeats ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.includedSeats ?? 0} included · {summary?.overageSeats ?? 0} overage
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Gross Margin</span>
            <TrendingUp className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {fmtInr(summary?.monthlyGrossMarginPaise ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.grossMarginPct ?? 0}% margin · Cost {fmtInr(summary?.monthlyWholesaleCostPaise ?? 0)}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Client Seat MRR</span>
            <Badge color={(summary?.lowCreditSubAccounts ?? 0) > 0 ? "amber" : "green"}>
              {summary?.lowCreditSubAccounts ?? 0} Low Credit
            </Badge>
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {fmtInr(summary?.monthlyClientBillablePaise ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Allocated: {(summary?.totalCreditsAllocated ?? 0).toLocaleString("en-IN")} cr
          </p>
        </Card>
      </div>

      {/* Atomic Credit Allocation & Policy Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Transfer Panel */}
        <Card className="space-y-4 p-5 lg:col-span-6">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Atomic AI Credit Allocation & Reclamation</h3>
            <p className="text-xs text-slate-500">
              Double-entry Prisma `$transaction` moves AI credits safely between your Agency Master Pool and any accessible client sub-account.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Sub-Account Workspace</label>
              <select
                value={targetBizId}
                onChange={(e) => setTargetBizId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {subAccounts.length === 0 && <option value="">No sub-accounts enrolled yet</option>}
                {subAccounts.map((s) => (
                  <option key={s.businessId} value={s.businessId}>
                    {s.name} ({s.aiCredits} credits)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Credit Amount</label>
                <Input
                  type="number"
                  min={1}
                  max={100000}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Ledger Note (Optional)</label>
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Monthly retainer allowance"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                disabled={subAccounts.length === 0 || transferring}
                onClick={() => handleTransfer("ALLOCATE")}
              >
                <ArrowUpRight className="size-4" />
                Allocate to Sub-Account
              </Button>
              <Button
                variant="secondary"
                disabled={subAccounts.length === 0 || transferring}
                onClick={() => handleTransfer("RECLAIM")}
              >
                <ArrowDownLeft className="size-4" />
                Reclaim to Agency Pool
              </Button>
            </div>
          </div>
        </Card>

        {/* Seat Pricing & Margin Policy */}
        <Card className="space-y-4 p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Seat Pricing & Margin Policy</h3>
              <p className="text-xs text-slate-500">
                Configure included agency seats, low-credit alert threshold, and client retail seat prices (₹/mo).
              </p>
            </div>
            <Button size="sm" variant="secondary" loading={savingPolicy} onClick={handleSavePolicy}>
              <Save className="size-3.5" /> Save Policy
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Included Seats (Waived Wholesale)</label>
              <Input type="number" min={0} max={500} value={includedSeats} onChange={(e) => setIncludedSeats(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Low-Credit Alert Threshold</label>
              <Input type="number" min={0} max={50000} value={lowThreshold} onChange={(e) => setLowThreshold(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Starter Retail (₹/mo)</label>
              <Input type="number" min={0} value={starterRetailInr} onChange={(e) => setStarterRetailInr(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Growth Retail (₹/mo)</label>
              <Input type="number" min={0} value={growthRetailInr} onChange={(e) => setGrowthRetailInr(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Enterprise Retail (₹/mo)</label>
              <Input type="number" min={0} value={enterpriseRetailInr} onChange={(e) => setEnterpriseRetailInr(e.target.value)} />
            </div>
          </div>
        </Card>
      </div>

      {/* Sub-Account Seat & Credit Matrix */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Sub-Account Seat Billing & Credit Balances</h3>
            <p className="text-xs text-slate-500">
              Assign seat tiers, monitor low-credit branches, and top up sub-accounts with 1 click.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={load}>
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-semibold">Workspace</th>
                <th className="py-2 pr-3 font-semibold">AI Credits</th>
                <th className="py-2 pr-3 font-semibold">Seat Tier</th>
                <th className="py-2 pr-3 font-semibold">Wholesale</th>
                <th className="py-2 pr-3 font-semibold">Client Retail</th>
                <th className="py-2 pr-3 font-semibold">Gross Margin</th>
                <th className="py-2 font-semibold text-right">Quick Top-Up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(summary?.rows ?? []).map((row) => (
                <tr key={row.businessId} className={cx(row.isMasterWorkspace && "bg-slate-50/70")}>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{row.name}</span>
                      {row.isMasterWorkspace && <Badge color="brand">Master Pool</Badge>}
                      {row.lowCreditAlert && <Badge color="amber">Low Credits</Badge>}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {[row.city, row.groupName, row.planCode].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 font-mono font-semibold text-slate-900">
                    {row.aiCredits.toLocaleString("en-IN")}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    {row.isMasterWorkspace ? (
                      <span className="text-slate-500">Agency HQ</span>
                    ) : (
                      <select
                        value={row.seatTier}
                        onChange={(e) =>
                          handleSeatTierChange(row.businessId, e.target.value as SeatTier, row.billingActive)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                      >
                        <option value="STARTER_SEAT">Starter Seat</option>
                        <option value="GROWTH_SEAT">Growth Seat</option>
                        <option value="ENTERPRISE_SEAT">Enterprise Seat</option>
                      </select>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-600">{fmtInr(row.wholesalePaise)}</td>
                  <td className="whitespace-nowrap py-2.5 pr-3 font-medium text-slate-900">
                    {fmtInr(row.retailPaise)}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-emerald-700">
                    {fmtInr(row.marginPaise)}
                  </td>
                  <td className="whitespace-nowrap py-2.5 text-right">
                    {!row.isMasterWorkspace && (
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={transferring}
                          onClick={() => handleTransfer("ALLOCATE", row.businessId, 50)}
                        >
                          +50 cr
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={transferring}
                          onClick={() => handleTransfer("ALLOCATE", row.businessId, 100)}
                        >
                          +100 cr
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Credit Transfer Audit Ledger */}
      <Card className="space-y-3 p-5">
        <h3 className="text-sm font-semibold text-slate-900">Recent Credit Allocation & Reclamation Ledger</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-semibold">Timestamp</th>
                <th className="py-2 pr-3 font-semibold">Direction</th>
                <th className="py-2 pr-3 font-semibold">Route</th>
                <th className="py-2 pr-3 font-semibold">Credits</th>
                <th className="py-2 font-semibold">Note / Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.state.transfers ?? []).map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap py-2 pr-3 text-slate-600">
                    {new Date(t.timestamp).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3">
                    <Badge color={t.direction === "ALLOCATE" ? "green" : "blue"}>{t.direction}</Badge>
                  </td>
                  <td className="py-2 pr-3 font-medium text-slate-900">
                    {t.sourceBusinessName} → {t.targetBusinessName}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 font-mono font-semibold text-slate-900">
                    {t.amount.toLocaleString("en-IN")}
                  </td>
                  <td className="py-2 text-slate-600">{t.note || t.actorName}</td>
                </tr>
              ))}
              {(data?.state.transfers.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No agency credit transfers recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
