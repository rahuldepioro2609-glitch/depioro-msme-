import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  Save,
  Send,
  ShieldAlert,
  Star,
  Ticket,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, Toggle, errorText, useToast } from "./ui";
import { api, post, put, apiFetch } from "../lib/api";
import { timeAgo } from "../lib/format";

type RecoveryLanguage = "HINGLISH" | "ENGLISH" | "HINDI";

interface RecoveryConfig {
  enabled: boolean;
  starThreshold: number;
  slaHours: number;
  includeCoupon: boolean;
  couponPrefix: string;
  discountPct: number;
  autoNotifyOwner: boolean;
  language: RecoveryLanguage;
  template: string;
}

interface RecoverySignal {
  signalKey: string;
  source: "GOOGLE_REVIEW" | "REVIEW_FUNNEL";
  sourceId: string;
  customerName: string;
  customerPhone: string | null;
  rating: number;
  feedbackText: string;
  occurredAt: string;
  hoursElapsed: number;
  slaBreached: boolean;
  couponCode: string | null;
  renderedMessage: string;
}

interface RecoveryCase {
  id: string;
  source: "GOOGLE_REVIEW" | "REVIEW_FUNNEL";
  customerName: string;
  customerPhone: string | null;
  rating: number;
  feedbackText: string;
  couponCode: string | null;
  messageSent: string | null;
  status: "OPEN" | "CONTACTED" | "RESOLVED";
  slaBreached: boolean;
  resolutionNote?: string;
  createdAt: string;
  resolvedAt: string | null;
}

interface RecoveryPayload {
  config: RecoveryConfig;
  summary: {
    enabled: boolean;
    pendingSignalsCount: number;
    slaBreachedCount: number;
    openCases: number;
    resolvedCases: number;
    couponsIssued: number;
    recoveryRatePct: number;
  };
  pendingSignals: RecoverySignal[];
  cases: RecoveryCase[];
  defaultTemplates: Record<RecoveryLanguage, string>;
}

export function LowRatingRecoveryCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["workflows-recovery"],
    queryFn: () => api<RecoveryPayload>("/workflows/recovery"),
  });

  const [draft, setDraft] = useState<RecoveryConfig | null>(null);

  useEffect(() => {
    if (data?.config) setDraft(data.config);
  }, [data?.config]);

  const saveConfig = useMutation({
    mutationFn: (cfg: RecoveryConfig) => put("/workflows/recovery/config", cfg),
    onSuccess: () => {
      toast("Low-rating recovery settings saved");
      qc.invalidateQueries({ queryKey: ["workflows-recovery"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runRecovery = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<{ dryRun: boolean; casesCreated: number; messagesSent: number }>(
        "/workflows/recovery/run",
        { dryRun, maxCases: 25 },
      ),
    onSuccess: (res) => {
      if (res.dryRun) {
        toast(`Preview: ${res.casesCreated} low-rating recovery case(s) ready`);
      } else {
        toast(`Opened ${res.casesCreated} case(s), sent ${res.messagesSent} apology WhatsApp(s)`);
        qc.invalidateQueries({ queryKey: ["workflows-recovery"] });
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const resolveCase = useMutation({
    mutationFn: (caseId: string) =>
      post(`/workflows/recovery/cases/${caseId}/resolve`, {
        resolutionNote: "Followed up and resolved by team.",
      }),
    onSuccess: () => {
      toast("Recovery case marked resolved");
      qc.invalidateQueries({ queryKey: ["workflows-recovery"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExportCsv = async () => {
    try {
      const token = localStorage.getItem("depioro_token") || localStorage.getItem("token") || "";
      const res = await apiFetch("/api/workflows/recovery/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-low-rating-recovery.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data || !draft) return <Spinner />;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pending Signals</span>
            <ShieldAlert className="size-4 text-rose-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.pendingSignalsCount}
          </p>
          <p className="text-xs text-slate-500">&le; {draft.starThreshold}-star unhandled</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>SLA Breached</span>
            <AlertTriangle className="size-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.slaBreachedCount}
          </p>
          <p className="text-xs text-slate-500">Older than {draft.slaHours}h SLA</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Open Cases</span>
            <Star className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.openCases}
          </p>
          <p className="text-xs text-slate-500">{data.summary.resolvedCases} resolved</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Coupons Issued</span>
            <Ticket className="size-4 text-brand-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.couponsIssued}
          </p>
          <p className="text-xs text-slate-500">
            {draft.includeCoupon ? `${draft.discountPct}% make-good` : "Disabled"}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Recovery Rate</span>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.summary.recoveryRatePct}%
          </p>
          <p className="text-xs text-slate-500">Cases resolved</p>
        </Card>
      </div>

      {/* Config Card */}
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <ShieldAlert className="size-4 text-rose-600" />
              Automated Low-Rating Recovery Policy
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Automatically detect 1–3 star Google reviews and private funnel responses, alert the owner, and send an apology WhatsApp with an optional make-good coupon.
            </p>
          </div>
          <Toggle
            checked={draft.enabled}
            onChange={(enabled) => setDraft({ ...draft, enabled })}
          />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Trigger at &le; Stars">
            <Select
              value={String(draft.starThreshold)}
              onChange={(e) => setDraft({ ...draft, starThreshold: Number(e.target.value) })}
            >
              <option value="1">1 Star only</option>
              <option value="2">1–2 Stars</option>
              <option value="3">1–3 Stars</option>
            </Select>
          </Field>
          <Field label="Response SLA (hrs)">
            <Input
              type="number"
              min={1}
              max={72}
              value={draft.slaHours}
              onChange={(e) => setDraft({ ...draft, slaHours: Number(e.target.value) || 4 })}
            />
          </Field>
          <Field label="Coupon Prefix">
            <Input
              value={draft.couponPrefix}
              onChange={(e) => setDraft({ ...draft, couponPrefix: e.target.value.toUpperCase() })}
              placeholder="SORRY"
            />
          </Field>
          <Field label="Discount %">
            <Input
              type="number"
              min={0}
              max={80}
              value={draft.discountPct}
              onChange={(e) => setDraft({ ...draft, discountPct: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Language">
            <Select
              value={draft.language}
              onChange={(e) => {
                const lang = e.target.value as RecoveryLanguage;
                setDraft({
                  ...draft,
                  language: lang,
                  template: data.defaultTemplates[lang],
                });
              }}
            >
              <option value="HINGLISH">Hinglish</option>
              <option value="ENGLISH">English</option>
              <option value="HINDI">Hindi</option>
            </Select>
          </Field>
        </div>

        <div className="mt-3">
          <Field
            label="Apology & Make-Good WhatsApp Template"
            hint="Tokens: {{customerName}}, {{businessName}}, {{rating}}, {{couponCode}}, {{discountPct}}, {{businessPhone}}"
          >
            <textarea
              rows={2}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              value={draft.template}
              onChange={(e) => setDraft({ ...draft, template: e.target.value })}
            />
          </Field>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-brand-600"
                checked={draft.includeCoupon}
                onChange={(e) => setDraft({ ...draft, includeCoupon: e.target.checked })}
              />
              Include make-good coupon code
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-brand-600"
                checked={draft.autoNotifyOwner}
                onChange={(e) => setDraft({ ...draft, autoNotifyOwner: e.target.checked })}
              />
              Send owner WARNING notification
            </label>
          </div>
          <Button
            size="sm"
            onClick={() => saveConfig.mutate(draft)}
            loading={saveConfig.isPending}
          >
            <Save className="size-3.5" /> Save Settings
          </Button>
        </div>
      </Card>

      {/* Pending Signals + Active Cases */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Pending Low-Rating Signals</h3>
              <p className="text-xs text-slate-500">
                Unhandled Google reviews and private funnel feedback &le; {draft.starThreshold} stars.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => runRecovery.mutate(true)}
                loading={runRecovery.isPending}
                disabled={data.pendingSignals.length === 0}
              >
                <Play className="size-3.5" /> Preview
              </Button>
              <Button
                size="sm"
                onClick={() => runRecovery.mutate(false)}
                loading={runRecovery.isPending}
                disabled={data.pendingSignals.length === 0}
              >
                <Send className="size-3.5" /> Recover ({data.pendingSignals.length})
              </Button>
            </div>
          </div>

          {data.pendingSignals.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-800/50">
              All low-rating reviews and feedback responses are handled!
            </p>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.pendingSignals.map((sig) => (
                <li key={sig.signalKey} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge color="red">{sig.rating}★</Badge>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {sig.customerName}
                    </span>
                    <Badge color={sig.source === "GOOGLE_REVIEW" ? "blue" : "brand"}>
                      {sig.source === "GOOGLE_REVIEW" ? "Google Review" : "Private Funnel"}
                    </Badge>
                    {sig.slaBreached && <Badge color="amber">SLA Breached</Badge>}
                    <span className="ml-auto text-slate-400">{sig.hoursElapsed}h ago</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                    {sig.feedbackText || "No comment left."}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold">Recovery Cases</h3>
              <p className="text-xs text-slate-500">
                Track outreach status, issued make-good coupons, and resolutions.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={handleExportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>

          {data.cases.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500 dark:bg-slate-800/50">
              No recovery cases created yet.
            </p>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {data.cases.map((c) => (
                <li key={c.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge color="red">{c.rating}★</Badge>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {c.customerName}
                    </span>
                    <Badge
                      color={
                        c.status === "RESOLVED"
                          ? "green"
                          : c.status === "CONTACTED"
                            ? "blue"
                            : "amber"
                      }
                    >
                      {c.status}
                    </Badge>
                    {c.couponCode && <Badge color="brand">{c.couponCode}</Badge>}
                    <span className="ml-auto text-slate-400">{timeAgo(c.createdAt)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <p className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                      {c.feedbackText || "No feedback text"}
                    </p>
                    {c.status !== "RESOLVED" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => resolveCase.mutate(c.id)}
                        loading={resolveCase.isPending}
                      >
                        <CheckCircle2 className="size-3" /> Resolve
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
