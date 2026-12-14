import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Filter, Globe, Link2, Sparkles, Upload } from "lucide-react";
import { useState } from "react";
import { api, post, put } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea, cx, errorText, useToast } from "./ui";

export interface PlatformBreakdownItem {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
  supportsDirectReply: boolean;
  connected: boolean;
  profileUrl: string | null;
  count: number;
  avgRating: number | null;
  unrepliedCount: number;
  responseRatePct: number;
  sharePct: number;
  healthStatus: "STRONG" | "NEEDS_ATTENTION" | "NOT_TRACKED";
}

interface PlatformsResponse {
  rollup: {
    summary: {
      totalReviews: number;
      weightedAverageRating: number | null;
      unrepliedCount: number;
      responseRatePct: number;
      activePlatformsCount: number;
      connectedPlatformsCount: number;
    };
    platforms: PlatformBreakdownItem[];
    highlights: string[];
  };
}

const SAMPLE_CSV = `author,rating,text,date
Aarav Sharma,5,"Fast delivery and genuine quality, highly recommended!",2026-11-18
Priya Verma,4,"Polite staff and clean showroom, parking was slightly tight.",2026-11-22
Rohan Joshi,5,"Best pricing in the market, will order again.",2026-11-29`;

export function MultiPlatformReviewsCard({
  activePlatform,
  onSelectPlatform,
}: {
  activePlatform: string;
  onSelectPlatform: (platform: string) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [editingPlatform, setEditingPlatform] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState("");
  const [importing, setImporting] = useState(false);
  const [importSource, setImportSource] = useState("JUSTDIAL");
  const [csvText, setCsvText] = useState("");

  const { data } = useQuery({
    queryKey: ["ai-reviews-platforms"],
    queryFn: () => api<PlatformsResponse>("/ai/reviews/platforms"),
  });

  const invalidateAll = () => {
    ["ai-reviews", "ai-reviews-platforms", "ai-reviews-intelligence", "ai-overview"].forEach((k) =>
      qc.invalidateQueries({ queryKey: [k] }),
    );
  };

  const savePlatform = useMutation({
    mutationFn: (payload: { platform: string; profileUrl: string | null; enabled?: boolean }) =>
      put<PlatformsResponse>("/ai/reviews/platforms", payload),
    onSuccess: () => {
      toast(tr("Platform listing saved"));
      setEditingPlatform(null);
      setUrlDraft("");
      invalidateAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const bulkImport = useMutation({
    mutationFn: () =>
      post<{ imported: number; skippedDuplicates: number; errors: { row: number; reason: string }[] }>(
        "/ai/reviews/import",
        { defaultSource: importSource, csv: csvText },
      ),
    onSuccess: (r) => {
      const msg =
        r.skippedDuplicates > 0
          ? tr("Imported {i} reviews ({s} duplicates skipped)", { i: r.imported, s: r.skippedDuplicates })
          : tr("Imported {i} reviews into your unified inbox", { i: r.imported });
      toast(msg);
      setImporting(false);
      setCsvText("");
      invalidateAll();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (!data) return null;
  const { summary, platforms, highlights } = data.rollup;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Globe className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-extrabold text-slate-900">{tr("Multi-Platform Reputation Aggregator")}</h2>
              <Badge color="brand">{tr("{n} active channels", { n: summary.activePlatformsCount })}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Unify reviews from Google, Justdial, Facebook, IndiaMART, Zomato, Swiggy, Practo & TripAdvisor into one inbox.")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activePlatform && (
            <Button size="sm" variant="secondary" onClick={() => onSelectPlatform("")}>
              <Filter className="size-3.5" /> {tr("Clear platform filter")}
            </Button>
          )}
          <Button size="sm" onClick={() => setImporting(true)}>
            <Upload className="size-3.5" /> {tr("Bulk Import CSV")}
          </Button>
        </div>
      </div>

      {/* Unified KPI strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Unified Rating")}</p>
          <p className="mt-1 text-xl font-extrabold text-slate-900">
            {summary.weightedAverageRating != null ? `${summary.weightedAverageRating.toFixed(1)}★` : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("All Reviews")}</p>
          <p className="mt-1 text-xl font-extrabold text-slate-900">{summary.totalReviews}</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Response Rate")}</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">{summary.responseRatePct}%</p>
          <p className="text-[11px] text-slate-500">{tr("{n} awaiting reply", { n: summary.unrepliedCount })}</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Connected")}</p>
          <p className="mt-1 text-xl font-extrabold text-indigo-700">
            {summary.connectedPlatformsCount}/{platforms.length}
          </p>
        </div>
      </div>

      {/* Highlights */}
      {highlights.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {highlights.map((h, i) => (
            <div key={i} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-900">
              <Sparkles className="size-3 shrink-0 text-indigo-600" />
              <span>{h}</span>
            </div>
          ))}
        </div>
      )}

      {/* Platform cards grid */}
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {platforms.map((p) => {
          const isSelected = activePlatform === p.id;
          const isEditing = editingPlatform === p.id;
          return (
            <div
              key={p.id}
              className={cx(
                "rounded-xl border p-3 transition-colors",
                isSelected ? "border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500" : "border-slate-200/80 bg-white",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                  <span className="truncate text-sm font-bold text-slate-900">{p.shortLabel}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {p.healthStatus === "STRONG" && <Badge color="green">{tr("Strong")}</Badge>}
                  {p.healthStatus === "NEEDS_ATTENTION" && <Badge color="red">{tr("Action")}</Badge>}
                  {p.profileUrl && (
                    <a
                      href={p.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title={tr("Open listing")}
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="mt-2 flex items-baseline justify-between text-xs text-slate-600">
                <span>
                  <strong className="text-sm text-slate-900">{p.count}</strong> {tr("reviews")}
                  {p.avgRating != null ? ` · ${p.avgRating.toFixed(1)}★` : ""}
                </span>
                <span>{p.count > 0 ? `${p.responseRatePct}% ${tr("replied")}` : tr("Not tracked")}</span>
              </div>

              {isEditing ? (
                <form
                  className="mt-2.5 flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    savePlatform.mutate({
                      platform: p.id,
                      profileUrl: urlDraft.trim() || null,
                      enabled: Boolean(urlDraft.trim()),
                    });
                  }}
                >
                  <Input
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="https://..."
                    className="h-8 text-xs"
                    autoFocus
                  />
                  <Button size="sm" type="submit" loading={savePlatform.isPending} className="h-8 px-2">
                    <Check className="size-3.5" />
                  </Button>
                </form>
              ) : (
                <div className="mt-2.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectPlatform(isSelected ? "" : p.id)}
                    className={cx(
                      "rounded-lg px-2 py-1 text-xs font-semibold transition-colors",
                      isSelected
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                  >
                    {isSelected ? tr("Filtering") : tr("Filter inbox")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlatform(p.id);
                      setUrlDraft(p.profileUrl ?? "");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    <Link2 className="size-3" /> {p.profileUrl ? tr("Edit URL") : tr("Link URL")}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bulk CSV Import Modal */}
      {importing && (
        <Modal open onClose={() => setImporting(false)} title={tr("Bulk Import Multi-Platform Reviews")}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              bulkImport.mutate();
            }}
            className="space-y-4"
          >
            <Field label={tr("Default Platform")}>
              <Select value={importSource} onChange={(e) => setImportSource(e.target.value)}>
                {platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={tr("Paste CSV rows (author, rating, text, date)")}
              hint={tr("Duplicates are automatically skipped via SHA-256 fingerprinting. Max 100 rows per import.")}
            >
              <Textarea
                required
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={SAMPLE_CSV}
                className="min-h-40 font-mono text-xs"
              />
            </Field>
            <div className="flex items-center justify-between gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setCsvText(SAMPLE_CSV)}>
                {tr("Load sample CSV")}
              </Button>
              <Button type="submit" loading={bulkImport.isPending}>
                <Upload className="size-3.5" /> {tr("Import Reviews")}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  );
}
