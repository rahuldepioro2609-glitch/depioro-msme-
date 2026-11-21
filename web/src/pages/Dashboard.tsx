import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, BellRing, BookOpen, FilePlus2, MessageCircle, Share2, ShoppingBag, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { SalesChart } from "../components/SalesChart";
import { Badge, Button, Card, PageHeader, Spinner, StatCard, errorText, useToast } from "../components/ui";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { rupees, timeAgo } from "../lib/format";
import type { Customer, Festival, Invoice, LedgerEntry } from "../lib/types";

interface Dashboard {
  toCollect: number;
  dueCustomersCount: number;
  toPay: number;
  todaySales: number;
  todayBills: number;
  monthSales: number;
  monthCollected: number;
  monthBills: number;
  unpaidBills: number;
  newOrders: number;
  messagesToday: number;
  dueCustomers: Customer[];
  recentEntries: (LedgerEntry & { customer: { name: string } })[];
  recentInvoices: Invoice[];
  lowStock: { id: string; name: string; stock: number; unit: string }[];
  salesLast7Days: { date: string; total: number }[];
}

export function DashboardPage() {
  const business = useBusiness();
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dashboard>("/reports/dashboard") });
  const remindAll = useMutation({
    mutationFn: () => post<{ checked: number; whatsapp: number; calls: number; failed: number }>("/automations/PAYMENT_REMINDER/run"),
    onSuccess: (r) => {
      toast(`Reminders sent: ${r.whatsapp} WhatsApp, ${r.calls} calls${r.failed ? `, ${r.failed} failed` : ""}`);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const storeShare = `https://wa.me/?text=${encodeURIComponent(`${business.name} ab online hai! 🛍️ Order karein: ${location.origin}/s/${business.storeSlug}`)}`;

  return (
    <>
      <PageHeader
        title={`${greet}${user?.name ? `, ${user.name.split(" ")[0]}` : ""} 👋`}
        subtitle={`${business.name} ka aaj ka hisaab`}
        actions={
          <>
            <Link to="/bills/new">
              <Button>
                <FilePlus2 className="size-4" /> New bill
              </Button>
            </Link>
            <Link to="/khata">
              <Button variant="secondary">
                <BookOpen className="size-4" /> Khata entry
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="You'll get (Lena hai)" value={rupees(data.toCollect)} tone="got" hint={`${data.dueCustomersCount} customers`} icon={<ArrowDownLeft className="size-4" />} />
        <StatCard label="You'll give (Dena hai)" value={rupees(data.toPay)} tone="gave" hint="Advance from customers" icon={<ArrowUpRight className="size-4" />} />
        <StatCard label="Today's sales" value={rupees(data.todaySales)} hint={`${data.todayBills} bills`} />
        <StatCard label="This month" value={rupees(data.monthSales)} hint={`${data.monthBills} bills · ${rupees(data.monthCollected)} collected`} />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <button
          onClick={() => remindAll.mutate()}
          disabled={remindAll.isPending}
          className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-left transition hover:bg-emerald-100 disabled:opacity-60"
        >
          <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <BellRing className="size-5" />
          </div>
          <div>
            <p className="font-semibold text-emerald-900">{remindAll.isPending ? "Sending…" : "Remind all dues"}</p>
            <p className="text-xs text-emerald-700">WhatsApp + auto call to customers with dues</p>
          </div>
        </button>
        <Link to="/orders" className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 transition hover:bg-amber-100">
          <div className="flex size-10 items-center justify-center rounded-xl bg-amber-500 text-white">
            <ShoppingBag className="size-5" />
          </div>
          <div>
            <p className="font-semibold text-amber-900">{data.newOrders} new online orders</p>
            <p className="text-xs text-amber-700">From your online store</p>
          </div>
        </Link>
        <a href={storeShare} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4 transition hover:bg-brand-100">
          <div className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Share2 className="size-5" />
          </div>
          <div>
            <p className="font-semibold text-brand-900">Share store on WhatsApp</p>
            <p className="text-xs text-brand-700">Get more online orders</p>
          </div>
        </a>
      </div>

      <AiCard />

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Sales, last 7 days</h2>
              <p className="text-xs text-slate-500">Bill totals per day</p>
            </div>
            <Badge color="brand">
              <MessageCircle className="size-3" /> {data.messagesToday} messages today
            </Badge>
          </div>
          <SalesChart data={data.salesLast7Days} />
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Top dues</h2>
            <Link to="/khata" className="text-sm font-medium text-brand-600 hover:underline">
              See all
            </Link>
          </div>
          {data.dueCustomers.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No pending dues 🎉</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.dueCustomers.map((c) => (
                <li key={c.id}>
                  <Link to={`/khata/${c.id}`} className="flex items-center justify-between py-2.5 hover:opacity-80">
                    <div>
                      <p className="text-sm font-medium">{c.name}</p>
                      <p className="text-xs text-slate-500">{c.lastReminderAt ? `Reminded ${timeAgo(c.lastReminderAt)}` : "Not reminded yet"}</p>
                    </div>
                    <span className="text-sm font-semibold text-got">{rupees(c.balance)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Recent bills</h2>
            <Link to="/bills" className="text-sm font-medium text-brand-600 hover:underline">
              See all
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {data.recentInvoices.map((inv) => (
              <li key={inv.id}>
                <Link to={`/bills/${inv.id}`} className="flex items-center justify-between py-2.5 hover:opacity-80">
                  <div>
                    <p className="text-sm font-medium">{inv.customerName}</p>
                    <p className="text-xs text-slate-500">
                      {inv.number} · {timeAgo(inv.date)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">{rupees(inv.total)}</p>
                    <StatusBadge status={inv.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          {data.lowStock.length > 0 && (
            <Card className="border-amber-200 p-5">
              <h2 className="mb-2 flex items-center gap-2 font-semibold text-amber-800">
                <AlertTriangle className="size-4" /> Low stock
              </h2>
              <ul className="space-y-1.5">
                {data.lowStock.map((p) => (
                  <li key={p.id} className="flex justify-between text-sm">
                    <span>{p.name}</span>
                    <span className="font-semibold text-amber-700">
                      {p.stock} {p.unit} left
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Recent khata activity</h2>
            <ul className="divide-y divide-slate-100">
              {data.recentEntries.map((e) => (
                <li key={e.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-sm font-medium">{e.customer.name}</p>
                    <p className="text-xs text-slate-500">
                      {e.note || (e.type === "GAVE" ? "Udhaar diya" : "Payment mila")} · {timeAgo(e.date)}
                    </p>
                  </div>
                  <span className={e.type === "GAVE" ? "text-sm font-semibold text-gave" : "text-sm font-semibold text-got"}>
                    {e.type === "GAVE" ? "−" : "+"}
                    {rupees(e.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

function AiCard() {
  const { data: festivals } = useQuery({ queryKey: ["ai-festivals"], queryFn: () => api<Festival[]>("/ai/festivals"), staleTime: 3600_000 });
  const { data: google } = useQuery({ queryKey: ["ai-google"], queryFn: () => api<{ latest: { score: number } | null }>("/ai/google") });
  const next = festivals?.[0];
  return (
    <div className="mt-4 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-brand-600 to-violet-600 p-5 text-white">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3 lg:w-64">
          <div className="flex size-11 items-center justify-center rounded-xl bg-white/15">
            <Sparkles className="size-5" />
          </div>
          <div>
            <p className="font-bold">Depioro AI</p>
            <p className="text-xs text-white/75">Aapka AI marketing assistant</p>
          </div>
        </div>
        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <Link to={next ? `/ai?tab=posts&occasion=${encodeURIComponent(next.name)}&kind=FESTIVAL` : "/ai?tab=posts"} className="rounded-xl bg-white/10 p-3 transition hover:bg-white/20">
            <p className="text-xs text-white/70">Next festival</p>
            <p className="font-semibold">{next ? `${next.name} · ${next.daysLeft === 0 ? "today" : `${next.daysLeft} days`}` : "Plan posts"}</p>
            <p className="mt-1 text-xs text-white/80">Create posts with AI →</p>
          </Link>
          <Link to="/ai?tab=google" className="rounded-xl bg-white/10 p-3 transition hover:bg-white/20">
            <p className="text-xs text-white/70">Google profile score</p>
            <p className="font-semibold">{google?.latest ? `${google.latest.score}/100` : "Not checked yet"}</p>
            <p className="mt-1 text-xs text-white/80">{google?.latest ? "See how to improve →" : "Check now →"}</p>
          </Link>
          <Link to="/ai" className="rounded-xl bg-white/10 p-3 transition hover:bg-white/20">
            <p className="text-xs text-white/70">Ask anything</p>
            <p className="font-semibold">"Is mahine kitni sale hui?"</p>
            <p className="mt-1 text-xs text-white/80">Open AI assistant →</p>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: Invoice["status"] }) {
  const map = { PAID: ["green", "Paid"], PARTIAL: ["amber", "Partial"], UNPAID: ["red", "Unpaid"], CANCELLED: ["gray", "Cancelled"] } as const;
  const [color, label] = map[status];
  return <Badge color={color}>{label}</Badge>;
}
