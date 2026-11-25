import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Copy, Download, Facebook, Instagram, MessageCircle, Save, Send, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AgentQueue } from "../../components/AgentPosts";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, Textarea, cx, errorText, useToast } from "../../components/ui";
import { api, del, post } from "../../lib/api";
import { useBusiness } from "../../lib/auth";
import { dateIN, prettyPhone, rupees } from "../../lib/format";
import { THEMES, downloadCanvas, drawPoster } from "../../lib/poster";
import { tr } from "../../lib/i18n";
import type { AiStatus, Festival, PostIdea, PosterThemeId, Product, SocialPost } from "../../lib/types";

const KINDS = [
  ["FESTIVAL", tr("Festival / greeting")],
  ["OFFER", tr("Offer / sale")],
  ["PRODUCT", tr("Product promotion")],
  ["GREETING", tr("Good morning / thank you")],
  ["TIP", tr("Helpful tip")],
] as const;

function usePoster(idea: Pick<PostIdea, "headline" | "subtext" | "theme"> & { badge?: string | null }) {
  const business = useBusiness();
  const ref = useRef<HTMLCanvasElement>(null);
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
    });
  }, [idea.headline, idea.subtext, idea.badge, idea.theme, business]);
  return ref;
}

export function StudioTab({ status, preset }: { status: AiStatus; preset?: { occasion?: string; kind?: string } }) {
  const business = useBusiness();
  const toast = useToast();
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
    onSuccess: (r) => setIdeas(r.ideas),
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
    <div className="space-y-6">
      <AgentQueue />
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">{tr("Upcoming festivals")}</h2>
          <span className="text-xs text-slate-500">{tr("Tap one to create posts")}</span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {festivals?.slice(0, 12).map((f) => (
            <button
              key={f.date + f.name}
              onClick={() => pickFestival(f)}
              className="min-w-36 shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-brand-500 hover:bg-brand-50"
            >
              <p className="truncate text-sm font-semibold">{f.name}</p>
              <p className="text-xs text-slate-500">
                {dateIN(f.date)}
                {f.approx ? " (approx)" : ""}
              </p>
              <p className={cx("mt-1 text-xs font-semibold", f.daysLeft <= 7 ? "text-red-600" : "text-brand-600")}>{f.daysLeft === 0 ? tr("Today") : tr("{n} days left", { n: f.daysLeft })}</p>
            </button>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-4 flex items-center gap-2 font-semibold">
          <Wand2 className="size-4 text-brand-600" /> {tr("Create posts with AI")}
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generate.mutate(form);
          }}
          className="grid gap-4 md:grid-cols-2"
        >
          <Field label={tr("Post type")}>
            <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {KINDS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={tr("Occasion (optional)")}>
            <Input value={form.occasion} onChange={(e) => setForm({ ...form, occasion: e.target.value })} placeholder={tr("e.g. Diwali, Weekend sale, New arrivals")} />
          </Field>
          <Field label={tr("What should the post say? (optional)")} className="md:col-span-2" hint={tr("Mention real offers only, e.g. '10% off on all sweets till Sunday'. AI won't invent discounts.")}>
            <Textarea value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className="min-h-16" />
          </Field>
          {(form.kind === "PRODUCT" || form.kind === "OFFER") && (
            <Field label={tr("Feature products (up to 5)")} className="md:col-span-2">
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {products?.map((p) => {
                  const on = form.productIds.includes(p.id);
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setForm({ ...form, productIds: on ? form.productIds.filter((x) => x !== p.id) : [...form.productIds, p.id].slice(0, 5) })}
                      className={cx("rounded-full border px-3 py-1 text-xs", on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700")}
                    >
                      {p.name} · {rupees(p.price)}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
          <Field label={tr("Language")}>
            <Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as typeof form.language })}>
              <option value="hinglish">Hinglish</option>
              <option value="hindi">हिंदी</option>
              <option value="english">English</option>
            </Select>
          </Field>
          <div className="flex items-end">
            <Button type="submit" size="lg" className="w-full" loading={generate.isPending}>
              <Sparkles className="size-4" /> {tr("Generate 3 posts")}
            </Button>
          </div>
        </form>
      </Card>

      {generate.isPending && <Spinner />}
      {ideas.length > 0 && !generate.isPending && (
        <div>
          <h2 className="mb-3 font-semibold">{tr("Pick a post")}</h2>
          <div className="grid gap-4 lg:grid-cols-3">
            {ideas.map((idea, i) => (
              <IdeaCard key={i + idea.headline} idea={idea} kind={form.kind} occasion={form.occasion} language={form.language} />
            ))}
          </div>
        </div>
      )}

      <Library status={status} />
    </div>
  );
}

function IdeaCard({ idea: initial, kind, occasion, language }: { idea: PostIdea; kind: string; occasion: string; language: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [idea, setIdea] = useState(initial);
  const [savedId, setSavedId] = useState<string | null>(null);
  const canvas = usePoster(idea);

  const save = useMutation({
    mutationFn: async () => {
      const p = await post<SocialPost>("/ai/posts", { ...idea, badge: idea.badge || null, kind, occasion: occasion || null, language });
      await post(`/ai/posts/${p.id}/image`, { dataUrl: canvas.current!.toDataURL("image/jpeg", 0.9) });
      return p;
    },
    onSuccess: (p) => {
      setSavedId(p.id);
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(tr("Saved to your post library"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const fullCaption = `${idea.caption}\n\n${idea.hashtags.join(" ")}`;
  return (
    <Card className="overflow-hidden">
      <canvas ref={canvas} className="aspect-square w-full" />
      <div className="space-y-3 p-4">
        <div className="flex gap-1.5">
          {THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => setIdea({ ...idea, theme: t.id as PosterThemeId })}
              className={cx("h-6 flex-1 rounded-md", idea.theme === t.id && "ring-2 ring-slate-900 ring-offset-1")}
              style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
              title={t.name}
            />
          ))}
        </div>
        <Input value={idea.headline} onChange={(e) => setIdea({ ...idea, headline: e.target.value })} aria-label={tr("Poster headline")} />
        <Input value={idea.badge} onChange={(e) => setIdea({ ...idea, badge: e.target.value })} placeholder={tr("Badge (optional)")} aria-label={tr("Poster badge")} />
        <Textarea value={idea.caption} onChange={(e) => setIdea({ ...idea, caption: e.target.value })} className="min-h-28 text-xs" aria-label={tr("Caption")} />
        <p className="text-xs text-brand-700">{idea.hashtags.join(" ")}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" onClick={() => save.mutate()} loading={save.isPending} disabled={!!savedId}>
            <Save className="size-3.5" /> {savedId ? tr("Saved") : tr("Save")}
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
          <a href={`https://wa.me/?text=${encodeURIComponent(fullCaption)}`} target="_blank" rel="noreferrer">
            <Button size="sm" variant="whatsapp" className="w-full">
              <MessageCircle className="size-3.5" /> WhatsApp
            </Button>
          </a>
        </div>
      </div>
    </Card>
  );
}

const STATUS_BADGE = { DRAFT: "gray", SCHEDULED: "blue", PUBLISHED: "green", FAILED: "red" } as const;

function Library({ status }: { status: AiStatus }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["ai-posts"], queryFn: () => api<SocialPost[]>("/ai/posts") });
  const [publishing, setPublishing] = useState<SocialPost | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => del(`/ai/posts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-posts"] }),
  });

  return (
    <div>
      <h2 className="mb-3 font-semibold">{tr("My post library")}</h2>
      {isLoading ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <EmptyState icon={<Sparkles className="size-6" />} title={tr("No saved posts yet")} text={tr("AI se post banaiye aur 'Save' dabaiye. Yahan se Facebook aur Instagram par post kar sakte hain.")} />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.map((p) => (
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
                  <button onClick={() => confirm(tr("Delete this post?")) && remove.mutate(p.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600" title={tr("Delete")}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {publishing && <PublishModal post={publishing} status={status} onClose={() => setPublishing(null)} />}
    </div>
  );
}

function PublishModal({ post: p, status, onClose }: { post: SocialPost; status: AiStatus; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [channels, setChannels] = useState<string[]>(p.channels.length ? p.channels : ["FACEBOOK", "INSTAGRAM"]);
  const [when, setWhen] = useState("");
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
              ["FACEBOOK", tr("Facebook Page"), Facebook],
              ["INSTAGRAM", "Instagram", Instagram],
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
