import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarClock, CheckCircle2, CloudUpload, ImagePlus, Info, Lightbulb, Send, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, Textarea, cx, errorText, useToast } from "../../components/ui";
import { api, del, post } from "../../lib/api";
import type { GoogleMediaT, GooglePostT } from "../../lib/types";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function TestModeNote() {
  const [, setParams] = useSearchParams();
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
      Test mode: your Google Business Profile is not connected, so items are only marked as posted in Depioro.{" "}
      <button onClick={() => setParams({ tab: "settings" })} className="font-bold underline">
        Connect Google
      </button>{" "}
      to post them on your real Google listing.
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
  const [, setParams] = useSearchParams();
  const [tab, setTab] = useState<"SCHEDULED" | "POSTED" | "FAILED">("SCHEDULED");
  const [writing, setWriting] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["ai-gposts"], queryFn: () => api<{ posts: GooglePostT[]; live: boolean; keywords: number }>("/ai/google-posts") });
  const refresh = () => ["ai-gposts", "ai-growth"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const now = useMutation({ mutationFn: (id: string) => post(`/ai/google-posts/${id}/now`), onSuccess: refresh, onError: (e) => toast(errorText(e), "error") });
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
          <p className="font-semibold">Google works best with keywords</p>
          <p className="text-sm text-slate-500">
            Using your {data.keywords} tracked keywords, the AI writes updates for your Google profile and posts them on schedule (turn on/off in Settings).
          </p>
        </div>
      </Card>
      <StatusTabs
        value={tab}
        onChange={setTab}
        tabs={[
          ["SCHEDULED", "Scheduled", CalendarClock, count("SCHEDULED")],
          ["POSTED", "Posted", CheckCircle2, count("POSTED")],
          ["FAILED", "Not posted", AlertCircle, count("FAILED")],
        ]}
      />
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Send className="size-6" />} title={tab === "SCHEDULED" ? "No updates scheduled" : "Nothing here yet"} text="Text updates the AI agent writes for your Google profile will appear here." />
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <Badge color={p.status === "POSTED" ? "green" : p.status === "FAILED" ? "red" : "blue"}>{p.status === "SCHEDULED" ? "scheduled" : p.status.toLowerCase()}</Badge>
                {p.keyword && <Badge color="brand">🔑 {p.keyword}</Badge>}
                <span className="text-slate-500">{p.status === "POSTED" && p.postedAt ? `Posted ${when(p.postedAt)}` : `For ${when(p.scheduledAt)}`}</span>
              </div>
              <p className="whitespace-pre-line text-sm text-slate-700">{p.summary}</p>
              {p.error && <p className="mt-1 text-xs text-red-600">{p.error}</p>}
              {p.status === "SCHEDULED" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => now.mutate(p.id)} loading={now.isPending && now.variables === p.id}>
                    <Send className="size-3.5" /> Post now
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove.mutate(p.id)}>
                    <Trash2 className="size-3.5" /> Remove
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <div className="sticky bottom-20 z-10 grid grid-cols-2 gap-2 lg:bottom-6">
        <Button size="lg" variant="secondary" onClick={() => setParams({ tab: "keywords" })}>
          <SlidersHorizontal className="size-4" /> Optimise keywords
        </Button>
        <Button size="lg" onClick={() => setWriting(true)}>
          <Sparkles className="size-4" /> Write an update
        </Button>
      </div>
      {writing && <WriteUpdateModal onClose={() => setWriting(false)} onSaved={refresh} />}
    </div>
  );
}

function WriteUpdateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [keyword, setKeyword] = useState("");
  const [summary, setSummary] = useState("");
  const [at, setAt] = useState("");
  const ai = useMutation({
    mutationFn: () => post<{ summary: string }>("/ai/google-posts/generate", { keyword: keyword || undefined }),
    onSuccess: (r) => setSummary(r.summary),
    onError: (e) => toast(errorText(e), "error"),
  });
  const save = useMutation({
    mutationFn: () => post("/ai/google-posts", { summary, scheduledAt: at ? new Date(at).toISOString() : undefined }),
    onSuccess: () => {
      toast(at ? "Update scheduled" : "Update will post in a few minutes");
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open onClose={onClose} title="Google profile update">
      <div className="space-y-4">
        <Field label="Keyword (optional)">
          <div className="flex gap-2">
            <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="e.g. kirana store near me" />
            <Button variant="secondary" onClick={() => ai.mutate()} loading={ai.isPending}>
              <Sparkles className="size-4" /> AI write
            </Button>
          </div>
        </Field>
        <Field label={`Update text (${summary.length}/1500)`}>
          <Textarea value={summary} onChange={(e) => setSummary(e.target.value.slice(0, 1500))} className="min-h-40" />
        </Field>
        <Field label="Schedule (optional)" hint="Leave empty to post now">
          <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <Button className="w-full" onClick={() => save.mutate()} loading={save.isPending} disabled={summary.trim().length < 10}>
          Save update
        </Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- Google media

const CATEGORIES = [
  ["ADDITIONAL", "General"],
  ["PRODUCT", "Products"],
  ["INTERIOR", "Inside the shop"],
  ["EXTERIOR", "Shop front"],
  ["TEAM", "Team"],
  ["COVER", "Cover photo"],
] as const;

export function GoogleMediaTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<"SCHEDULED" | "UPLOADED" | "FAILED">("SCHEDULED");
  const [category, setCategory] = useState("ADDITIONAL");
  const [info, setInfo] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { data, isLoading } = useQuery({ queryKey: ["ai-gmedia"], queryFn: () => api<{ media: GoogleMediaT[]; live: boolean }>("/ai/google-media") });
  const refresh = () => ["ai-gmedia", "ai-growth"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const upload = useMutation({
    mutationFn: async (files: FileList) => {
      for (const f of Array.from(files).slice(0, 10)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = reject;
          r.readAsDataURL(f);
        });
        await post("/ai/google-media", { dataUrl, category });
      }
      return Math.min(files.length, 10);
    },
    onSuccess: (n) => {
      toast(`${n} photo${n > 1 ? "s" : ""} scheduled for Google`);
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/ai/google-media/${id}`), onSuccess: refresh });

  if (isLoading || !data) return <Spinner />;
  const list = data.media.filter((m) => m.status === tab);
  const count = (s: GoogleMediaT["status"]) => data.media.filter((m) => m.status === s).length;

  return (
    <div className="space-y-4">
      {!data.live && <TestModeNote />}
      <button onClick={() => setInfo(true)} className="flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-slate-200/70">
        <span className="text-slate-600">Where will it upload?</span>
        <span className="flex items-center gap-1 font-semibold text-brand-700">
          <Info className="size-4" /> Click here to know
        </span>
      </button>
      <StatusTabs
        value={tab}
        onChange={setTab}
        tabs={[
          ["SCHEDULED", "Scheduled", CalendarClock, count("SCHEDULED")],
          ["UPLOADED", "Uploaded", CloudUpload, count("UPLOADED")],
          ["FAILED", "Not posted", AlertCircle, count("FAILED")],
        ]}
      />
      <p className="font-semibold">
        {list.length} media {tab === "SCHEDULED" ? "scheduled" : tab === "UPLOADED" ? "uploaded" : "not posted"}
      </p>
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<ImagePlus className="size-6" />} title={tab === "SCHEDULED" ? "No media scheduled" : "Nothing here yet"} text="Upload shop, product and team photos to attract more customers on Google." />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((m) => (
            <Card key={m.id} className="overflow-hidden">
              <img src={m.imagePath} alt="" className="aspect-square w-full object-cover" />
              <div className="flex items-center justify-between gap-1 p-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{CATEGORIES.find((c) => c[0] === m.category)?.[1] ?? m.category}</p>
                  <p className="text-[11px] text-slate-500">{m.uploadedAt ? `Uploaded ${when(m.uploadedAt)}` : when(m.scheduledAt)}</p>
                </div>
                {m.status === "SCHEDULED" && (
                  <button onClick={() => remove.mutate(m.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600" title="Remove">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      <div className="sticky bottom-20 z-10 flex gap-2 lg:bottom-6">
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-40 rounded-full bg-white" aria-label="Photo type">
          {CATEGORIES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Button size="lg" className="flex-1" onClick={() => file.current?.click()} loading={upload.isPending}>
          <CloudUpload className="size-5" /> Upload media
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
      <Modal open={info} onClose={() => setInfo(false)} title="Where will it upload?">
        <div className="space-y-3 text-sm text-slate-600">
          <p>Photos go to the <b>Photos</b> section of your Google Business Profile (the listing customers see on Google Maps and Search).</p>
          <p>To look natural to Google, Depioro spreads uploads out: one photo per day, in the order you add them.</p>
          <p>Good photos: shop front (so people can find you), inside the shop, best-selling products, and your team. JPG or PNG, at least 720×720, max 5 MB.</p>
          <p className="text-amber-700">Right now this runs in test mode until your Google Business Profile is connected.</p>
        </div>
      </Modal>
    </div>
  );
}
