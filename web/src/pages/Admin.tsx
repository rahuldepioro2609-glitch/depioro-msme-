import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Building2,
  ChevronRight,
  Cpu,
  CreditCard,
  ExternalLink,
  FileClock,
  Flag,
  LayoutDashboard,
  LifeBuoy,
  PackageCheck,
  Plug,
  Receipt,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Link } from "react-router-dom";
import { AdminControlPlaneCard } from "../components/AdminControlPlaneCard";
import { AdminAiMonitorCard } from "../components/AdminAiMonitorCard";
import { AdminFeatureFlagsCard } from "../components/AdminFeatureFlagsCard";
import { AdminOpsHealthCard } from "../components/AdminOpsHealthCard";
import { AdminRevenueMetricsCard } from "../components/AdminRevenueMetricsCard";
import { Logo } from "../components/Logo";
import {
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
} from "../components/ui";
import { api, patch, post, put } from "../lib/api";
import { dateIN, prettyPhone, rupees } from "../lib/format";
import type { AiCreditLedgerT, PaymentT, PlanCode, PlanT, SupportTicketT, TicketPriority, TicketStatus } from "../lib/types";

type Section =
  | "overview"
  | "control-plane"
  | "revenue-metrics"
  | "feature-flags"
  | "ai-monitor"
  | "ops-health"
  | "users"
  | "businesses"
  | "subscriptions"
  | "plans"
  | "credits"
  | "payments"
  | "transactions"
  | "support"
  | "ai-usage"
  | "integrations"
  | "settings"
  | "audit-logs";

const NAV: { id: Section; label: string; icon: React.ElementType }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "control-plane", label: "Control Plane", icon: ShieldAlert },
  { id: "revenue-metrics", label: "Revenue & AI Margin", icon: TrendingUp },
  { id: "feature-flags", label: "Feature Flags", icon: Flag },
  { id: "ai-monitor", label: "AI Cost Monitor", icon: Cpu },
  { id: "ops-health", label: "Ops Health", icon: Activity },
  { id: "users", label: "Users", icon: Users },
  { id: "businesses", label: "Businesses", icon: Building2 },
  { id: "subscriptions", label: "Subscriptions", icon: PackageCheck },
  { id: "plans", label: "Plans & Pricing", icon: CreditCard },
  { id: "credits", label: "AI Credits", icon: Sparkles },
  { id: "payments", label: "Payments", icon: Receipt },
  { id: "transactions", label: "Transactions", icon: Activity },
  { id: "support", label: "Support Tickets", icon: LifeBuoy },
  { id: "ai-usage", label: "AI Usage", icon: Cpu },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "settings", label: "System Settings", icon: Settings2 },
  { id: "audit-logs", label: "Audit Logs", icon: FileClock },
];

interface Overview {
  users: number;
  activeUsers: number;
  businesses: number;
  newBusinesses: number;
  postsWeek: number;
  pendingPosts: number;
  failedPosts: number;
  messagesWeek: number;
  failedMessages: number;
  ordersWeek: number;
  activeSubscriptions: number;
  mrrPaise: number;
  totalPaymentsPaise: number;
  totalPaymentsCount: number;
  creditsConsumed: number;
  aiUsageByModule: { reason: string; calls: number; credits: number }[];
  openTickets: number;
  recentAuditLogs: { id: string; action: string; targetType: string | null; createdAt: string; actor: { name: string | null; email: string | null; phone: string | null } | null }[];
}

interface AdminUserRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  emailVerified: boolean;
  role: "OWNER" | "ADMIN" | "SUPER_ADMIN";
  suspended: boolean;
  createdAt: string;
  _count: { businesses: number; supportTickets: number };
}

interface BusinessRow {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  phone: string;
  storeSlug: string;
  aiCredits: number;
  createdAt: string;
  owner: { id: string; name: string | null; phone: string | null; email: string | null };
  subscription: { id: string; status: string; billingCycle: string; plan: { code: PlanCode; name: string } } | null;
  googleConnected: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
  counts: { customers: number; products: number; orders: number; reviews: number; messages: number; posts: number };
}

interface BusinessDetail extends BusinessRow {
  aiLanguage: string;
  posts: { id: string; headline: string; status: string; approval: string; scheduledAt: string | null; publishedAt: string | null; createdAt: string }[];
  score: { score: number; createdAt: string } | null;
}

interface AdminSubRow {
  id: string;
  businessId: string;
  billingCycle: "MONTHLY" | "ANNUAL";
  status: "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELLED";
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  plan: PlanT;
  business: { id: string; name: string; city: string | null; aiCredits: number; owner: { name: string | null; phone: string | null; email: string | null } };
}

const PAGE = 20;

export function AdminPage() {
  const [section, setSection] = useState<Section>("overview");
  const overviewQ = useQuery({ queryKey: ["admin-overview"], queryFn: () => api<Overview>("/admin/overview"), refetchInterval: 60_000 });

  return (
    <div className="min-h-screen bg-[#F6F7FB]">
      <header className="bg-night-gradient sticky top-0 z-30 flex items-center gap-3 px-4 py-3 text-white sm:px-8">
        <Link to="/" className="rounded-full p-2 hover:bg-white/10" aria-label="Back to app">
          <ArrowLeft className="size-5" />
        </Link>
        <Logo size="sm" light />
        <span className="ml-auto rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">Super Admin Portal</span>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 lg:flex-row lg:px-8">
        {/* Sidebar / Mobile Tabs */}
        <aside className="lg:w-60 lg:shrink-0">
          <Card className="flex gap-1 overflow-x-auto p-2 lg:flex-col">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setSection(n.id)}
                className={cx(
                  "flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition sm:text-sm",
                  section === n.id ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                )}
              >
                <n.icon className="size-4 shrink-0" />
                <span>{n.label}</span>
              </button>
            ))}
          </Card>
        </aside>

        <main className="min-w-0 flex-1 space-y-5">
          {section === "overview" && <OverviewSection query={overviewQ} onNavigate={setSection} />}
          {section === "control-plane" && <AdminControlPlaneCard />}
          {section === "revenue-metrics" && <AdminRevenueMetricsCard />}
          {section === "feature-flags" && <AdminFeatureFlagsCard />}
          {section === "ai-monitor" && <AdminAiMonitorCard />}
          {section === "ops-health" && <AdminOpsHealthCard />}
          {section === "users" && <UsersSection />}
          {section === "businesses" && <BusinessesSection />}
          {section === "subscriptions" && <SubscriptionsSection />}
          {section === "plans" && <PlansSection />}
          {section === "credits" && <CreditsSection />}
          {section === "payments" && <PaymentsSection />}
          {section === "transactions" && <TransactionsSection />}
          {section === "support" && <SupportAdminSection />}
          {section === "ai-usage" && <AiUsageSection overview={overviewQ.data} />}
          {section === "integrations" && <IntegrationsSection />}
          {section === "settings" && <SettingsAdminSection />}
          {section === "audit-logs" && <AuditLogsSection />}
        </main>
      </div>
    </div>
  );
}

// 1. Overview
function OverviewSection({ query, onNavigate }: { query: ReturnType<typeof useQuery<Overview>>; onNavigate: (s: Section) => void }) {
  if (query.isLoading) return <Spinner />;
  if (query.error || !query.data) return <p className="text-sm text-red-600">{errorText(query.error)}</p>;
  const o = query.data;
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900">Platform Overview</h1>
        <Badge color="brand">Live Metrics</Badge>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Monthly Recurring Revenue" value={rupees(o.mrrPaise, { decimals: false })} hint={`${o.activeSubscriptions} active subscriptions`} tone="brand" />
        <StatCard label="Total Payments Collected" value={rupees(o.totalPaymentsPaise, { decimals: false })} hint={`${o.totalPaymentsCount} successful payments`} tone="got" />
        <StatCard label="Users & Businesses" value={`${o.users} / ${o.businesses}`} hint={`${o.activeUsers} active users · ${o.newBusinesses} new biz (7d)`} />
        <StatCard label="Open Support Tickets" value={String(o.openTickets)} hint={`${o.creditsConsumed} AI credits used (30d)`} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">AI Usage by Module (30d)</h2>
            <Button size="sm" variant="ghost" onClick={() => onNavigate("ai-usage")}>
              View all
            </Button>
          </div>
          {o.aiUsageByModule.length === 0 ? (
            <p className="text-sm text-slate-500">No AI credit consumption recorded in the last 30 days.</p>
          ) : (
            <div className="space-y-2.5 text-sm">
              {o.aiUsageByModule.slice(0, 6).map((m) => (
                <div key={m.reason} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                  <span className="font-medium text-slate-700">{m.reason}</span>
                  <span className="text-xs font-bold text-slate-900">
                    {m.calls} calls · {m.credits} credits
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Recent Audit Activity</h2>
            <Button size="sm" variant="ghost" onClick={() => onNavigate("audit-logs")}>
              View logs
            </Button>
          </div>
          {o.recentAuditLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No audit events yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {o.recentAuditLogs.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="truncate font-semibold text-slate-800">{l.action}</span>
                  <span className="shrink-0 text-slate-400">{dateIN(l.createdAt, true)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

// 2. Users
function UsersSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const [page, setPage] = useState(0);

  const listQ = useQuery({
    queryKey: ["admin-users", search, page],
    queryFn: () => api<{ total: number; rows: AdminUserRow[] }>(`/admin/users?take=${PAGE}&skip=${page * PAGE}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });

  async function updateUser(id: string, body: { suspended?: boolean; role?: string }) {
    try {
      await patch(`/admin/users/${id}`, body);
      toast("User updated");
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold text-slate-900">Users ({listQ.data?.total ?? 0})</h2>
        <label className="relative w-full sm:ml-auto sm:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            className="pl-9"
            value={q}
            placeholder="Search name, email or phone"
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      {listQ.isLoading ? (
        <Spinner />
      ) : !listQ.data?.rows.length ? (
        <EmptyState icon={<Users className="size-6" />} title="No users found" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Contact</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Businesses</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {listQ.data.rows.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{u.name || "Unnamed"}</td>
                  <td className="py-2.5 pr-3 text-xs text-slate-600">{u.email || prettyPhone(u.phone)}</td>
                  <td className="py-2.5 pr-3">
                    <Select
                      value={u.role}
                      onChange={(e) => updateUser(u.id, { role: e.target.value })}
                      className="w-36 py-1 text-xs"
                    >
                      <option value="OWNER">OWNER</option>
                      <option value="ADMIN">ADMIN</option>
                      <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                    </Select>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{u._count.businesses}</td>
                  <td className="py-2.5 pr-3">
                    <Badge color={u.suspended ? "red" : "green"}>{u.suspended ? "Suspended" : "Active"}</Badge>
                  </td>
                  <td className="py-2.5 text-right">
                    <Button
                      size="sm"
                      variant={u.suspended ? "secondary" : "danger"}
                      onClick={() => updateUser(u.id, { suspended: !u.suspended })}
                    >
                      {u.suspended ? "Reactivate" : "Suspend"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// 3. Businesses
function BusinessesSection() {
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["admin-businesses", search, page],
    queryFn: () => api<{ total: number; rows: BusinessRow[] }>(`/admin/businesses?take=${PAGE}&skip=${page * PAGE}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });

  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE));

  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold">Businesses ({list.data?.total ?? 0})</h2>
        <label className="relative w-full sm:ml-auto sm:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            className="pl-9"
            value={q}
            placeholder="Name, city or phone"
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      {list.isLoading ? (
        <Spinner />
      ) : !list.data?.rows.length ? (
        <EmptyState icon={<Search className="size-6" />} title="No business found" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.data.rows.map((b) => (
            <li key={b.id}>
              <button onClick={() => setOpen(b.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{b.name}</span>
                    <Badge color="brand">{b.subscription?.plan?.name ?? "Free"}</Badge>
                    <Badge color="gray">{b.aiCredits} credits</Badge>
                  </span>
                  <span className="block truncate text-xs text-slate-500">{[b.category, b.city, prettyPhone(b.phone)].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {b.counts.posts} posts · {b.counts.messages} messages · {b.counts.orders} orders · joined {dateIN(b.createdAt)}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          Page {page + 1} of {pages}
          <Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      {open && <BusinessDetailModal id={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function BusinessDetailModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: b, error } = useQuery({ queryKey: ["admin-business", id], queryFn: () => api<BusinessDetail>(`/admin/businesses/${id}`) });
  return (
    <Modal open onClose={onClose} title={b?.name ?? "Business"}>
      {error ? (
        <p className="text-sm text-red-600">{errorText(error)}</p>
      ) : !b ? (
        <Spinner />
      ) : (
        <div className="space-y-4 text-sm">
          <div className="text-slate-600">
            <p>{[b.category, b.city].filter(Boolean).join(" · ") || "No category or city"}</p>
            <p>
              {b.owner.name ? `${b.owner.name} · ` : ""}
              {b.owner.email || prettyPhone(b.owner.phone)}
            </p>
            <p>
              Plan: <strong>{b.subscription?.plan?.name ?? "Free"}</strong> · AI Credits: <strong>{b.aiCredits}</strong> · Google Score:{" "}
              {b.score ? `${b.score.score}%` : "not checked"}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {(["posts", "reviews", "messages", "customers", "products", "orders"] as const).map((k) => (
              <div key={k} className="rounded-xl bg-slate-50 p-2">
                <dd className="text-lg font-bold">{b.counts[k]}</dd>
                <dt className="text-xs capitalize text-slate-500">{k === "posts" ? "posted" : k}</dt>
              </div>
            ))}
          </dl>
          <a href={`/s/${b.storeSlug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700">
            Open website <ExternalLink className="size-4" />
          </a>
        </div>
      )}
    </Modal>
  );
}

// 4. Subscriptions
function SubscriptionsSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());

  const subsQ = useQuery({
    queryKey: ["admin-subscriptions", search],
    queryFn: () => api<{ total: number; rows: AdminSubRow[] }>(`/admin/subscriptions?take=50&q=${encodeURIComponent(search)}`),
  });

  async function updateSub(id: string, body: { planCode?: PlanCode; status?: string }) {
    try {
      await patch(`/admin/subscriptions/${id}`, body);
      toast("Subscription updated");
      await qc.invalidateQueries({ queryKey: ["admin-subscriptions"] });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold">Subscriptions ({subsQ.data?.total ?? 0})</h2>
        <label className="relative w-full sm:ml-auto sm:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search business or plan" />
        </label>
      </div>
      {subsQ.isLoading ? (
        <Spinner />
      ) : !subsQ.data?.rows.length ? (
        <EmptyState icon={<PackageCheck className="size-6" />} title="No subscriptions found" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                <th className="py-2 pr-3">Business</th>
                <th className="py-2 pr-3">Plan</th>
                <th className="py-2 pr-3">Cycle</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Period End</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subsQ.data.rows.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{s.business.name}</td>
                  <td className="py-2.5 pr-3">
                    <Select value={s.plan.code} onChange={(e) => updateSub(s.id, { planCode: e.target.value as PlanCode })} className="w-40 py-1 text-xs">
                      <option value="FREE">Free</option>
                      <option value="STARTER">Starter</option>
                      <option value="PROFESSIONAL">Professional</option>
                      <option value="BUSINESS">Business</option>
                    </Select>
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-slate-600">{s.billingCycle}</td>
                  <td className="py-2.5 pr-3">
                    <Select value={s.status} onChange={(e) => updateSub(s.id, { status: e.target.value })} className="w-32 py-1 text-xs">
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="TRIALING">TRIALING</option>
                      <option value="PAST_DUE">PAST_DUE</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </Select>
                  </td>
                  <td className="py-2.5 text-xs text-slate-500">{dateIN(s.currentPeriodEnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// 5. Plans & Pricing
function PlansSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<PlanT | null>(null);
  const [saving, setSaving] = useState(false);

  const plansQ = useQuery({ queryKey: ["admin-plans"], queryFn: () => api<PlanT[]>("/admin/plans") });

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await put(`/admin/plans/${editing.id}`, {
        name: editing.name,
        tagline: editing.tagline,
        monthlyPrice: Number(editing.monthlyPrice),
        annualPrice: Number(editing.annualPrice),
        monthlyCredits: Number(editing.monthlyCredits),
        maxBusinesses: Number(editing.maxBusinesses),
        active: editing.active,
      });
      toast(`${editing.name} plan updated`);
      setEditing(null);
      await qc.invalidateQueries({ queryKey: ["admin-plans"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 text-lg font-bold">Plans & Pricing</h2>
      {plansQ.isLoading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(plansQ.data ?? []).map((p) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">
                    {p.name} ({p.code})
                  </h3>
                  <p className="text-xs text-slate-500">{p.tagline}</p>
                </div>
                <Badge color={p.active ? "green" : "gray"}>{p.active ? "Active" : "Hidden"}</Badge>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                <div>Monthly: <strong>{rupees(p.monthlyPrice, { decimals: false })}</strong></div>
                <div>Annual: <strong>{rupees(p.annualPrice, { decimals: false })}</strong></div>
                <div>Credits/mo: <strong>{p.monthlyCredits}</strong></div>
                <div>Max Businesses: <strong>{p.maxBusinesses}</strong></div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <span className="text-slate-500">{p._count?.subscriptions ?? 0} subscribers</span>
                <Button size="sm" variant="secondary" onClick={() => setEditing(p)}>
                  Edit Pricing & Limits
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit ${editing?.name ?? "Plan"}`}>
        {editing && (
          <form onSubmit={savePlan} className="space-y-3">
            <Field label="Plan Name">
              <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required />
            </Field>
            <Field label="Tagline">
              <Input value={editing.tagline} onChange={(e) => setEditing({ ...editing, tagline: e.target.value })} required />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Monthly Price (paise)">
                <Input type="number" min={0} value={editing.monthlyPrice} onChange={(e) => setEditing({ ...editing, monthlyPrice: Number(e.target.value) })} />
              </Field>
              <Field label="Annual Price (paise)">
                <Input type="number" min={0} value={editing.annualPrice} onChange={(e) => setEditing({ ...editing, annualPrice: Number(e.target.value) })} />
              </Field>
              <Field label="Monthly AI Credits">
                <Input type="number" min={0} value={editing.monthlyCredits} onChange={(e) => setEditing({ ...editing, monthlyCredits: Number(e.target.value) })} />
              </Field>
              <Field label="Max Businesses">
                <Input type="number" min={1} value={editing.maxBusinesses} onChange={(e) => setEditing({ ...editing, maxBusinesses: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-sm font-medium text-slate-700">Plan Active</span>
              <Toggle checked={editing.active} onChange={(v) => setEditing({ ...editing, active: v })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                Save Plan
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}

// 6. AI Credits
function CreditsSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const [businessId, setBusinessId] = useState("");
  const [delta, setDelta] = useState("100");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const creditsQ = useQuery({
    queryKey: ["admin-credits"],
    queryFn: () =>
      api<{ total: number; ledger: AiCreditLedgerT[]; summary: { granted: number; consumed: number; refunded: number } }>("/admin/credits?take=40"),
  });
  const bizQ = useQuery({
    queryKey: ["admin-businesses-mini"],
    queryFn: () => api<{ rows: BusinessRow[] }>("/admin/businesses?take=50"),
  });

  async function handleAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!businessId) return;
    setSaving(true);
    try {
      await post("/admin/credits/adjust", { businessId, delta: Number(delta), note: note || undefined });
      toast("Credits adjusted");
      setNote("");
      await qc.invalidateQueries({ queryKey: ["admin-credits"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {creditsQ.data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Total Credits Granted" value={String(creditsQ.data.summary.granted)} tone="got" />
          <StatCard label="Total Credits Consumed" value={String(creditsQ.data.summary.consumed)} tone="brand" />
          <StatCard label="Auto-Refunded on Failure" value={String(creditsQ.data.summary.refunded)} />
        </div>
      )}

      <Card className="p-5">
        <h2 className="mb-3 font-bold text-slate-900">Manual Credit Adjustment</h2>
        <form onSubmit={handleAdjust} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Select value={businessId} onChange={(e) => setBusinessId(e.target.value)} required>
            <option value="">Select business...</option>
            {(bizQ.data?.rows ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.aiCredits} cr)
              </option>
            ))}
          </Select>
          <Input type="number" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="+100 or -50" required />
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason / note" />
          <Button type="submit" loading={saving}>
            Apply Adjustment
          </Button>
        </form>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 font-bold text-slate-900">Global AI Credit Ledger</h2>
        {creditsQ.isLoading ? (
          <Spinner />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <th className="py-2 pr-3">Business</th>
                  <th className="py-2 pr-3">Reason</th>
                  <th className="py-2 pr-3">Delta</th>
                  <th className="py-2 pr-3">Balance</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(creditsQ.data?.ledger ?? []).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 font-medium">{l.business?.name ?? l.businessId}</td>
                    <td className="py-2 pr-3 text-xs text-slate-600">{l.reason}</td>
                    <td className={cx("py-2 pr-3 font-bold", l.delta >= 0 ? "text-emerald-600" : "text-slate-700")}>
                      {l.delta >= 0 ? `+${l.delta}` : l.delta}
                    </td>
                    <td className="py-2 pr-3">{l.balanceAfter}</td>
                    <td className="py-2 text-xs text-slate-500">{dateIN(l.createdAt, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// 7. Payments
function PaymentsSection() {
  const payQ = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () =>
      api<{
        total: number;
        rows: (PaymentT & { business: { name: string }; subscription: { plan: { name: string }; billingCycle: string } | null })[];
        summary: { paidAmountPaise: number; paidCount: number; failedCount: number };
      }>("/admin/payments?take=50"),
  });

  if (payQ.isLoading) return <Spinner />;
  const data = payQ.data;
  return (
    <div className="space-y-5">
      {data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Revenue Collected" value={rupees(data.summary.paidAmountPaise)} tone="got" />
          <StatCard label="Successful Payments" value={String(data.summary.paidCount)} />
          <StatCard label="Failed Payments" value={String(data.summary.failedCount)} />
        </div>
      )}
      <Card className="p-5">
        <h2 className="mb-3 font-bold">Payments ({data?.total ?? 0})</h2>
        {!data?.rows.length ? (
          <EmptyState icon={<Receipt className="size-6" />} title="No payments recorded yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <th className="py-2 pr-3">Business</th>
                  <th className="py-2 pr-3">Invoice</th>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-medium">{p.business.name}</td>
                    <td className="py-2.5 pr-3 font-mono text-xs">{p.invoiceNumber ?? p.razorpayOrderId ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{p.provider}</td>
                    <td className="py-2.5 pr-3 font-bold">{rupees(p.amount)}</td>
                    <td className="py-2.5 pr-3">
                      <Badge color={p.status === "PAID" ? "green" : p.status === "FAILED" ? "red" : "amber"}>{p.status}</Badge>
                    </td>
                    <td className="py-2.5 text-xs text-slate-500">{dateIN(p.paidAt ?? p.createdAt, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// 8. Transactions
function TransactionsSection() {
  const payQ = useQuery({ queryKey: ["admin-payments"], queryFn: () => api<{ rows: (PaymentT & { business: { name: string } })[] }>("/admin/payments?take=30") });
  const credQ = useQuery({ queryKey: ["admin-credits"], queryFn: () => api<{ ledger: AiCreditLedgerT[] }>("/admin/credits?take=30") });

  if (payQ.isLoading || credQ.isLoading) return <Spinner />;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="mb-3 font-bold">Latest Payment Transactions</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {(payQ.data?.rows ?? []).map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-semibold">{p.business.name}</p>
                <p className="text-xs text-slate-500">{p.notes || p.provider}</p>
              </div>
              <div className="text-right">
                <p className="font-bold">{rupees(p.amount)}</p>
                <Badge color={p.status === "PAID" ? "green" : "amber"}>{p.status}</Badge>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-5">
        <h2 className="mb-3 font-bold">Latest Credit Transactions</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {(credQ.data?.ledger ?? []).map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-semibold">{c.business?.name ?? "Business"}</p>
                <p className="text-xs text-slate-500">{c.reason}</p>
              </div>
              <div className="text-right">
                <p className={cx("font-bold", c.delta >= 0 ? "text-emerald-600" : "text-slate-700")}>
                  {c.delta >= 0 ? `+${c.delta}` : c.delta} cr
                </p>
                <p className="text-xs text-slate-400">Bal: {c.balanceAfter}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// 9. Support Tickets (Admin)
function SupportAdminSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);

  const listQ = useQuery({
    queryKey: ["admin-support", statusFilter],
    queryFn: () => api<SupportTicketT[]>(`/admin/support${statusFilter ? `?status=${statusFilter}` : ""}`),
  });

  const activeId = selectedId ?? listQ.data?.[0]?.id ?? null;
  const detailQ = useQuery({
    queryKey: ["admin-support-detail", activeId],
    queryFn: () => api<SupportTicketT>(`/admin/support/${activeId}`),
    enabled: Boolean(activeId),
  });

  async function updateTicket(body: { status?: TicketStatus; priority?: TicketPriority }) {
    if (!activeId) return;
    try {
      await patch(`/admin/support/${activeId}`, body);
      toast("Ticket updated");
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-support"] }), qc.invalidateQueries({ queryKey: ["admin-support-detail", activeId] })]);
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !reply.trim()) return;
    setSending(true);
    try {
      await post(`/admin/support/${activeId}/messages`, { body: reply.trim(), isInternal });
      setReply("");
      setIsInternal(false);
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-support"] }), qc.invalidateQueries({ queryKey: ["admin-support-detail", activeId] })]);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSending(false);
    }
  }

  const active = detailQ.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Support Desk</h2>
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-48">
          <option value="">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="WAITING_FOR_CUSTOMER">WAITING_FOR_CUSTOMER</option>
          <option value="RESOLVED">RESOLVED</option>
          <option value="CLOSED">CLOSED</option>
        </Select>
      </div>

      {listQ.isLoading ? (
        <Spinner />
      ) : !listQ.data?.length ? (
        <Card>
          <EmptyState icon={<LifeBuoy className="size-6" />} title="No support tickets" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="max-h-[580px] divide-y divide-slate-100 overflow-y-auto">
            {listQ.data.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={cx("w-full px-4 py-3 text-left hover:bg-slate-50", activeId === t.id && "bg-brand-50/60")}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-brand-700">{t.ticketNumber}</span>
                  <Badge color={t.status === "RESOLVED" || t.status === "CLOSED" ? "green" : "amber"}>{t.status}</Badge>
                </div>
                <p className="mt-1 line-clamp-1 text-sm font-semibold">{t.subject}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {t.user?.name || t.user?.email || t.user?.phone} · {t.priority}
                </p>
              </button>
            ))}
          </Card>

          <Card className="p-5 lg:col-span-2">
            {detailQ.isLoading || !active ? (
              <Spinner />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <p className="font-mono text-xs font-bold text-brand-700">{active.ticketNumber}</p>
                    <h3 className="text-base font-bold">{active.subject}</h3>
                  </div>
                  <div className="flex gap-2">
                    <Select value={active.priority} onChange={(e) => updateTicket({ priority: e.target.value as TicketPriority })} className="w-28 py-1 text-xs">
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="URGENT">URGENT</option>
                    </Select>
                    <Select value={active.status} onChange={(e) => updateTicket({ status: e.target.value as TicketStatus })} className="w-40 py-1 text-xs">
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="WAITING_FOR_CUSTOMER">WAITING_FOR_CUSTOMER</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="CLOSED">CLOSED</option>
                    </Select>
                  </div>
                </div>

                <div className="max-h-72 space-y-2.5 overflow-y-auto">
                  {(active.messages ?? []).map((m) => (
                    <div
                      key={m.id}
                      className={cx(
                        "rounded-xl p-3 text-sm",
                        m.isInternal ? "border border-amber-200 bg-amber-50" : m.isAdmin ? "border border-brand-200 bg-brand-50/50" : "bg-slate-50",
                      )}
                    >
                      <div className="mb-1 flex justify-between text-xs text-slate-500">
                        <span className="font-bold">
                          {m.isInternal ? "Internal Note (Hidden from customer)" : m.isAdmin ? "Admin Reply" : "Customer"}
                        </span>
                        <span>{dateIN(m.createdAt, true)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-800">{m.body}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={sendReply} className="space-y-2 border-t border-slate-100 pt-3">
                  <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write reply or internal note..." className="min-h-20" required />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
                      Internal note only
                    </label>
                    <Button type="submit" loading={sending}>
                      <Send className="size-4" /> {isInternal ? "Save Note" : "Send Reply"}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

// 10. AI Usage
function AiUsageSection({ overview }: { overview?: Overview }) {
  const settingsQ = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<{ creditCosts: Record<string, number> }>("/admin/settings") });
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card className="p-5">
        <h2 className="mb-3 font-bold">30-Day AI Consumption by Operation</h2>
        {!overview?.aiUsageByModule.length ? (
          <p className="text-sm text-slate-500">No AI operations logged yet.</p>
        ) : (
          <div className="space-y-2 text-sm">
            {overview.aiUsageByModule.map((m) => (
              <div key={m.reason} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                <span className="font-semibold">{m.reason}</span>
                <span>
                  {m.calls} calls · <strong>{m.credits} credits</strong>
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="mb-3 font-bold">Active Credit Cost Matrix</h2>
        <div className="divide-y divide-slate-100 text-sm">
          {Object.entries(settingsQ.data?.creditCosts ?? {}).map(([k, v]) => (
            <div key={k} className="flex justify-between py-2">
              <span className="text-slate-600">{k}</span>
              <span className="font-bold">{v} credits</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// 11. Integrations
function IntegrationsSection() {
  const intQ = useQuery({
    queryKey: ["admin-integrations"],
    queryFn: () => api<{ services: { key: string; name: string; configured: boolean; detail: string }[] }>("/admin/integrations"),
  });
  if (intQ.isLoading) return <Spinner />;
  return (
    <Card className="p-5">
      <h2 className="mb-4 text-lg font-bold">Platform Integrations</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(intQ.data?.services ?? []).map((s) => (
          <div key={s.key} className="flex items-start justify-between rounded-2xl border border-slate-200 p-4">
            <div>
              <h3 className="font-bold text-slate-900">{s.name}</h3>
              <p className="mt-1 text-xs text-slate-500">{s.detail}</p>
            </div>
            <Badge color={s.configured ? "green" : "amber"}>{s.configured ? "Connected" : "Fallback / Sandbox"}</Badge>
          </div>
        ))}
      </div>
    </Card>
  );
}

// 12. System Settings
function SettingsAdminSection() {
  const qc = useQueryClient();
  const toast = useToast();
  const settingsQ = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () =>
      api<{
        creditCosts: Record<string, number>;
        platform: { maintenanceMode: boolean; announcementBanner: string; supportEmail: string; defaultFreeCredits: number };
      }>("/admin/settings"),
  });

  const [costs, setCosts] = useState<Record<string, number> | null>(null);
  const [platform, setPlatform] = useState<{ maintenanceMode: boolean; announcementBanner: string; supportEmail: string; defaultFreeCredits: number } | null>(null);
  const [saving, setSaving] = useState(false);

  const curCosts = costs ?? settingsQ.data?.creditCosts ?? {};
  const curPlatform = platform ?? settingsQ.data?.platform;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await put("/admin/settings", { creditCosts: curCosts, platform: curPlatform });
      toast("System settings saved");
      await qc.invalidateQueries({ queryKey: ["admin-settings"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSaving(false);
    }
  }

  if (settingsQ.isLoading || !curPlatform) return <Spinner />;

  return (
    <Card className="p-5">
      <h2 className="mb-4 text-lg font-bold">System Settings & Credit Costs</h2>
      <form onSubmit={save} className="space-y-6">
        <div>
          <h3 className="mb-2 text-sm font-bold text-slate-800">AI Credit Cost Per Operation</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.entries(curCosts).map(([k, v]) => (
              <Field key={k} label={k}>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={v}
                  onChange={(e) => setCosts({ ...curCosts, [k]: Number(e.target.value) })}
                />
              </Field>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-bold text-slate-800">Platform Configuration</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Support Email">
              <Input
                type="email"
                value={curPlatform.supportEmail}
                onChange={(e) => setPlatform({ ...curPlatform, supportEmail: e.target.value })}
              />
            </Field>
            <Field label="Default Free Credits">
              <Input
                type="number"
                min={0}
                value={curPlatform.defaultFreeCredits}
                onChange={(e) => setPlatform({ ...curPlatform, defaultFreeCredits: Number(e.target.value) })}
              />
            </Field>
          </div>
          <Field label="Announcement Banner">
            <Input
              value={curPlatform.announcementBanner}
              onChange={(e) => setPlatform({ ...curPlatform, announcementBanner: e.target.value })}
              placeholder="Optional banner message"
            />
          </Field>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
            <span className="text-sm font-medium text-slate-700">Maintenance Mode</span>
            <Toggle checked={curPlatform.maintenanceMode} onChange={(v) => setPlatform({ ...curPlatform, maintenanceMode: v })} />
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            Save Settings
          </Button>
        </div>
      </form>
    </Card>
  );
}

// 13. Audit Logs
function AuditLogsSection() {
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const logsQ = useQuery({
    queryKey: ["admin-audit-logs", search],
    queryFn: () =>
      api<{
        total: number;
        rows: { id: string; action: string; targetType: string | null; targetId: string | null; createdAt: string; actor: { name: string | null; email: string | null; phone: string | null } | null }[];
      }>(`/admin/audit-logs?take=50&q=${encodeURIComponent(search)}`),
  });

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold">Audit Logs ({logsQ.data?.total ?? 0})</h2>
        <label className="relative w-full sm:ml-auto sm:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search action or target" />
        </label>
      </div>
      {logsQ.isLoading ? (
        <Spinner />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(logsQ.data?.rows ?? []).map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 font-mono text-xs font-semibold text-slate-800">{l.action}</td>
                  <td className="py-2 pr-3 text-xs text-slate-600">{l.actor?.name || l.actor?.email || l.actor?.phone || "System"}</td>
                  <td className="py-2 pr-3 text-xs text-slate-500">{l.targetType ? `${l.targetType} (${l.targetId?.slice(-6) ?? ""})` : "—"}</td>
                  <td className="py-2 text-xs text-slate-500">{dateIN(l.createdAt, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
