import { tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Copy, Download, ExternalLink, MapPin, MessageSquareReply, Printer, RefreshCw, Search, Star, XCircle } from "lucide-react";
import { LocalCitationsCard } from "../../components/LocalCitationsCard";
import { LocalSchemaCard } from "../../components/LocalSchemaCard";
import { LocalSeoActionPlanCard } from "../../components/LocalSeoActionPlanCard";
import { LocalSeoAuditCard } from "../../components/LocalSeoAuditCard";
import { LocalSeoExecutiveReportCard } from "../../components/LocalSeoExecutiveReportCard";
import { ScoreGauge } from "../../components/ScoreGauge";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Spinner, Textarea, Toggle, cx, errorText, useToast } from "../../components/ui";
import { api, post } from "../../lib/api";
import { useBusiness } from "../../lib/auth";
import { dateIN } from "../../lib/format";
import type { AiStatus, GoogleAudit } from "../../lib/types";

interface GoogleData {
  latest: GoogleAudit | null;
  history: { id: string; score: number; createdAt: string }[];
  placesEnabled: boolean;
  placeId: string | null;
}

const verdict = (s: number) => (s >= 75 ? { label: tr("Strong"), color: "green" as const } : s >= 50 ? { label: tr("Needs work"), color: "amber" as const } : { label: tr("Weak"), color: "red" as const });

export function GoogleTab({ status }: { status: AiStatus }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["ai-google"], queryFn: () => api<GoogleData>("/ai/google") });
  const [section, setSection] = useState<"score" | "seo">("score");
  const [seoTool, setSeoTool] = useState<"audit" | "plan" | "schema" | "citations" | "report">("audit");
  const [setup, setSetup] = useState(false);
  const audit = useMutation({
    mutationFn: (body: object) => post<GoogleAudit>("/ai/google/audit", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-google"] });
      setSetup(false);
      toast(tr("Google score updated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const a = data.latest;

  const seoToolsPanel = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
        {(
          [
            ["audit", tr("Local SEO Audit")],
            ["plan", tr("Action Plan")],
            ["schema", tr("Local Schema")],
            ["citations", tr("Citations")],
            ["report", tr("Executive Report")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSeoTool(id)}
            className={cx(
              "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
              seoTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {seoTool === "audit" && <LocalSeoAuditCard />}
      {seoTool === "plan" && <LocalSeoActionPlanCard />}
      {seoTool === "schema" && <LocalSchemaCard />}
      {seoTool === "citations" && <LocalCitationsCard />}
      {seoTool === "report" && <LocalSeoExecutiveReportCard />}
    </div>
  );

  const switcher = (
    <div className="flex gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
      {(
        [
          ["score", tr("Google Score")],
          ["seo", tr("Local SEO Tools")],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => setSection(id)}
          className={cx(
            "flex-1 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm",
            section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (!a || setup) {
    return (
      <div className="space-y-4">
        {switcher}
        {section === "seo" ? (
          seoToolsPanel
        ) : (
          <AuditSetup placesEnabled={data.placesEnabled} running={audit.isPending} onRun={(body) => audit.mutate(body)} onCancel={a ? () => setSetup(false) : undefined} />
        )}
      </div>
    );
  }

  const v = verdict(a.score);
  const prev = data.history.length > 1 ? data.history[data.history.length - 2] : null;

  const downloadReport = () => {
    const lines = [
      `# DEPIORO AI — Business Audit Report`,
      `Business: ${a.profile.name}`,
      a.profile.address ? `Address: ${a.profile.address}` : null,
      `Date: ${dateIN(a.createdAt, true)}`,
      `Overall Score: ${a.score}/100 (${v.label})`,
      `Rating: ${a.profile.rating ?? "-"} ★ · Reviews: ${a.profile.reviewCount} · Photos: ${a.profile.photoCount}`,
      ``,
      `## Detailed Breakdown`,
      ...a.breakdown.map((b) => `- ${b.label}: ${b.points}/${b.max} pts${b.points < b.max ? ` — Tip: ${b.tip}` : " (Passed)"}`),
      ``,
      `## AI Action Plan`,
      a.actions.summary,
      ...a.actions.actions.map((x, i) => `${i + 1}. [${x.impact}] ${x.title}\n   Why: ${x.why}\n   How: ${x.how}`),
    ].filter((x): x is string => x !== null);
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${a.profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-audit-report.md`;
    link.click();
    URL.revokeObjectURL(url);
    toast(tr("Audit report downloaded"));
  };

  return (
    <div className="space-y-4">
      {switcher}
      {section === "seo" ? (
        seoToolsPanel
      ) : (
      <>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center p-6 text-center">
          <ScoreGauge score={a.score} />
          <Badge color={v.color} className="mt-3">
            {v.label}
          </Badge>
          <p className="mt-2 font-semibold">{a.profile.name}</p>
          {a.profile.address && <p className="text-xs text-slate-500">{a.profile.address}</p>}
          <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
            <Star className="size-4 fill-amber-400 text-amber-400" /> {a.profile.rating ?? "-"} · {a.profile.reviewCount} {tr("reviews ·")} {a.profile.photoCount} {tr("photos")}
          </p>
          {prev && (
            <p className="mt-2 text-xs text-slate-500">
              {a.score - prev.score >= 0 ? "▲" : "▼"} {Math.abs(a.score - prev.score)} {tr("points since")} {dateIN(prev.createdAt)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-slate-400">
            {tr("Checked")} {dateIN(a.createdAt, true)} · {a.source === "PLACES" ? tr("live Google data") : tr("your checklist")}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 print:hidden">
            <Button size="sm" variant="secondary" onClick={() => setSetup(true)}>
              <RefreshCw className="size-3.5" /> {tr("Check again")}
            </Button>
            <Button size="sm" variant="secondary" onClick={downloadReport}>
              <Download className="size-3.5" /> {tr("Download")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => window.print()}>
              <Printer className="size-3.5" /> {tr("Print / PDF")}
            </Button>
            {a.profile.mapsUrl && (
              <a href={a.profile.mapsUrl} target="_blank" rel="noreferrer">
                <Button size="sm" variant="ghost">
                  <MapPin className="size-3.5" /> Google Maps
                </Button>
              </a>
            )}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">{tr("Detailed report")}</h2>
            <span className="text-xs text-slate-500">
              {a.breakdown.filter((b) => b.points === b.max).length}/{a.breakdown.length} {tr("checks passed")}
            </span>
          </div>
          <ul className="divide-y divide-slate-100">
            {a.breakdown.map((b) => {
              const state = b.points === b.max ? "done" : b.points > 0 ? "partial" : "missing";
              return (
                <li key={b.key} className="flex items-start gap-3 py-2.5">
                  {state === "done" ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-label={tr("Done")} />
                  ) : state === "partial" ? (
                    <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-500" aria-label={tr("Partly done")} />
                  ) : (
                    <XCircle className="mt-0.5 size-5 shrink-0 text-red-500" aria-label={tr("Missing")} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-800">{b.label}</span>
                      <span className="shrink-0 text-xs font-semibold text-slate-500">
                        {b.points}/{b.max} {tr("pts")}
                      </span>
                    </div>
                    {state !== "done" && <p className="mt-0.5 text-xs text-slate-500">{b.tip}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="font-semibold">{tr("AI action plan")}</h2>
        <p className="mt-1 text-sm text-slate-600">{a.actions.summary}</p>
        <ol className="mt-4 space-y-3">
          {a.actions.actions.map((x, i) => (
            <li key={i} className="flex gap-3 rounded-xl bg-slate-50 p-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{x.title}</p>
                  <Badge color={x.impact === "HIGH" ? "brand" : "gray"}>{x.impact.toLowerCase()} impact</Badge>
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{x.why}</p>
                <p className="mt-1 text-xs text-slate-500">{tr("How:")} {x.how}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      {a.reviews && a.reviews.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{tr("Recent reviews · AI reply drafts")}</h2>
          <div className="space-y-3">
            {a.reviews.map((r, i) => (
              <ReviewReply key={i} author={r.author} rating={r.rating} text={r.text} when={r.when} reply={r.reply} />
            ))}
          </div>
        </Card>
      )}

      <ReplyHelper aiMode={status.mode} />
      </>
      )}
    </div>
  );
}

function ReviewReply({ author, rating, text, when, reply }: { author: string; rating: number; text: string; when?: string; reply: string }) {
  const toast = useToast();
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-semibold">{author}</span>
        <span className="text-amber-500" aria-label={`${rating} stars`}>
          {"★".repeat(rating)}
          <span className="text-slate-300">{"★".repeat(5 - rating)}</span>
        </span>
        {when && <span className="text-xs text-slate-400">{when}</span>}
      </div>
      {text && <p className="mt-1 text-sm text-slate-600">{text}</p>}
      {reply && (
        <div className="mt-2 rounded-lg bg-brand-50 p-2.5">
          <p className="text-xs font-semibold text-brand-700">{tr("Suggested reply")}</p>
          <p className="mt-0.5 text-sm text-slate-700">{reply}</p>
          <button
            onClick={() => {
              navigator.clipboard.writeText(reply);
              toast(tr("Reply copied. Paste it on Google Maps."));
            }}
            className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
          >
            <Copy className="size-3" /> {tr("Copy reply")}
          </button>
        </div>
      )}
    </div>
  );
}

function ReplyHelper({ aiMode }: { aiMode: string }) {
  const toast = useToast();
  const [f, setF] = useState({ author: "", rating: 5, text: "" });
  const [reply, setReply] = useState("");
  const run = useMutation({
    mutationFn: () => post<{ replies: string[] }>("/ai/google/replies", { reviews: [{ ...f, author: f.author || "Customer" }] }),
    onSuccess: (r) => setReply(r.replies[0] ?? ""),
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <MessageSquareReply className="size-4 text-brand-600" /> {tr("Reply to any review")}
      </h2>
      <p className="mt-1 text-sm text-slate-500">{tr("Paste a Google review, AI writes a polite reply.")}{aiMode === "mock" ? " (test mode: template reply)" : ""}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <Input placeholder={tr("Customer name")} value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
        <div className="flex items-center gap-1" role="radiogroup" aria-label={tr("Stars")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={f.rating === n} onClick={() => setF({ ...f, rating: n })} className={cx("text-2xl", n <= f.rating ? "text-amber-400" : "text-slate-300")}>
              ★
            </button>
          ))}
        </div>
        <Textarea placeholder={tr("Review text")} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} className="min-h-16 sm:col-span-2" />
      </div>
      <Button className="mt-3" onClick={() => run.mutate()} loading={run.isPending}>
        {tr("Write reply")}
      </Button>
      {reply && <ReviewReply author={f.author || "Customer"} rating={f.rating} text={f.text} reply={reply} />}
    </Card>
  );
}

function AuditSetup({ placesEnabled, running, onRun, onCancel }: { placesEnabled: boolean; running: boolean; onRun: (body: object) => void; onCancel?: () => void }) {
  const business = useBusiness();
  const toast = useToast();
  const [query, setQuery] = useState(`${business.name} ${business.city ?? ""}`.trim());
  const [results, setResults] = useState<{ placeId: string; name: string; address: string; rating: number | null; reviewCount: number }[] | null>(null);
  const [manual, setManual] = useState(!placesEnabled);
  const [m, setM] = useState({ name: business.name, rating: "4.2", reviewCount: "20", photoCount: "5", hasHours: true, hasPhone: true, hasWebsite: false, hasDescription: false, latestReviewDays: "30" });
  const search = useMutation({
    mutationFn: () => post<typeof results>("/ai/google/search", { query }),
    onSuccess: setResults,
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{tr("Check your Google profile score")}</h2>
          <p className="mt-1 text-sm text-slate-500">{tr("Google Maps par aapki dukaan kitni achhi dikhti hai? Score aur AI action plan paiye.")}</p>
        </div>
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {tr("Cancel")}
          </Button>
        )}
      </div>

      {placesEnabled && (
        <div className="mt-4 inline-flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
          <button onClick={() => setManual(false)} className={cx("rounded-lg px-3 py-1.5", !manual ? "bg-white shadow-sm" : "text-slate-600")}>
            {tr("Find on Google")}
          </button>
          <button onClick={() => setManual(true)} className={cx("rounded-lg px-3 py-1.5", manual ? "bg-white shadow-sm" : "text-slate-600")}>
            {tr("Fill checklist")}
          </button>
        </div>
      )}

      {!manual ? (
        <div className="mt-4 space-y-3">
          <div className="flex gap-2">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Business name and city")} />
            <Button onClick={() => search.mutate()} loading={search.isPending}>
              <Search className="size-4" /> {tr("Search")}
            </Button>
          </div>
          {results?.length === 0 && <p className="text-sm text-slate-500">{tr("No business found. Try another name or fill the checklist.")}</p>}
          {results?.map((r) => (
            <button key={r.placeId} disabled={running} onClick={() => onRun({ placeId: r.placeId })} className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left hover:border-brand-500 hover:bg-brand-50 disabled:opacity-50">
              <div>
                <p className="font-semibold">{r.name}</p>
                <p className="text-xs text-slate-500">{r.address}</p>
              </div>
              <span className="text-sm text-slate-600">
                ★ {r.rating ?? "-"} ({r.reviewCount})
              </span>
            </button>
          ))}
          {running && <p className="text-sm text-slate-500">{tr("Checking your profile…")}</p>}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRun({
              manual: {
                name: m.name,
                rating: m.rating ? Number(m.rating) : null,
                reviewCount: Number(m.reviewCount) || 0,
                photoCount: Number(m.photoCount) || 0,
                hasHours: m.hasHours,
                hasPhone: m.hasPhone,
                hasWebsite: m.hasWebsite,
                hasDescription: m.hasDescription,
                latestReviewDays: m.latestReviewDays ? Number(m.latestReviewDays) : null,
              },
            });
          }}
          className="mt-4 grid gap-4 sm:grid-cols-2"
        >
          {!placesEnabled && (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 sm:col-span-2">
              {tr("Open Google Maps, search your shop and fill these numbers. (Add GOOGLE_PLACES_API_KEY on the server to fetch them automatically.)")}
              <a href={`https://www.google.com/maps/search/${encodeURIComponent(`${business.name} ${business.city ?? ""}`)}`} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 font-semibold text-brand-600">
                {tr("Open Maps")} <ExternalLink className="size-3" />
              </a>
            </p>
          )}
          <Field label={tr("Business name on Google")}>
            <Input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
          </Field>
          <Field label={tr("Star rating (e.g. 4.3)")}>
            <Input inputMode="decimal" value={m.rating} onChange={(e) => setM({ ...m, rating: e.target.value.replace(/[^\d.]/g, "") })} />
          </Field>
          <Field label={tr("Number of reviews")}>
            <Input inputMode="numeric" value={m.reviewCount} onChange={(e) => setM({ ...m, reviewCount: e.target.value.replace(/\D/g, "") })} />
          </Field>
          <Field label={tr("Number of photos")}>
            <Input inputMode="numeric" value={m.photoCount} onChange={(e) => setM({ ...m, photoCount: e.target.value.replace(/\D/g, "") })} />
          </Field>
          <Field label={tr("Days since the newest review")}>
            <Input inputMode="numeric" value={m.latestReviewDays} onChange={(e) => setM({ ...m, latestReviewDays: e.target.value.replace(/\D/g, "") })} />
          </Field>
          <div className="space-y-2 sm:col-span-2">
            {(
              [
                ["hasHours", tr("Opening hours are added")],
                ["hasPhone", tr("Phone number is added")],
                ["hasWebsite", tr("Website / store link is added")],
                ["hasDescription", tr("Business description is written")],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                {label}
                <Toggle checked={m[k]} onChange={(v) => setM({ ...m, [k]: v })} />
              </label>
            ))}
          </div>
          <Button type="submit" size="lg" className="sm:col-span-2" loading={running}>
            {tr("Get my score")}
          </Button>
        </form>
      )}
    </Card>
  );
}
