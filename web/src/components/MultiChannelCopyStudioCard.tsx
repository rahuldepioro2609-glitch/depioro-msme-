import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Download, FileText, Layers, Save, ShieldAlert, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Textarea, cx, errorText, useToast } from "./ui";
import { api, post } from "../lib/api";
import { tr } from "../lib/i18n";

type CopyChannel =
  | "GBP_UPDATE"
  | "INSTAGRAM_FACEBOOK"
  | "WHATSAPP_BROADCAST"
  | "META_GOOGLE_AD"
  | "LOCAL_MICRO_BLOG";

type CopyGoal = "OFFER" | "FESTIVAL" | "NEW_ARRIVAL" | "TRUST_STORY" | "LOCAL_SEO" | "REMINDER";

interface ChannelSpec {
  id: CopyChannel;
  label: string;
  shortLabel: string;
  maxChars: number;
  idealMinChars: number;
  allowHashtags: boolean;
  requiresHeadline: boolean;
  description: string;
  bestFor: string;
}

interface CopyStudioMeta {
  channels: ChannelSpec[];
  goals: CopyGoal[];
  languages: Array<"hinglish" | "hindi" | "english">;
  brandDna: {
    configured: boolean;
    voiceTone: string;
    preferredLanguage: "hinglish" | "hindi" | "english";
    completeness: { score: number; grade: string };
  };
}

interface EvaluatedCopyVariant {
  channel: CopyChannel;
  headline: string;
  body: string;
  cta: string;
  hashtags: string[];
  metaDescription?: string;
  evaluation: {
    score: number;
    passed: boolean;
    charCount: number;
    maxChars: number;
    warnings: string[];
    suggestions: string[];
  };
}

interface CopyPackResponse {
  packId: string;
  variants: EvaluatedCopyVariant[];
  mode: string;
  brandDnaApplied: boolean;
  markdown: string;
}

const GOAL_LABELS: Record<CopyGoal, string> = {
  OFFER: "Special Offer / Sale",
  FESTIVAL: "Festival / Occasion",
  NEW_ARRIVAL: "New Product / Arrival",
  TRUST_STORY: "Trust & Local Story",
  LOCAL_SEO: "Google Maps / Local SEO",
  REMINDER: "Customer Reminder",
};

const CHANNEL_DESTINATIONS: Record<CopyChannel, string> = {
  GBP_UPDATE: "Save to GBP Queue",
  INSTAGRAM_FACEBOOK: "Save to Post Library",
  WHATSAPP_BROADCAST: "Save WhatsApp Draft",
  META_GOOGLE_AD: "Save Ad Copy Draft",
  LOCAL_MICRO_BLOG: "Save Blog Draft",
};

export function MultiChannelCopyStudioCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data: meta } = useQuery({
    queryKey: ["ai-copy-studio-meta"],
    queryFn: () => api<CopyStudioMeta>("/ai/copy-studio/meta"),
    staleTime: 60_000,
  });

  const [selectedChannels, setSelectedChannels] = useState<CopyChannel[]>([
    "GBP_UPDATE",
    "INSTAGRAM_FACEBOOK",
    "WHATSAPP_BROADCAST",
  ]);
  const [goal, setGoal] = useState<CopyGoal>("OFFER");
  const [occasion, setOccasion] = useState("");
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState<"hinglish" | "hindi" | "english">("hinglish");
  const [pack, setPack] = useState<CopyPackResponse | null>(null);
  const [activeTab, setActiveTab] = useState<CopyChannel>("GBP_UPDATE");
  const [edits, setEdits] = useState<Record<string, EvaluatedCopyVariant>>({});
  const [savedChannels, setSavedChannels] = useState<Record<string, string>>({});

  const toggleChannel = (id: CopyChannel) => {
    setSelectedChannels((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((c) => c !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const generate = useMutation({
    mutationFn: () =>
      post<CopyPackResponse>("/ai/copy-studio/generate", {
        channels: selectedChannels,
        goal,
        occasion: occasion.trim() || undefined,
        topic: topic.trim(),
        language,
        useBrandDna: true,
      }),
    onSuccess: (res) => {
      setPack(res);
      const nextEdits: Record<string, EvaluatedCopyVariant> = {};
      for (const v of res.variants) nextEdits[v.channel] = v;
      setEdits(nextEdits);
      setSavedChannels({});
      if (res.variants[0]) setActiveTab(res.variants[0].channel);
      toast(tr("Generated {n} channel-native copy drafts", { n: res.variants.length }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveDraft = useMutation({
    mutationFn: (v: EvaluatedCopyVariant) =>
      post<{ ok: boolean; destinationLabel: string }>("/ai/copy-studio/save-draft", {
        channel: v.channel,
        headline: v.headline,
        body: v.body,
        cta: v.cta,
        hashtags: v.hashtags,
        occasion: occasion.trim() || undefined,
        language,
      }),
    onSuccess: (res, v) => {
      setSavedChannels((prev) => ({ ...prev, [v.channel]: res.destinationLabel }));
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(tr("Saved to {dest}", { dest: res.destinationLabel }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const channelsList = meta?.channels ?? [
    { id: "GBP_UPDATE" as const, shortLabel: "GBP Update", label: "Google Business Profile Update", maxChars: 1500, idealMinChars: 180, allowHashtags: false, requiresHeadline: false, description: "", bestFor: "" },
    { id: "INSTAGRAM_FACEBOOK" as const, shortLabel: "IG / FB", label: "Instagram & Facebook Caption", maxChars: 2200, idealMinChars: 80, allowHashtags: true, requiresHeadline: true, description: "", bestFor: "" },
    { id: "WHATSAPP_BROADCAST" as const, shortLabel: "WhatsApp", label: "WhatsApp Broadcast", maxChars: 1024, idealMinChars: 60, allowHashtags: false, requiresHeadline: false, description: "", bestFor: "" },
    { id: "META_GOOGLE_AD" as const, shortLabel: "Local Ad", label: "Local Ad Copy", maxChars: 320, idealMinChars: 50, allowHashtags: false, requiresHeadline: true, description: "", bestFor: "" },
    { id: "LOCAL_MICRO_BLOG" as const, shortLabel: "Micro-Blog", label: "Local SEO Micro-Blog", maxChars: 2800, idealMinChars: 350, allowHashtags: false, requiresHeadline: true, description: "", bestFor: "" },
  ];

  const activeVariant = edits[activeTab] ?? pack?.variants[0] ?? null;

  const downloadMarkdown = () => {
    if (!pack?.markdown) return;
    const blob = new Blob([pack.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depioro-copy-pack-${pack.packId}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <Layers className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-ink-900">{tr("Multi-Channel AI Copywriting Studio")}</h2>
              <Badge color="brand">{tr("5 Channels · 1 Brief")}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Write one brief and generate channel-native copy for Google Maps, IG/FB, WhatsApp, Local Ads & Micro-Blogs — scored against your Brand DNA.")}
            </p>
          </div>
        </div>
        {pack && (
          <Button type="button" size="sm" variant="secondary" onClick={downloadMarkdown}>
            <Download className="size-3.5" /> {tr("Export Pack (.md)")}
          </Button>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (topic.trim().length < 4) return;
          generate.mutate();
        }}
        className="space-y-4"
      >
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr("Target channels")}</p>
          <div className="flex flex-wrap gap-1.5">
            {channelsList.map((ch) => {
              const on = selectedChannels.includes(ch.id);
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => toggleChannel(ch.id)}
                  className={cx(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                    on
                      ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-700 hover:border-brand-300",
                  )}
                >
                  {ch.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Field label={tr("Campaign goal")}>
            <Select value={goal} onChange={(e) => setGoal(e.target.value as CopyGoal)}>
              {Object.entries(GOAL_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Occasion / Hook (optional)")}>
            <Input
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder={tr("e.g. Weekend Combo, Diwali Pre-Book")}
            />
          </Field>
          <Field label={tr("Language")}>
            <Select value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}>
              <option value="hinglish">Hinglish</option>
              <option value="hindi">हिंदी (Hindi)</option>
              <option value="english">English</option>
            </Select>
          </Field>
        </div>

        <Field
          label={tr("Campaign brief")}
          hint={tr("Describe the real offer, arrival, or local message. AI applies your Brand DNA automatically.")}
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <Textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="min-h-16 flex-1 text-sm"
              placeholder={tr("e.g. Fresh winter dry-fruit gift boxes starting ₹499 with same-day home delivery across Indore.")}
            />
            <Button
              type="submit"
              size="lg"
              loading={generate.isPending}
              disabled={topic.trim().length < 4}
              className="shrink-0 sm:self-end"
            >
              <Sparkles className="size-4" /> {tr("Generate Copy Pack")}
            </Button>
          </div>
        </Field>
      </form>

      {pack && activeVariant && (
        <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
            {pack.variants.map((v) => {
              const spec = channelsList.find((c) => c.id === v.channel);
              const isActive = activeVariant.channel === v.channel;
              return (
                <button
                  key={v.channel}
                  type="button"
                  onClick={() => setActiveTab(v.channel)}
                  className={cx(
                    "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    isActive ? "bg-white text-ink-900 shadow-sm" : "text-slate-600 hover:text-ink-900",
                  )}
                >
                  <span>{spec?.shortLabel ?? v.channel}</span>
                  <span
                    className={cx(
                      "rounded-full px-1.5 py-0.5 text-[10px]",
                      v.evaluation.passed ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800",
                    )}
                  >
                    {v.evaluation.score}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <FileText className="size-4 text-brand-600" />
                <span className="text-sm font-semibold text-ink-900">
                  {channelsList.find((c) => c.id === activeVariant.channel)?.label ?? activeVariant.channel}
                </span>
                <Badge color={activeVariant.evaluation.passed ? "green" : "amber"}>
                  {activeVariant.evaluation.passed ? tr("Brand-Safe") : tr("Needs Tweak")} · {activeVariant.evaluation.score}/100
                </Badge>
              </div>
              <span className="font-mono text-xs text-slate-500">
                {activeVariant.body.length} / {activeVariant.evaluation.maxChars} chars
              </span>
            </div>

            {activeVariant.evaluation.warnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <ul className="list-disc space-y-0.5 pl-4">
                  {activeVariant.evaluation.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <Field label={tr("Headline / Title")}>
                <Input
                  value={activeVariant.headline}
                  onChange={(e) =>
                    setEdits((prev) => ({
                      ...prev,
                      [activeVariant.channel]: { ...activeVariant, headline: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field label={tr("Call-to-Action")}>
                <Input
                  value={activeVariant.cta}
                  onChange={(e) =>
                    setEdits((prev) => ({
                      ...prev,
                      [activeVariant.channel]: { ...activeVariant, cta: e.target.value },
                    }))
                  }
                />
              </Field>
            </div>

            <Field label={tr("Channel copy")}>
              <Textarea
                value={activeVariant.body}
                onChange={(e) =>
                  setEdits((prev) => ({
                    ...prev,
                    [activeVariant.channel]: { ...activeVariant, body: e.target.value },
                  }))
                }
                className="min-h-32 bg-white text-sm"
              />
            </Field>

            {activeVariant.hashtags.length > 0 && (
              <p className="text-xs font-medium text-brand-700">{activeVariant.hashtags.join(" ")}</p>
            )}
            {activeVariant.metaDescription && (
              <p className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">{tr("Meta / Ad Description:")}</span> {activeVariant.metaDescription}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const text = activeVariant.hashtags.length
                      ? `${activeVariant.body}\n\n${activeVariant.hashtags.join(" ")}`
                      : activeVariant.body;
                    navigator.clipboard.writeText(text);
                    toast(tr("Copied to clipboard"));
                  }}
                >
                  <Copy className="size-3.5" /> {tr("Copy Text")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  loading={saveDraft.isPending}
                  disabled={Boolean(savedChannels[activeVariant.channel])}
                  onClick={() => saveDraft.mutate(activeVariant)}
                >
                  {savedChannels[activeVariant.channel] ? (
                    <>
                      <CheckCircle2 className="size-3.5" /> {tr("Saved")}
                    </>
                  ) : (
                    <>
                      <Save className="size-3.5" /> {tr(CHANNEL_DESTINATIONS[activeVariant.channel])}
                    </>
                  )}
                </Button>
              </div>
              {savedChannels[activeVariant.channel] && (
                <span className="text-xs font-medium text-emerald-700">
                  {tr("Queued in {dest}", { dest: savedChannels[activeVariant.channel] })}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
