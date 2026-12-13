import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Pause,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
} from "lucide-react";
import { useState } from "react";
import { api, del, patch, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { Button, Card, Field, Input, errorText, useToast } from "./ui";

interface WebhookEventMeta {
  event: string;
  label: string;
  description: string;
}

interface WebhookRow {
  id: string;
  name: string;
  url: string;
  events: string[];
  secretPrefix: string;
  enabled: boolean;
  failureCount: number;
  lastTriggeredAt: string | null;
  lastStatusCode: number | null;
  createdAt: string;
  _count?: { deliveries: number };
}

interface DeliveryRow {
  id: string;
  event: string;
  statusCode: number | null;
  ok: boolean;
  durationMs: number;
  error: string | null;
  createdAt: string;
}

interface WebhooksResponse {
  events: WebhookEventMeta[];
  webhooks: WebhookRow[];
}

function WebhookDeliveriesPanel({ webhookId }: { webhookId: string }) {
  const query = useQuery({
    queryKey: ["workspace-webhook-deliveries", webhookId],
    queryFn: () => api<{ deliveries: DeliveryRow[] }>(`/business/webhooks/${webhookId}/deliveries`),
  });

  if (query.isLoading) {
    return <p className="mt-3 text-xs text-gray-500">Loading recent deliveries...</p>;
  }

  const deliveries = query.data?.deliveries ?? [];
  if (deliveries.length === 0) {
    return <p className="mt-3 text-xs text-gray-500">No deliveries logged yet. Click Test to send a signed ping.</p>;
  }

  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-gray-50/70">
      <div className="divide-y divide-gray-200/80">
        {deliveries.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  d.ok ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                }`}
              >
                {d.statusCode ? `HTTP ${d.statusCode}` : "ERROR"}
              </span>
              <code className="rounded bg-white px-1.5 py-0.5 text-[11px] text-gray-700">{d.event}</code>
              <span className="text-[11px] text-gray-500">{d.durationMs}ms</span>
              {d.error && <span className="text-[11px] text-red-600">{d.error}</span>}
            </div>
            <span className="text-[11px] text-gray-400">{new Date(d.createdAt).toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WorkspaceWebhooksCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canView = can("workspace.team.view");
  const canManage = can("workspace.team.manage");
  const qc = useQueryClient();
  const toast = useToast();

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["order.created", "invoice.created"]);
  const [revealedSecret, setRevealedSecret] = useState<{ name: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["workspace-webhooks", business.id],
    queryFn: () => api<WebhooksResponse>("/business/webhooks"),
    enabled: canView,
  });

  const createHook = useMutation({
    mutationFn: () =>
      post<{ webhook: WebhookRow; signingSecret: string }>("/business/webhooks", {
        name: name.trim(),
        url: url.trim(),
        events: selectedEvents,
      }),
    onSuccess: (res) => {
      setName("");
      setUrl("");
      setRevealedSecret({ name: res.webhook.name, secret: res.signingSecret });
      setCopied(false);
      qc.invalidateQueries({ queryKey: ["workspace-webhooks", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-audit-logs", business.id] });
      toast("Webhook created. Copy the signing secret now.");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleHook = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      patch<{ webhook: WebhookRow }>(`/business/webhooks/${id}`, { enabled }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["workspace-webhooks", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-audit-logs", business.id] });
      toast(vars.enabled ? "Webhook resumed" : "Webhook paused");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const testHook = useMutation({
    mutationFn: (id: string) => post<{ delivery: DeliveryRow }>(`/business/webhooks/${id}/test`, {}),
    onSuccess: (res, id) => {
      setExpandedId(id);
      qc.invalidateQueries({ queryKey: ["workspace-webhooks", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-webhook-deliveries", id] });
      if (res.delivery.ok) {
        toast(`Test delivered (HTTP ${res.delivery.statusCode} in ${res.delivery.durationMs}ms)`);
      } else {
        toast(res.delivery.error ?? "Test delivery failed", "error");
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteHook = useMutation({
    mutationFn: (id: string) => del(`/business/webhooks/${id}`),
    onSuccess: (_res, id) => {
      if (expandedId === id) setExpandedId(null);
      qc.invalidateQueries({ queryKey: ["workspace-webhooks", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-audit-logs", business.id] });
      toast("Webhook deleted");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (!canView) return null;

  const events = query.data?.events ?? [];
  const webhooks = query.data?.webhooks ?? [];

  function toggleEvent(ev: string) {
    setSelectedEvents((prev) => (prev.includes(ev) ? prev.filter((e) => e !== ev) : [...prev, ev]));
  }

  async function copySecret() {
    if (!revealedSecret) return;
    await navigator.clipboard.writeText(revealedSecret.secret);
    setCopied(true);
    toast("Signing secret copied to clipboard");
  }

  return (
    <Card className="mt-5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
          <Webhook className="size-5" />
        </div>
        <div>
          <h2 className="font-semibold text-gray-900">Outbound Webhooks</h2>
          <p className="text-xs text-gray-500">
            Receive real-time HTTPS notifications signed with{" "}
            <code className="rounded bg-gray-100 px-1 py-0.5 text-[11px]">X-Depioro-Signature</code>{" "}
            (HMAC-SHA256). Endpoints auto-pause after 10 consecutive failures.
          </p>
        </div>
      </div>

      {revealedSecret && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <ShieldAlert className="size-4 shrink-0 text-amber-600" />
            <span>Signing secret for "{revealedSecret.name}" - shown only once</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="flex-1 break-all rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-gray-900">
              {revealedSecret.secret}
            </code>
            <Button variant="secondary" onClick={() => void copySecret()}>
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}

      {canManage && (
        <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50/70 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Endpoint name">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Order Sync, ERP Automation"
                maxLength={60}
              />
            </Field>
            <Field label="HTTPS endpoint URL">
              <Input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.yourdomain.com/events"
                maxLength={500}
              />
            </Field>
          </div>
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium text-gray-700">Subscribed Events</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {events.map((ev) => (
                <label
                  key={ev.event}
                  className="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={selectedEvents.includes(ev.event)}
                    onChange={() => toggleEvent(ev.event)}
                    className="mt-0.5 rounded border-gray-300 text-indigo-600"
                  />
                  <span>
                    <strong className="text-gray-900">{ev.label}</strong>
                    <span className="block text-[11px] text-gray-500">{ev.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <Button
              disabled={name.trim().length < 2 || !url.trim().startsWith("https://") || selectedEvents.length === 0}
              loading={createHook.isPending}
              onClick={() => createHook.mutate()}
            >
              <Plus className="size-4" /> Add Webhook Endpoint
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200">
        {webhooks.length === 0 ? (
          <div className="p-4 text-xs text-gray-500">No outbound webhooks configured yet.</div>
        ) : (
          webhooks.map((hook) => {
            const isExpanded = expandedId === hook.id;
            return (
              <div key={hook.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-gray-900">{hook.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          hook.enabled ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {hook.enabled ? "ACTIVE" : "PAUSED"}
                      </span>
                      <code className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">
                        {hook.secretPrefix}••••
                      </code>
                      {hook.failureCount > 0 && (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-medium text-red-700">
                          {hook.failureCount} failed
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-gray-600">{hook.url}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {hook.events.map((ev) => (
                        <span
                          key={ev}
                          className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700"
                        >
                          {ev}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1 text-[11px] text-gray-400">
                      {hook.lastTriggeredAt
                        ? `Last delivery ${new Date(hook.lastTriggeredAt).toLocaleString()}${
                            hook.lastStatusCode ? ` (HTTP ${hook.lastStatusCode})` : ""
                          }`
                        : "Never triggered"}
                      {hook._count ? ` · ${hook._count.deliveries} logged` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setExpandedId(isExpanded ? null : hook.id)}
                    >
                      {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                      Logs
                    </Button>
                    {canManage && (
                      <>
                        <Button
                          variant="secondary"
                          loading={testHook.isPending}
                          onClick={() => testHook.mutate(hook.id)}
                        >
                          <Send className="size-3.5" /> Test
                        </Button>
                        <Button
                          variant="secondary"
                          loading={toggleHook.isPending}
                          onClick={() => toggleHook.mutate({ id: hook.id, enabled: !hook.enabled })}
                        >
                          {hook.enabled ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                          {hook.enabled ? "Pause" : "Resume"}
                        </Button>
                        <Button
                          variant="secondary"
                          loading={deleteHook.isPending}
                          onClick={() => deleteHook.mutate(hook.id)}
                        >
                          <Trash2 className="size-3.5 text-red-600" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                {isExpanded && <WebhookDeliveriesPanel webhookId={hook.id} />}
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}
