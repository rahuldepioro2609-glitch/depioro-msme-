import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Clock, MapPin, RefreshCw, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, post as apiPost } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { dateIN } from "../lib/format";
import type { AgentState, CalendarStatus, SocialPost } from "../lib/types";
import { PosterCanvas } from "./PosterCanvas";
import { dateLocale, tr } from "../lib/i18n";
import { Badge, Button, Card, EmptyState, Spinner, cx, errorText, useToast } from "./ui";

type AgentPost = AgentState["upcoming"][number];

export function useAgent() {
  return useQuery({ queryKey: ["ai-agent"], queryFn: () => api<AgentState>("/ai/agent") });
}

function useAgentActions() {
  const qc = useQueryClient();
  const toast = useToast();
  const refresh = () => ["ai-agent", "ai-calendar", "ai-posts", "ai-growth"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const accept = useMutation({
    mutationFn: async ({ post, canvas }: { post: AgentPost; canvas: HTMLCanvasElement | null }) => {
      if (!post.imagePath && canvas) await apiPost(`/ai/posts/${post.id}/image`, { dataUrl: canvas.toDataURL("image/jpeg", 0.9) });
      return apiPost(`/ai/agent/posts/${post.id}/approve`);
    },
    onSuccess: () => {
      toast(tr("Approved. It will be posted on time ✅"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const reject = useMutation({
    mutationFn: (post: AgentPost) => apiPost<{ replacement: SocialPost | null }>(`/ai/agent/posts/${post.id}/reject`),
    onSuccess: (r) => {
      toast(r.replacement ? tr("Rejected. AI made a new post for that day") : tr("Rejected"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return { accept, reject };
}

/** Uploads the poster once in the background so auto-posting can include the image (Instagram needs it). */
function useEnsurePoster(post: AgentPost | null, canvas: React.RefObject<HTMLCanvasElement | null>) {
  const done = useRef<string | null>(null);
  const qc = useQueryClient();
  useEffect(() => {
    if (!post || post.imagePath || done.current === post.id) return;
    done.current = post.id;
    const t = setTimeout(() => {
      if (!canvas.current) return;
      apiPost(`/ai/posts/${post.id}/image`, { dataUrl: canvas.current.toDataURL("image/jpeg", 0.9) })
        .then(() => qc.invalidateQueries({ queryKey: ["ai-agent"] }))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [post, canvas, qc]);
}

export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = Math.floor(s / 86400);
  return (
    <span className="whitespace-nowrap rounded-full bg-red-50 px-2.5 py-1 font-mono text-sm font-bold text-red-600">
      {d > 0 ? `${d}d ` : ""}
      {pad(Math.floor((s % 86400) / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}
    </span>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString(dateLocale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** "Next post scheduled at …" card with Accept / Reject. */
export function NextPostCard() {
  const b = useBusiness();
  const { data, isLoading } = useAgent();
  const { accept, reject } = useAgentActions();
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [more, setMore] = useState(false);
  const post = data?.next ?? null;
  useEnsurePoster(post, canvas);

  if (isLoading) return <Spinner />;
  if (!data?.config.enabled)
    return (
      <Card className="p-5 text-center text-sm text-slate-500">
        {tr("The AI content agent is off. Turn it on in Marketing Settings to get a post planned for every day.")}
      </Card>
    );
  if (!post) return <Card className="p-5 text-center text-sm text-slate-500">{tr("No posts planned yet. The agent plans new posts every few hours.")}</Card>;
  const place = [b.city, b.address].filter(Boolean)[0];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-b border-slate-100 px-5 py-3 text-center">
        <p className="text-sm font-semibold">
          {tr("Next post scheduled at")} <span className="text-red-600">{when(post.scheduledAt!)}</span>
        </p>
        {post.approval === "APPROVED" ? <Badge color="blue">{tr("Approved")}</Badge> : <Badge color="amber">{tr("Waiting for approval")}</Badge>}
      </div>
      <div className="grid gap-0 md:grid-cols-2">
        <PosterCanvas ref={canvas} post={post} className="aspect-square w-full" />
        <div className="flex flex-col p-5">
          <div className="mb-3 flex items-center gap-3">
            <span className="bg-brand-gradient flex size-10 shrink-0 items-center justify-center rounded-full p-[2px]">
              <span className="flex size-full items-center justify-center rounded-full bg-white text-xs font-extrabold text-ink-900">{b.name.slice(0, 1).toUpperCase()}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{b.name}</span>
              {place && (
                <span className="flex items-center gap-1 truncate text-xs text-slate-500">
                  <MapPin className="size-3 shrink-0" /> {place}
                </span>
              )}
            </span>
            <span className="flex shrink-0 gap-1">
              <Badge>{post.kind.toLowerCase()}</Badge>
              {post.occasion && <Badge color="brand">{post.occasion}</Badge>}
            </span>
          </div>
          <p className={cx("whitespace-pre-line text-sm text-slate-700", !more && "line-clamp-4")}>{post.caption}</p>
          <button onClick={() => setMore(!more)} className="mt-1 self-start text-sm font-semibold text-brand-700">
            {more ? tr("See less") : tr("See more")}
          </button>
          <p className="mt-2 text-xs text-brand-700">{post.hashtags.join(" ")}</p>
          <div className="mt-auto pt-4">
            {post.approval !== "APPROVED" ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => reject.mutate(post)}
                    disabled={reject.isPending || accept.isPending}
                    className="flex items-center justify-center gap-1.5 rounded-full border-2 border-red-500 py-2.5 text-sm font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
                  >
                    {reject.isPending ? <RefreshCw className="size-4 animate-spin" /> : <X className="size-4" />} {tr("Reject")}
                  </button>
                  <button
                    onClick={() => accept.mutate({ post, canvas: canvas.current })}
                    disabled={reject.isPending || accept.isPending}
                    className="flex items-center justify-center gap-1.5 rounded-full border-2 border-emerald-600 py-2.5 text-sm font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-60"
                  >
                    {accept.isPending ? <RefreshCw className="size-4 animate-spin" /> : <Check className="size-4" />} {tr("Accept")}
                  </button>
                </div>
                <p className="mt-2 text-center text-xs text-slate-500">
                  {data.config.autoPost ? tr("If not rejected, it will be approved 2 hours before posting.") : tr("If not approved in time, it won't be posted.")} {tr("Reject makes a new one.")}
                </p>
              </>
            ) : (
              <p className="text-center text-sm text-emerald-700">{tr("✓ Approved. Goes out on {ch} at {d}.", { ch: post.channels.map((c) => c.toLowerCase()).join(" & "), d: when(post.scheduledAt!) })}</p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

const STATUS: Record<CalendarStatus, { label: string; dot: string; day: string }> = {
  GENERATED: { label: tr("Generated"), dot: "bg-amber-400", day: "bg-amber-300 text-amber-950" },
  APPROVED: { label: tr("Approved"), dot: "bg-blue-500", day: "bg-blue-500 text-white" },
  POSTED: { label: tr("Posted"), dot: "bg-emerald-500", day: "bg-emerald-500 text-white" },
  NOT_POSTED: { label: tr("No post"), dot: "bg-slate-400", day: "bg-slate-200 text-slate-600" },
};

/** Month grid showing what the agent planned / posted each day. */
export function SocialCalendar({ onOpenPending }: { onOpenPending?: () => void }) {
  const [month, setMonth] = useState(() => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7));
  const { data } = useQuery({
    queryKey: ["ai-calendar", month],
    queryFn: () => api<{ month: string; days: Record<string, { status: CalendarStatus; headline: string }> }>(`/ai/calendar?month=${month}`),
  });
  const { data: agent } = useAgent();
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  return (
    <Card className="p-5">
      <h2 className="mb-3 text-lg font-bold">{tr("Social calendar")}</h2>
      {agent && agent.pendingCount > 0 && (
        <button onClick={onOpenPending} className="bg-brand-gradient mb-4 flex w-full items-center gap-2 rounded-2xl px-3 py-3 text-left text-ink-900 shadow-sm min-[360px]:gap-3 min-[360px]:px-4">
          <span className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-white/40 min-[360px]:flex">
            <Clock className="size-4" />
          </span>
          <span className="min-w-0 flex-1 text-sm font-bold">
            {tr(agent.pendingCount > 1 ? "{n} posters pending for approval" : "{n} poster pending for approval", { n: agent.pendingCount })}
          </span>
          <span className="flex shrink-0 items-center text-xs font-bold">
            <span className="hidden min-[360px]:inline">{tr("Review")}</span> <ChevronRight className="size-4" />
          </span>
        </button>
      )}
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => shift(-1)} className="rounded-full border-2 border-red-400 p-1 text-red-500 hover:bg-red-50" aria-label={tr("Previous month")}>
          <ChevronLeft className="size-4" />
        </button>
        <p className="font-bold">{first.toLocaleDateString(dateLocale, { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <button onClick={() => shift(1)} className="rounded-full border-2 border-red-400 p-1 text-red-500 hover:bg-red-50" aria-label={tr("Next month")}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
        {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
          <span key={d} className="py-1">
            {tr(d)}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: daysIn }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
          const info = data?.days[date];
          return (
            <span key={date} className="flex justify-center py-1" title={info ? `${STATUS[info.status].label}: ${info.headline}` : undefined}>
              <span
                className={cx(
                  "flex size-8 items-center justify-center rounded-full text-sm font-semibold",
                  info ? STATUS[info.status].day : "text-slate-700",
                  date === today && !info && "ring-2 ring-ink-900",
                )}
              >
                {i + 1}
              </span>
            </span>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2 border-t border-slate-100 pt-3">
        {(Object.keys(STATUS) as CalendarStatus[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600">
            <span className={cx("size-2 rounded-full", STATUS[k].dot)} /> {STATUS[k].label}
          </span>
        ))}
      </div>
    </Card>
  );
}

/** Review queue for the AI posts tab: scheduled / posted / not posted, with approval filters. */
export function AgentQueue() {
  const { data, isLoading } = useAgent();
  const { data: all } = useQuery({ queryKey: ["ai-posts"], queryFn: () => api<SocialPost[]>("/ai/posts") });
  const { accept, reject } = useAgentActions();
  const qc = useQueryClient();
  const toast = useToast();
  const [view, setView] = useState<"SCHEDULED" | "POSTED" | "NOT_POSTED">("SCHEDULED");
  const [approval, setApproval] = useState<"PENDING" | "APPROVED">("PENDING");
  const generate = useMutation({
    mutationFn: () => apiPost("/ai/agent/generate"),
    onSuccess: () => {
      toast(tr("AI planned a new post"));
      ["ai-agent", "ai-calendar"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const list =
    view === "SCHEDULED"
      ? data.upcoming.filter((p) => p.approval === approval)
      : (all ?? []).filter((p) => (view === "POSTED" ? p.status === "PUBLISHED" : p.status === "FAILED")).slice(0, 20);

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Sparkles className="size-5 text-brand-600" /> {tr("AI content agent")}
          </h2>
          <p className="text-xs text-slate-500">
            {tr("Plans a post for each of the next {n} days at {h}:00", { n: data.config.daysAhead, h: data.config.hour })} · {data.config.enabled ? tr("on") : tr("off (turn on in Settings)")}
          </p>
        </div>
        <Button onClick={() => generate.mutate()} loading={generate.isPending}>
          <Sparkles className="size-4" /> {tr("Generate AI post")}
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2 text-sm font-semibold">
        {(
          [
            ["SCHEDULED", tr("Scheduled")],
            ["POSTED", tr("Posted")],
            ["NOT_POSTED", tr("Not posted")],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={cx("rounded-full border py-2", view === k ? "border-ink-900 bg-ink-900 text-white" : "border-slate-200 text-slate-600")}>
            {l}
          </button>
        ))}
      </div>
      {view === "SCHEDULED" && (
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm font-semibold">
          {(
            [
              ["PENDING", tr("Pending")],
              ["APPROVED", tr("Approved")],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setApproval(k)} className={cx("rounded-full border py-1.5", approval === k ? "border-amber-400 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600")}>
              {l} ({data.upcoming.filter((p) => p.approval === k).length})
            </button>
          ))}
        </div>
      )}

      {view === "SCHEDULED" && approval === "PENDING" && list.length > 0 && data.nextAutoPostAt && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">{tr("Review {n} pending posts", { n: list.length })}</p>
          <p className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-500">
            {data.config.autoPost ? tr("Auto-approve in") : tr("Expires in")} <Countdown to={data.nextAutoPostAt} />
          </p>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState icon={<Sparkles className="size-6" />} title={tr("Nothing here")} text={view === "SCHEDULED" ? tr("No posts in this list.") : tr("No posts yet.")} />
      ) : (
        <div className="mt-3 space-y-3">
          {list.map((p) => (
            <QueueItem key={p.id + p.approval} post={p as AgentPost} pending={view === "SCHEDULED" && p.approval === "PENDING"} onAccept={(c) => accept.mutate({ post: p as AgentPost, canvas: c })} onReject={() => reject.mutate(p as AgentPost)} busy={accept.isPending || reject.isPending} />
          ))}
        </div>
      )}
    </Card>
  );
}

function QueueItem({ post, pending, onAccept, onReject, busy }: { post: AgentPost; pending: boolean; onAccept: (c: HTMLCanvasElement | null) => void; onReject: () => void; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const failedReason = post.results && "reason" in post.results ? post.results.reason : null;
  return (
    <div className="flex gap-3 rounded-2xl border border-slate-200 p-3">
      {post.imagePath ? <img src={post.imagePath} alt="" className="size-24 shrink-0 rounded-xl object-cover sm:size-28" /> : <PosterCanvas ref={canvas} post={post} className="size-24 shrink-0 rounded-xl sm:size-28" />}
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="line-clamp-3 text-sm text-slate-700">{post.caption}</p>
        <p
          className={cx(
            "mt-auto pt-2 text-xs font-semibold",
            post.status === "PUBLISHED" ? "text-emerald-700" : post.status === "FAILED" ? "text-slate-500" : pending ? "text-amber-600" : "text-blue-600",
          )}
        >
          {post.status === "PUBLISHED"
            ? tr("Posted {d}", { d: post.publishedAt ? dateIN(post.publishedAt) : "" })
            : post.status === "FAILED"
              ? `${tr("Not posted")}${failedReason ? `: ${failedReason}` : ""}`
              : tr(pending ? "Pending for {d}" : "Approved for {d}", { d: post.forDate ? dateIN(post.forDate) : when(post.scheduledAt!) })}
        </p>
        {pending && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={onReject} disabled={busy}>
              <RefreshCw className="size-3.5" /> {tr("Reject")}
            </Button>
            <Button size="sm" variant="success" onClick={() => onAccept(canvas.current)} disabled={busy}>
              <Check className="size-3.5" /> {tr("Accept")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
