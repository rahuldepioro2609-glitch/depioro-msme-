import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Clock, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, post as apiPost } from "../lib/api";
import { dateIN } from "../lib/format";
import type { AgentState, CalendarStatus, SocialPost } from "../lib/types";
import { PosterCanvas } from "./PosterCanvas";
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
      if (!post.imagePath && canvas) await apiPost(`/ai/posts/${post.id}/image`, { dataUrl: canvas.toDataURL("image/png") });
      return apiPost(`/ai/agent/posts/${post.id}/approve`);
    },
    onSuccess: () => {
      toast("Approved. It will be posted on time ✅");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const reject = useMutation({
    mutationFn: (post: AgentPost) => apiPost<{ replacement: SocialPost | null }>(`/ai/agent/posts/${post.id}/reject`),
    onSuccess: (r) => {
      toast(r.replacement ? "Rejected. AI made a new post for that day" : "Rejected");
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
      apiPost(`/ai/posts/${post.id}/image`, { dataUrl: canvas.current.toDataURL("image/png") })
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

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** "Next post scheduled at …" card with Accept / Reject. */
export function NextPostCard() {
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
        The AI content agent is off. Turn it on in Depioro AI → Settings to get a post planned for every day.
      </Card>
    );
  if (!post) return <Card className="p-5 text-center text-sm text-slate-500">No posts planned yet. The agent plans new posts every few hours.</Card>;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-3 text-center">
        <p className="text-sm font-semibold">
          Next post scheduled at <span className="text-red-600">{when(post.scheduledAt!)}</span>
        </p>
      </div>
      <div className="grid gap-0 md:grid-cols-2">
        <PosterCanvas ref={canvas} post={post} className="aspect-square w-full" />
        <div className="flex flex-col p-5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {post.approval === "APPROVED" ? <Badge color="blue">Approved</Badge> : <Badge color="amber">Waiting for your approval</Badge>}
            <Badge>{post.kind.toLowerCase()}</Badge>
            {post.occasion && <Badge color="brand">{post.occasion}</Badge>}
          </div>
          <p className={cx("whitespace-pre-line text-sm text-slate-700", !more && "line-clamp-5")}>{post.caption}</p>
          <button onClick={() => setMore(!more)} className="mt-1 self-start text-sm font-semibold text-brand-700">
            {more ? "See less" : "See more"}
          </button>
          <p className="mt-2 text-xs text-brand-700">{post.hashtags.join(" ")}</p>
          <div className="mt-auto pt-4">
            {post.approval !== "APPROVED" ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => reject.mutate(post)} loading={reject.isPending}>
                    <RefreshCw className="size-4" /> Reject
                  </Button>
                  <Button variant="success" onClick={() => accept.mutate({ post, canvas: canvas.current })} loading={accept.isPending}>
                    <Check className="size-4" /> Accept
                  </Button>
                </div>
                <p className="mt-2 text-center text-xs text-slate-500">
                  {data.config.autoPost ? "If not reviewed, it will be posted automatically." : "If not approved in time, it won't be posted."} Reject makes a new one.
                </p>
              </>
            ) : (
              <p className="text-center text-sm text-emerald-700">✓ Approved. Goes out on {post.channels.map((c) => c.toLowerCase()).join(" & ")} at {when(post.scheduledAt!)}.</p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

const STATUS: Record<CalendarStatus, { label: string; dot: string; day: string }> = {
  GENERATED: { label: "Generated", dot: "bg-amber-400", day: "bg-amber-300 text-amber-950" },
  APPROVED: { label: "Approved", dot: "bg-blue-500", day: "bg-blue-500 text-white" },
  POSTED: { label: "Posted", dot: "bg-emerald-500", day: "bg-emerald-500 text-white" },
  NOT_POSTED: { label: "No post", dot: "bg-slate-400", day: "bg-slate-200 text-slate-600" },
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
      <h2 className="mb-3 text-lg font-bold">Social calendar</h2>
      {agent && agent.pendingCount > 0 && (
        <button onClick={onOpenPending} className="bg-night-gradient mb-4 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-white">
          <Clock className="size-5 text-teal-accent" />
          <span className="flex-1 text-sm font-semibold">
            {agent.pendingCount} poster{agent.pendingCount > 1 ? "s" : ""} pending for approval
          </span>
          <ChevronRight className="size-4" />
        </button>
      )}
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => shift(-1)} className="rounded-full border border-slate-200 p-1.5 hover:bg-slate-50" aria-label="Previous month">
          <ChevronLeft className="size-4" />
        </button>
        <p className="font-bold">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <button onClick={() => shift(1)} className="rounded-full border border-slate-200 p-1.5 hover:bg-slate-50" aria-label="Next month">
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500">
        {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
          <span key={d} className="py-1">
            {d}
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
      toast("AI planned a new post");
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
            <Sparkles className="size-5 text-brand-600" /> AI content agent
          </h2>
          <p className="text-xs text-slate-500">
            Plans a post for each of the next {data.config.daysAhead} days at {data.config.hour}:00 · {data.config.enabled ? "on" : "off (turn on in Settings)"}
          </p>
        </div>
        <Button onClick={() => generate.mutate()} loading={generate.isPending}>
          <Sparkles className="size-4" /> Generate AI post
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2 text-sm font-semibold">
        {(
          [
            ["SCHEDULED", "Scheduled"],
            ["POSTED", "Posted"],
            ["NOT_POSTED", "Not posted"],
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
              ["PENDING", "Pending"],
              ["APPROVED", "Approved"],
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
          <p className="font-semibold">Review {list.length} pending posts</p>
          <p className="flex items-center gap-2 whitespace-nowrap text-sm text-slate-500">
            {data.config.autoPost ? "Auto post in" : "Expires in"} <Countdown to={data.nextAutoPostAt} />
          </p>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState icon={<Sparkles className="size-6" />} title="Nothing here" text={view === "SCHEDULED" ? "No posts in this list." : "No posts yet."} />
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
            ? `Posted ${post.publishedAt ? dateIN(post.publishedAt) : ""}`
            : post.status === "FAILED"
              ? `Not posted${failedReason ? `: ${failedReason}` : ""}`
              : `${pending ? "Pending" : "Approved"} for ${post.forDate ? dateIN(post.forDate) : when(post.scheduledAt!)}`}
        </p>
        {pending && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={onReject} disabled={busy}>
              <RefreshCw className="size-3.5" /> Reject
            </Button>
            <Button size="sm" variant="success" onClick={() => onAccept(canvas.current)} disabled={busy}>
              <Check className="size-3.5" /> Accept
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
