import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Eye, Palette, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, Textarea, errorText, useToast } from "./ui";
import { api, put } from "../lib/api";
import { tr } from "../lib/i18n";

interface ContentBrandDna {
  voiceTone: "warm" | "professional" | "playful" | "luxury" | "bold" | "community";
  preferredLanguage: "hinglish" | "hindi" | "english";
  primaryColor: string;
  secondaryColor: string;
  posterTheme: "festive" | "royal" | "fresh" | "night";
  tagline: string;
  targetAudience: string;
  uspPoints: string[];
  signatureOffers: string[];
  brandHashtags: string[];
  callToActions: string[];
  bannedWords: string[];
  emojiDensity: "NONE" | "LIGHT" | "EXPRESSIVE";
}

interface BrandDnaResponse {
  dna: ContentBrandDna;
  starterDna: ContentBrandDna;
  configured: boolean;
  updatedAt: string | null;
  completeness: {
    score: number;
    grade: "A+" | "A" | "B" | "C" | "D";
    completedFields: number;
    totalFields: number;
    missingTips: string[];
  };
  promptContext: string;
}

const TONE_LABELS: Record<ContentBrandDna["voiceTone"], string> = {
  warm: "Warm & Friendly",
  professional: "Professional & Trustworthy",
  playful: "Playful & Energetic",
  luxury: "Premium & Luxury",
  bold: "Bold & Direct",
  community: "Local Community First",
};

const THEME_LABELS: Record<ContentBrandDna["posterTheme"], string> = {
  festive: "Festive (Orange / Red)",
  royal: "Royal (Indigo / Violet)",
  fresh: "Fresh (Emerald Green)",
  night: "Night (Dark Premium)",
};

const EMOJI_LABELS: Record<ContentBrandDna["emojiDensity"], string> = {
  NONE: "None (Clean text)",
  LIGHT: "Light (2–5 emojis)",
  EXPRESSIVE: "Expressive (Festive)",
};

function gradeColor(grade: string): "green" | "brand" | "blue" | "amber" | "red" {
  if (grade === "A+" || grade === "A") return "green";
  if (grade === "B") return "blue";
  if (grade === "C") return "amber";
  return "red";
}

export function BrandDnaCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["ai-brand-dna"],
    queryFn: () => api<BrandDnaResponse>("/ai/brand-dna"),
  });

  const [open, setOpen] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [form, setForm] = useState({
    voiceTone: "warm" as ContentBrandDna["voiceTone"],
    preferredLanguage: "hinglish" as ContentBrandDna["preferredLanguage"],
    primaryColor: "#4F46E5",
    secondaryColor: "#0EA5E9",
    posterTheme: "festive" as ContentBrandDna["posterTheme"],
    emojiDensity: "LIGHT" as ContentBrandDna["emojiDensity"],
    tagline: "",
    targetAudience: "",
    uspPoints: "",
    signatureOffers: "",
    brandHashtags: "",
    callToActions: "",
    bannedWords: "",
  });

  const hydrate = (d: ContentBrandDna) => {
    setForm({
      voiceTone: d.voiceTone,
      preferredLanguage: d.preferredLanguage,
      primaryColor: d.primaryColor,
      secondaryColor: d.secondaryColor,
      posterTheme: d.posterTheme,
      emojiDensity: d.emojiDensity,
      tagline: d.tagline,
      targetAudience: d.targetAudience,
      uspPoints: d.uspPoints.join("\n"),
      signatureOffers: d.signatureOffers.join("\n"),
      brandHashtags: d.brandHashtags.join(", "),
      callToActions: d.callToActions.join("\n"),
      bannedWords: d.bannedWords.join(", "),
    });
  };

  useEffect(() => {
    if (data?.dna) hydrate(data.dna);
  }, [data]);

  const save = useMutation({
    mutationFn: () => put<BrandDnaResponse>("/ai/brand-dna", form),
    onSuccess: (updated) => {
      qc.setQueryData(["ai-brand-dna"], updated);
      toast(tr("Brand DNA saved — AI posts & rewrites will follow these rules"));
      setOpen(false);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading && !data) {
    return (
      <Card className="p-4">
        <Spinner />
      </Card>
    );
  }
  if (!data) return null;

  const { dna, completeness, configured } = data;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Palette className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-ink-900">{tr("Brand Kit & Content DNA")}</h2>
              <Badge color={gradeColor(completeness.grade)}>
                {completeness.score}/100 · {completeness.grade}
              </Badge>
              <Badge color={configured ? "brand" : "gray"}>
                {configured ? tr("Brand DNA Active") : tr("Starter Defaults")}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Automatically injected into every AI post, rewrite & campaign so your voice, offers, and guardrails stay consistent.")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => setShowPrompt((v) => !v)}>
            <Eye className="size-3.5" /> {showPrompt ? tr("Hide AI Memory") : tr("AI Memory")}
          </Button>
          <Button type="button" size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            {open ? tr("Close Editor") : tr("Configure Brand DNA")}
          </Button>
        </div>
      </div>

      {/* Compact live summary strip */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 font-medium">
          <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: dna.primaryColor }} />
          <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: dna.secondaryColor }} />
          {dna.primaryColor}
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">{TONE_LABELS[dna.voiceTone]}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium capitalize">{dna.preferredLanguage}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium">{tr("{n} hashtags", { n: dna.brandHashtags.length })}</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium">
          <ShieldCheck className="size-3.5 text-emerald-600" />
          {tr("{n} banned words", { n: dna.bannedWords.length })}
        </span>
      </div>

      {showPrompt && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {tr("Compiled AI Prompt Memory")}
            </span>
            <span className="text-[11px] text-slate-400">{tr("Injected on generate & rewrite")}</span>
          </div>
          <pre className="whitespace-pre-wrap font-mono text-xs text-slate-700">{data.promptContext}</pre>
        </div>
      )}

      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="mt-4 space-y-4 border-t border-slate-100 pt-4"
        >
          {completeness.missingTips.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
              <p className="font-semibold">{tr("Quick wins to reach 100/100 Brand DNA:")}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {completeness.missingTips.slice(0, 3).map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Field label={tr("Brand voice tone")}>
              <Select
                value={form.voiceTone}
                onChange={(e) => setForm({ ...form, voiceTone: e.target.value as ContentBrandDna["voiceTone"] })}
              >
                {Object.entries(TONE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={tr("Preferred language")}>
              <Select
                value={form.preferredLanguage}
                onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value as ContentBrandDna["preferredLanguage"] })}
              >
                <option value="hinglish">Hinglish</option>
                <option value="hindi">हिंदी (Hindi)</option>
                <option value="english">English</option>
              </Select>
            </Field>
            <Field label={tr("Default poster theme")}>
              <Select
                value={form.posterTheme}
                onChange={(e) => setForm({ ...form, posterTheme: e.target.value as ContentBrandDna["posterTheme"] })}
              >
                {Object.entries(THEME_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={tr("Emoji density")}>
              <Select
                value={form.emojiDensity}
                onChange={(e) => setForm({ ...form, emojiDensity: e.target.value as ContentBrandDna["emojiDensity"] })}
              >
                {Object.entries(EMOJI_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label={tr("Primary & Secondary brand colors")}>
              <div className="flex items-center gap-2">
                <label className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(form.primaryColor) ? form.primaryColor : "#4F46E5"}
                    onChange={(e) => setForm({ ...form, primaryColor: e.target.value.toUpperCase() })}
                    className="size-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <input
                    type="text"
                    value={form.primaryColor}
                    onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                    className="w-full bg-transparent font-mono text-xs outline-none"
                    placeholder="#4F46E5"
                  />
                </label>
                <label className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(form.secondaryColor) ? form.secondaryColor : "#0EA5E9"}
                    onChange={(e) => setForm({ ...form, secondaryColor: e.target.value.toUpperCase() })}
                    className="size-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <input
                    type="text"
                    value={form.secondaryColor}
                    onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                    className="w-full bg-transparent font-mono text-xs outline-none"
                    placeholder="#0EA5E9"
                  />
                </label>
              </div>
            </Field>
            <Field label={tr("Brand tagline")}>
              <Input
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder={tr("e.g. Fresh sweets & namkeen in Indore since 1998")}
              />
            </Field>
          </div>

          <Field label={tr("Target local audience")}>
            <Input
              value={form.targetAudience}
              onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
              placeholder={tr("e.g. Families, office-goers & festival gift buyers within 5 km")}
            />
          </Field>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label={tr("Unique Selling Points (one per line, max 6)")}>
              <Textarea
                value={form.uspPoints}
                onChange={(e) => setForm({ ...form, uspPoints: e.target.value })}
                className="min-h-20 text-xs"
                placeholder={tr("100% pure desi ghee\nSame-day WhatsApp home delivery")}
              />
            </Field>
            <Field label={tr("Approved evergreen offers (one per line, max 5)")}>
              <Textarea
                value={form.signatureOffers}
                onChange={(e) => setForm({ ...form, signatureOffers: e.target.value })}
                className="min-h-20 text-xs"
                placeholder={tr("Free home delivery on orders above ₹499\n10% off festive family combo")}
              />
            </Field>
            <Field label={tr("Brand hashtags (comma separated, max 12)")}>
              <Input
                value={form.brandHashtags}
                onChange={(e) => setForm({ ...form, brandHashtags: e.target.value })}
                placeholder="#MyShop, #IndoreLocal, #ShopLocal"
              />
            </Field>
            <Field label={tr("Preferred Calls-to-Action (one per line, max 5)")}>
              <Textarea
                value={form.callToActions}
                onChange={(e) => setForm({ ...form, callToActions: e.target.value })}
                className="min-h-16 text-xs"
                placeholder={tr("Order on WhatsApp\nVisit our store today")}
              />
            </Field>
          </div>

          <Field
            label={tr("Banned words / brand-safety guardrails (comma separated)")}
            hint={tr("AI will strictly avoid these words and flag any draft that uses them.")}
          >
            <Input
              value={form.bannedWords}
              onChange={(e) => setForm({ ...form, bannedWords: e.target.value })}
              placeholder="cheapest, guaranteed #1, free forever"
            />
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                hydrate(data.starterDna);
                toast(tr("Auto-filled starter Brand DNA from your business profile"));
              }}
            >
              <RotateCcw className="size-3.5" /> {tr("Auto-Fill from Business")}
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(false)}>
                {tr("Cancel")}
              </Button>
              <Button type="submit" size="sm" loading={save.isPending}>
                <Save className="size-3.5" /> {tr("Save Brand DNA")}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Card>
  );
}
