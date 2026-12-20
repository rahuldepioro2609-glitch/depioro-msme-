import { dateLocale, tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarClock, CheckCircle2, CloudUpload, ImagePlus, Info, Lightbulb, RotateCcw, Send, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, Textarea, cx, errorText, useToast } from "../../components/ui";
import { api, del, post } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import type { GoogleMediaT, GooglePostT } from "../../lib/types";

const when = (iso: string) => new Date(iso).toLocaleString(dateLocale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const CTA_OPTIONS = [
  { value: "", label: "Default (Store link)" },
  { value: "CALL", label: "Call Now (uses listing phone)" },
  { value: "ORDER", label: "Order Online" },
  { value: "SHOP", label: "Buy / Shop" },
  { value: "BOOK", label: "Book" },
  { value: "LEARN_MORE", label: "Learn More" },
  { value: "SIGN_UP", label: "Sign Up" },
] as const;

function TestModeNote() {
  const [, setParams] = useSearchParams();
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
      {tr("Test mode: your Google Business Profile is not connected, so items are only marked as posted in Depioro.")}{" "}
      <button onClick={() => setParams({ tab: "settings" })} className="font-bold underline">
        {tr("Connect Google")}
      </button>{" "}
      {tr("to post them on your real Google listing.")}
    </p>
  );
}

function StatusTabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: [T, string, React.ElementType, number][] }) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-full bg-white p-1 text-sm font-semibold shadow-sm ring-1 ring-slate-200/70">
      {tabs.map(([k, label, Icon, count]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          className={cx("flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-1 py-2 text-xs sm:text-sm", value === k ? "bg-ink-900 text-white" : "text-slate-600 hover:bg-slate-50")}
        >
          <Icon className="hidden size-4 sm:block" /> {label} ({count})
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Google posts

export function GooglePostsTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const [, setParams] = useSearchParams();
  const [tab, setTab] = useState<"SCHEDULED" | "POSTED" | "FAILED">("SCHEDULED");
  const [writing, setWriting] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["ai-gposts"], queryFn: () => api<{ posts: GooglePostT[]; live: boolean; keywords: number }>("/ai/google-posts") });
  const refresh = () => ["ai-gposts", "ai-growth"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const now = useMutation({ mutationFn: (id: string) => post(`/ai/google-posts/${id}/now`), onSuccess: refresh, onError: (e) => toast(errorText(e), "error") });
  const retry = useMutation({
    mutationFn: (id: string) => post(`/ai/google-posts/${id}/retry`, { immediate: true }),
    onSuccess: () => {
      toast("Post retry triggered", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/ai/google-posts/${id}`), onSuccess: refresh });

  if (isLoading || !data) return <Spinner />;
  const list = data.posts.filter((p) => p.status === tab);
  const count = (s: GooglePostT["status"]) => data.posts.filter((p) => p.status === s).length;

  return (
    <div className="space-y-4">
      {!data.live && <TestModeNote />}
      <Card className="flex items-start gap-3 p-4">
        <Lightbulb className="mt-0.5 size-5 shrink-0 text-amber-500" />
        <div className="flex-1">
          <p className="font-semibold">{tr("Google works best with keywords")}</p>
          <p className="text-sm text-slate-500">
            {tr("Using your")} {data.keywords} {tr("tracked keywords, the AI writes updates for your Google profile and posts them on schedule (turn on/off in Settings).")}
          </p>
        </div>
      </Card>
      <StatusTabs
        value={tab}
        onChange={setTab}
        tabs={[
          ["SCHEDULED", tr("Scheduled"), CalendarClock, count("SCHEDULED")],
          ["POSTED", tr("Posted"), CheckCircle2, count("POSTED")],
          ["FAILED", tr("Not posted"), AlertCircle, count("FAILED")],
        ]}
      />
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Send className="size-6" />} title={tab === "SCHEDULED" ? tr("No updates scheduled") : tr("Nothing here yet")} text={tr("Text updates the AI agent writes for your Google profile will appear here.")} />
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <Badge color={p.status === "POSTED" ? "green" : p.status === "FAILED" ? "red" : "blue"}>{p.status === "SCHEDULED" ? "scheduled" : p.status.toLowerCase()}</Badge>
                {p.topicType && p.topicType !== "STANDARD" && (
                  <Badge color={p.topicType === "OFFER" ? "amber" : "brand"}>
                    {p.topicType === "OFFER" ? "Offer" : "Event"}
                  </Badge>
                )}
                {p.ctaType && <Badge color="green">CTA: {p.ctaType.replace("_", " ")}</Badge>}
                {p.couponCode && <Badge color="amber">Code: {p.couponCode}</Badge>}
                {p.keyword && <Badge color="brand">🔑 {p.keyword}</Badge>}
                {(p.retryCount ?? 0) > 0 && (
                  <Badge color="red">
                    Retry {p.retryCount}/{p.maxRetries ?? 3}
                  </Badge>
                )}
                <span className="text-slate-500">{p.status === "POSTED" && p.postedAt ? tr("Posted {d}", { d: when(p.postedAt) }) : tr("For {d}", { d: when(p.scheduledAt) })}</span>
              </div>
              {(p.offerTitle || p.eventTitle) && (
                <p className="mb-1 text-sm font-semibold text-slate-900">
                  {p.offerTitle || p.eventTitle}
                  {p.eventStartDate && (
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      ({new Date(p.eventStartDate).toLocaleDateString()}
                      {p.eventEndDate ? ` – ${new Date(p.eventEndDate).toLocaleDateString()}` : ""})
                    </span>
                  )}
                </p>
              )}
              <p className="whitespace-pre-line text-sm text-slate-700">{p.summary}</p>
              {p.nextRetryAt && p.status === "SCHEDULED" && (
                <p className="mt-1 text-xs text-amber-700">Auto-retry queued for {when(p.nextRetryAt)}</p>
              )}
              {p.error && <p className="mt-1 text-xs text-red-600">{p.error}</p>}
              {canManage && p.status === "SCHEDULED" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => now.mutate(p.id)} loading={now.isPending && now.variables === p.id}>
                    <Send className="size-3.5" /> {tr("Post now")}
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove.mutate(p.id)}>
                    <Trash2 className="size-3.5" /> {tr("Remove")}
                  </Button>
                </div>
              )}
              {canManage && p.status === "FAILED" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => retry.mutate(p.id)} loading={retry.isPending && retry.variables === p.id}>
                    <RotateCcw className="size-3.5" /> Retry now
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove.mutate(p.id)}>
                    <Trash2 className="size-3.5" /> {tr("Remove")}
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 lg:sticky lg:bottom-6 lg:z-10 lg:pr-36">
        <Button size="lg" variant="secondary" onClick={() => setParams({ tab: "keywords" })}>
          <SlidersHorizontal className="size-4" /> {tr("Optimise keywords")}
        </Button>
        {canManage && (
          <Button size="lg" onClick={() => setWriting(true)}>
            <Sparkles className="size-4" /> {tr("Write an update")}
          </Button>
        )}
      </div>
      {writing && <WriteUpdateModal onClose={() => setWriting(false)} onSaved={refresh} />}
    </div>
  );
}

function WriteUpdateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [topicType, setTopicType] = useState<"STANDARD" | "OFFER" | "EVENT">("STANDARD");
  const [keyword, setKeyword] = useState("");
  const [offerTitle, setOfferTitle] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventStartDate, setEventStartDate] = useState("");
  const [eventEndDate, setEventEndDate] = useState("");
  const [ctaType, setCtaType] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [at, setAt] = useState("");
  const ai = useMutation({
    mutationFn: () => post<{ summary: string }>("/ai/google-posts/generate", { keyword: keyword || undefined }),
    onSuccess: (r) => setSummary(r.summary),
    onError: (e) => toast(errorText(e), "error"),
  });
  const save = useMutation({
    mutationFn: () =>
      post("/ai/google-posts", {
        summary: summary.trim(),
        keyword: keyword.trim() || undefined,
        topicType,
        ctaType: ctaType || undefined,
        ctaUrl: ctaType && ctaType !== "CALL" ? ctaUrl.trim() || undefined : undefined,
        offerTitle: topicType === "OFFER" ? offerTitle.trim() : undefined,
        couponCode: topicType === "OFFER" ? couponCode.trim() || undefined : undefined,
        eventTitle: topicType === "EVENT" ? eventTitle.trim() : undefined,
        eventStartDate: topicType !== "STANDARD" && eventStartDate ? new Date(`${eventStartDate}T00:00:00Z`).toISOString() : undefined,
        eventEndDate: topicType !== "STANDARD" && eventEndDate ? new Date(`${eventEndDate}T23:59:59Z`).toISOString() : undefined,
        scheduledAt: at ? new Date(at).toISOString() : undefined,
      }),
    onSuccess: () => {
      toast(at ? tr("Update scheduled") : tr("Update will post in a few minutes"));
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open onClose={onClose} title={tr("Google profile update")}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          {(
            [
              ["STANDARD", tr("Update")],
              ["OFFER", tr("Offer")],
              ["EVENT", tr("Event")],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTopicType(k)} className={cx("rounded-lg py-1.5", topicType === k ? "bg-white text-ink-900 shadow-sm" : "text-slate-600")}>
              {label}
            </button>
          ))}
        </div>
        {topicType === "OFFER" && (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label={tr("Offer title")}>
                <Input value={offerTitle} onChange={(e) => setOfferTitle(e.target.value)} placeholder={tr("e.g. 15% off on festival sweets")} />
              </Field>
              <Field label={tr("Coupon code (optional)")}>
                <Input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="SAVE15" />
              </Field>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Offer start date">
                <Input type="date" value={eventStartDate} onChange={(e) => setEventStartDate(e.target.value)} />
              </Field>
              <Field label="Offer end date">
                <Input type="date" value={eventEndDate} onChange={(e) => setEventEndDate(e.target.value)} />
              </Field>
            </div>
          </div>
        )}
        {topicType === "EVENT" && (
          <div className="space-y-2">
            <Field label={tr("Event title")}>
              <Input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder={tr("e.g. Weekend Mega Sale")} />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Start date">
                <Input type="date" value={eventStartDate} onChange={(e) => setEventStartDate(e.target.value)} />
              </Field>
              <Field label="End date">
                <Input type="date" value={eventEndDate} onChange={(e) => setEventEndDate(e.target.value)} />
              </Field>
            </div>
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Call-to-action button">
            <Select value={ctaType} onChange={(e) => setCtaType(e.target.value)}>
              {CTA_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          {ctaType && ctaType !== "CALL" && (
            <Field label="Button link (URL)">
              <Input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder="https://your-shop.com/offer" />
            </Field>
          )}
        </div>
        <Field label={tr("Keyword (optional)")}>
          <div className="flex gap-2">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={tr("e.g. kirana store near me")} />
            <Button variant="secondary" onClick={() => ai.mutate()} loading={ai.isPending}>
              <Sparkles className="size-4" /> {tr("AI write")}
            </Button>
          </div>
        </Field>
        <Field label={tr("Update text ({n}/1500)", { n: summary.length })}>
          <Textarea value={summary} onChange={(e) => setSummary(e.target.value.slice(0, 1500))} className="min-h-32" />
        </Field>
        <Field label={tr("Schedule (optional)")} hint={tr("Leave empty to post now")}>
          <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <Button className="w-full" onClick={() => save.mutate()} loading={save.isPending} disabled={summary.trim().length < 10}>
          {tr("Save update")}
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Google media

const CATEGORIES = [
  ["ADDITIONAL", tr("General")],
  ["PRODUCT", tr("Products")],
  ["INTERIOR", tr("Inside the shop")],
  ["EXTERIOR", tr("Shop front")],
  ["TEAM", tr("Team")],
  ["COVER", tr("Cover photo")],
] as const;

interface MediaCoverage {
  total: number;
  byCategory: Record<string, number>;
  missingRecommended: string[];
  readinessScore: number;
}

const RECOMMENDED_LABELS: Record<string, string> = {
  COVER: "Cover photo",
  EXTERIOR: "Shop front",
  INTERIOR: "Inside",
  PRODUCT: "Products",
};

export function GoogleMediaTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const [tab, setTab] = useState<"SCHEDULED" | "UPLOADED" | "FAILED">("SCHEDULED");
  const [category, setCategory] = useState("ADDITIONAL");
  const [filterCat, setFilterCat] = useState<string>("ALL");
  const [info, setInfo] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["ai-gmedia"],
    queryFn: () => api<{ media: GoogleMediaT[]; live: boolean; coverage?: MediaCoverage }>("/ai/google-media"),
  });
  const refresh = () => ["ai-gmedia", "ai-growth"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const upload = useMutation({
    mutationFn: async (files: FileList) => {
      const warnings: string[] = [];
      for (const f of Array.from(files).slice(0, 10)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = reject;
          r.readAsDataURL(f);
        });
        const res = await post<{ qualityWarning?: string | null }>("/ai/google-media", { dataUrl, category });
        if (res.qualityWarning) warnings.push(res.qualityWarning);
      }
      return { count: Math.min(files.length, 10), warning: warnings[0] ?? null };
    },
    onSuccess: ({ count: n, warning }) => {
      toast(
        warning
          ? `${tr(n > 1 ? "{n} photos scheduled for Google" : "{n} photo scheduled for Google", { n })}. ${warning}`
          : tr(n > 1 ? "{n} photos scheduled for Google" : "{n} photo scheduled for Google", { n }),
        "success",
      );
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const uploadNow = useMutation({
    mutationFn: (id: string) => post(`/ai/google-media/${id}/now`),
    onSuccess: () => {
      toast("Photo upload triggered", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const retry = useMutation({
    mutationFn: (id: string) => post(`/ai/google-media/${id}/retry`, { immediate: true }),
    onSuccess: () => {
      toast("Photo retry triggered", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/ai/google-media/${id}`), onSuccess: refresh });

  if (isLoading || !data) return <Spinner />;
  const byStatus = data.media.filter((m) => m.status === tab);
  const list = filterCat === "ALL" ? byStatus : byStatus.filter((m) => m.category === filterCat);
  const count = (s: GoogleMediaT["status"]) => data.media.filter((m) => m.status === s).length;
  const coverage = data.coverage;

  return (
    <div className="space-y-4">
      {!data.live && <TestModeNote />}
      {coverage && (
        <Card className="space-y-2.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">Photo Library Readiness</p>
              <p className="text-xs text-slate-500">
                Listings with Cover, Shop front, Interior, and Product photos get 2× more direction requests.
              </p>
            </div>
            <Badge color={coverage.readinessScore >= 75 ? "green" : coverage.readinessScore >= 50 ? "amber" : "red"}>
              {coverage.readinessScore}% Ready
            </Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(RECOMMENDED_LABELS).map(([key, label]) => {
              const has = (coverage.byCategory[key] ?? 0) > 0;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategory(key)}
                  className={cx(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition",
                    has
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-white text-slate-600 hover:border-brand-400",
                  )}
                >
                  {has ? <CheckCircle2 className="size-3 text-emerald-600" /> : <ImagePlus className="size-3 text-slate-400" />}
                  {label} ({coverage.byCategory[key] ?? 0})
                </button>
              );
            })}
          </div>
        </Card>
      )}
      <button onClick={() => setInfo(true)} className="flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-slate-200/70">
        <span className="text-slate-600">{tr("Where will it upload?")}</span>
        <span className="flex items-center gap-1 font-semibold text-brand-700">
          <Info className="size-4" /> {tr("Click here to know")}
        </span>
      </button>
      <StatusTabs
        value={tab}
        onChange={setTab}
        tabs={[
          ["SCHEDULED", tr("Scheduled"), CalendarClock, count("SCHEDULED")],
          ["UPLOADED", tr("Uploaded"), CloudUpload, count("UPLOADED")],
          ["FAILED", tr("Not posted"), AlertCircle, count("FAILED")],
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {tr(tab === "SCHEDULED" ? "{n} media scheduled" : tab === "UPLOADED" ? "{n} media uploaded" : "{n} media not posted", { n: list.length })}
        </p>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setFilterCat("ALL")}
            className={cx("rounded-full px-2.5 py-1 text-xs font-medium", filterCat === "ALL" ? "bg-ink-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}
          >
            All
          </button>
          {CATEGORIES.map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterCat(k)}
              className={cx("rounded-full px-2.5 py-1 text-xs font-medium", filterCat === k ? "bg-ink-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<ImagePlus className="size-6" />} title={tab === "SCHEDULED" ? tr("No media scheduled") : tr("Nothing here yet")} text={tr("Upload shop, product and team photos to attract more customers on Google.")} />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((m) => (
            <Card key={m.id} className="overflow-hidden">
              <img src={m.imagePath} alt={m.caption ?? ""} className="aspect-square w-full object-cover" />
              <div className="space-y-1.5 p-2.5">
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{CATEGORIES.find((c) => c[0] === m.category)?.[1] ?? m.category}</p>
                    <p className="text-[11px] text-slate-500">{m.uploadedAt ? tr("Uploaded {d}", { d: when(m.uploadedAt) }) : when(m.scheduledAt)}</p>
                    {m.width && m.height && (
                      <p className="text-[10px] text-slate-400">
                        {m.width}×{m.height}px{m.sizeBytes ? ` · ${Math.round(m.sizeBytes / 1024)} KB` : ""}
                      </p>
                    )}
                  </div>
                  {canManage && (m.status === "SCHEDULED" || m.status === "FAILED") && (
                    <button onClick={() => remove.mutate(m.id)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600" title={tr("Remove")}>
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
                {m.error && <p className="line-clamp-2 text-[11px] text-red-600">{m.error}</p>}
                {canManage && m.status === "SCHEDULED" && (
                  <Button size="sm" variant="secondary" className="w-full" onClick={() => uploadNow.mutate(m.id)} loading={uploadNow.isPending && uploadNow.variables === m.id}>
                    <CloudUpload className="size-3" /> Upload now
                  </Button>
                )}
                {canManage && m.status === "FAILED" && (
                  <Button size="sm" variant="secondary" className="w-full" onClick={() => retry.mutate(m.id)} loading={retry.isPending && retry.variables === m.id}>
                    <RotateCcw className="size-3" /> Retry
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      {canManage && (
        <div className="flex flex-col gap-2 sm:flex-row lg:sticky lg:bottom-6 lg:z-10 lg:pr-36">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-40 rounded-full bg-white" aria-label={tr("Photo type")}>
            {CATEGORIES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
          <Button size="lg" className="flex-1" onClick={() => file.current?.click()} loading={upload.isPending}>
            <CloudUpload className="size-5" /> {tr("Upload media")}
          </Button>
          <input
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) upload.mutate(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      )}
      <Modal open={info} onClose={() => setInfo(false)} title={tr("Where will it upload?")}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>{tr("Photos go to the")} <b>{tr("Photos")}</b> {tr("section of your Google Business Profile (the listing customers see on Google Maps and Search).")}</p>
          <p>{tr("To look natural to Google, Depioro spreads uploads out: one photo per day, in the order you add them.")}</p>
          <p>{tr("Good photos: shop front (so people can find you), inside the shop, best-selling products, and your team. JPG, PNG or WEBP, minimum 250×250px (720×720px+ recommended), 10 KB – 5 MB.")}</p>
          <p className="text-amber-700">{tr("Right now this runs in test mode until your Google Business Profile is connected.")}</p>
        </div>
      </Modal>
    </div>
  );
}
