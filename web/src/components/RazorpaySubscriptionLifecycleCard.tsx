import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  Play,
  RefreshCw,
  Webhook,
} from "lucide-react";
import { useState } from "react";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";
import { Badge, Button, Card, Input, Spinner, cx, errorText, useToast } from "./ui";

interface SubscriptionWebhookEventRow {
  id: string;
  eventId: string;
  eventType: string;
  provider: string;
  razorpaySubId: string | null;
  razorpayPaymentId: string | null;
  amountPaise: number;
  processedAt: string;
}

interface SubscriptionWebhooksResponse {
  webhookConfigured: boolean;
  sandboxMode: boolean;
  endpointPath: string;
  supportedEvents: string[];
  subscription: {
    id: string;
    razorpaySubId: string | null;
    planCode: string;
    planName: string;
    billingCycle: string;
    status: "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELLED";
    cancelAtPeriodEnd: boolean;
    currentPeriodStart: string;
    currentPeriodEnd: string;
  } | null;
  summary: {
    healthStatus: "HEALTHY" | "ATTENTION" | "INACTIVE";
    totalEvents: number;
    chargedCount: number;
    alertCount: number;
    cancelledCount: number;
    lastEventType: string | null;
    lastEventAt: string | null;
  };
  events: SubscriptionWebhookEventRow[];
}

export function RazorpaySubscriptionLifecycleCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManageBilling = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();

  const [subIdInput, setSubIdInput] = useState("");
  const [linking, setLinking] = useState(false);
  const [simEvent, setSimEvent] = useState("subscription.charged");
  const [simulating, setSimulating] = useState(false);

  const webhooksQ = useQuery({
    queryKey: ["billing-sub-webhooks", business.id],
    queryFn: () => api<SubscriptionWebhooksResponse>("/billing/subscriptions/webhooks"),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["billing-sub-webhooks", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-integrity", business.id] }),
      qc.invalidateQueries({ queryKey: ["workspace-entitlements", business.id] }),
      refresh(),
    ]);
  }

  async function handleLink(generateSandbox = false) {
    setLinking(true);
    try {
      const payload = generateSandbox ? { generateSandbox: true } : { razorpaySubId: subIdInput.trim() };
      const res = await post<{ ok: boolean; razorpaySubId: string }>("/billing/subscriptions/link", payload);
      toast(`Linked Razorpay Subscription ${res.razorpaySubId}`);
      setSubIdInput("");
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setLinking(false);
    }
  }

  async function handleSimulate() {
    setSimulating(true);
    try {
      const res = await post<{
        ok: boolean;
        outcome: {
          eventType: string;
          nextStatus: string | null;
          creditsGranted: number;
          alreadyProcessed: boolean;
        };
      }>("/billing/subscriptions/simulate-webhook", { eventType: simEvent });
      const creditsMsg =
        res.outcome.creditsGranted > 0 ? ` (+${res.outcome.creditsGranted} AI credits granted atomically)` : "";
      toast(`Processed ${res.outcome.eventType} -> ${res.outcome.nextStatus ?? "UNCHANGED"}${creditsMsg}`);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSimulating(false);
    }
  }

  function handleCopyEndpoint() {
    const endpoint = `${window.location.origin}${webhooksQ.data?.endpointPath ?? "/api/billing/webhook"}`;
    void navigator.clipboard.writeText(endpoint);
    toast("Webhook URL copied");
  }

  function handleExportCsv() {
    window.open("/api/billing/subscriptions/webhooks/export", "_blank", "noopener,noreferrer");
  }

  const data = webhooksQ.data;
  const sub = data?.subscription;
  const summary = data?.summary;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Webhook className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold text-slate-900">Razorpay Recurring Subscriptions & Webhooks</h2>
              {summary && (
                <Badge
                  color={
                    summary.healthStatus === "HEALTHY"
                      ? "green"
                      : summary.healthStatus === "ATTENTION"
                        ? "red"
                        : "slate"
                  }
                >
                  {summary.healthStatus === "HEALTHY"
                    ? "Autopay Healthy"
                    : summary.healthStatus === "ATTENTION"
                      ? "Action Needed"
                      : "Awaiting Events"}
                </Badge>
              )}
              {data && (
                <Badge color={data.webhookConfigured ? "green" : "amber"}>
                  {data.webhookConfigured ? "HMAC Secret Active" : "Sandbox Mode"}
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Handles all 9 Razorpay subscription.* lifecycle webhooks with constant-time HMAC verification and idempotent renewal credit grants.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={handleCopyEndpoint}>
            <Copy className="size-3.5" /> Copy Endpoint
          </Button>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="size-3.5" /> Export CSV
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void webhooksQ.refetch()}>
            <RefreshCw className={cx("size-3.5", webhooksQ.isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {webhooksQ.isLoading || !data ? (
        <div className="py-6">
          <Spinner />
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* 4-metric health strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Linked Sub ID</p>
              <p className="mt-1 truncate font-mono text-xs font-bold text-slate-900">
                {sub?.razorpaySubId ?? "Not linked"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Status: <strong>{sub?.status ?? "NONE"}</strong>
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Lifecycle Events</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900">{summary?.totalEvents ?? 0}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">Last 30 workspace events</p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-emerald-50/50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Renewals Charged</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700">{summary?.chargedCount ?? 0}</p>
              <p className="mt-0.5 text-[11px] text-emerald-700/80">Atomic credit top-ups</p>
            </div>
            <div
              className={cx(
                "rounded-xl border p-3",
                (summary?.alertCount ?? 0) > 0
                  ? "border-amber-200 bg-amber-50/70"
                  : "border-slate-100 bg-slate-50/70",
              )}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payment Alerts</p>
              <p
                className={cx(
                  "mt-1 text-xl font-extrabold",
                  (summary?.alertCount ?? 0) > 0 ? "text-amber-700" : "text-slate-900",
                )}
              >
                {summary?.alertCount ?? 0}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Pending / Halted / Paused</p>
            </div>
          </div>

          {sub?.status === "PAST_DUE" && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
              <span>
                Your recurring subscription is currently <strong>PAST_DUE</strong>. Paid entitlements have auto-degraded to Free until Razorpay captures the next renewal or you resume billing.
              </span>
            </div>
          )}

          {/* Owner/Admin Linking & Sandbox Simulator */}
          {canManageBilling && sub && (
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 lg:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800">Link Razorpay Subscription ID</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={subIdInput}
                    onChange={(e) => setSubIdInput(e.target.value)}
                    placeholder="sub_Q1a2b3c4d5e6f7"
                    className="min-w-[180px] flex-1 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!subIdInput.trim() || linking}
                    loading={linking}
                    onClick={() => void handleLink(false)}
                  >
                    <Link2 className="size-3.5" /> Link ID
                  </Button>
                  {data.sandboxMode && (
                    <Button size="sm" variant="ghost" disabled={linking} onClick={() => void handleLink(true)}>
                      Generate Sandbox ID
                    </Button>
                  )}
                </div>
              </div>

              {data.sandboxMode && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-800">Sandbox Lifecycle Webhook Simulator</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={simEvent}
                      onChange={(e) => setSimEvent(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-brand-500 focus:outline-none"
                    >
                      {data.supportedEvents.map((ev) => (
                        <option key={ev} value={ev}>
                          {ev}
                        </option>
                      ))}
                    </select>
                    <Button size="sm" variant="primary" loading={simulating} onClick={() => void handleSimulate()}>
                      <Play className="size-3.5" /> Dispatch Event
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Lifecycle Event Timeline */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Activity className="size-3.5" /> Recent Lifecycle Webhook Events
              </h3>
              <span className="font-mono text-[11px] text-slate-400">{data.endpointPath}</span>
            </div>

            {data.events.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-500">
                <CheckCircle2 className="size-4 text-slate-400" />
                <span>No Razorpay recurring subscription webhooks received for this workspace yet.</span>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                      <th className="py-2 pr-3">Event</th>
                      <th className="py-2 pr-3">Subscription ID</th>
                      <th className="py-2 pr-3">Payment ID</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2">Processed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.events.map((ev) => {
                      const tone =
                        ev.eventType === "subscription.charged" ||
                        ev.eventType === "subscription.activated" ||
                        ev.eventType === "subscription.resumed"
                          ? "green"
                          : ev.eventType === "subscription.halted" ||
                              ev.eventType === "subscription.pending" ||
                              ev.eventType === "subscription.paused"
                            ? "red"
                            : "amber";
                      return (
                        <tr key={ev.id}>
                          <td className="py-2 pr-3">
                            <Badge color={tone}>{ev.eventType}</Badge>
                          </td>
                          <td className="py-2 pr-3 font-mono text-slate-700">{ev.razorpaySubId ?? "—"}</td>
                          <td className="py-2 pr-3 font-mono text-slate-500">{ev.razorpayPaymentId ?? "—"}</td>
                          <td className="py-2 pr-3 font-semibold text-slate-800">
                            {ev.amountPaise > 0 ? rupees(ev.amountPaise) : "—"}
                          </td>
                          <td className="py-2 text-slate-500">{dateIN(ev.processedAt, true)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
