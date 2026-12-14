import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookmarkPlus, CheckCircle2, Clock, Copy, Download, Hash, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { useState } from "react";
import { api, del, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, Textarea, cx, errorText, useToast } from "./ui";

type OptimizerChannel = "INSTAGRAM" | "FACEBOOK" | "GBP_UPDATE" | "WHATSAPP";

interface SavedHashtagSet {
  id: string;
  name: string;
  channel: OptimizerChannel;
  tags: string[];
  updatedAt: string;
}

interface ChannelPolicy {
  channel: OptimizerChannel;
  label: string;
  minTags: number;
  maxTags: number;
  recommendedTags: number;
  hashtagsAllowed: boolean;
  guidance: string;
}

interface SetsResponse {
  sets: SavedHashtagSet[];
  policies: ChannelPolicy[];
}

interface AnalyzeResponse {
  mix: {
    channel: OptimizerChannel;
    policy: ChannelPolicy;
    vertical: string;
    tiers: { tier: string; label: string; tags: string[] }[];
    recommendedTags: string[];
    localSeoKeywords: string[];
    excludedSpamOrBanned: string[];
  };
  audit: {
    score: number;
    grade: string;
    checks: { key: string; label: string; passed: boolean; note: string }[];
    flaggedSpamTags: string[];
  } | null;
  timing: {
    channel: OptimizerChannel;
    vertical: string;
    timezone: string;
    nextSlots: {
      date: string;
      dayName: string;
      timeIst: string;
      isoIst: string;
      score: number;
      tier: "PEAK" | "HIGH" | "STEADY";
      reason: string;
      gapBonus: boolean;
    }[];
    weeklySummary: { dayName: string; postsLast30d: number; recommended: boolean }[];
  };
  csv: string;
}

export function ReachOptimizerCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [channel, setChannel] = useState<OptimizerChannel>("INSTAGRAM");
  const [topic, setTopic] = useState("");
  const [occasion, setOccasion] = useState("");
  const [caption, setCaption] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [setName, setSetName] = useState("");
  const [result, setResult] = useState<AnalyzeResponse | null>(null);

  const { data: meta } = useQuery({
    queryKey: ["reach-optimizer-sets"],
    queryFn: () => api<SetsResponse>("/ai/reach-optimizer/sets"),
    staleTime: 60_000,
  });

  const analyze = useMutation({
    mutationFn: () =>
      post<AnalyzeResponse>("/ai/reach-optimizer/analyze", {
        channel,
        topic: topic.trim() || undefined,
        occasion: occasion.trim() || undefined,
        caption: caption.trim() || undefined,
        hashtags: selectedTags.length ? selectedTags : undefined,
      }),
    onSuccess: (res) => {
      setResult(res);
      setSelectedTags(res.mix.recommendedTags);
      toast(tr("Hashtag mix & IST peak slots ready"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveSet = useMutation({
    mutationFn: () =>
      post<{ set: SavedHashtagSet }>("/ai/reach-optimizer/sets", {
        name: setName.trim(),
        channel,
        tags: selectedTags,
      }),
    onSuccess: () => {
      setSetName("");
      qc.invalidateQueries({ queryKey: ["reach-optimizer-sets"] });
      toast(tr("Hashtag set saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeSet = useMutation({
    mutationFn: (id: string) => del(`/ai/reach-optimizer/sets/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reach-optimizer-sets"] });
      toast(tr("Hashtag set removed"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 15)));
  };

  const downloadCsv = () => {
    if (!result) return;
    const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depioro-reach-optimizer-${result.mix.channel.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(tr("Optimizer plan exported"));
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Hash className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("AI Hashtag, Local Keyword & IST Best-Time Optimizer")}</h2>
            <Badge color="brand">{tr("Reach Readiness")}</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Build balanced 4-tier local hashtag pyramids, audit caption reach safety, and pick high-engagement IST posting windows tailored to your business vertical.")}
          </p>
        </div>
        {result && (
          <Button size="sm" variant="secondary" onClick={downloadCsv}>
            <Download className="size-3.5" /> {tr("Export CSV")}
          </Button>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Field label={tr("Target Channel")}>
          <Select value={channel} onChange={(e) => setChannel(e.target.value as OptimizerChannel)}>
            {(meta?.policies ?? [
              { channel: "INSTAGRAM", label: "Instagram (Posts & Reels)" },
              { channel: "FACEBOOK", label: "Facebook Page" },
              { channel: "GBP_UPDATE", label: "Google Business Profile" },
              { channel: "WHATSAPP", label: "WhatsApp Status & Broadcast" },
            ]).map((p) => (
              <option key={p.channel} value={p.channel}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Topic / Product (optional)")}>
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={tr("e.g. Bridal makeup packages, Fresh sweets")} />
        </Field>
        <Field label={tr("Occasion / Festival (optional)")}>
          <Input value={occasion} onChange={(e) => setOccasion(e.target.value)} placeholder={tr("e.g. Weekend Sale, Diwali")} />
        </Field>
        <Field label={tr("Draft Caption to Audit (optional)")} className="md:col-span-3">
          <Textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className="min-h-16 text-xs"
            placeholder={tr("Paste a draft caption to score Reach Readiness, CTA strength, local city signal, and Brand DNA safety...")}
          />
        </Field>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={() => analyze.mutate()} loading={analyze.isPending}>
          <Sparkles className="size-4" /> {tr("Optimize Hashtags & IST Slots")}
        </Button>
        {selectedTags.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              navigator.clipboard.writeText(selectedTags.join(" "));
              toast(tr("Copied {n} hashtags", { n: selectedTags.length }));
            }}
          >
            <Copy className="size-3.5" /> {tr("Copy Selected")} ({selectedTags.length})
          </Button>
        )}
      </div>

      {/* Saved Reusable Hashtag Sets */}
      {meta?.sets && meta.sets.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <p className="mb-2 text-xs font-semibold text-slate-700">{tr("Saved Reusable Hashtag Sets")}</p>
          <div className="flex flex-wrap gap-2">
            {meta.sets.map((s) => (
              <div key={s.id} className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTags(s.tags);
                    navigator.clipboard.writeText(s.tags.join(" "));
                    toast(tr("Loaded & copied '{n}'", { n: s.name }));
                  }}
                  className="font-medium text-slate-800 hover:text-brand-700"
                  title={s.tags.join(" ")}
                >
                  {s.name} ({s.tags.length})
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => removeSet.mutate(s.id)}
                    className="text-slate-400 hover:text-red-600"
                    title={tr("Delete set")}
                  >
                    <Trash2 className="size-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {result && (
        <div className="mt-5 space-y-4 border-t border-slate-200 pt-4">
          {/* Channel policy notice */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            <span>
              <strong className="text-slate-900">{result.mix.policy.label}:</strong> {result.mix.policy.guidance}
            </span>
            <Badge color="blue">{result.mix.vertical.replace(/_/g, " ")}</Badge>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* 4-Tier Hashtag Pyramid + Local SEO Keywords */}
            <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {result.mix.policy.hashtagsAllowed ? tr("4-Tier Hashtag Pyramid") : tr("Local SEO Keywords (No Hashtags Needed)")}
                </h3>
                {result.mix.policy.hashtagsAllowed && (
                  <span className="text-[11px] text-slate-500">{selectedTags.length} {tr("selected")}</span>
                )}
              </div>

              {result.mix.policy.hashtagsAllowed && (
                <div className="space-y-2.5">
                  {result.mix.tiers.map((tier) => (
                    <div key={tier.tier}>
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tier.label}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {tier.tags.map((tag) => {
                          const on = selectedTags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => toggleTag(tag)}
                              className={cx(
                                "rounded-full border px-2.5 py-0.5 text-xs transition",
                                on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400",
                              )}
                            >
                              {tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {canManage && selectedTags.length > 0 && (
                    <div className="flex gap-1.5 pt-2">
                      <Input
                        value={setName}
                        onChange={(e) => setSetName(e.target.value)}
                        placeholder={tr("Save selected tags as set (e.g. Festive Core)...")}
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={setName.trim().length < 2}
                        loading={saveSet.isPending}
                        onClick={() => saveSet.mutate()}
                      >
                        <BookmarkPlus className="size-3.5" /> {tr("Save Set")}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <div className="border-t border-slate-100 pt-2.5">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("High-Intent Local SEO Keywords")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {result.mix.localSeoKeywords.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(kw);
                        toast(tr("Keyword copied"));
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:border-brand-400"
                    >
                      {kw}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* IST Peak Posting Slots + Reach Audit */}
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Clock className="size-4 text-brand-600" /> {tr("Next 5 IST Peak Posting Slots")}
                  </h3>
                  <Badge color="green">Asia/Kolkata</Badge>
                </div>
                <div className="space-y-2">
                  {result.timing.nextSlots.map((slot) => (
                    <div key={slot.isoIst} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {slot.dayName}, {slot.date} · {slot.timeIst}
                        </p>
                        <p className="text-[11px] text-slate-600">{slot.reason}</p>
                      </div>
                      <Badge color={slot.tier === "PEAK" ? "green" : slot.tier === "HIGH" ? "blue" : "gray"}>
                        {slot.tier} · {slot.score}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>

              {result.audit && (
                <div className="rounded-xl border border-slate-200 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <TrendingUp className="size-4 text-brand-600" /> {tr("Caption Reach Readiness Audit")}
                    </h3>
                    <Badge color={result.audit.score >= 82 ? "green" : result.audit.score >= 70 ? "amber" : "red"}>
                      {result.audit.score}/100 ({result.audit.grade})
                    </Badge>
                  </div>
                  <ul className="space-y-1.5">
                    {result.audit.checks.map((c) => (
                      <li key={c.key} className="flex items-start gap-2 text-xs text-slate-700">
                        <CheckCircle2 className={cx("mt-0.5 size-3.5 shrink-0", c.passed ? "text-emerald-600" : "text-amber-500")} />
                        <span>
                          <strong className="font-medium text-slate-900">{c.label}:</strong> {c.note}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
