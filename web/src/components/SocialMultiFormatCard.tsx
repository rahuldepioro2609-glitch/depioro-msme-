import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Layers,
  MessageSquarePlus,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, Input, useToast } from "./ui";

type SocialMediaFormat = "SINGLE_IMAGE" | "CAROUSEL" | "REEL";
type SocialChannel = "FACEBOOK" | "INSTAGRAM";

interface CarouselSlide {
  imageUrl: string;
  altText?: string;
}

interface ReelMetadata {
  videoUrl: string;
  coverUrl?: string;
  durationSec: number;
  shareToFeed: boolean;
  audioName?: string;
}

interface FirstCommentConfig {
  enabled: boolean;
  text: string;
  delayMinutes: number;
  channels: SocialChannel[];
}

interface SocialFormatConfig {
  format: SocialMediaFormat;
  carouselSlides?: CarouselSlide[];
  reel?: ReelMetadata;
  firstComment?: FirstCommentConfig;
}

interface MultiFormatPostItem {
  id: string;
  headline: string;
  status: string;
  channels: string[];
  hasImage: boolean;
  scheduledAt: string | null;
  formatConfig: SocialFormatConfig;
}

interface FormatsResponse {
  kpis: {
    total: number;
    singleImage: number;
    carousel: number;
    reel: number;
    withFirstComment: number;
  };
  posts: MultiFormatPostItem[];
}

interface ValidationResponse {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const FORMAT_TABS: Array<{ id: SocialMediaFormat; label: string; icon: typeof ImageIcon }> = [
  { id: "SINGLE_IMAGE", label: "Single Image", icon: ImageIcon },
  { id: "CAROUSEL", label: "Carousel (2–10)", icon: Layers },
  { id: "REEL", label: "Reel / Video", icon: Film },
];

export function SocialMultiFormatCard() {
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const toast = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["meta-social-formats"],
    queryFn: () => api<FormatsResponse>("/meta-social/formats"),
  });

  const editablePosts = useMemo(
    () => (data?.posts ?? []).filter((p) => p.status !== "PUBLISHED"),
    [data],
  );

  const [selectedPostId, setSelectedPostId] = useState<string>("");
  const [format, setFormat] = useState<SocialMediaFormat>("SINGLE_IMAGE");
  const [slides, setSlides] = useState<CarouselSlide[]>([
    { imageUrl: "", altText: "" },
    { imageUrl: "", altText: "" },
  ]);
  const [reelVideoUrl, setReelVideoUrl] = useState("");
  const [reelCoverUrl, setReelCoverUrl] = useState("");
  const [reelDurationSec, setReelDurationSec] = useState(30);
  const [reelShareToFeed, setReelShareToFeed] = useState(true);
  const [reelAudioName, setReelAudioName] = useState("");
  const [fcEnabled, setFcEnabled] = useState(false);
  const [fcText, setFcText] = useState("");
  const [fcDelayMinutes, setFcDelayMinutes] = useState(0);
  const [fcChannels, setFcChannels] = useState<SocialChannel[]>(["INSTAGRAM", "FACEBOOK"]);
  const [validation, setValidation] = useState<ValidationResponse | null>(null);

  useEffect(() => {
    if (!selectedPostId && editablePosts.length > 0) {
      setSelectedPostId(editablePosts[0].id);
    }
  }, [editablePosts, selectedPostId]);

  useEffect(() => {
    const post = editablePosts.find((p) => p.id === selectedPostId);
    if (!post) return;
    const cfg = post.formatConfig;
    setFormat(cfg.format ?? "SINGLE_IMAGE");
    setSlides(
      cfg.carouselSlides && cfg.carouselSlides.length >= 2
        ? cfg.carouselSlides.map((s) => ({ imageUrl: s.imageUrl, altText: s.altText ?? "" }))
        : [
            { imageUrl: "", altText: "" },
            { imageUrl: "", altText: "" },
          ],
    );
    setReelVideoUrl(cfg.reel?.videoUrl ?? "");
    setReelCoverUrl(cfg.reel?.coverUrl ?? "");
    setReelDurationSec(cfg.reel?.durationSec ?? 30);
    setReelShareToFeed(cfg.reel?.shareToFeed ?? true);
    setReelAudioName(cfg.reel?.audioName ?? "");
    setFcEnabled(Boolean(cfg.firstComment?.enabled));
    setFcText(cfg.firstComment?.text ?? "");
    setFcDelayMinutes(cfg.firstComment?.delayMinutes ?? 0);
    setFcChannels(cfg.firstComment?.channels?.length ? cfg.firstComment.channels : ["INSTAGRAM", "FACEBOOK"]);
    setValidation(null);
  }, [selectedPostId, editablePosts]);

  const buildPayload = () => ({
    format,
    ...(format === "CAROUSEL"
      ? {
          carouselSlides: slides
            .filter((s) => s.imageUrl.trim())
            .map((s) => ({
              imageUrl: s.imageUrl.trim(),
              ...(s.altText?.trim() ? { altText: s.altText.trim() } : {}),
            })),
        }
      : {}),
    ...(format === "REEL"
      ? {
          reel: {
            videoUrl: reelVideoUrl.trim(),
            ...(reelCoverUrl.trim() ? { coverUrl: reelCoverUrl.trim() } : {}),
            durationSec: Number(reelDurationSec) || 15,
            shareToFeed: reelShareToFeed,
            ...(reelAudioName.trim() ? { audioName: reelAudioName.trim() } : {}),
          },
        }
      : {}),
    firstComment: {
      enabled: fcEnabled,
      text: fcText.trim(),
      delayMinutes: Number(fcDelayMinutes) || 0,
      channels: fcChannels.length ? fcChannels : ["INSTAGRAM"],
    },
  });

  const validateMut = useMutation({
    mutationFn: () =>
      api<ValidationResponse>("/meta-social/formats/validate", {
        method: "POST",
        body: JSON.stringify(buildPayload()),
      }),
    onSuccess: (res) => {
      setValidation(res);
      if (res.ok) toast("Format configuration passed validation", "success");
      else toast(res.errors[0] ?? "Fix format validation issues", "error");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; warnings: string[] }>(`/meta-social/formats/${selectedPostId}`, {
        method: "PUT",
        body: JSON.stringify(buildPayload()),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["meta-social-formats"] });
      qc.invalidateQueries({ queryKey: ["meta-social-queue"] });
      toast(
        res.warnings.length
          ? `Saved format (${res.warnings.length} tip${res.warnings.length > 1 ? "s" : ""})`
          : "Multi-format publishing settings saved",
        "success",
      );
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const toggleFcChannel = (ch: SocialChannel) => {
    setFcChannels((prev) =>
      prev.includes(ch)
        ? prev.length > 1
          ? prev.filter((c) => c !== ch)
          : prev
        : [...prev, ch],
    );
  };

  const kpis = data?.kpis ?? {
    total: 0,
    singleImage: 0,
    carousel: 0,
    reel: 0,
    withFirstComment: 0,
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Multi-Format Publisher (Carousels, Reels & First-Comment)
            </h3>
            <Badge color="indigo">Meta Graph v21+</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Attach 2–10 slide Carousels, 9:16 Reel video metadata, and automatic First-Comment hashtags or WhatsApp CTAs to any draft or scheduled post.
          </p>
        </div>
      </div>

      {/* Format Mix KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Single Image</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{kpis.singleImage}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Carousels</div>
          <div className="text-lg font-bold text-indigo-600">{kpis.carousel}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Reels / Short Video</div>
          <div className="text-lg font-bold text-pink-600">{kpis.reel}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">First-Comment Active</div>
          <div className="text-lg font-bold text-emerald-600">{kpis.withFirstComment}</div>
        </div>
      </div>

      {isLoading ? (
        <div className="text-xs text-slate-500 py-4">Loading social posts…</div>
      ) : editablePosts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500">
          Create or schedule a social post first to attach Carousel slides, Reel video metadata, or a First-Comment.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Post Selector & Format Tabs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Select Draft or Scheduled Post
              </label>
              <select
                value={selectedPostId}
                onChange={(e) => setSelectedPostId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {editablePosts.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.status}] {p.headline.slice(0, 52)} ({p.formatConfig.format})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FORMAT_TABS.map((t) => {
                const Icon = t.icon;
                const active = format === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFormat(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition ${
                      active
                        ? "bg-brand-600 text-white border-brand-600"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Carousel Slides Editor */}
          {format === "CAROUSEL" && (
            <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                  Carousel Slides ({slides.length}/10) — Swipe Order
                </div>
                {slides.length < 10 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setSlides((s) => [...s, { imageUrl: "", altText: "" }])}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Slide
                  </Button>
                )}
              </div>
              {slides.map((slide, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6">
                    <Input
                      placeholder={`Slide ${idx + 1} image URL or /uploads/posts/slide.png`}
                      value={slide.imageUrl}
                      onChange={(e) =>
                        setSlides((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, imageUrl: e.target.value } : item)),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <Input
                      placeholder="Alt text (optional)"
                      value={slide.altText ?? ""}
                      onChange={(e) =>
                        setSlides((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, altText: e.target.value } : item)),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    {slides.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setSlides((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-slate-400 hover:text-red-500"
                        title="Remove slide"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Reel Video Metadata Editor */}
          {format === "REEL" && (
            <div className="rounded-xl border border-pink-200/70 dark:border-pink-900/50 bg-pink-50/40 dark:bg-pink-950/20 p-3.5 space-y-3">
              <div className="text-xs font-semibold text-pink-900 dark:text-pink-200">
                Reel / Short-Form Video Metadata (9:16 Vertical, 3–90s)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Public HTTPS Video URL (.mp4 / .mov)
                  </label>
                  <Input
                    placeholder="Paste public HTTPS video URL (.mp4 / .mov)"
                    value={reelVideoUrl}
                    onChange={(e) => setReelVideoUrl(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Cover Thumbnail URL (optional)
                  </label>
                  <Input
                    placeholder="/uploads/posts/poster.png or public HTTPS image URL"
                    value={reelCoverUrl}
                    onChange={(e) => setReelCoverUrl(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Duration: {reelDurationSec}s
                  </label>
                  <input
                    type="range"
                    min={3}
                    max={90}
                    value={reelDurationSec}
                    onChange={(e) => setReelDurationSec(Number(e.target.value))}
                    className="w-full accent-pink-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Audio / Music Credit (optional)
                  </label>
                  <Input
                    placeholder="Original Audio / Festive Instrumental"
                    value={reelAudioName}
                    onChange={(e) => setReelAudioName(e.target.value)}
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reelShareToFeed}
                  onChange={(e) => setReelShareToFeed(e.target.checked)}
                  className="rounded border-slate-300 text-pink-600"
                />
                Also share Reel to main Instagram Profile Feed grid
              </label>
            </div>
          )}

          {/* First-Comment Scheduler */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fcEnabled}
                  onChange={(e) => setFcEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-brand-600"
                />
                <MessageSquarePlus className="w-4 h-4 text-emerald-600" />
                Auto-Post First Comment (Hashtags / Store CTA / WhatsApp Link)
              </label>
              {fcEnabled && (
                <div className="flex items-center gap-2 text-xs">
                  {(["INSTAGRAM", "FACEBOOK"] as SocialChannel[]).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => toggleFcChannel(ch)}
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${
                        fcChannels.includes(ch)
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300"
                          : "text-slate-400 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {ch === "INSTAGRAM" ? "Instagram" : "Facebook"}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {fcEnabled && (
              <div className="space-y-2">
                <textarea
                  rows={2}
                  value={fcText}
                  onChange={(e) => setFcText(e.target.value)}
                  placeholder="Order directly on WhatsApp or visit our store today! #LocalBusiness #SpecialOffer"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>{fcText.length}/2200 chars · Max 30 hashtags</span>
                  <div className="flex items-center gap-1.5">
                    <span>Delay (mins):</span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={fcDelayMinutes}
                      onChange={(e) => setFcDelayMinutes(Number(e.target.value))}
                      className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Validation Feedback */}
          {validation && (
            <div
              className={`rounded-xl p-3 text-xs space-y-1 border ${
                validation.ok
                  ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 text-emerald-800 dark:text-emerald-200"
                  : "bg-red-50/70 dark:bg-red-950/30 border-red-200 text-red-800 dark:text-red-200"
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                {validation.ok ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> Ready for Meta Multi-Format Publishing
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4" /> Fix Validation Issues
                  </>
                )}
              </div>
              {validation.errors.map((e, i) => (
                <div key={i}>• {e}</div>
              ))}
              {validation.warnings.map((w, i) => (
                <div key={i} className="text-amber-700 dark:text-amber-300">
                  Tip: {w}
                </div>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => validateMut.mutate()}
              disabled={validateMut.isPending}
            >
              Validate Format
            </Button>
            <Button
              size="sm"
              variant="brand"
              onClick={() => saveMut.mutate()}
              disabled={!canManage || !selectedPostId || saveMut.isPending}
              title={!canManage ? "Requires Marketing Manage permission" : undefined}
            >
              <Save className="w-3.5 h-3.5 mr-1.5" />
              {saveMut.isPending ? "Saving…" : "Save Format Settings"}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
