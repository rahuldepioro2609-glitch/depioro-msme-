import { FacebookIcon, InstagramIcon } from "../../components/BrandIcons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CalendarClock, Copy, Download, FolderOpen, ImagePlus, Layers, MessageCircle, Save, Send, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AgentQueue } from "../../components/AgentPosts";
import { BrandDnaCard } from "../../components/BrandDnaCard";
import { CampaignCalendarCard } from "../../components/CampaignCalendarCard";
import { ContentApprovalQueueCard } from "../../components/ContentApprovalQueueCard";
import { ContentRepurposerCard } from "../../components/ContentRepurposerCard";
import { MultiChannelCopyStudioCard } from "../../components/MultiChannelCopyStudioCard";
import { PosterTemplateStudioCard } from "../../components/PosterTemplateStudioCard";
import { ReachOptimizerCard } from "../../components/ReachOptimizerCard";
import { StoryboardStudioCard } from "../../components/StoryboardStudioCard";
import { SocialCalendarCard } from "../../components/SocialCalendarCard";
import { SocialMultiFormatCard } from "../../components/SocialMultiFormatCard";
import { SocialInboxCard } from "../../components/SocialInboxCard";
import { SocialAnalyticsCard } from "../../components/SocialAnalyticsCard";
import { SocialEvergreenCard } from "../../components/SocialEvergreenCard";
import { SocialBenchmarksCard } from "../../components/SocialBenchmarksCard";
import { SocialExecutiveReportCard } from "../../components/SocialExecutiveReportCard";
import { SocialPublishQueueCard } from "../../components/SocialPublishQueueCard";
import { StudioExecutiveReportCard } from "../../components/StudioExecutiveReportCard";
import { Badge, Button, Card, ConfirmModal, EmptyState, ErrorState, Field, Input, Modal, Select, Spinner, Textarea, cx, errorText, useToast } from "../../components/ui";
import { api, del, post, put } from "../../lib/api";
import { useBusiness } from "../../lib/auth";
import { dateIN, prettyPhone, rupees } from "../../lib/format";
import { POSTER_ASPECTS, THEMES, downloadCanvas, drawPoster, type PosterAspect } from "../../lib/poster";
import { tr } from "../../lib/i18n";
import type { AiStatus, Festival, PostIdea, PosterThemeId, Product, SocialPost } from "../../lib/types";

const KINDS = [
  ["FESTIVAL", "🎉", tr("Festival")],
  ["OFFER", "🏷️", tr("Offer / Sale")],
  ["PRODUCT", "🛍️", tr("Product")],
  ["GREETING", "🙏", tr("Greeting")],
  ["TIP", "💡", tr("Helpful Tip")],
] as const;

type StudioSection = "create" | "library" | "pro" | "social";

const PRO_TOOLS = [
  ["brand-dna", tr("Brand DNA")],
  ["copy", tr("Multi-Channel Copy")],
  ["templates", tr("Poster Templates")],
  ["calendar", tr("Campaign Calendar")],
  ["storyboard", tr("Storyboard")],
  ["reach", tr("Reach Optimizer")],
  ["repurpose", tr("Repurposer")],
  ["approvals", tr("Approval Queue")],
  ["report", tr("Studio Report")],
] as const;

const SOCIAL_TOOLS = [
  ["queue", tr("Publish Queue")],
  ["calendar", tr("Social Calendar")],
  ["formats", tr("Multi-Format")],
  ["inbox", tr("Social Inbox")],
  ["analytics", tr("Analytics")],
  ["evergreen", tr("Evergreen")],
  ["benchmarks", tr("Benchmarks")],
  ["report", tr("Social Report")],
] as const;

function useLoadedImage(src: string | null) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) {
      setImg(null);
      return;
    }
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => setImg(null);
    el.src = src;
    return () => {
      el.onload = null;
      el.onerror = null;
    };
  }, [src]);
  return img;
}

function usePoster(
  idea: Pick<PostIdea, "headline" | "subtext" | "theme"> & { badge?: string | null },
  aspect: PosterAspect,
  customColor: string | null,
  photoSrc: string | null,
  logoSrc: string | null,
) {
  const business = useBusiness();
  const ref = useRef<HTMLCanvasElement>(null);
  const photoImg = useLoadedImage(photoSrc);
  const logoImg = useLoadedImage(logoSrc);
  useEffect(() => {
    if (!ref.current) return;
    drawPoster(ref.current, {
      businessName: business.name,
      headline: idea.headline,
      subtext: idea.subtext,
      badge: idea.badge,
      footerLine1: `Call / WhatsApp: ${prettyPhone(business.phone)}`,
      footerLine2: `${location.host}/s/${business.storeSlug}`,
      theme: idea.theme,
      aspect,
      customColor,
      photoImg,
      logoImg,
    });
  }, [idea.headline, idea.subtext, idea.badge, idea.theme, aspect, customColor, photoImg, logoImg, business]);
  return ref;
}

export function StudioTab({ status, preset }: { status: AiStatus; preset?: { occasion?: string; kind?: string } }) {
  const business = useBusiness();
  const toast = useToast();
  const [section, setSection] = useState<StudioSection>("create");
  const [proTool, setProTool] = useState<(typeof PRO_TOOLS)[number][0]>("brand-dna");
  const [socialTool, setSocialTool] = useState<(typeof SOCIAL_TOOLS)[number][0]>("queue");
  const resultsRef = useRef<HTMLDivElement>(null);

  const { data: festivals } = useQuery({ queryKey: ["ai-festivals"], queryFn: () => api<Festival[]>("/ai/festivals"), staleTime: 3600_000 });
  const { data: products } = useQuery({ queryKey: ["products", ""], queryFn: () => api<Product[]>("/products") });
  const [form, setForm] = useState({
    kind: preset?.kind ?? "FESTIVAL",
    occasion: preset?.occasion ?? "",
    topic: "",
    productIds: [] as string[],
    language: business.aiLanguage ?? status.language ?? "hinglish",
  });
  const [ideas, setIdeas] = useState<PostIdea[]>([]);

  const generate = useMutation({
    mutationFn: (f: typeof form) => post<{ ideas: PostIdea[] }>("/ai/posts/generate", { ...f, count: 3 }),
    onSuccess: (r) => {
      setIdeas(r.ideas);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  useEffect(() => {
    if (preset?.occasion) generate.mutate({ ...form, occasion: preset.occasion, kind: preset.kind ?? "FESTIVAL" });
    // run once for a preset coming from the assistant or dashboard
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickFestival = (f: Festival) => {
    const next = { ...form, kind: "FESTIVAL", occasion: f.name, topic: form.topic || f.idea };
    setForm(next);
    generate.mutate(next);
  };

  return (
    <div className="space-y-5">
      {/* Clean 4-tab studio switcher — keeps Quick Create front & center */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["create", Sparkles, tr("Create Post")],
            ["library", FolderOpen, tr("My Library")],
            ["pro", Layers, tr("Pro Studio")],
            ["social", BarChart3, tr("Social & Schedule")],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:justify-center sm:text-sm",
              section === id
                ? "bg-[#7657F6] text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      {section === "create" && (
        <div className="space-y-5">
          {/* Step 1: Quick Festival Strip */}
          {festivals && festivals.length > 0 && (
            <Card className="p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#7657F6]/10 text-xs font-bold text-[#7657F6]">1</span>
                  <h2 className="text-sm font-semibold sm:text-base">{tr("Quick festival poster")}</h2>
                </div>
                <span className="text-xs text-slate-500">{tr("1-tap me 3 posters ready")}</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {festivals.slice(0, 10).map((f) => {
                  const selected = form.occasion === f.name;
                  return (
                    <button
                      key={f.date + f.name}
                      type="button"
                      disabled={generate.isPending}
                      onClick={() => pickFestival(f)}
                      className={cx(
                        "min-w-36 shrink-0 rounded-xl border px-3 py-2 text-left transition disabled:opacity-60",
                        selected
                          ? "border-[#7657F6] bg-[#7657F6]/5 ring-1 ring-[#7657F6]"
                          : "border-slate-200 bg-white hover:border-brand-500 hover:bg-brand-50",
                      )}
                    >
                      <p className="truncate text-sm font-semibold text-slate-900">{f.name}</p>
                      <p className="text-xs text-slate-500">
                        {dateIN(f.date)}
                        {f.approx ? " (approx)" : ""}
                      </p>
                      <p className={cx("mt-1 text-xs font-semibold", f.daysLeft <= 7 ? "text-red-600" : "text-brand-600")}>
                        {f.daysLeft === 0 ? tr("Today") : tr("{n} days left", { n: f.daysLeft })}
                      </p>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Step 2: Simple Guided Post Builder */}
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#7657F6]/10 text-xs font-bold text-[#7657F6]">2</span>
              <h2 className="flex items-center gap-2 text-sm font-semibold sm:text-base">
                <Wand2 className="size-4 text-brand-600" /> {tr("Apna post banaiye")}
              </h2>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                generate.mutate(form);
              }}
              className="space-y-4"
            >
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">{tr("Post type chunein")}</p>
                <div className="flex flex-wrap gap-2">
                  {KINDS.map(([k, emoji, label]) => {
                    const active = form.kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setForm({ ...form, kind: k })}
                        className={cx(
                          "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
                          active
                            ? "border-[#7657F6] bg-[#7657F6] text-white shadow-sm"
                            : "border-slate-200 bg-white text-slate-700 hover:border-brand-400 hover:bg-brand-50/60",
                        )}
                      >
                        <span>{emoji}</span>
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <Field label={tr("Occasion / Title (optional)")}>
                  <Input
                    value={form.occasion}
                    onChange={(e) => setForm({ ...form, occasion: e.target.value })}
                    placeholder={tr("e.g. Diwali, Weekend Sale, New Menu")}
                  />
                </Field>
                <Field label={tr("Language")}>
                  <Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as typeof form.language })}>
                    <option value="hinglish">Hinglish</option>
                    <option value="hindi">हिंदी (Devanagari)</option>
                    <option value="english">English</option>
                  </Select>
                </Field>
              </div>

              <Field
                label={tr("Post me kya likhna hai? (optional)")}
                hint={tr("Sirf real offer likhein, jaise 'Sunday tak 10% off'. AI fake discount nahi banayega.")}
              >
                <Textarea
                  value={form.topic}
                  onChange={(e) => setForm({ ...form, topic: e.target.value })}
                  placeholder={tr("e.g. Fresh winter snacks aur chai combo ₹99 me — aaj hi visit karein!")}
                  className="min-h-16"
                />
              </Field>

              {(form.kind === "PRODUCT" || form.kind === "OFFER") && products && products.length > 0 && (
                <Field label={tr("Feature products (up to 5)")}>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {products.map((p) => {
                      const on = form.productIds.includes(p.id);
                      return (
                        <button
                          type="button"
                          key={p.id}
                          onClick={() =>
                            setForm({
                              ...form,
                              productIds: on ? form.productIds.filter((x) => x !== p.id) : [...form.productIds, p.id].slice(0, 5),
                            })
                          }
                          className={cx(
                            "rounded-full border px-3 py-1 text-xs font-medium transition",
                            on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400",
                          )}
                        >
                          {p.name} · {rupees(p.price)}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}

              <Button type="submit" size="lg" className="w-full sm:w-auto sm:min-w-60" loading={generate.isPending}>
                <Sparkles className="size-4" /> {generate.isPending ? tr("Generating 3 posters...") : tr("Generate 3 Posts with AI")}
              </Button>
            </form>
          </Card>

          {/* Step 3: Generated Posters */}
          <div ref={resultsRef}>
            {generate.isPending && (
              <Card className="p-8 text-center">
                <Spinner />
                <p className="mt-2 text-sm font-medium text-slate-600">{tr("AI aapke business ke liye 3 posters bana raha hai...")}</p>
              </Card>
            )}
            {ideas.length > 0 && !generate.isPending && (
              <div>
                <div className="mb-3 flex items-center gap-2">
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#19C8D8]/15 text-xs font-bold text-[#0E9AA8]">3</span>
                  <h2 className="text-sm font-semibold sm:text-base">{tr("Pasand aaya poster edit, download ya share karein")}</h2>
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  {ideas.map((idea, i) => (
                    <IdeaCard key={i + idea.headline} idea={idea} status={status} kind={form.kind} occasion={form.occasion} language={form.language} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {section === "library" && (
        <div className="space-y-6">
          <AgentQueue />
          <Library status={status} />
        </div>
      )}

      {section === "pro" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {PRO_TOOLS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setProTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  proTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {proTool === "brand-dna" && <BrandDnaCard />}
          {proTool === "copy" && <MultiChannelCopyStudioCard />}
          {proTool === "templates" && <PosterTemplateStudioCard />}
          {proTool === "calendar" && <CampaignCalendarCard />}
          {proTool === "storyboard" && <StoryboardStudioCard />}
          {proTool === "reach" && <ReachOptimizerCard />}
          {proTool === "repurpose" && <ContentRepurposerCard />}
          {proTool === "approvals" && <ContentApprovalQueueCard />}
          {proTool === "report" && <StudioExecutiveReportCard />}
        </div>
      )}

      {section === "social" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {SOCIAL_TOOLS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSocialTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  socialTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {socialTool === "queue" && <SocialPublishQueueCard />}
          {socialTool === "calendar" && <SocialCalendarCard />}
          {socialTool === "formats" && <SocialMultiFormatCard />}
          {socialTool === "inbox" && <SocialInboxCard />}
          {socialTool === "analytics" && <SocialAnalyticsCard />}
          {socialTool === "evergreen" && <SocialEvergreenCard />}
          {socialTool === "benchmarks" && <SocialBenchmarksCard />}
          {socialTool === "report" && <SocialExecutiveReportCard />}
        </div>
      )}
    </div>
  );
}

function IdeaCard({ idea: initial, status, kind, occasion, language }: { idea: PostIdea; status: AiStatus; kind: string; occasion: string; language: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [idea, setIdea] = useState(initial);
  const [hashtagText, setHashtagText] = useState(initial.hashtags.join(" "));
  const [aspect, setAspect] = useState<PosterAspect>("square");
  const [customColor, setCustomColor] = useState<string | null>(null);
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [rewriteNote, setRewriteNote] = useState("");
  const [savedPost, setSavedPost] = useState<SocialPost | null>(null);
  const [dirty, setDirty] = useState(false);
  const [publishing, setPublishing] = useState<SocialPost | null>(null);
  const canvas = usePoster(idea, aspect, customColor, photoSrc, logoSrc);

  const pickFile = (file: File | undefined, setter: (v: string | null) => void) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setter(reader.result);
        if (savedPost) setDirty(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const rewrite = useMutation({
    mutationFn: (instruction: string) =>
      post<{ idea: Pick<PostIdea, "headline" | "subtext" | "caption" | "hashtags"> }>("/ai/posts/rewrite", {
        caption: idea.caption,
        headline: idea.headline,
        subtext: idea.subtext,
        hashtags: idea.hashtags,
        instruction,
        language,
      }),
    onSuccess: (r) => {
      setIdea((prev) => ({ ...prev, ...r.idea }));
      setHashtagText(r.idea.hashtags.join(" "));
      if (savedPost) setDirty(true);
      setRewriteNote("");
      toast(tr("Post improved with AI"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const patchIdea = (patch: Partial<PostIdea>) => {
    setIdea((prev) => ({ ...prev, ...patch }));
    if (savedPost) setDirty(true);
  };

  const persistPost = async () => {
    const payload = { ...idea, badge: idea.badge || null, kind, occasion: occasion || null, language };
    const saved = savedPost
      ? await put<SocialPost>(`/ai/posts/${savedPost.id}`, payload)
      : await post<SocialPost>("/ai/posts", payload);
    await post(`/ai/posts/${saved.id}/image`, { dataUrl: canvas.current!.toDataURL("image/jpeg", 0.9) });
    return saved;
  };

  const save = useMutation({
    mutationFn: persistPost,
    onSuccess: (p) => {
      const wasSaved = Boolean(savedPost);
      setSavedPost(p);
      setDirty(false);
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(wasSaved ? tr("Post updated") : tr("Saved to your post library"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveAndPost = useMutation({
    mutationFn: async () => {
      if (savedPost && !dirty) return savedPost;
      return persistPost();
    },
    onSuccess: (p) => {
      setSavedPost(p);
      setDirty(false);
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      setPublishing(p);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const fullCaption = `${idea.caption}\n\n${idea.hashtags.join(" ")}`.trim();
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-center bg-slate-100">
        <canvas
          ref={canvas}
          className={cx(
            "w-full object-contain",
            aspect === "square"
              ? "aspect-square"
              : aspect === "portrait"
                ? "aspect-[4/5]"
                : aspect === "story"
                  ? "aspect-[9/16] max-h-[420px]"
                  : "aspect-video",
          )}
        />
      </div>
      <div className="space-y-2.5 p-4">
        <div className="flex items-center gap-1.5">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setCustomColor(null);
                patchIdea({ theme: t.id as PosterThemeId });
              }}
              className={cx("h-6 flex-1 rounded-md", !customColor && idea.theme === t.id && "ring-2 ring-slate-900 ring-offset-1")}
              style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
              title={t.name}
            />
          ))}
          <label className="flex h-6 cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-1.5 text-[10px] font-semibold text-slate-600" title={tr("Custom brand color")}>
            <input type="color" value={customColor ?? "#7657F6"} onChange={(e) => setCustomColor(e.target.value)} className="size-4 cursor-pointer border-0 bg-transparent p-0" />
          </label>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
          {POSTER_ASPECTS.map((a) => (
            <button key={a.id} type="button" onClick={() => setAspect(a.id)} className={cx("flex-1 rounded-md py-1", aspect === a.id ? "bg-white text-ink-900 shadow-sm" : "text-slate-500")}>
              {a.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-brand-500 hover:text-brand-700">
            <ImagePlus className="size-3.5" />
            <span>{photoSrc ? tr("Change Photo") : tr("Add Photo")}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0], setPhotoSrc)} />
          </label>
          {photoSrc && (
            <button type="button" onClick={() => setPhotoSrc(null)} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-red-600" title={tr("Remove photo")}>
              <X className="size-3.5" />
            </button>
          )}
          <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-brand-500 hover:text-brand-700">
            <ImagePlus className="size-3.5" />
            <span>{logoSrc ? tr("Change Logo") : tr("Add Logo")}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0], setLogoSrc)} />
          </label>
          {logoSrc && (
            <button type="button" onClick={() => setLogoSrc(null)} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-red-600" title={tr("Remove logo")}>
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <Input value={idea.headline} onChange={(e) => patchIdea({ headline: e.target.value })} placeholder={tr("Poster headline")} aria-label={tr("Poster headline")} />
        <Input value={idea.subtext ?? ""} onChange={(e) => patchIdea({ subtext: e.target.value })} placeholder={tr("Poster subtext (optional)")} aria-label={tr("Poster subtext")} />
        <Input value={idea.badge ?? ""} onChange={(e) => patchIdea({ badge: e.target.value })} placeholder={tr("Badge (optional)")} aria-label={tr("Poster badge")} />
        <Textarea value={idea.caption} onChange={(e) => patchIdea({ caption: e.target.value })} className="min-h-24 text-xs" aria-label={tr("Caption")} />
        <div className="space-y-1.5 rounded-xl bg-slate-50 p-2">
          <div className="flex flex-wrap gap-1">
            {["Make it shorter", "More festive", "Add strong CTA"].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={rewrite.isPending}
                onClick={() => rewrite.mutate(preset)}
                className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-brand-500 hover:text-brand-700 disabled:opacity-50"
              >
                ✨ {tr(preset)}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            <Input value={rewriteNote} onChange={(e) => setRewriteNote(e.target.value)} placeholder={tr("Ask AI to tweak...")} className="h-8 text-xs" />
            <Button type="button" size="sm" variant="secondary" disabled={rewriteNote.trim().length < 2} loading={rewrite.isPending} onClick={() => rewrite.mutate(rewriteNote.trim())}>
              {tr("Refine")}
            </Button>
          </div>
        </div>
        <Input
          value={hashtagText}
          onChange={(e) => {
            const v = e.target.value;
            setHashtagText(v);
            const tags = v
              .split(/[\s,]+/)
              .map((t) => t.trim())
              .filter(Boolean)
              .map((t) => (t.startsWith("#") ? t : `#${t}`));
            patchIdea({ hashtags: tags });
          }}
          placeholder={tr("Hashtags (e.g. #diwali #localshop)")}
          aria-label={tr("Hashtags")}
          className="text-xs text-brand-700"
        />
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button size="sm" onClick={() => save.mutate()} loading={save.isPending} disabled={Boolean(savedPost) && !dirty}>
            <Save className="size-3.5" /> {!savedPost ? tr("Save") : dirty ? tr("Update") : tr("Saved")}
          </Button>
          <Button size="sm" variant="primary" onClick={() => saveAndPost.mutate()} loading={saveAndPost.isPending}>
            <Send className="size-3.5" /> {tr("Post")}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              navigator.clipboard.writeText(fullCaption);
              toast(tr("Caption copied"));
            }}
          >
            <Copy className="size-3.5" /> {tr("Copy")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => downloadCanvas(canvas.current!, "depioro-post.png")}>
            <Download className="size-3.5" /> {tr("Poster")}
          </Button>
          <a href={`https://wa.me/?text=${encodeURIComponent(fullCaption)}`} target="_blank" rel="noreferrer" className="col-span-2">
            <Button size="sm" variant="whatsapp" className="w-full">
              <MessageCircle className="size-3.5" /> {tr("Share on WhatsApp")}
            </Button>
          </a>
        </div>
      </div>
      {publishing && <PublishModal post={publishing} status={status} onClose={() => setPublishing(null)} />}
    </Card>
  );
}

const STATUS_BADGE = { DRAFT: "gray", SCHEDULED: "blue", PUBLISHED: "green", FAILED: "red" } as const;

const LIBRARY_FILTERS = [
  ["ALL", tr("All")],
  ["DRAFT", tr("Draft")],
  ["SCHEDULED", tr("Scheduled")],
  ["PUBLISHED", tr("Published")],
  ["FAILED", tr("Failed")],
] as const;

function Library({ status }: { status: AiStatus }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["ai-posts"], queryFn: () => api<SocialPost[]>("/ai/posts") });
  const [libFilter, setLibFilter] = useState<(typeof LIBRARY_FILTERS)[number][0]>("ALL");
  const [publishing, setPublishing] = useState<SocialPost | null>(null);
  const [deleting, setDeleting] = useState<SocialPost | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => del(`/ai/posts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-posts"] }),
  });
  const filtered = (data ?? []).filter((p) => libFilter === "ALL" || p.status === libFilter);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{tr("My post library")}</h2>
        <div className="inline-flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-xs font-medium">
          {LIBRARY_FILTERS.map(([k, label]) => (
            <button key={k} onClick={() => setLibFilter(k)} className={cx("whitespace-nowrap rounded-lg px-2.5 py-1", libFilter === k ? "bg-white text-ink-900 shadow-sm" : "text-slate-600")}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isLoading ? (
        <Spinner />
      ) : !filtered.length ? (
        <Card>
          <EmptyState icon={<Sparkles className="size-6" />} title={tr("No saved posts yet")} text={tr("AI se post banaiye aur 'Save' dabaiye. Yahan se Facebook aur Instagram par post kar sakte hain.")} />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((p) => (
            <Card key={p.id} className="flex flex-col overflow-hidden">
              {p.imagePath ? <img src={p.imagePath} alt={p.headline} className="aspect-square w-full object-cover" /> : <div className="aspect-square bg-slate-100" />}
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold">{p.occasion ?? p.headline}</p>
                  <Badge color={STATUS_BADGE[p.status]}>{p.status.toLowerCase()}</Badge>
                </div>
                <p className="line-clamp-3 text-xs text-slate-600">{p.caption}</p>
                <p className="text-[11px] text-slate-400">
                  {p.status === "SCHEDULED" && p.scheduledAt ? tr("Posts {d}", { d: dateIN(p.scheduledAt, true) }) : p.publishedAt ? tr("Posted {d}", { d: dateIN(p.publishedAt, true) }) : tr("Saved {d}", { d: dateIN(p.createdAt) })}
                  {p.channels.length > 0 && ` · ${p.channels.map((c) => c.toLowerCase()).join(", ")}`}
                </p>
                {p.status === "FAILED" && p.results && (
                  <p className="text-[11px] text-red-600">
                    {Object.entries(p.results)
                      .filter(([, r]) => !r.ok)
                      .map(([ch, r]) => `${ch}: ${r.error}`)
                      .join("; ")}
                  </p>
                )}
                <div className="mt-auto flex gap-1.5">
                  <Button size="sm" className="flex-1" onClick={() => setPublishing(p)}>
                    <Send className="size-3.5" /> {tr("Post")}
                  </Button>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`${p.caption}\n\n${p.hashtags.join(" ")}`);
                      toast(tr("Caption copied"));
                    }}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title={tr("Copy caption")}
                  >
                    <Copy className="size-4" />
                  </button>
                  <button onClick={() => setDeleting(p)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600" title={tr("Delete")}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {publishing && <PublishModal post={publishing} status={status} onClose={() => setPublishing(null)} />}
      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        title={tr("Delete this post?")}
        text={deleting ? (deleting.occasion ?? deleting.headline) : undefined}
        confirmLabel={tr("Delete")}
        cancelLabel={tr("Cancel")}
        loading={remove.isPending}
      />
    </div>
  );
}

function PublishModal({ post: p, status, onClose }: { post: SocialPost; status: AiStatus; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [channels, setChannels] = useState<string[]>(p.channels.length ? p.channels : ["FACEBOOK", "INSTAGRAM"]);
  const [when, setWhen] = useState(() => (p.scheduledAt ? new Date(new Date(p.scheduledAt).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : ""));
  const publish = useMutation({
    mutationFn: () => post<SocialPost>(`/ai/posts/${p.id}/publish`, { channels, scheduledAt: when ? new Date(when).toISOString() : null }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(r.status === "SCHEDULED" ? tr("Post scheduled") : r.status === "PUBLISHED" ? (status.social.live ? tr("Posted ✅") : tr("Posted in test mode ✅")) : tr("Some channels failed"), r.status === "FAILED" ? "error" : "success");
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const toggle = (c: string) => setChannels((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));

  return (
    <Modal open onClose={onClose} title={tr("Post to social media")}>
      <div className="space-y-4">
        {!status.social.live && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {tr("Test mode: the post is saved as posted but not sent to Facebook/Instagram. Connect your Page in the AI Settings tab and set SOCIAL_PROVIDER=meta to go live.")}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["FACEBOOK", tr("Facebook Page"), FacebookIcon],
              ["INSTAGRAM", "Instagram", InstagramIcon],
            ] as const
          ).map(([c, label, Icon]) => (
            <button
              key={c}
              onClick={() => toggle(c)}
              className={cx("flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold", channels.includes(c) ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-500")}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
        <Field label={tr("Schedule (optional)")} hint={tr("Leave empty to post now")}>
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
        <Button className="w-full" onClick={() => publish.mutate()} loading={publish.isPending} disabled={!channels.length}>
          {when ? (
            <>
              <CalendarClock className="size-4" /> {tr("Schedule post")}
            </>
          ) : (
            <>
              <Send className="size-4" /> {tr("Post now")}
            </>
          )}
        </Button>
      </div>
    </Modal>
  );
}
