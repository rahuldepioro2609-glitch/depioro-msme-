import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  RotateCcw,
  Search,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HelpTooltip } from "./HelpTooltip";
import { Badge, Button, Card, EmptyState, Input, Spinner, cx, errorText, useToast } from "./ui";
import { api, post } from "../lib/api";

type KbCategory =
  | "GETTING_STARTED"
  | "GBP_LOCAL_SEO"
  | "REVIEWS"
  | "CONTENT_SOCIAL"
  | "WHATSAPP_CRM"
  | "BILLING_PLANS";

interface KbArticle {
  slug: string;
  title: string;
  category: KbCategory;
  summary: string;
  body: string;
  steps: string[];
  tags: string[];
  helpfulCount: number;
  notHelpfulCount: number;
  updatedAt: string;
}

interface KbWalkthrough {
  id: string;
  title: string;
  description: string;
  estimatedMinutes: number;
  category: KbCategory;
  steps: { id: string; title: string; description: string; route: string; tip?: string }[];
}

interface KbResponse {
  articles: KbArticle[];
  walkthroughs: KbWalkthrough[];
  categories: { id: KbCategory; label: string; count: number }[];
  summary: {
    totalArticles: number;
    publishedArticles: number;
    totalWalkthroughs: number;
    helpfulnessRatePct: number;
  };
}

const PROGRESS_STORAGE_KEY = "depioro_kb_walkthrough_progress_v1";

function loadProgress(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function KnowledgeBasePanel() {
  const qc = useQueryClient();
  const toast = useToast();
  const [category, setCategory] = useState<string>("ALL");
  const [searchQ, setSearchQ] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [votedSlugs, setVotedSlugs] = useState<Record<string, "yes" | "no">>({});
  const [voting, setVoting] = useState(false);
  const [progress, setProgress] = useState<Record<string, string[]>>(() => loadProgress());

  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore quota/private-mode errors
    }
  }, [progress]);

  const kbQ = useQuery({
    queryKey: ["support-kb", category, searchQ.trim()],
    queryFn: () => {
      const params = new URLSearchParams();
      if (category !== "ALL") params.set("category", category);
      if (searchQ.trim()) params.set("q", searchQ.trim());
      const qs = params.toString();
      return api<KbResponse>(`/support/kb${qs ? `?${qs}` : ""}`);
    },
  });

  const data = kbQ.data;
  const articles = data?.articles ?? [];
  const walkthroughs = data?.walkthroughs ?? [];
  const categories = data?.categories ?? [];
  const activeArticle =
    (selectedSlug ? articles.find((a) => a.slug === selectedSlug) : undefined) ?? articles[0] ?? null;

  async function handleFeedback(slug: string, helpful: boolean) {
    if (votedSlugs[slug] || voting) return;
    setVoting(true);
    try {
      await post(`/support/kb/${encodeURIComponent(slug)}/feedback`, { helpful });
      setVotedSlugs((prev) => ({ ...prev, [slug]: helpful ? "yes" : "no" }));
      toast(helpful ? "Thanks for the feedback!" : "Thanks — we'll improve this guide.");
      await qc.invalidateQueries({ queryKey: ["support-kb"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setVoting(false);
    }
  }

  function toggleStep(walkthroughId: string, stepId: string) {
    setProgress((prev) => {
      const current = new Set(prev[walkthroughId] ?? []);
      if (current.has(stepId)) current.delete(stepId);
      else current.add(stepId);
      return { ...prev, [walkthroughId]: Array.from(current) };
    });
  }

  function resetWalkthrough(walkthroughId: string) {
    setProgress((prev) => {
      const next = { ...prev };
      delete next[walkthroughId];
      return next;
    });
  }

  const labelByCat = new Map(categories.map((c) => [c.id, c.label]));

  return (
    <div className="space-y-6">
      {/* Guided Walkthroughs */}
      {walkthroughs.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Compass className="size-4 text-brand-600" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
              Interactive Walkthroughs
            </h2>
            <HelpTooltip text="Check off each step as you complete it. Progress is saved automatically on this device." />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {walkthroughs.map((w) => {
              const doneSet = new Set(progress[w.id] ?? []);
              const doneCount = w.steps.filter((s) => doneSet.has(s.id)).length;
              const pct = Math.round((doneCount / Math.max(1, w.steps.length)) * 100);
              return (
                <Card key={w.id} className="flex flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">{w.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">{w.description}</p>
                    </div>
                    <Badge color={pct === 100 ? "green" : "brand"}>
                      {pct === 100 ? "Done" : `${doneCount}/${w.steps.length}`}
                    </Badge>
                  </div>

                  <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" /> ~{w.estimatedMinutes} min
                    </span>
                    <span className="ml-auto font-semibold text-slate-700">{pct}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cx(
                        "h-full rounded-full transition-all",
                        pct === 100 ? "bg-emerald-500" : "bg-brand-600",
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <ul className="mt-3 flex-1 space-y-2">
                    {w.steps.map((step) => {
                      const checked = doneSet.has(step.id);
                      return (
                        <li key={step.id} className="flex items-start gap-2 rounded-xl bg-slate-50/80 p-2.5">
                          <button
                            type="button"
                            onClick={() => toggleStep(w.id, step.id)}
                            aria-label={checked ? `Unmark ${step.title}` : `Complete ${step.title}`}
                            className="mt-0.5 shrink-0 text-brand-600"
                          >
                            {checked ? (
                              <CheckCircle2 className="size-4 text-emerald-600" />
                            ) : (
                              <Circle className="size-4 text-slate-300 hover:text-brand-500" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span
                                className={cx(
                                  "text-xs font-semibold",
                                  checked ? "text-slate-400 line-through" : "text-slate-800",
                                )}
                              >
                                {step.title}
                              </span>
                              {step.tip && <HelpTooltip text={step.tip} />}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">{step.description}</p>
                            <Link
                              to={step.route}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                            >
                              Go to page <ArrowRight className="size-3" />
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {doneCount > 0 && (
                    <button
                      type="button"
                      onClick={() => resetWalkthrough(w.id)}
                      className="mt-3 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600"
                    >
                      <RotateCcw className="size-3" /> Reset progress
                    </button>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Searchable Help Center */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="size-4 text-brand-600" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
              Help Articles & Guides
            </h2>
            {data?.summary && (
              <Badge color="gray">{data.summary.totalArticles} guides</Badge>
            )}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" />
            <Input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search guides, GST, reviews, GBP..."
              className="pl-9"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategory("ALL")}
            className={cx(
              "rounded-full px-3 py-1 text-xs font-semibold transition",
              category === "ALL"
                ? "bg-brand-600 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
            )}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={cx(
                "rounded-full px-3 py-1 text-xs font-semibold transition",
                category === c.id
                  ? "bg-brand-600 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
              )}
            >
              {c.label} ({c.count})
            </button>
          ))}
        </div>

        {kbQ.isLoading ? (
          <Spinner />
        ) : articles.length === 0 ? (
          <Card>
            <EmptyState
              icon={<BookOpen className="size-7" />}
              title="No matching help articles"
              text="Try a shorter keyword or clear the category filter to browse all guides."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="divide-y divide-slate-100 overflow-hidden">
              {articles.map((a) => (
                <button
                  key={a.slug}
                  type="button"
                  onClick={() => setSelectedSlug(a.slug)}
                  className={cx(
                    "w-full px-4 py-3.5 text-left transition hover:bg-slate-50",
                    activeArticle?.slug === a.slug && "bg-brand-50/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge color="gray">{labelByCat.get(a.category) ?? a.category}</Badge>
                    <span className="text-[11px] text-slate-400">{a.helpfulCount} helpful</span>
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-slate-900">{a.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.summary}</p>
                </button>
              ))}
            </Card>

            <Card className="p-6 lg:col-span-2">
              {activeArticle && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color="brand">{labelByCat.get(activeArticle.category) ?? activeArticle.category}</Badge>
                    {activeArticle.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                  <div>
                    <h3 className="text-xl font-extrabold text-slate-900">{activeArticle.title}</h3>
                    <p className="mt-1.5 text-sm font-medium text-slate-600">{activeArticle.summary}</p>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {activeArticle.body}
                  </p>

                  {activeArticle.steps.length > 0 && (
                    <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
                      <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Step-by-step instructions
                      </h4>
                      <ol className="space-y-2 text-sm text-slate-800">
                        {activeArticle.steps.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
                              {idx + 1}
                            </span>
                            <span className="leading-snug">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <span className="text-xs font-semibold text-slate-600">
                      Was this guide helpful?
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant={votedSlugs[activeArticle.slug] === "yes" ? "primary" : "secondary"}
                        disabled={Boolean(votedSlugs[activeArticle.slug]) || voting}
                        onClick={() => handleFeedback(activeArticle.slug, true)}
                      >
                        <ThumbsUp className="size-3.5" /> Yes ({activeArticle.helpfulCount})
                      </Button>
                      <Button
                        size="sm"
                        variant={votedSlugs[activeArticle.slug] === "no" ? "danger" : "secondary"}
                        disabled={Boolean(votedSlugs[activeArticle.slug]) || voting}
                        onClick={() => handleFeedback(activeArticle.slug, false)}
                      >
                        <ThumbsDown className="size-3.5" /> No ({activeArticle.notHelpfulCount})
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
