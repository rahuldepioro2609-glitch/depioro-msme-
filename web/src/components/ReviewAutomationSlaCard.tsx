import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, Bot, Clock, Play, Save, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { api, post, put } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, Spinner, Toggle, cx, errorText, useToast } from "./ui";

interface ReviewPolicy {
  enabled: boolean;
  minAutoReplyStars: 3 | 4 | 5;
  tone: "friendly" | "professional" | "concise";
  requireReviewText: boolean;
  escalationMaxStars: 1 | 2 | 3;
  slaHours: number;
  notifyInApp: boolean;
}

interface ReviewSlaItem {
  id: string;
  author: string;
  rating: number;
  text: string;
  replyStatus: string;
  slaState: "BREACHED" | "AT_RISK" | "ON_TRACK" | "RESOLVED";
  hoursElapsed: number;
  minutesRemaining: number;
}

interface ReviewAutomationPayload {
  policy: ReviewPolicy;
  lastRunAt: string | null;
  gbpConnected: boolean;
  sla: {
    totalTrackedNegative: number;
    resolvedCount: number;
    breachedCount: number;
    atRiskCount: number;
    onTrackCount: number;
    compliancePct: number;
    approvalQueueCount: number;
    autoReplyEligibleCount: number;
    escalatedItems: ReviewSlaItem[];
  };
}

export function ReviewAutomationSlaCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<ReviewPolicy | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-reviews-automation"],
    queryFn: () => api<ReviewAutomationPayload>("/ai/reviews/automation"),
  });

  useEffect(() => {
    if (data?.policy && !form) {
      setForm(data.policy);
    }
  }, [data, form]);

  const save = useMutation({
    mutationFn: (payload: ReviewPolicy) => put<ReviewAutomationPayload>("/ai/reviews/automation", payload),
    onSuccess: (res) => {
      setForm(res.policy);
      qc.invalidateQueries({ queryKey: ["ai-reviews-automation"] });
      toast(tr("Auto-reply & SLA rules saved"), "success");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runNow = useMutation({
    mutationFn: () =>
      post<{ autoReplied: number; draftedForApproval: number; alertsCreated: number }>("/ai/reviews/automation/run"),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["ai-reviews-automation"] });
      qc.invalidateQueries({ queryKey: ["ai-reviews"] });
      qc.invalidateQueries({ queryKey: ["ai-reviews-intelligence"] });
      toast(
        tr("Rules executed: {a} auto-replied, {d} drafted, {n} SLA alerts", {
          a: res.autoReplied,
          d: res.draftedForApproval,
          n: res.alertsCreated,
        }),
        "success",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data || !form) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const { sla } = data;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Bot className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("Auto-Reply Rules & Negative Review Escalation SLA")}</h2>
            <Badge color={sla.breachedCount > 0 ? "red" : sla.atRiskCount > 0 ? "amber" : "green"}>
              {sla.compliancePct}% {tr("SLA Compliance")}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Auto-reply to happy ratings when GBP is connected; hold low ratings for owner approval with SLA alerts.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => runNow.mutate()} loading={runNow.isPending}>
            <Play className="size-3.5" /> {tr("Run Rules Now")}
          </Button>
          <Button size="sm" onClick={() => save.mutate(form)} loading={save.isPending}>
            <Save className="size-3.5" /> {tr("Save Policy")}
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">{tr("Auto-Reply")}</p>
            <p className="text-[11px] text-slate-500">
              {data.gbpConnected ? tr("GBP connected") : tr("Connect GBP to auto-post")}
            </p>
          </div>
          <Toggle checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} />
        </div>

        <Field label={tr("Auto-Reply Min Stars")}>
          <Select
            value={String(form.minAutoReplyStars)}
            onChange={(e) => setForm({ ...form, minAutoReplyStars: Number(e.target.value) as 3 | 4 | 5 })}
          >
            <option value="5">{tr("5★ only")}</option>
            <option value="4">{tr("4★ – 5★")}</option>
            <option value="3">{tr("3★ – 5★")}</option>
          </Select>
        </Field>

        <Field label={tr("Escalate Reviews ≤")}>
          <Select
            value={String(form.escalationMaxStars)}
            onChange={(e) => setForm({ ...form, escalationMaxStars: Number(e.target.value) as 1 | 2 | 3 })}
          >
            <option value="1">{tr("1★ Critical")}</option>
            <option value="2">{tr("1★ – 2★ Negative")}</option>
            <option value="3">{tr("1★ – 3★ Needs Attention")}</option>
          </Select>
        </Field>

        <Field label={tr("Escalation SLA (Hours)")}>
          <Input
            type="number"
            min={1}
            max={72}
            value={form.slaHours}
            onChange={(e) =>
              setForm({
                ...form,
                slaHours: Math.max(1, Math.min(72, Number(e.target.value) || 4)),
              })
            }
          />
        </Field>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-100 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("SLA Breached")}</p>
          <p className={cx("mt-1 text-lg font-bold", sla.breachedCount > 0 ? "text-red-600" : "text-emerald-700")}>
            {sla.breachedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("At Risk")}</p>
          <p className={cx("mt-1 text-lg font-bold", sla.atRiskCount > 0 ? "text-amber-600" : "text-slate-800")}>
            {sla.atRiskCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Approval Queue")}</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{sla.approvalQueueCount}</p>
        </div>
        <div className="rounded-xl border border-slate-100 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{tr("Resolved Negative")}</p>
          <p className="mt-1 text-lg font-bold text-emerald-700">
            {sla.resolvedCount}/{sla.totalTrackedNegative}
          </p>
        </div>
      </div>

      {sla.escalatedItems.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <ShieldAlert className="size-3.5 text-red-600" /> {tr("Escalated Negative Reviews")}
          </p>
          {sla.escalatedItems.slice(0, 4).map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{item.author}</span>
                  <span className="text-amber-500">{"★".repeat(item.rating)}</span>
                  <Badge color={item.slaState === "BREACHED" ? "red" : item.slaState === "AT_RISK" ? "amber" : "gray"}>
                    {item.slaState.replace("_", " ")}
                  </Badge>
                </div>
                {item.text && <p className="mt-0.5 truncate text-slate-600">{item.text}</p>}
              </div>
              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                {item.slaState === "BREACHED" ? (
                  <AlertOctagon className="size-3.5 text-red-600" />
                ) : (
                  <Clock className="size-3.5 text-amber-600" />
                )}
                {item.minutesRemaining <= 0
                  ? tr("{h}h overdue", { h: Math.max(1, Math.round(Math.abs(item.minutesRemaining) / 60)) })
                  : tr("{m}m left", { m: item.minutesRemaining })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
