import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clapperboard, Copy, Download, Film, Layers, Printer, Save, Sparkles, Volume2 } from "lucide-react";
import { useState } from "react";
import { api, csrfStore, post, tokenStore, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { rupees } from "../lib/format";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, cx, errorText, useToast } from "./ui";

type StoryboardFormat = "IG_CAROUSEL" | "REEL_SHORT" | "WHATSAPP_STATUS_SERIES";
type HookAngle = "CURIOSITY" | "PROBLEM_SOLUTION" | "LOCAL_PRIDE" | "OFFER_URGENCY" | "SOCIAL_PROOF";

interface FormatMeta {
  id: StoryboardFormat;
  label: string;
  shortLabel: string;
  description: string;
  aspectRatio: string;
  defaultCount: number;
  minCount: number;
  maxCount: number;
  isVideo: boolean;
}

interface HookItem {
  id: string;
  angle: HookAngle;
  label: string;
  text: string;
}

interface StoryboardMetaResponse {
  formats: FormatMeta[];
  hookAngles: HookAngle[];
  durations: number[];
  languages: ("hinglish" | "hindi" | "english")[];
  hooks: HookItem[];
  brandDna: { configured: boolean; voiceTone: string; preferredLanguage: string; completeness: { score: number; grade: string } };
  products: { id: string; name: string; price: number; mrp: number | null }[];
}

interface StoryboardFrame {
  index: number;
  role: "HOOK" | "VALUE" | "PROOF" | "PRODUCT" | "CTA";
  headline: string;
  bodyText: string;
  visualDirection: string;
  onScreenText: string;
  voiceover: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  wordCount: number;
}

interface EvaluatedStoryboard {
  format: StoryboardFormat;
  formatMeta: FormatMeta;
  title: string;
  hook: string;
  audioMood: string;
  caption: string;
  cta: string;
  hashtags: string[];
  frames: StoryboardFrame[];
  pacing: {
    isVideo: boolean;
    targetDurationSec: number | null;
    estimatedVoiceoverSec: number;
    totalFrameSec: number;
    totalWords: number;
    status: "ON_TARGET" | "TOO_FAST" | "TOO_SLOW" | "STATIC";
    note: string;
  };
  quality: {
    score: number;
    grade: string;
    checks: { key: string; label: string; passed: boolean; note: string }[];
  };
}

interface GenerateResponse {
  storyboardId: string;
  storyboard: EvaluatedStoryboard;
  mode: string;
  brandDnaApplied: boolean;
  markdown: string;
}

const ROLE_BADGE: Record<StoryboardFrame["role"], "brand" | "blue" | "green" | "amber" | "gray"> = {
  HOOK: "brand",
  PRODUCT: "amber",
  VALUE: "blue",
  PROOF: "green",
  CTA: "brand",
};

function fmtTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function StoryboardStudioCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [format, setFormat] = useState<StoryboardFormat>("REEL_SHORT");
  const [topic, setTopic] = useState("");
  const [hookAngle, setHookAngle] = useState<HookAngle>("CURIOSITY");
  const [customHook, setCustomHook] = useState("");
  const [slideCount, setSlideCount] = useState(5);
  const [durationSec, setDurationSec] = useState(30);
  const [language, setLanguage] = useState<"hinglish" | "hindi" | "english">("hinglish");
  const [productIds, setProductIds] = useState<string[]>([]);
  const [result, setResult] = useState<GenerateResponse | null>(null);

  const { data: meta } = useQuery({
    queryKey: ["storyboard-meta", language],
    queryFn: () => api<StoryboardMetaResponse>(`/ai/storyboard/meta?language=${language}`),
    staleTime: 60_000,
  });

  const activeFormat = meta?.formats.find((f) => f.id === format);

  const generate = useMutation({
    mutationFn: () =>
      post<GenerateResponse>("/ai/storyboard/generate", {
        format,
        topic: topic.trim() || "Weekend special local showcase",
        hookAngle,
        customHook: customHook.trim() || undefined,
        slideCount: activeFormat?.isVideo ? undefined : slideCount,
        durationSec: activeFormat?.isVideo ? durationSec : undefined,
        language,
        productIds,
        useBrandDna: true,
      }),
    onSuccess: (res) => {
      setResult(res);
      toast(tr("Storyboard & script generated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveDraft = useMutation({
    mutationFn: () => {
      if (!result) throw new Error("Generate a storyboard first");
      const sb = result.storyboard;
      const frameSummary = sb.frames
        .map((f) => `${sb.formatMeta.isVideo ? `[${fmtTime(f.startSec)}-${fmtTime(f.endSec)}]` : `Slide ${f.index}`} ${f.headline}: ${sb.formatMeta.isVideo ? f.voiceover : f.bodyText}`)
        .join("\n")
        .slice(0, 580);
      return post<{ destinationLabel: string }>("/ai/storyboard/save-draft", {
        format: sb.format,
        title: sb.title,
        hook: sb.hook,
        caption: sb.caption,
        cta: sb.cta,
        hashtags: sb.hashtags,
        language,
        frameSummary,
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(tr("Saved to {d}", { d: res.destinationLabel }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const exportSheet = useMutation({
    mutationFn: async (output: "print-html" | "markdown") => {
      if (!result) throw new Error("Generate a storyboard first");
      const sb = result.storyboard;
      const token = tokenStore.get();
      const csrf = csrfStore.get();
      const res = await apiFetch("/api/ai/storyboard/export", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: JSON.stringify({
          output,
          language,
          targetDurationSec: sb.pacing.targetDurationSec,
          storyboard: {
            format: sb.format,
            title: sb.title,
            hook: sb.hook,
            audioMood: sb.audioMood,
            caption: sb.caption,
            cta: sb.cta,
            hashtags: sb.hashtags,
            frames: sb.frames.map((f) => ({
              index: f.index,
              role: f.role,
              headline: f.headline,
              bodyText: f.bodyText,
              visualDirection: f.visualDirection,
              onScreenText: f.onScreenText,
              voiceover: f.voiceover,
              durationSec: f.durationSec,
            })),
          },
        }),
      });
      const text = await res.text();
      if (output === "print-html") {
        const win = window.open("", "_blank");
        if (win) {
          win.document.write(text);
          win.document.close();
          win.focus();
          return "opened";
        }
      }
      const blob = new Blob([text], { type: output === "markdown" ? "text/markdown;charset=utf-8" : "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-storyboard-${sb.format.toLowerCase()}.${output === "markdown" ? "md" : "html"}`;
      a.click();
      URL.revokeObjectURL(url);
      return "downloaded";
    },
    onSuccess: (mode) => toast(mode === "opened" ? tr("Print/PDF shoot sheet opened") : tr("Storyboard downloaded")),
    onError: (e) => toast(errorText(e), "error"),
  });

  const sb = result?.storyboard;

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clapperboard className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("AI Carousel & Reel Script Studio")}</h2>
            <Badge color="brand">{tr("Storyboards + Voiceover Timing")}</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Generate multi-slide Carousels, timecoded Instagram Reels / YouTube Shorts scripts, and WhatsApp Status series with proven opening hooks.")}
          </p>
        </div>
        {meta?.brandDna && (
          <Badge color={meta.brandDna.configured ? "green" : "amber"}>
            {tr("Brand DNA")}: {meta.brandDna.completeness.grade} ({meta.brandDna.completeness.score}/100)
          </Badge>
        )}
      </div>

      {/* Format Tabs */}
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        {(meta?.formats ?? []).map((f) => {
          const active = format === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFormat(f.id);
                setSlideCount(f.defaultCount);
              }}
              className={cx(
                "rounded-xl border p-3 text-left transition",
                active ? "border-brand-600 bg-brand-50/70 ring-1 ring-brand-500" : "border-slate-200 bg-white hover:border-slate-300",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  {f.isVideo ? <Film className="size-4 text-brand-600" /> : <Layers className="size-4 text-brand-600" />}
                  {f.shortLabel}
                </span>
                <Badge color={active ? "brand" : "gray"}>{f.aspectRatio}</Badge>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">{f.description}</p>
            </button>
          );
        })}
      </div>

      {/* Builder Controls */}
      <div className="grid gap-3 md:grid-cols-4">
        <Field label={tr("Topic or Campaign Brief")} className="md:col-span-2">
          <Input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={tr("e.g. Behind the scenes of our fresh morning mithai batch")}
          />
        </Field>
        {activeFormat?.isVideo ? (
          <Field label={tr("Target Reel Duration")}>
            <Select value={String(durationSec)} onChange={(e) => setDurationSec(Number(e.target.value))}>
              {(meta?.durations ?? [15, 30, 45, 60]).map((d) => (
                <option key={d} value={d}>
                  {d} {tr("seconds")}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label={tr("Slide / Frame Count")}>
            <Select value={String(slideCount)} onChange={(e) => setSlideCount(Number(e.target.value))}>
              {[3, 4, 5, 6, 7, 8]
                .filter((n) => !activeFormat || (n >= activeFormat.minCount && n <= activeFormat.maxCount))
                .map((n) => (
                  <option key={n} value={n}>
                    {n} {tr("slides")}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <Field label={tr("Language")}>
          <Select value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}>
            <option value="hinglish">Hinglish</option>
            <option value="hindi">हिंदी</option>
            <option value="english">English</option>
          </Select>
        </Field>
      </div>

      {/* Hook Library */}
      {meta?.hooks && meta.hooks.length > 0 && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">{tr("Hook Library (tap to inject opening hook)")}</span>
            {customHook && (
              <button type="button" onClick={() => setCustomHook("")} className="text-[11px] font-medium text-brand-600 hover:underline">
                {tr("Clear hook")}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {meta.hooks.map((h) => {
              const selected = customHook === h.text;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setHookAngle(h.angle);
                    setCustomHook(h.text);
                  }}
                  className={cx(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                    selected ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400",
                  )}
                  title={h.text}
                >
                  {h.label}
                </button>
              );
            })}
          </div>
          {customHook && (
            <Input
              value={customHook}
              onChange={(e) => setCustomHook(e.target.value)}
              className="mt-2 bg-white text-xs"
              placeholder={tr("Customize your 3-second opening hook...")}
            />
          )}
        </div>
      )}

      {/* Optional Product Spotlight Chips */}
      {meta?.products && meta.products.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-medium text-slate-600">{tr("Feature catalog products (optional, up to 4)")}</p>
          <div className="flex flex-wrap gap-1.5">
            {meta.products.slice(0, 10).map((p) => {
              const on = productIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProductIds(on ? productIds.filter((id) => id !== p.id) : [...productIds, p.id].slice(0, 4))}
                  className={cx(
                    "rounded-full border px-2.5 py-1 text-[11px]",
                    on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700",
                  )}
                >
                  {p.name} · {rupees(p.price)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={() => generate.mutate()} loading={generate.isPending}>
          <Sparkles className="size-4" /> {tr("Generate Storyboard & Script")}
        </Button>
        {sb && (
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canManage}
              loading={saveDraft.isPending}
              onClick={() => saveDraft.mutate()}
            >
              <Save className="size-3.5" /> {tr("Save Draft")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(result!.markdown);
                toast(tr("Markdown brief copied"));
              }}
            >
              <Copy className="size-3.5" /> {tr("Copy Brief")}
            </Button>
            <Button variant="secondary" size="sm" loading={exportSheet.isPending} onClick={() => exportSheet.mutate("print-html")}>
              <Printer className="size-3.5" /> {tr("Print / PDF Shoot Sheet")}
            </Button>
            <Button variant="secondary" size="sm" loading={exportSheet.isPending} onClick={() => exportSheet.mutate("markdown")}>
              <Download className="size-3.5" /> .MD
            </Button>
          </>
        )}
      </div>

      {/* Generated Storyboard Output */}
      {sb && (
        <div className="mt-5 space-y-4 border-t border-slate-200 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{sb.title}</h3>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                <Volume2 className="size-3.5 text-brand-600" /> {sb.audioMood}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge color={sb.quality.score >= 82 ? "green" : sb.quality.score >= 70 ? "amber" : "red"}>
                {tr("Readiness")}: {sb.quality.score}/100 ({sb.quality.grade})
              </Badge>
              {sb.pacing.isVideo && (
                <Badge color={sb.pacing.status === "ON_TARGET" ? "green" : "amber"}>
                  ~{sb.pacing.estimatedVoiceoverSec}s / {sb.pacing.targetDurationSec}s · {sb.pacing.totalWords}w
                </Badge>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-brand-200 bg-brand-50/50 px-3.5 py-2.5 text-xs text-slate-800">
            <span className="font-semibold text-brand-700">{tr("Opening Hook")}: </span>
            {sb.hook}
          </div>

          <p className="text-xs text-slate-600">{sb.pacing.note}</p>

          {/* Frame-by-frame grid */}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {sb.frames.map((f) => (
              <div key={f.index} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {sb.formatMeta.isVideo ? `Scene ${f.index} · ${fmtTime(f.startSec)}–${fmtTime(f.endSec)}` : `Slide ${f.index}`}
                  </span>
                  <Badge color={ROLE_BADGE[f.role]}>{f.role}</Badge>
                </div>
                <p className="text-sm font-semibold text-slate-900">{f.headline}</p>
                <p className="mt-1.5 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                  {tr("On-Screen")}: {f.onScreenText}
                </p>
                <p className="mt-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">{tr("Visual")}: </span>
                  {f.visualDirection}
                </p>
                <p className="mt-1.5 text-xs text-slate-700">
                  <span className="font-semibold text-slate-800">
                    {sb.formatMeta.isVideo ? `${tr("Voiceover")} (${f.wordCount}w)` : tr("Copy")}:{" "}
                  </span>
                  {sb.formatMeta.isVideo ? f.voiceover : f.bodyText}
                </p>
              </div>
            ))}
          </div>

          {/* Quality checks & Ready-to-Post Caption */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="mb-2 text-xs font-semibold text-slate-800">{tr("Production Readiness Checks")}</p>
              <ul className="space-y-1.5">
                {sb.quality.checks.map((c) => (
                  <li key={c.key} className="flex items-start gap-2 text-xs text-slate-700">
                    <CheckCircle2 className={cx("mt-0.5 size-3.5 shrink-0", c.passed ? "text-emerald-600" : "text-amber-500")} />
                    <span>
                      <strong className="font-medium text-slate-900">{c.label}:</strong> {c.note}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800">{tr("Ready-to-Post Caption")}</p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${sb.caption}\n\n${sb.hashtags.join(" ")}`);
                    toast(tr("Caption copied"));
                  }}
                  className="text-[11px] font-medium text-brand-600 hover:underline"
                >
                  {tr("Copy caption")}
                </button>
              </div>
              <p className="whitespace-pre-wrap text-xs text-slate-700">{sb.caption}</p>
              {sb.hashtags.length > 0 && <p className="mt-2 text-[11px] font-medium text-brand-700">{sb.hashtags.join(" ")}</p>}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
