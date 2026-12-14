import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Code2, Copy, ExternalLink, LayoutGrid, Pin, ShieldCheck, Sparkles, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, cx, errorText, useToast } from "./ui";
import { api, put } from "../lib/api";
import { tr } from "../lib/i18n";

type WidgetLayout = "GRID" | "CAROUSEL" | "LIST" | "BADGE" | "FLOATING";
type WidgetTheme = "LIGHT" | "DARK" | "BRAND";

interface ReviewWidgetConfig {
  enabled: boolean;
  layout: WidgetLayout;
  theme: WidgetTheme;
  accentColor: string;
  minRating: number;
  maxReviews: number;
  showReviewerName: boolean;
  showDate: boolean;
  showReply: boolean;
  showWriteReviewCta: boolean;
  ctaText: string;
  showOnStorefront: boolean;
  hideDepioroBadge: boolean;
  pinnedReviewIds: string[];
}

interface WidgetPayload {
  business: { name: string; city: string | null; category: string | null; slug: string };
  summary: { averageRating: number; totalReviews: number; fiveStarCount: number; trustLabel: string };
  ctaUrl: string | null;
  config: ReviewWidgetConfig;
  reviews: {
    id: string;
    author: string;
    initials: string;
    rating: number;
    text: string;
    reply: string | null;
    dateIso: string;
    pinned: boolean;
  }[];
}

interface WidgetSnippets {
  embedUrl: string;
  badgeUrl: string;
  jsonUrl: string;
  recommendedHeight: number;
  iframeHtml: string;
  scriptHtml: string;
  badgeImgHtml: string;
}

interface WidgetStudioResponse {
  config: ReviewWidgetConfig;
  payload: WidgetPayload;
  snippets: WidgetSnippets;
  storeUrl: string | null;
  eligibleReviews: { id: string; author: string; rating: number; text: string }[];
}

const LAYOUT_OPTIONS: { id: WidgetLayout; label: string }[] = [
  { id: "GRID", label: "Grid" },
  { id: "CAROUSEL", label: "Carousel" },
  { id: "LIST", label: "List" },
  { id: "BADGE", label: "Trust Badge" },
  { id: "FLOATING", label: "Floating Pill" },
];

const THEME_OPTIONS: { id: WidgetTheme; label: string }[] = [
  { id: "LIGHT", label: "Light" },
  { id: "DARK", label: "Dark" },
  { id: "BRAND", label: "Brand" },
];

type SnippetTab = "iframe" | "script" | "badge" | "json";

export function ReviewWidgetStudioCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [snippetTab, setSnippetTab] = useState<SnippetTab>("iframe");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReviewWidgetConfig | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-review-widget"],
    queryFn: () => api<WidgetStudioResponse>("/ai/reviews/widget"),
  });

  useEffect(() => {
    if (data?.config && !draft) {
      setDraft(data.config);
    }
  }, [data?.config, draft]);

  const save = useMutation({
    mutationFn: (cfg: ReviewWidgetConfig) => put<WidgetStudioResponse>("/ai/reviews/widget", cfg),
    onSuccess: (updated) => {
      setDraft(updated.config);
      qc.setQueryData(["ai-review-widget"], updated);
      toast(tr("Review widget settings saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast(tr("Embed code copied"));
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  if (isLoading || !data || !draft) {
    return (
      <Card className="p-4">
        <Spinner />
      </Card>
    );
  }

  const { payload, snippets } = data;
  const activeSnippet =
    snippetTab === "iframe"
      ? snippets.iframeHtml
      : snippetTab === "script"
        ? snippets.scriptHtml
        : snippetTab === "badge"
          ? snippets.badgeImgHtml
          : snippets.jsonUrl;

  const togglePin = (id: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.pinnedReviewIds.includes(id);
      const next = exists
        ? prev.pinnedReviewIds.filter((x) => x !== id)
        : [...prev.pinnedReviewIds, id].slice(0, 6);
      return { ...prev, pinnedReviewIds: next };
    });
  };

  const isDarkPreview = draft.theme === "DARK";
  const isBrandPreview = draft.theme === "BRAND";

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Code2 className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold">{tr("Embeddable Review Widgets & Trust Badges")}</h2>
              <Badge color={draft.enabled ? "green" : "slate"}>{draft.enabled ? tr("Live") : tr("Paused")}</Badge>
              {draft.showOnStorefront && <Badge color="brand">{tr("On Storefront")}</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Showcase verified Google reviews on your website, landing pages, email signature, and DEPIORO Storefront.")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={snippets.embedUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            <ExternalLink className="size-3.5" /> {tr("Open live widget")}
          </a>
          <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
            <LayoutGrid className="size-3.5" /> {open ? tr("Hide Studio") : tr("Customize & Get Code")}
          </Button>
        </div>
      </div>

      {/* Compact Trust Summary Strip */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Trust Badge Rating")}</p>
          <p className="mt-1 flex items-center gap-1.5 text-lg font-extrabold">
            <Star className="size-4 fill-amber-400 text-amber-400" />
            {payload.summary.totalReviews > 0 ? payload.summary.averageRating.toFixed(1) : "—"}
            <span className="text-xs font-medium text-slate-500">({payload.summary.totalReviews} {tr("reviews")})</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Trust Grade")}</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="size-4" /> {payload.summary.trustLabel}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Curated in Widget")}</p>
          <p className="mt-1 text-sm font-bold">
            {payload.reviews.length} {tr("reviews")} · {draft.layout} ({draft.theme})
          </p>
        </div>
      </div>

      {open && (
        <div className="mt-5 space-y-5 border-t border-slate-200 pt-5 dark:border-slate-800">
          {/* Controls Grid */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <Field label={tr("Widget Layout")}>
                <div className="flex flex-wrap gap-1.5">
                  {LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, layout: opt.id })}
                      className={cx(
                        "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                        draft.layout === opt.id
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label={tr("Theme")}>
                  <Select
                    value={draft.theme}
                    onChange={(e) => setDraft({ ...draft, theme: e.target.value as WidgetTheme })}
                  >
                    {THEME_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={tr("Accent Color")}>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.accentColor}
                      onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                      className="h-9 w-11 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                    />
                    <Input
                      value={draft.accentColor}
                      onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                      className="font-mono text-xs"
                    />
                  </div>
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label={tr("Minimum Star Rating")}>
                  <Select
                    value={String(draft.minRating)}
                    onChange={(e) => setDraft({ ...draft, minRating: Number(e.target.value) })}
                  >
                    <option value="5">5★ only</option>
                    <option value="4">4★ & above</option>
                    <option value="3">3★ & above</option>
                    <option value="1">All ratings (1–5★)</option>
                  </Select>
                </Field>
                <Field label={tr("Max Reviews Shown")}>
                  <Select
                    value={String(draft.maxReviews)}
                    onChange={(e) => setDraft({ ...draft, maxReviews: Number(e.target.value) })}
                  >
                    {[3, 4, 6, 9, 12].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} reviews
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field label={tr("Review Button CTA Text")}>
                <Input
                  value={draft.ctaText}
                  onChange={(e) => setDraft({ ...draft, ctaText: e.target.value })}
                  maxLength={48}
                />
              </Field>
            </div>

            {/* Toggles & Pinning */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Display & Storefront Controls")}</p>
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800 sm:grid-cols-2">
                {(
                  [
                    ["enabled", tr("Public widget enabled")],
                    ["showOnStorefront", tr("Show on DEPIORO Storefront")],
                    ["showReviewerName", tr("Show reviewer names")],
                    ["showDate", tr("Show review dates")],
                    ["showReply", tr("Show owner replies")],
                    ["showWriteReviewCta", tr("Show 'Write a Review' button")],
                    ["hideDepioroBadge", tr("Hide DEPIORO badge")],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(draft[key])}
                      onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })}
                      className="size-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              {data.eligibleReviews.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <Pin className="size-3.5" /> {tr("Pin favorite reviews to top")} ({draft.pinnedReviewIds.length}/6)
                  </p>
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
                    {data.eligibleReviews.slice(0, 12).map((r) => {
                      const pinned = draft.pinnedReviewIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => togglePin(r.id)}
                          className={cx(
                            "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition",
                            pinned
                              ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                              : "hover:bg-slate-50 dark:hover:bg-slate-900",
                          )}
                        >
                          <span className="truncate">
                            {"★".repeat(r.rating)} {r.author} {r.text ? `— ${r.text}` : ""}
                          </span>
                          <span className="shrink-0 text-[10px] font-bold">{pinned ? tr("Pinned") : tr("Pin")}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button size="sm" onClick={() => save.mutate(draft)} loading={save.isPending}>
                  <Sparkles className="size-3.5" /> {tr("Save Widget Settings")}
                </Button>
              </div>
            </div>
          </div>

          {/* Live Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{tr("Live Preview")}</p>
              {data.storeUrl && draft.showOnStorefront && (
                <a href={data.storeUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-600 hover:underline">
                  {tr("View on Storefront")} ↗
                </a>
              )}
            </div>
            <div
              className="rounded-2xl border p-4 transition"
              style={{
                background: isBrandPreview ? draft.accentColor : isDarkPreview ? "#0f172a" : "#ffffff",
                borderColor: isBrandPreview ? "rgba(255,255,255,0.22)" : isDarkPreview ? "#334155" : "#e2e8f0",
                color: isBrandPreview || isDarkPreview ? "#f8fafc" : "#0f172a",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="text-2xl font-extrabold"
                    style={{ color: isBrandPreview ? "#ffffff" : draft.accentColor }}
                  >
                    {payload.summary.totalReviews > 0 ? payload.summary.averageRating.toFixed(1) : "5.0"}
                  </span>
                  <div>
                    <p className="text-sm font-bold">{payload.business.name}</p>
                    <p className="text-xs opacity-75">
                      <span className="text-amber-400">
                        {"★".repeat(Math.round(payload.summary.averageRating || 5))}
                      </span>{" "}
                      · {payload.summary.totalReviews} Google reviews · {payload.summary.trustLabel}
                    </p>
                  </div>
                </div>
                {draft.showWriteReviewCta && (
                  <span
                    className="rounded-lg px-3 py-1.5 text-xs font-bold"
                    style={{
                      background: isBrandPreview ? "#ffffff" : draft.accentColor,
                      color: isBrandPreview ? draft.accentColor : "#ffffff",
                    }}
                  >
                    {draft.ctaText}
                  </span>
                )}
              </div>

              {draft.layout !== "BADGE" && draft.layout !== "FLOATING" && (
                <div
                  className={cx(
                    "mt-4 gap-3",
                    draft.layout === "LIST"
                      ? "flex flex-col"
                      : draft.layout === "CAROUSEL"
                        ? "flex overflow-x-auto pb-1"
                        : "grid sm:grid-cols-2 lg:grid-cols-3",
                  )}
                >
                  {payload.reviews.length === 0 ? (
                    <p className="text-xs opacity-75">{tr("No reviews match the current star filter yet.")}</p>
                  ) : (
                    payload.reviews.slice(0, 3).map((r) => (
                      <div
                        key={r.id}
                        className={cx(
                          "rounded-xl border p-3 text-xs",
                          draft.layout === "CAROUSEL" && "w-64 shrink-0",
                        )}
                        style={{
                          background: isBrandPreview ? "rgba(255,255,255,0.12)" : isDarkPreview ? "#1e293b" : "#f8fafc",
                          borderColor: isBrandPreview ? "rgba(255,255,255,0.2)" : isDarkPreview ? "#334155" : "#e2e8f0",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">{draft.showReviewerName ? r.author : "Verified Customer"}</span>
                          <span className="text-amber-400">{"★".repeat(r.rating)}</span>
                        </div>
                        <p className="mt-1.5 line-clamp-3 opacity-90">{r.text || `Rated ${r.rating}/5 on Google.`}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Copy Embed Code Snippets */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
                {(
                  [
                    ["iframe", "HTML iFrame"],
                    ["script", "JS Snippet"],
                    ["badge", "SVG Trust Badge"],
                    ["json", "JSON Feed"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSnippetTab(k)}
                    className={cx(
                      "rounded-lg px-2.5 py-1 transition",
                      snippetTab === k ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white" : "text-slate-600 dark:text-slate-300",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="secondary" onClick={() => copyText(snippetTab, activeSnippet)}>
                {copiedKey === snippetTab ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {copiedKey === snippetTab ? tr("Copied!") : tr("Copy Code")}
              </Button>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
              {activeSnippet}
            </pre>
          </div>
        </div>
      )}
    </Card>
  );
}
