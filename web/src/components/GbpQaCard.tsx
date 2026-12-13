import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, HelpCircle, MessageSquarePlus, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Input, Textarea, cx, errorText, useToast } from "./ui";
import { api, del, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";

interface GoogleQuestionItem {
  id: string;
  source: "GOOGLE" | "MANUAL" | "FAQ_SEED";
  externalKey: string;
  googleName: string | null;
  author: string;
  question: string;
  upvoteCount: number;
  answer: string | null;
  status: "UNANSWERED" | "DRAFTED" | "PUBLISHED";
  askedAt: string | null;
  answeredAt: string | null;
}

interface StarterFaq {
  key: string;
  question: string;
  answer: string;
  topic: string;
}

interface QaResponse {
  connected: boolean;
  questions: GoogleQuestionItem[];
  health: {
    total: number;
    unanswered: number;
    drafted: number;
    published: number;
    answerRate: number;
  };
  starterFaqs: StarterFaq[];
}

export function GbpQaCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const qc = useQueryClient();
  const toast = useToast();

  const [filter, setFilter] = useState<"ALL" | "UNANSWERED" | "DRAFTED" | "PUBLISHED">("ALL");
  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: ["google-qa", business.id],
    queryFn: () => api<QaResponse>("/google/questions"),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["google-qa", business.id] });

  const syncLive = useMutation({
    mutationFn: () => post<{ ok: boolean; synced: number }>("/google/questions/sync"),
    onSuccess: (res) => {
      toast(`Synced ${res.synced} question(s) from Google Business Profile`, "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const createQuestion = useMutation({
    mutationFn: (payload: { question: string; answer?: string; source?: "MANUAL" | "FAQ_SEED"; externalKey?: string }) =>
      post("/google/questions", payload),
    onSuccess: () => {
      setNewQuestion("");
      setNewAnswer("");
      toast("Question / FAQ added to GBP Q&A library", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const autoDraft = useMutation({
    mutationFn: (id: string) => post<GoogleQuestionItem>(`/google/questions/${id}/draft`),
    onSuccess: (updated) => {
      setDrafts((prev) => ({ ...prev, [updated.id]: updated.answer ?? "" }));
      toast("Answer drafted from your business profile", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const publishAnswer = useMutation({
    mutationFn: ({ id, answer }: { id: string; answer: string }) =>
      post<{ question: GoogleQuestionItem; googleSync: { provider: string } }>(`/google/questions/${id}/answer`, { answer }),
    onSuccess: (res) => {
      toast(
        res.googleSync.provider === "google"
          ? "Answer published live on Google Maps"
          : "Answer saved to your GBP Q&A knowledge base",
        "success",
      );
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeQuestion = useMutation({
    mutationFn: (id: string) => del(`/google/questions/${id}`),
    onSuccess: refresh,
    onError: (e) => toast(errorText(e), "error"),
  });

  if (query.isLoading || !query.data) return null;

  const { connected, questions, health, starterFaqs } = query.data;
  const existingKeys = new Set(questions.map((q) => q.externalKey));
  const unseededFaqs = starterFaqs.filter((f) => !existingKeys.has(f.key));
  const filtered = filter === "ALL" ? questions : questions.filter((q) => q.status === filter);

  return (
    <Card className="space-y-5 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <HelpCircle className="size-4 text-brand-600" />
            <h2 className="font-semibold text-slate-900">GBP Q&A Manager & FAQ Knowledge Sync</h2>
            <Badge color={health.answerRate >= 80 ? "green" : health.answerRate >= 50 ? "amber" : "red"}>
              {health.answerRate}% Answered ({health.published}/{health.total})
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Answer customer questions on Google Maps and pre-seed high-intent FAQs (hours, delivery, UPI/GST) to boost conversions.
          </p>
        </div>
        {canManage && connected && (
          <Button size="sm" variant="secondary" onClick={() => syncLive.mutate()} loading={syncLive.isPending}>
            <RefreshCw className="size-3.5" /> Sync from Google
          </Button>
        )}
      </div>

      {/* Starter FAQ Seeder */}
      {canManage && unseededFaqs.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <p className="text-xs font-semibold text-slate-800">
            1-Click Starter FAQs (pre-filled from your business profile)
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {unseededFaqs.map((faq) => (
              <div
                key={faq.key}
                className="flex items-start justify-between gap-2 rounded-xl bg-white p-2.5 text-xs ring-1 ring-slate-200/80"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800">{faq.question}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{faq.answer}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="shrink-0"
                  onClick={() =>
                    createQuestion.mutate({
                      question: faq.question,
                      answer: faq.answer,
                      source: "FAQ_SEED",
                      externalKey: faq.key,
                    })
                  }
                  loading={createQuestion.isPending}
                >
                  + Add
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Custom Question / FAQ */}
      {canManage && (
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-3.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <MessageSquarePlus className="size-3.5 text-brand-600" />
            Add Question or Owner FAQ
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              placeholder="e.g. Do you offer same-day doorstep delivery?"
            />
            <Input
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
              placeholder="Optional answer (leave blank to auto-draft later)"
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={newQuestion.trim().length < 5}
            loading={createQuestion.isPending}
            onClick={() =>
              createQuestion.mutate({
                question: newQuestion.trim(),
                answer: newAnswer.trim() || undefined,
                source: newAnswer.trim() ? "FAQ_SEED" : "MANUAL",
              })
            }
          >
            Save to Q&A Library
          </Button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["ALL", `All (${health.total})`],
            ["UNANSWERED", `Unanswered (${health.unanswered})`],
            ["DRAFTED", `Drafted (${health.drafted})`],
            ["PUBLISHED", `Published (${health.published})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={cx(
              "rounded-full px-3 py-1 text-xs font-medium transition",
              filter === k ? "bg-ink-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Question Cards */}
      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          No questions in this view yet. Add a starter FAQ above or sync live customer questions from Google.
        </p>
      ) : (
        <div className="space-y-3">
          {filtered.map((q) => {
            const currentAnswer = drafts[q.id] ?? q.answer ?? "";
            return (
              <div key={q.id} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge color={q.status === "PUBLISHED" ? "green" : q.status === "DRAFTED" ? "amber" : "red"}>
                        {q.status === "PUBLISHED" ? "Published" : q.status === "DRAFTED" ? "Drafted" : "Needs Answer"}
                      </Badge>
                      <Badge color="blue">{q.source === "GOOGLE" ? "Google Maps" : q.source === "FAQ_SEED" ? "Owner FAQ" : "Manual"}</Badge>
                      <span className="text-slate-500">Asked by {q.author}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{q.question}</p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => removeQuestion.mutate(q.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label="Delete question"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>

                {canManage ? (
                  <div className="space-y-2">
                    <Textarea
                      value={currentAnswer}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Write an accurate, helpful answer..."
                      className="min-h-20 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => autoDraft.mutate(q.id)}
                        loading={autoDraft.isPending && autoDraft.variables === q.id}
                      >
                        <Sparkles className="size-3.5" /> Auto-Draft
                      </Button>
                      <Button
                        size="sm"
                        disabled={currentAnswer.trim().length < 5}
                        loading={publishAnswer.isPending && publishAnswer.variables?.id === q.id}
                        onClick={() => publishAnswer.mutate({ id: q.id, answer: currentAnswer.trim() })}
                      >
                        {q.status === "PUBLISHED" ? (
                          <>
                            <CheckCircle2 className="size-3.5" /> Update Answer
                          </>
                        ) : (
                          <>
                            <Send className="size-3.5" /> {connected && q.googleName ? "Publish to Google" : "Publish Answer"}
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                ) : (
                  q.answer && <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">{q.answer}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
