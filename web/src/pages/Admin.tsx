import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, ExternalLink, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../components/Logo";
import { Badge, Button, Card, EmptyState, Input, Modal, Spinner, StatCard, errorText } from "../components/ui";
import { api } from "../lib/api";
import { dateIN, prettyPhone } from "../lib/format";

interface Overview {
  users: number;
  businesses: number;
  newBusinesses: number;
  postsWeek: number;
  pendingPosts: number;
  failedPosts: number;
  messagesWeek: number;
  failedMessages: number;
  ordersWeek: number;
}

interface Row {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  phone: string;
  storeSlug: string;
  createdAt: string;
  owner: { name: string | null; phone: string };
  googleConnected: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
  counts: { customers: number; products: number; orders: number; reviews: number; messages: number; posts: number };
}

interface Detail extends Row {
  aiLanguage: string;
  posts: { id: string; headline: string; status: string; approval: string; scheduledAt: string | null; publishedAt: string | null; createdAt: string }[];
  score: { score: number; createdAt: string } | null;
}

const PAGE = 20;

/** Read-only panel for the Depioro team: every business and how much it uses the app. */
export function AdminPage() {
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const overview = useQuery({ queryKey: ["admin-overview"], queryFn: () => api<Overview>("/admin/overview"), refetchInterval: 60_000 });
  const list = useQuery({
    queryKey: ["admin-businesses", search, page],
    queryFn: () => api<{ total: number; rows: Row[] }>(`/admin/businesses?take=${PAGE}&skip=${page * PAGE}&q=${encodeURIComponent(search)}`),
    placeholderData: keepPreviousData,
  });
  const o = overview.data;
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE));

  return (
    <div className="min-h-screen">
      <header className="bg-night-gradient flex items-center gap-3 px-4 py-3 text-white sm:px-8">
        <Link to="/" className="rounded-full p-2 hover:bg-white/10" aria-label="Back to app">
          <ArrowLeft className="size-5" />
        </Link>
        <Logo size="sm" light />
        <span className="ml-auto rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">Admin</span>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-8">
        <h1 className="text-2xl font-extrabold">Admin panel</h1>
        {overview.error && <p className="text-sm text-red-600">{errorText(overview.error)}</p>}
        {o && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Businesses" value={String(o.businesses)} hint={`${o.newBusinesses} new this week · ${o.users} logins`} tone="brand" />
            <StatCard label="Posts (7 days)" value={String(o.postsWeek)} hint={`${o.pendingPosts} pending · ${o.failedPosts} failed`} />
            <StatCard label="Messages (7 days)" value={String(o.messagesWeek)} hint={`${o.failedMessages} failed`} />
            <StatCard label="Orders (7 days)" value={String(o.ordersWeek)} />
          </div>
        )}
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="font-bold">All businesses{list.data ? ` (${list.data.total})` : ""}</h2>
            <label className="relative w-full sm:ml-auto sm:w-72">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                aria-label="Search businesses"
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
          {list.error ? (
            <p className="text-sm text-red-600">{errorText(list.error)}</p>
          ) : !list.data ? (
            <Spinner />
          ) : list.data.rows.length === 0 ? (
            <EmptyState icon={<Search className="size-6" />} title="No business found" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {list.data.rows.map((b) => (
                <li key={b.id}>
                  <button onClick={() => setOpen(b.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{b.name}</span>
                      <span className="block truncate text-xs text-slate-500">{[b.category, b.city, prettyPhone(b.phone)].filter(Boolean).join(" · ")}</span>
                      <span className="mt-1 block text-xs text-slate-500">
                        {b.counts.posts} posts · {b.counts.messages} messages · {b.counts.orders} orders · joined {dateIN(b.createdAt)}
                      </span>
                    </span>
                    <span className="hidden shrink-0 sm:block">
                      <Connections b={b} />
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
        </Card>
        <p className="text-center text-xs text-slate-400">Read-only. Customer lists, message texts and bills of a business are never shown here.</p>
      </main>
      {open && <DetailModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Connections({ b }: { b: Row }) {
  const items = [
    ["Google", b.googleConnected],
    ["Facebook", b.facebookConnected],
    ["Instagram", b.instagramConnected],
  ] as const;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map(([n, on]) => (
        <Badge key={n} color={on ? "green" : "gray"}>
          {on ? "✓" : "✗"} {n}
        </Badge>
      ))}
    </span>
  );
}

const STATUS: Record<string, string> = { DRAFT: "Draft", SCHEDULED: "Scheduled", PUBLISHED: "Posted", FAILED: "Failed" };

function DetailModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: b, error } = useQuery({ queryKey: ["admin-business", id], queryFn: () => api<Detail>(`/admin/businesses/${id}`) });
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
              {prettyPhone(b.owner.phone)}
            </p>
            <p>
              Joined {dateIN(b.createdAt)} · AI language: {b.aiLanguage} · Google score: {b.score ? `${b.score.score}%` : "not checked"}
            </p>
          </div>
          <Connections b={b} />
          <dl className="grid grid-cols-3 gap-2 text-center">
            {(["posts", "reviews", "messages", "customers", "products", "orders"] as const).map((k) => (
              <div key={k} className="rounded-xl bg-slate-50 p-2">
                <dd className="text-lg font-bold">{b.counts[k]}</dd>
                <dt className="text-xs capitalize text-slate-500">{k === "posts" ? "posted" : k}</dt>
              </div>
            ))}
          </dl>
          <div>
            <h3 className="mb-1 font-bold">Latest posts</h3>
            {b.posts.length === 0 && <p className="text-slate-500">No posts yet</p>}
            <ul className="divide-y divide-slate-100">
              {b.posts.map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 truncate">{p.headline}</span>
                  <span className="shrink-0 text-xs text-slate-500">{dateIN(p.publishedAt ?? p.scheduledAt ?? p.createdAt)}</span>
                  <Badge color={p.status === "PUBLISHED" ? "green" : p.status === "FAILED" ? "red" : "amber"}>{p.status === "SCHEDULED" && p.approval === "PENDING" ? "Pending" : (STATUS[p.status] ?? p.status)}</Badge>
                </li>
              ))}
            </ul>
          </div>
          <a href={`/s/${b.storeSlug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700">
            Open website <ExternalLink className="size-4" />
          </a>
        </div>
      )}
    </Modal>
  );
}
