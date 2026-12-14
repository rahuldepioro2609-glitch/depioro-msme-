import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckSquare, Copy, Repeat2, Save, Sparkles, Square } from "lucide-react";
import { useState } from "react";
import { api, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { rupees } from "../lib/format";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, Textarea, cx, errorText, useToast } from "./ui";

type RepurposeSourceType = "SOCIAL_POST" | "CUSTOMER_REVIEW" | "PRODUCT_LAUNCH" | "RAW_TEXT";
type RepurposeTarget =
  | "GBP_UPDATE"
  | "INSTAGRAM_CAROUSEL_CAPTION"
  | "WHATSAPP_BROADCAST"
  | "REEL_HOOK_SCRIPT"
  | "META_LOCAL_AD"
  | "LINKEDIN_LOCAL_STORY";
type RepurposeTone = "BRAND_DEFAULT" | "FESTIVE_WARM" | "URGENT_PROMO" | "PREMIUM_LUXE" | "TRUST_STORY";

interface TargetSpec {
  id: RepurposeTarget;
  label: string;
  shortLabel: string;
  destination: "GooglePost" | "Campaign" | "SocialPost";
  guidance: string;
}

interface SourcesResponse {
  targets: TargetSpec[];
  tones: RepurposeTone[];
  languages: ("hinglish" | "hindi" | "english")[];
  recentPosts: { id: string; title: string; caption: string }[];
  topReviews: { id: string; author: string; rating: number; text: string }[];
  products: { id: string; name: string; price: number; mrp: number | null }[];
}

interface EvaluatedRepurposedItem {
  target: RepurposeTarget;
  headline: string;
  body: string;
  cta: string;
  hashtags: string[];
  spec: TargetSpec;
  score: number;
  grade: string;
  charCount: number;
  preservedNumbers: boolean;
  warnings: string[];
}

interface GenerateResponse {
  packId: string;
  items: EvaluatedRepurposedItem[];
  markdown: string;
  mode: string;
}

const TONE_LABELS: Record<RepurposeTone, string> = {
  BRAND_DEFAULT: "Brand DNA Default",
  FESTIVE_WARM: "Festive & Warm",
  URGENT_PROMO: "Urgent Promo",
  PREMIUM_LUXE: "Premium & Refined",
  TRUST_STORY: "Customer Trust Story",
};

export function ContentRepurposerCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [sourceType, setSourceType] = useState<RepurposeSourceType>("RAW_TEXT");
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [targets, setTargets] = useState<RepurposeTarget[]>([
    "GBP_UPDATE",
    "INSTAGRAM_CAROUSEL_CAPTION",
    "WHATSAPP_BROADCAST",
    "REEL_HOOK_SCRIPT",
  ]);
  const [tone, setTone] = useState<RepurposeTone>("BRAND_DEFAULT");
  const [targetLanguage, setTargetLanguage] = useState<"hinglish" | "hindi" | "english">("hinglish");
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [selectedTargets, setSelectedTargets] = useState<RepurposeTarget[]>([]);

  const { data: sources } = useQuery({
    queryKey: ["repurpose-sources"],
    queryFn: () => api<SourcesResponse>("/ai/repurpose/sources"),
    staleTime: 60_000,
  });

  const generate = useMutation({
    mutationFn: () =>
      post<GenerateResponse>("/ai/repurpose/generate", {
        sourceType,
        sourceTitle: sourceTitle.trim() || undefined,
        sourceText: sourceText.trim(),
        targets,
        tone,
        targetLanguage,
        useBrandDna: true,
      }),
    onSuccess: (res) => {
      setResult(res);
      setSelectedTargets(res.items.map((i) => i.target));
      toast(tr("Multiplied into {n} channel formats", { n: res.items.length }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveBatch = useMutation({
    mutationFn: () => {
      if (!result) throw new Error("Generate repurposed variants first");
      const chosen = result.items.filter((i) => selectedTargets.includes(i.target));
      return post<{ totalSaved: number; counts: { socialPosts: number; googlePosts: number; whatsappCampaigns: number } }>(
        "/ai/repurpose/save-batch",
        {
          language: targetLanguage,
          items: chosen.map((i) => ({
            target: i.target,
            headline: i.headline,
            body: i.body,
            cta: i.cta,
            hashtags: i.hashtags,
          })),
        },
      );
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(
        tr("Saved {n} drafts ({s} Social, {g} GBP, {w} WhatsApp)", {
          n: res.totalSaved,
          s: res.counts.socialPosts,
          g: res.counts.googlePosts,
          w: res.counts.whatsappCampaigns,
        }),
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleTarget = (t: RepurposeTarget) => {
    setTargets((prev) => (prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]));
  };

  const toggleSelected = (t: RepurposeTarget) => {
    setSelectedTargets((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Repeat2 className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("1-to-Many Content Repurposing Engine")}</h2>
            <Badge color="brand">{tr("Tone Shift + Multilingual")}</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Turn any existing post, 5-star Google review, product launch, or raw note into up to 6 channel-ready assets in Hinglish, Hindi, or English.")}
          </p>
        </div>
      </div>

      {/* Source Quick-Picker Tabs */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(
          [
            ["RAW_TEXT", tr("Paste Text")],
            ["SOCIAL_POST", tr("From Saved Post")],
            ["CUSTOMER_REVIEW", tr("From 5★ Review")],
            ["PRODUCT_LAUNCH", tr("From Product")],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSourceType(key)}
            className={cx(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              sourceType === key ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Existing Workspace Asset Pickers */}
      {sourceType === "SOCIAL_POST" && sources?.recentPosts && sources.recentPosts.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl bg-slate-50 p-2.5">
          {sources.recentPosts.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSourceTitle(p.title);
                setSourceText(p.caption);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-brand-500"
            >
              {p.title}
            </button>
          ))}
        </div>
      )}

      {sourceType === "CUSTOMER_REVIEW" && sources?.topReviews && sources.topReviews.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl bg-slate-50 p-2.5">
          {sources.topReviews.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setSourceTitle(`${r.rating}★ Review by ${r.author}`);
                setSourceText(`"${r.text}" — ${r.author} (${r.rating}★ on Google)`);
                setTone("TRUST_STORY");
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-brand-500"
            >
              ⭐ {r.rating}★ {r.author}
            </button>
          ))}
        </div>
      )}

      {sourceType === "PRODUCT_LAUNCH" && sources?.products && sources.products.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl bg-slate-50 p-2.5">
          {sources.products.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSourceTitle(p.name);
                setSourceText(
                  `${p.name} now available at ${rupees(p.price)}${p.mrp && p.mrp > p.price ? ` (MRP ${rupees(p.mrp)})` : ""}. Fresh stock ready for store pickup & WhatsApp delivery.`,
                );
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-brand-500"
            >
              {p.name} · {rupees(p.price)}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <Field label={tr("Campaign / Source Title (optional)")}>
          <Input value={sourceTitle} onChange={(e) => setSourceTitle(e.target.value)} placeholder={tr("e.g. Weekend Combo Launch")} />
        </Field>
        <Field label={tr("Tone Shift")}>
          <Select value={tone} onChange={(e) => setTone(e.target.value as RepurposeTone)}>
            {(sources?.tones ?? (Object.keys(TONE_LABELS) as RepurposeTone[])).map((t) => (
              <option key={t} value={t}>
                {TONE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Target Language")}>
          <Select value={targetLanguage} onChange={(e) => setTargetLanguage(e.target.value as typeof targetLanguage)}>
            <option value="hinglish">Hinglish</option>
            <option value="hindi">हिंदी</option>
            <option value="english">English</option>
          </Select>
        </Field>
        <Field label={tr("Source Content to Multiply")} className="md:col-span-3">
          <Textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            className="min-h-20 text-xs"
            placeholder={tr("Paste an announcement, customer review, product highlight, or existing caption...")}
          />
        </Field>
      </div>

      {/* Target Formats */}
      <div className="mt-3">
        <p className="mb-1.5 text-xs font-medium text-slate-600">{tr("Target Channels & Formats")}</p>
        <div className="flex flex-wrap gap-1.5">
          {(sources?.targets ?? []).map((t) => {
            const on = targets.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTarget(t.id)}
                className={cx(
                  "rounded-full border px-3 py-1 text-xs font-medium transition",
                  on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400",
                )}
              >
                {t.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button disabled={sourceText.trim().length < 10} loading={generate.isPending} onClick={() => generate.mutate()}>
          <Sparkles className="size-4" /> {tr("Multiply Content")} ({targets.length})
        </Button>
        {result && (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={!canManage || selectedTargets.length === 0}
              loading={saveBatch.isPending}
              onClick={() => saveBatch.mutate()}
            >
              <Save className="size-3.5" /> {tr("Save Selected to Queues")} ({selectedTargets.length})
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(result.markdown);
                toast(tr("Full Markdown pack copied"));
              }}
            >
              <Copy className="size-3.5" /> {tr("Copy Pack (.MD)")}
            </Button>
          </>
        )}
      </div>

      {result && (
        <div className="mt-5 grid gap-3 border-t border-slate-200 pt-4 md:grid-cols-2">
          {result.items.map((item) => {
            const checked = selectedTargets.includes(item.target);
            return (
              <div key={item.target} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSelected(item.target)}
                    className="flex items-center gap-1.5 text-left text-xs font-semibold text-slate-900"
                  >
                    {checked ? <CheckSquare className="size-4 text-brand-600" /> : <Square className="size-4 text-slate-400" />}
                    {item.spec.label}
                  </button>
                  <div className="flex items-center gap-1.5">
                    <Badge color={item.score >= 85 ? "green" : item.score >= 70 ? "amber" : "red"}>
                      {item.score}/100 ({item.grade})
                    </Badge>
                    <Badge color="gray">{item.charCount}c</Badge>
                  </div>
                </div>
                {item.headline && <p className="mb-1 text-xs font-semibold text-brand-700">{item.headline}</p>}
                <p className="whitespace-pre-wrap text-xs text-slate-700">{item.body}</p>
                {item.hashtags.length > 0 && <p className="mt-2 text-[11px] font-medium text-brand-700">{item.hashtags.join(" ")}</p>}
                {item.warnings.length > 0 && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{item.warnings[0]}</span>
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between pt-3">
                  <span className="text-[11px] text-slate-500">→ {item.spec.destination}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const txt = item.hashtags.length ? `${item.body}\n\n${item.hashtags.join(" ")}` : item.body;
                      navigator.clipboard.writeText(txt);
                      toast(tr("Copied {c}", { c: item.spec.shortLabel }));
                    }}
                    className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                  >
                    <Copy className="size-3" /> {tr("Copy")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
