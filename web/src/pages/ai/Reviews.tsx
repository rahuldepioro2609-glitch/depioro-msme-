import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, MessageSquareReply, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Spinner, Textarea, cx, errorText, useToast } from "../../components/ui";
import { api, del, post, put } from "../../lib/api";
import { dateIN } from "../../lib/format";
import type { ReviewItem } from "../../lib/types";

interface ReviewsData {
  reviews: ReviewItem[];
  counts: Partial<Record<ReviewItem["replyStatus"], number>>;
  mapsUrl: string | null;
  canSync: boolean;
}

const FILTERS = [
  ["", "All"],
  ["PENDING", "Needs reply"],
  ["DRAFTED", "AI drafted"],
  ["REPLIED", "Replied"],
] as const;

export function ReviewsTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<"" | ReviewItem["replyStatus"]>("");
  const [adding, setAdding] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["ai-reviews", filter], queryFn: () => api<ReviewsData>(`/ai/reviews${filter ? `?status=${filter}` : ""}`) });
  const refresh = () => ["ai-reviews", "ai-overview"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const sync = useMutation({
    mutationFn: () => post<{ added: number }>("/ai/reviews/sync"),
    onSuccess: (r) => {
      toast(r.added ? `${r.added} new reviews from Google` : "No new reviews on Google");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const draftAll = useMutation({
    mutationFn: () => post<{ drafted: number }>("/ai/reviews/draft"),
    onSuccess: (r) => {
      toast(r.drafted ? `AI wrote ${r.drafted} replies` : "No reviews waiting for a reply");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const pending = (data?.counts.PENDING ?? 0) + (data?.counts.DRAFTED ?? 0);
  const total = (data?.counts.PENDING ?? 0) + (data?.counts.DRAFTED ?? 0) + (data?.counts.REPLIED ?? 0);

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <MessageSquareReply className="size-5" />
          </div>
          <div>
            <p className="text-lg font-extrabold">{pending} replies pending</p>
            <p className="text-xs text-slate-500">
              {total} reviews tracked · replying to every review helps your Google ranking
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button size="sm" onClick={() => draftAll.mutate()} loading={draftAll.isPending} disabled={!data?.counts.PENDING}>
            <Sparkles className="size-3.5" /> Reply all with AI
          </Button>
          <Button size="sm" variant="secondary" onClick={() => sync.mutate()} loading={sync.isPending} title={data?.canSync ? "Fetch latest reviews from Google" : "Needs Google live data"}>
            <RefreshCw className="size-3.5" /> Sync Google
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" /> Add review
          </Button>
        </div>
      </Card>

      <div className="inline-flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-medium">
        {FILTERS.map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={cx("whitespace-nowrap rounded-lg px-3 py-1.5", filter === k ? "bg-white shadow-sm" : "text-slate-600")}>
            {label}
            {k && data?.counts[k] ? ` (${data.counts[k]})` : ""}
          </button>
        ))}
      </div>

      {isLoading || !data ? (
        <Spinner />
      ) : data.reviews.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessageSquareReply className="size-6" />}
            title="No reviews here"
            text={data.canSync ? "Tap 'Sync Google' to bring in your latest Google reviews." : "Add a review from Google Maps, and AI will write a polite reply for it."}
            action={<Button onClick={() => setAdding(true)}>Add review</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {data.reviews.map((r) => (
            // remount when the saved reply changes (e.g. a new AI draft) so the textarea shows it
            <ReviewCard key={`${r.id}:${r.replyStatus}:${r.reply ?? ""}`} review={r} mapsUrl={data.mapsUrl} onChange={refresh} />
          ))}
        </div>
      )}
      {adding && <AddReviewModal onClose={() => setAdding(false)} onSaved={refresh} />}
    </div>
  );
}

function ReviewCard({ review: r, mapsUrl, onChange }: { review: ReviewItem; mapsUrl: string | null; onChange: () => void }) {
  const toast = useToast();
  const [reply, setReply] = useState(r.reply ?? "");
  const draft = useMutation({
    mutationFn: () => post("/ai/reviews/draft", { ids: [r.id] }),
    onSuccess: onChange,
    onError: (e) => toast(errorText(e), "error"),
  });
  const save = useMutation({
    mutationFn: (body: object) => put<ReviewItem>(`/ai/reviews/${r.id}`, body),
    onSuccess: onChange,
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => del(`/ai/reviews/${r.id}`), onSuccess: onChange });

  const copyAndOpen = () => {
    navigator.clipboard.writeText(reply);
    toast("Reply copied. Paste it under the review on Google Maps.");
    const url = r.reviewUrl ?? mapsUrl;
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
            <span className="text-xs text-slate-400">
              {r.reviewedAt ? dateIN(r.reviewedAt) : dateIN(r.createdAt)} · {r.source === "GOOGLE" ? "Google" : "added by you"}
            </span>
          </div>
          {r.text && <p className="mt-2 text-sm text-slate-700">{r.text}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {r.replyStatus === "REPLIED" ? <Badge color="green">Replied</Badge> : r.replyStatus === "DRAFTED" ? <Badge color="brand">AI draft</Badge> : <Badge color="red">Needs reply</Badge>}
          <button onClick={() => confirm("Remove this review from Depioro?") && remove.mutate()} className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-100 hover:text-red-600" title="Remove">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 p-3">
        <p className="mb-1.5 text-xs font-semibold text-slate-500">Your reply</p>
        <Textarea id={`reply-${r.id}`} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Tap 'Reply with AI' or write your own reply" className="min-h-16 bg-white text-sm" />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => draft.mutate()} loading={draft.isPending}>
            <Sparkles className="size-3.5" /> {reply ? "Rewrite with AI" : "Reply with AI"}
          </Button>
          {reply && (
            <>
              <Button size="sm" variant="secondary" onClick={copyAndOpen}>
                <Copy className="size-3.5" /> Copy & open Google <ExternalLink className="size-3" />
              </Button>
              {r.replyStatus !== "REPLIED" ? (
                <Button size="sm" onClick={() => save.mutate({ reply, replyStatus: "REPLIED" })} loading={save.isPending}>
                  <Check className="size-3.5" /> Mark as replied
                </Button>
              ) : (
                reply !== (r.reply ?? "") && (
                  <Button size="sm" onClick={() => save.mutate({ reply })} loading={save.isPending}>
                    Save reply
                  </Button>
                )
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

function AddReviewModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ author: "", rating: 5, text: "" });
  const save = useMutation({
    mutationFn: () => post("/ai/reviews", f),
    onSuccess: () => {
      toast("Review added");
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open onClose={onClose} title="Add a Google review">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label="Customer name (as on Google)">
          <Input required autoFocus value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
        </Field>
        <Field label="Stars">
          <div className="flex gap-1" role="radiogroup" aria-label="Stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button type="button" key={n} role="radio" aria-checked={f.rating === n} onClick={() => setF({ ...f, rating: n })} className={cx("text-3xl", n <= f.rating ? "text-amber-400" : "text-slate-300")}>
                ★
              </button>
            ))}
          </div>
        </Field>
        <Field label="Review text">
          <Textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
        </Field>
        <Button type="submit" className="w-full" loading={save.isPending}>
          Add review
        </Button>
      </form>
    </Modal>
  );
}
