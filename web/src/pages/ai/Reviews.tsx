import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, MessageSquareReply, Plus, QrCode, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, ConfirmModal, EmptyState, Field, Input, Modal, Select, Spinner, Textarea, cx, errorText, useToast } from "../../components/ui";
import { ColumnChart } from "../../components/ColumnChart";
import { MultiPlatformReviewsCard } from "../../components/MultiPlatformReviewsCard";
import { ReputationExecutiveReportCard } from "../../components/ReputationExecutiveReportCard";
import { ReputationHealthCard } from "../../components/ReputationHealthCard";
import { ReviewAutomationSlaCard } from "../../components/ReviewAutomationSlaCard";
import { ReviewBenchmarkVelocityCard } from "../../components/ReviewBenchmarkVelocityCard";
import { ReviewCampaignsCard } from "../../components/ReviewCampaignsCard";
import { ReviewQrPosterModal } from "../../components/ReviewQrPoster";
import { ReviewTemplatesCard } from "../../components/ReviewTemplatesCard";
import { ReviewWidgetStudioCard } from "../../components/ReviewWidgetStudioCard";
import { api, del, post, put } from "../../lib/api";
import { dateIN } from "../../lib/format";
import { dateLocale, tr } from "../../lib/i18n";
import type { ReviewItem } from "../../lib/types";

interface ReviewsData {
  reviews: ReviewItem[];
  counts: Partial<Record<ReviewItem["replyStatus"], number>>;
  sourceCounts?: Record<string, number>;
  mapsUrl: string | null;
  canSync: boolean;
  gbpConnected: boolean;
}

const PLATFORM_META: Record<string, { label: string; color: string }> = {
  GOOGLE: { label: "Google", color: "#2563EB" },
  JUSTDIAL: { label: "Justdial", color: "#EA580C" },
  FACEBOOK: { label: "Facebook", color: "#1D4ED8" },
  INDIAMART: { label: "IndiaMART", color: "#0D9488" },
  ZOMATO: { label: "Zomato", color: "#DC2626" },
  SWIGGY: { label: "Swiggy", color: "#F97316" },
  PRACTO: { label: "Practo", color: "#0284C7" },
  TRIPADVISOR: { label: "TripAdvisor", color: "#059669" },
  MANUAL: { label: "Direct", color: "#64748B" },
};

const FILTERS = [
  ["", tr("All")],
  ["PENDING", tr("Needs reply")],
  ["DRAFTED", tr("AI drafted")],
  ["REPLIED", tr("Replied")],
] as const;

export type ReplyTone = "friendly" | "professional" | "concise";

export function ReviewsTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<"" | ReviewItem["replyStatus"]>("");
  const [platformFilter, setPlatformFilter] = useState<string>("");
  const [tone, setTone] = useState<ReplyTone>("friendly");
  const [adding, setAdding] = useState(false);
  const [poster, setPoster] = useState(false);

  const queryParams = new URLSearchParams();
  if (filter) queryParams.set("status", filter);
  if (platformFilter) queryParams.set("source", platformFilter);
  const qs = queryParams.toString();

  const { data, isLoading } = useQuery({
    queryKey: ["ai-reviews", filter, platformFilter],
    queryFn: () => api<ReviewsData>(`/ai/reviews${qs ? `?${qs}` : ""}`),
  });
  const refresh = () =>
    [
      "ai-reviews",
      "ai-reviews-platforms",
      "ai-reviews-benchmark",
      "ai-reviews-executive-report",
      "ai-reviews-intelligence",
      "ai-overview",
    ].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const sync = useMutation({
    mutationFn: () => post<{ added: number; updated: number }>("/ai/reviews/sync"),
    onSuccess: (r) => {
      toast(r.added || r.updated ? tr("{a} new reviews, {u} updated from Google", { a: r.added, u: r.updated }) : tr("No new reviews on Google"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const draftAll = useMutation({
    mutationFn: () => post<{ drafted: number }>("/ai/reviews/draft", { tone }),
    onSuccess: (r) => {
      toast(r.drafted ? tr("AI wrote {n} replies", { n: r.drafted }) : tr("No reviews waiting for a reply"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const ask = useMutation({
    mutationFn: () => post<{ sent: number }>("/ai/reviews/request", { limit: 5 }),
    onSuccess: (r) => {
      toast(tr("Review request sent to {n} customers on WhatsApp", { n: r.sent }));
      qc.invalidateQueries({ queryKey: ["ai-growth"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const [section, setSection] = useState<"inbox" | "growth" | "analytics">("inbox");
  const [analyticsTool, setAnalyticsTool] = useState<"health" | "platforms" | "benchmarks" | "sla" | "report">("health");
  const pending = (data?.counts.PENDING ?? 0) + (data?.counts.DRAFTED ?? 0);
  const total = (data?.counts.PENDING ?? 0) + (data?.counts.DRAFTED ?? 0) + (data?.counts.REPLIED ?? 0);
  const activeSourceEntries = Object.entries(data?.sourceCounts ?? {}).filter(([, count]) => count > 0);

  return (
    <div className="space-y-4">
      {/* Clean 3-tab switcher so Review Inbox opens immediately without scrolling 8 cards */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["inbox", tr("Review Inbox"), pending > 0 ? pending : null],
            ["growth", tr("QR, Campaigns & Templates"), null],
            ["analytics", tr("Reputation Analytics"), null],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:justify-center sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <span>{label}</span>
            {count !== null && (
              <span className={cx("rounded-full px-1.5 py-0.5 text-[10px] font-bold", section === id ? "bg-white/20 text-white" : "bg-red-100 text-red-700")}>
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {section === "growth" && (
        <div className="space-y-4">
          <ReviewsTrend onAsk={() => ask.mutate()} asking={ask.isPending} />
          <ReviewCampaignsCard />
          <ReviewTemplatesCard />
          <ReviewWidgetStudioCard />
        </div>
      )}

      {section === "analytics" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["health", tr("Health Score")],
                ["platforms", tr("All Platforms")],
                ["benchmarks", tr("Benchmarks")],
                ["sla", tr("Automation SLA")],
                ["report", tr("Executive Report")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAnalyticsTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  analyticsTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {analyticsTool === "health" && <ReputationHealthCard />}
          {analyticsTool === "platforms" && <MultiPlatformReviewsCard activePlatform={platformFilter} onSelectPlatform={(p) => { setPlatformFilter(p); setSection("inbox"); }} />}
          {analyticsTool === "benchmarks" && <ReviewBenchmarkVelocityCard />}
          {analyticsTool === "sla" && <ReviewAutomationSlaCard />}
          {analyticsTool === "report" && <ReputationExecutiveReportCard />}
        </div>
      )}

      {section === "inbox" && (
      <>
      <button onClick={() => setPoster(true)} className="bg-night-gradient flex w-full items-center gap-3 rounded-2xl p-4 text-left text-white shadow-sm">
        <span className="bg-brand-gradient flex size-11 shrink-0 items-center justify-center rounded-2xl text-ink-900">
          <QrCode className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{tr("Google review QR poster")}</span>
          <span className="block text-xs text-white/70">{tr("Print karke counter par lagaiye, customers scan karke review denge")}</span>
        </span>
        <span aria-hidden>›</span>
      </button>
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <MessageSquareReply className="size-5" />
          </div>
          <div>
            <p className="text-lg font-extrabold">{tr("{n} replies pending", { n: pending })}</p>
            <p className="text-xs text-slate-500">
              {tr("{n} reviews tracked · replying to every review helps your local ranking", { n: total })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <Select value={tone} onChange={(e) => setTone(e.target.value as ReplyTone)} className="h-9 w-36 text-xs" aria-label={tr("Reply tone")}>
            <option value="friendly">{tr("Friendly tone")}</option>
            <option value="professional">{tr("Professional tone")}</option>
            <option value="concise">{tr("Concise tone")}</option>
          </Select>
          <Button size="sm" onClick={() => draftAll.mutate()} loading={draftAll.isPending} disabled={!data?.counts.PENDING}>
            <Sparkles className="size-3.5" /> {tr("Reply all with AI")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => sync.mutate()} loading={sync.isPending} title={data?.canSync ? tr("Fetch latest reviews from Google") : tr("Needs Google live data")}>
            <RefreshCw className="size-3.5" /> {tr("Sync Google")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" /> {tr("Add review")}
          </Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-medium">
          {FILTERS.map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} className={cx("whitespace-nowrap rounded-lg px-3 py-1.5", filter === k ? "bg-white shadow-sm" : "text-slate-600")}>
              {label}
              {k && data?.counts[k] ? ` (${data.counts[k]})` : ""}
            </button>
          ))}
        </div>

        {activeSourceEntries.length > 0 && (
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1 text-xs font-semibold">
            <button
              onClick={() => setPlatformFilter("")}
              className={cx("rounded-lg px-2.5 py-1", !platformFilter ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
            >
              {tr("All Platforms")}
            </button>
            {activeSourceEntries.map(([src, count]) => {
              const meta = PLATFORM_META[src] ?? { label: src, color: "#64748B" };
              return (
                <button
                  key={src}
                  onClick={() => setPlatformFilter(platformFilter === src ? "" : src)}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1",
                    platformFilter === src ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  <span className="size-2 rounded-full" style={{ backgroundColor: platformFilter === src ? "#fff" : meta.color }} />
                  {meta.label} ({count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isLoading || !data ? (
        <Spinner />
      ) : data.reviews.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessageSquareReply className="size-6" />}
            title={tr("No reviews here")}
            text={data.canSync ? tr("Tap 'Sync Google' or 'Bulk Import CSV' to bring in reviews from all your channels.") : tr("Add or import a review from Google, Justdial, Facebook, or Zomato, and AI will write a polite reply for it.")}
            action={<Button onClick={() => setAdding(true)}>{tr("Add review")}</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {data.reviews.map((r) => (
            // remount when the saved reply changes (e.g. a new AI draft) so the textarea shows it
            <ReviewCard key={`${r.id}:${r.replyStatus}:${r.reply ?? ""}`} review={r} tone={tone} mapsUrl={data.mapsUrl} live={data.gbpConnected && Boolean(r.googleName)} onChange={refresh} />
          ))}
        </div>
      )}
      </>
      )}
      {poster && <ReviewQrPosterModal onClose={() => setPoster(false)} />}
      {adding && <AddReviewModal onClose={() => setAdding(false)} onSaved={refresh} />}
    </div>
  );
}

function ReviewCard({ review: r, tone, mapsUrl, live, onChange }: { review: ReviewItem; tone: ReplyTone; mapsUrl: string | null; live: boolean; onChange: () => void }) {
  const toast = useToast();
  const [reply, setReply] = useState(r.reply ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const platform = PLATFORM_META[r.source] ?? { label: r.source, color: "#64748B" };

  const draft = useMutation({
    mutationFn: () => post("/ai/reviews/draft", { ids: [r.id], tone }),
    onSuccess: onChange,
    onError: (e) => toast(errorText(e), "error"),
  });
  const save = useMutation({
    mutationFn: (body: object) => put<ReviewItem>(`/ai/reviews/${r.id}`, body),
    onSuccess: onChange,
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => del(`/ai/reviews/${r.id}`), onSuccess: onChange });
  const publish = useMutation({
    mutationFn: () => post(`/ai/reviews/${r.id}/post-reply`, { reply }),
    onSuccess: () => {
      toast(tr("Reply posted on Google ✅"));
      onChange();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const copyAndOpen = () => {
    navigator.clipboard.writeText(reply);
    toast(tr("Reply copied. Paste it under the review on {p}.", { p: platform.label }));
    const url = r.reviewUrl ?? (r.source === "GOOGLE" ? mapsUrl : null);
    if (url) window.open(url, "_blank", "noreferrer");
  };

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">{r.author.slice(0, 1).toUpperCase()}</span>
            <span className="font-semibold">{r.author}</span>
            <span className="text-amber-500" aria-label={`${r.rating} stars`}>
              {"★".repeat(r.rating)}
              <span className="text-slate-300">{"★".repeat(5 - r.rating)}</span>
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
            >
              <span className="size-1.5 rounded-full" style={{ backgroundColor: platform.color }} />
              {platform.label}
            </span>
            <span className="text-xs text-slate-400">
              {r.reviewedAt ? dateIN(r.reviewedAt) : dateIN(r.createdAt)}
            </span>
          </div>
          {r.text && <p className="mt-2 text-sm text-slate-700">{r.text}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {r.replyStatus === "REPLIED" ? <Badge color="green">{tr("Replied")}</Badge> : r.replyStatus === "DRAFTED" ? <Badge color="brand">{tr("AI draft")}</Badge> : <Badge color="red">{tr("Needs reply")}</Badge>}
          <button onClick={() => setConfirmDelete(true)} className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-100 hover:text-red-600" title={tr("Remove")}>
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 p-3">
        <p className="mb-1.5 text-xs font-semibold text-slate-500">{tr("Your reply")}</p>
        <Textarea id={`reply-${r.id}`} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={tr("Tap 'Reply with AI' or write your own reply")} className="min-h-16 bg-white text-sm" />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => draft.mutate()} loading={draft.isPending}>
            <Sparkles className="size-3.5" /> {reply ? tr("Rewrite with AI") : tr("Reply with AI")}
          </Button>
          {reply && live && (r.replyStatus !== "REPLIED" || reply !== (r.reply ?? "")) && (
            <Button size="sm" onClick={() => publish.mutate()} loading={publish.isPending}>
              <Send className="size-3.5" /> {r.replyStatus === "REPLIED" ? tr("Update reply on Google") : tr("Post to Google")}
            </Button>
          )}
          {reply && !live && (
            <>
              <Button size="sm" variant="secondary" onClick={copyAndOpen}>
                <Copy className="size-3.5" /> {tr("Copy & open {p}", { p: platform.label })} <ExternalLink className="size-3" />
              </Button>
              {r.replyStatus !== "REPLIED" ? (
                <Button size="sm" onClick={() => save.mutate({ reply, replyStatus: "REPLIED" })} loading={save.isPending}>
                  <Check className="size-3.5" /> {tr("Mark as replied")}
                </Button>
              ) : (
                reply !== (r.reply ?? "") && (
                  <Button size="sm" onClick={() => save.mutate({ reply })} loading={save.isPending}>
                    {tr("Save reply")}
                  </Button>
                )
              )}
            </>
          )}
        </div>
      </div>
      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          remove.mutate();
        }}
        title={tr("Remove this review from Depioro?")}
        text={r.author}
        confirmLabel={tr("Remove")}
        cancelLabel={tr("Cancel")}
        loading={remove.isPending}
      />
    </Card>
  );
}

function AddReviewModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ source: "GOOGLE", author: "", rating: 5, text: "", reviewUrl: "" });
  const save = useMutation({
    mutationFn: () =>
      post("/ai/reviews", {
        source: f.source,
        author: f.author,
        rating: f.rating,
        text: f.text,
        reviewUrl: f.reviewUrl.trim() || undefined,
      }),
    onSuccess: () => {
      toast(tr("Review added"));
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open onClose={onClose} title={tr("Add a customer review")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label={tr("Platform")}>
          <Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>
            {Object.entries(PLATFORM_META).map(([id, meta]) => (
              <option key={id} value={id}>
                {meta.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Customer name")}>
          <Input required autoFocus value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
        </Field>
        <Field label={tr("Stars")}>
          <div className="flex gap-1" role="radiogroup" aria-label={tr("Stars")}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button type="button" key={n} role="radio" aria-checked={f.rating === n} onClick={() => setF({ ...f, rating: n })} className={cx("text-3xl", n <= f.rating ? "text-amber-400" : "text-slate-300")}>
                ★
              </button>
            ))}
          </div>
        </Field>
        <Field label={tr("Review text")}>
          <Textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
        </Field>
        <Field label={tr("Review link (optional)")}>
          <Input value={f.reviewUrl} onChange={(e) => setF({ ...f, reviewUrl: e.target.value })} placeholder="https://..." />
        </Field>
        <Button type="submit" className="w-full" loading={save.isPending}>
          {tr("Add review")}
        </Button>
      </form>
    </Modal>
  );
}

function ReviewsTrend({ onAsk, asking }: { onAsk: () => void; asking: boolean }) {
  const [month, setMonth] = useState(() => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7));
  const { data } = useQuery({
    queryKey: ["ai-reviews-trend", month],
    queryFn: () => api<{ weeks: { label: string; count: number; avgRating: number | null }[] }>(`/ai/reviews/trend?month=${month}`),
  });
  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  };
  const total = data?.weeks.reduce((s, w) => s + w.count, 0) ?? 0;
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{tr("Reviews trend")}</h2>
          <p className="text-xs text-slate-500">{tr("New reviews per week · {n} this month", { n: total })}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => shift(-1)} className="rounded-full border border-slate-200 px-2 py-1 text-sm hover:bg-slate-50" aria-label={tr("Previous month")}>
            ‹
          </button>
          <span className="text-sm font-semibold">{new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale, { month: "short", year: "numeric", timeZone: "UTC" })}</span>
          <button onClick={() => shift(1)} className="rounded-full border border-slate-200 px-2 py-1 text-sm hover:bg-slate-50" aria-label={tr("Next month")}>
            ›
          </button>
          <Button size="sm" variant="whatsapp" onClick={onAsk} loading={asking} title={tr("WhatsApp 5 recent customers a link to review you on Google")}>
            {tr("Ask for reviews")}
          </Button>
        </div>
      </div>
      {data && (
        <ColumnChart
          ariaLabel={tr("New Google reviews per week")}
          height={130}
          data={data.weeks.map((w) => ({ label: w.label, tooltip: `${w.label}${w.avgRating ? ` · avg ${w.avgRating}★` : ""}`, value: w.count }))}
          format={(v) => tr(v === 1 ? "{n} review" : "{n} reviews", { n: v })}
          emptyText={tr("No reviews this month yet. Ask happy customers for one!")}
        />
      )}
    </Card>
  );
}
