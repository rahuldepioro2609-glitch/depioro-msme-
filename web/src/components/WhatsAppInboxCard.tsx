import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  MessageSquare,
  Send,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useState } from "react";
import { api, patch, post, tokenStore, apiFetch } from "../lib/api";
import { Badge, Button, Card, Input, Select, Spinner, Textarea, cx, errorText, useToast } from "./ui";

interface InboxMessage {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
  timestamp: string;
  status: string;
  templateName?: string | null;
}

interface InboxThread {
  id: string;
  phone: string;
  contactName: string;
  status: "OPEN" | "PENDING" | "RESOLVED";
  intent: "ORDER_INQUIRY" | "PRICE_QUOTE" | "SUPPORT_ISSUE" | "PAYMENT_STATUS" | "OPT_OUT" | "GENERAL";
  unreadCount: number;
  lastInboundAt: string | null;
  lastMessageAt: string;
  lastMessagePreview: string;
  optedOut: boolean;
  aiDraft: string | null;
  messages: InboxMessage[];
  sessionWindow: {
    open: boolean;
    requiresTemplate: boolean;
    remainingMinutes: number;
    expiresAt: string | null;
  };
}

interface InboxPayload {
  kpis: {
    totalThreads: number;
    openThreads: number;
    unreadThreads: number;
    activeWindow24h: number;
    windowExpired: number;
    optedOutCount: number;
    highIntentLeads: number;
  };
  threads: InboxThread[];
}

interface TemplateOption {
  id: string;
  name: string;
  category: string;
  status: string;
  bodyText: string;
  sampleParams: string[];
}

const INTENT_META: Record<InboxThread["intent"], { label: string; color: "indigo" | "green" | "amber" | "red" | "blue" | "slate" }> = {
  PRICE_QUOTE: { label: "Price Quote", color: "indigo" },
  ORDER_INQUIRY: { label: "Order Lead", color: "green" },
  PAYMENT_STATUS: { label: "Payment", color: "blue" },
  SUPPORT_ISSUE: { label: "Support", color: "red" },
  OPT_OUT: { label: "Opted Out", color: "slate" },
  GENERAL: { label: "General", color: "amber" },
};

function formatWindowRemaining(minutes: number): string {
  if (minutes <= 0) return "Expired";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`;
}

export function WhatsAppInboxCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [draftLang, setDraftLang] = useState<"hinglish" | "hindi" | "english">("hinglish");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-inbox", statusFilter, q],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (q.trim()) qs.set("q", q.trim());
      return api<InboxPayload>(`/whatsapp/inbox${qs.toString() ? `?${qs.toString()}` : ""}`);
    },
  });

  const { data: tplData } = useQuery({
    queryKey: ["whatsapp-templates"],
    queryFn: () => api<{ templates: TemplateOption[] }>("/whatsapp/templates"),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["whatsapp-inbox"] });

  const seedDemo = useMutation({
    mutationFn: () => post("/whatsapp/inbox/simulate-inbound", { seedDemo: true }),
    onSuccess: () => {
      toast("Sample customer WhatsApp inquiries loaded", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const draftAi = useMutation({
    mutationFn: (threadId: string) =>
      post<{ draft: string }>(`/whatsapp/inbox/${threadId}/draft`, { language: draftLang }),
    onSuccess: (r) => {
      setReplyText(r.draft);
      toast("AI smart reply drafted", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const sendReply = useMutation({
    mutationFn: (payload: { threadId: string; text?: string; templateId?: string }) =>
      post<{ ok: boolean; result: { provider: string; error?: string } }>(
        `/whatsapp/inbox/${payload.threadId}/reply`,
        {
          ...(payload.text ? { text: payload.text } : {}),
          ...(payload.templateId ? { templateId: payload.templateId } : {}),
        },
      ),
    onSuccess: (r) => {
      if (r.ok) {
        toast(`Reply sent via ${r.result.provider}`, "success");
        setReplyText("");
        setSelectedTemplateId("");
      } else {
        toast(r.result.error ?? "Reply failed", "error");
      }
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const updateStatus = useMutation({
    mutationFn: ({ threadId, status }: { threadId: string; status: InboxThread["status"] }) =>
      patch(`/whatsapp/inbox/${threadId}/status`, { status, markRead: true }),
    onSuccess: () => {
      toast("Conversation updated", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/whatsapp/inbox/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-whatsapp-inbox.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading) return <Spinner />;

  const threads = data?.threads ?? [];
  const active = threads.find((t) => t.id === selectedId) ?? threads[0] ?? null;
  const kpis = data?.kpis;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Open Threads</p>
          <p className="mt-1 text-xl font-bold text-[#10172D]">{kpis?.openThreads ?? 0}</p>
          <p className="text-[11px] text-slate-500">{kpis?.unreadThreads ?? 0} unread</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">24h Free-Form Open</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{kpis?.activeWindow24h ?? 0}</p>
          <p className="text-[11px] text-slate-500">Active customer window</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">24h Expired</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{kpis?.windowExpired ?? 0}</p>
          <p className="text-[11px] text-slate-500">Approved template required</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Buyer Leads</p>
          <p className="mt-1 text-xl font-bold text-indigo-700">{kpis?.highIntentLeads ?? 0}</p>
          <p className="text-[11px] text-slate-500">Price / Order inquiries</p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, phone, or message..."
              className="h-9 w-56 text-xs"
            />
            {(["", "OPEN", "RESOLVED"] as const).map((st) => (
              <button
                key={st || "ALL"}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cx(
                  "rounded-lg px-3 py-1.5 text-xs font-medium",
                  statusFilter === st ? "bg-[#7657F6] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                {st || "All"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => seedDemo.mutate()} loading={seedDemo.isPending}>
              <Sparkles className="size-3.5" /> Load Demo Inquiries
            </Button>
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        {!threads.length ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
            <MessageSquare className="mx-auto mb-2 size-6 text-slate-400" />
            No WhatsApp conversations yet. Inbound Meta webhook replies appear here automatically, or click{" "}
            <strong>Load Demo Inquiries</strong> to test the 24-hour window &amp; AI smart replies.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              {threads.map((t) => {
                const intent = INTENT_META[t.intent];
                const isSelected = active?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(t.id);
                      setReplyText(t.aiDraft ?? "");
                    }}
                    className={cx(
                      "w-full rounded-xl border p-3 text-left transition",
                      isSelected ? "border-[#7657F6] bg-[#7657F6]/5" : "border-slate-200 hover:border-slate-300",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#10172D]">
                          {t.contactName}
                          {t.unreadCount > 0 && (
                            <span className="ml-1.5 inline-flex rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {t.unreadCount}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500">{t.phone}</p>
                      </div>
                      <Badge color={intent.color}>{intent.label}</Badge>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{t.lastMessagePreview}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span
                        className={cx(
                          "inline-flex items-center gap-1 font-medium",
                          t.sessionWindow.open ? "text-emerald-700" : "text-amber-700",
                        )}
                      >
                        <Clock className="size-3" />
                        {t.sessionWindow.open
                          ? `24h Open (${formatWindowRemaining(t.sessionWindow.remainingMinutes)})`
                          : "24h Expired · Template only"}
                      </span>
                      <span className="text-slate-400">{t.status}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {active && (
              <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-4 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-[#10172D]">{active.contactName}</h4>
                      <Badge color={INTENT_META[active.intent].color}>{INTENT_META[active.intent].label}</Badge>
                    </div>
                    <p className="text-xs text-slate-500">{active.phone}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        updateStatus.mutate({
                          threadId: active.id,
                          status: active.status === "RESOLVED" ? "OPEN" : "RESOLVED",
                        })
                      }
                    >
                      {active.status === "RESOLVED" ? (
                        <>
                          <UserCheck className="size-3.5" /> Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="size-3.5" /> Resolve
                        </>
                      )}
                    </Button>
                    <a
                      href={`https://wa.me/${active.phone.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#128C7E] hover:bg-slate-50"
                    >
                      WhatsApp <ExternalLink className="size-3" />
                    </a>
                  </div>
                </div>

                <div
                  className={cx(
                    "mt-3 rounded-lg px-3 py-2 text-xs font-medium",
                    active.optedOut
                      ? "bg-red-50 text-red-700"
                      : active.sessionWindow.open
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-800",
                  )}
                >
                  {active.optedOut
                    ? "Customer opted out (STOP). Outbound promotional replies are blocked."
                    : active.sessionWindow.open
                      ? `24-hour Meta customer window is OPEN (${formatWindowRemaining(active.sessionWindow.remainingMinutes)}). Free-form replies are allowed.`
                      : "24-hour Meta customer window EXPIRED. Select an approved template from the Template Registry to re-engage."}
                </div>

                <div className="my-3 max-h-64 flex-1 space-y-2 overflow-y-auto pr-1">
                  {active.messages.map((m) => (
                    <div
                      key={m.id}
                      className={cx(
                        "max-w-[85%] rounded-xl px-3 py-2 text-xs",
                        m.direction === "OUTBOUND"
                          ? "ml-auto bg-[#dcf8c6] text-slate-900"
                          : "mr-auto bg-white text-slate-800 ring-1 ring-slate-200",
                      )}
                    >
                      {m.templateName && (
                        <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                          Template: {m.templateName}
                        </p>
                      )}
                      <p className="whitespace-pre-line">{m.body}</p>
                      <p className="mt-1 text-right text-[10px] text-slate-400">
                        {new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {m.status}
                      </p>
                    </div>
                  ))}
                </div>

                {!active.optedOut && (
                  <div className="space-y-2 border-t border-slate-200 pt-3">
                    {active.sessionWindow.open ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Select
                              value={draftLang}
                              onChange={(e) => setDraftLang(e.target.value as "hinglish" | "hindi" | "english")}
                              className="h-8 text-xs"
                            >
                              <option value="hinglish">Hinglish</option>
                              <option value="hindi">Hindi</option>
                              <option value="english">English</option>
                            </Select>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => draftAi.mutate(active.id)}
                              loading={draftAi.isPending}
                            >
                              <Sparkles className="size-3.5" /> AI Smart Draft
                            </Button>
                          </div>
                        </div>
                        <Textarea
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder="Type your WhatsApp reply..."
                          className="min-h-20 bg-white text-xs"
                        />
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            onClick={() => sendReply.mutate({ threadId: active.id, text: replyText })}
                            loading={sendReply.isPending}
                            disabled={!replyText.trim()}
                          >
                            <Send className="size-3.5" /> Send Reply
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <Select
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="bg-white text-xs"
                        >
                          <option value="">Select a template to re-engage...</option>
                          {(tplData?.templates ?? []).map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name} ({tpl.category} · {tpl.status})
                            </option>
                          ))}
                        </Select>
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            onClick={() => sendReply.mutate({ threadId: active.id, templateId: selectedTemplateId })}
                            loading={sendReply.isPending}
                            disabled={!selectedTemplateId}
                          >
                            <Send className="size-3.5" /> Send Template Re-engagement
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
