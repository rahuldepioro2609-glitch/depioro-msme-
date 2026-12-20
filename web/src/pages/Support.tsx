import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, CheckCircle2, Clock, LifeBuoy, MessageSquare, Paperclip, Plus, RotateCcw, Search, Send, Sparkles } from "lucide-react";
import { useState } from "react";
import { ChangelogPanel } from "../components/ChangelogPanel";
import { HelpTooltip } from "../components/HelpTooltip";
import { KnowledgeBasePanel } from "../components/KnowledgeBasePanel";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, cx, errorText, useToast } from "../components/ui";
import { api, patch, post } from "../lib/api";
import { dateIN } from "../lib/format";
import type { SupportTicketT, TicketPriority, TicketStatus } from "../lib/types";

type CustomerTicketRow = SupportTicketT & {
  publicMessageCount?: number;
  awaitingReply?: boolean;
  lastMessage?: { body: string; isAdmin: boolean; createdAt: string } | null;
  responseTargetMinutes?: number;
  responseTargetLabel?: string;
  firstAdminReplyAt?: string | null;
};

type StatusBucket = "ALL" | "ACTIVE" | "AWAITING_REPLY" | "CLOSED";

const STATUS_FILTERS: { id: StatusBucket; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "ACTIVE", label: "Active" },
  { id: "AWAITING_REPLY", label: "Needs Reply" },
  { id: "CLOSED", label: "Closed" },
];

const STATUS_COLOR: Record<TicketStatus, "blue" | "amber" | "green" | "gray"> = {
  OPEN: "blue",
  IN_PROGRESS: "amber",
  WAITING_FOR_CUSTOMER: "amber",
  RESOLVED: "green",
  CLOSED: "gray",
};

const PRIORITY_COLOR: Record<TicketPriority, "gray" | "blue" | "amber" | "red"> = {
  LOW: "gray",
  MEDIUM: "blue",
  HIGH: "amber",
  URGENT: "red",
};

function readFileAsDataUrl(file: File): Promise<{ name: string; url: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > 1_400_000) {
      reject(new Error("Attachment must be under 1.4 MB"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, url: String(reader.result ?? "") });
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

export function SupportPage() {
  const qc = useQueryClient();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<"tickets" | "kb" | "changelog">("tickets");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusBucket>("ALL");
  const [searchQ, setSearchQ] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    subject: "",
    category: "GENERAL",
    priority: "MEDIUM" as TicketPriority,
    description: "",
    attachmentName: "",
    attachmentUrl: "",
  });

  const [reply, setReply] = useState("");
  const [replyAtt, setReplyAtt] = useState<{ name: string; url: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const ticketsQ = useQuery({
    queryKey: ["support-tickets"],
    queryFn: () => api<CustomerTicketRow[]>("/support/tickets"),
    refetchInterval: 30_000,
  });

  const allTickets = ticketsQ.data ?? [];
  const filteredTickets = allTickets.filter((t) => {
    if (statusFilter === "ACTIVE" && (t.status === "RESOLVED" || t.status === "CLOSED")) return false;
    if (statusFilter === "AWAITING_REPLY" && t.status !== "WAITING_FOR_CUSTOMER") return false;
    if (statusFilter === "CLOSED" && t.status !== "RESOLVED" && t.status !== "CLOSED") return false;
    const q = searchQ.trim().toLowerCase();
    if (q) {
      const hay = `${t.ticketNumber} ${t.subject} ${t.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const awaitingCount = allTickets.filter((t) => t.status === "WAITING_FOR_CUSTOMER").length;
  const activeId =
    selectedId && filteredTickets.some((t) => t.id === selectedId)
      ? selectedId
      : filteredTickets[0]?.id ?? allTickets[0]?.id ?? null;

  const detailQ = useQuery({
    queryKey: ["support-ticket", activeId],
    queryFn: () => api<CustomerTicketRow>(`/support/tickets/${activeId}`),
    enabled: Boolean(activeId),
    refetchInterval: 30_000,
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await post<CustomerTicketRow>("/support/tickets", {
        subject: form.subject,
        category: form.category,
        priority: form.priority,
        description: form.description,
        attachmentName: form.attachmentName || undefined,
        attachmentUrl: form.attachmentUrl || undefined,
      });
      toast(`Ticket ${created.ticketNumber} created`);
      setNewOpen(false);
      setForm({ subject: "", category: "GENERAL", priority: "MEDIUM", description: "", attachmentName: "", attachmentUrl: "" });
      setStatusFilter("ALL");
      setSelectedId(created.id);
      await qc.invalidateQueries({ queryKey: ["support-tickets"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setCreating(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !reply.trim()) return;
    setSending(true);
    try {
      await post(`/support/tickets/${activeId}/messages`, {
        body: reply.trim(),
        attachmentName: replyAtt?.name,
        attachmentUrl: replyAtt?.url,
      });
      setReply("");
      setReplyAtt(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["support-ticket", activeId] }),
        qc.invalidateQueries({ queryKey: ["support-tickets"] }),
      ]);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSending(false);
    }
  }

  async function handleStatusToggle(nextStatus: "OPEN" | "CLOSED") {
    if (!activeId) return;
    setUpdatingStatus(true);
    try {
      await patch(`/support/tickets/${activeId}/status`, { status: nextStatus });
      toast(nextStatus === "CLOSED" ? "Ticket closed" : "Ticket reopened");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["support-ticket", activeId] }),
        qc.invalidateQueries({ queryKey: ["support-tickets"] }),
      ]);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setUpdatingStatus(false);
    }
  }

  const active = detailQ.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help & Support"
        subtitle="Browse step-by-step guides, interactive walkthroughs, or track live two-way support tickets."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus className="size-4" /> New Ticket
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("tickets")}
          className={cx(
            "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition",
            activeTab === "tickets"
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
          )}
        >
          <LifeBuoy className="size-4" /> Support Tickets
          {awaitingCount > 0 && (
            <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
              {awaitingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("kb")}
          className={cx(
            "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition",
            activeTab === "kb"
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
          )}
        >
          <BookOpen className="size-4" /> Knowledge Base & Guides
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("changelog")}
          className={cx(
            "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition",
            activeTab === "changelog"
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
          )}
        >
          <Sparkles className="size-4" /> What's New
        </button>
        <HelpTooltip text="Switch between your live ticket threads, self-serve guides, and product release notes." />
      </div>

      {activeTab === "kb" ? (
        <KnowledgeBasePanel />
      ) : activeTab === "changelog" ? (
        <ChangelogPanel />
      ) : ticketsQ.isLoading ? (
        <Spinner />
      ) : allTickets.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LifeBuoy className="size-7" />}
            title="No support tickets yet"
            text="Need help with billing, Google Business Profile, Meta integration, or AI credits? Create a ticket and our team will respond."
            action={
              <Button onClick={() => setNewOpen(true)}>
                <Plus className="size-4" /> Create your first ticket
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Ticket List */}
          <Card className="overflow-hidden">
            <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>Your Tickets ({filteredTickets.length})</span>
                {awaitingCount > 0 && <Badge color="amber">{awaitingCount} needs reply</Badge>}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-slate-400" />
                <Input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search ID, subject, category..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={cx(
                      "rounded-full px-2.5 py-1 text-[11px] font-semibold transition",
                      statusFilter === f.id
                        ? "bg-brand-600 text-white"
                        : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100",
                    )}
                  >
                    {f.label}
                    {f.id === "AWAITING_REPLY" && awaitingCount > 0 ? ` (${awaitingCount})` : ""}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[600px] divide-y divide-slate-100 overflow-y-auto">
              {filteredTickets.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">No tickets match this filter.</div>
              ) : (
                filteredTickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={cx(
                      "w-full px-4 py-3.5 text-left transition hover:bg-slate-50",
                      activeId === t.id && "bg-brand-50/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-brand-700">{t.ticketNumber}</span>
                      <Badge color={STATUS_COLOR[t.status]}>{t.status.replace(/_/g, " ")}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-1 font-semibold text-slate-900">{t.subject}</p>
                    {t.lastMessage && (
                      <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                        <span className="font-semibold text-slate-600">{t.lastMessage.isAdmin ? "Support: " : "You: "}</span>
                        {t.lastMessage.body}
                      </p>
                    )}
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {t.category}
                        {t.responseTargetLabel ? ` · Target ${t.responseTargetLabel}` : ""}
                      </span>
                      <span>
                        {t.publicMessageCount ?? t._count?.messages ?? 1} msg · {dateIN(t.updatedAt)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </Card>

          {/* Conversation Thread */}
          <Card className="flex flex-col p-5 lg:col-span-2">
            {detailQ.isLoading || !active ? (
              <Spinner />
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-700">{active.ticketNumber}</span>
                      <Badge color={STATUS_COLOR[active.status]}>{active.status.replace(/_/g, " ")}</Badge>
                      <Badge color={PRIORITY_COLOR[active.priority]}>{active.priority}</Badge>
                      <Badge color="gray">{active.category}</Badge>
                      {active.responseTargetLabel && active.status !== "CLOSED" && active.status !== "RESOLVED" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          <Clock className="size-3" /> Target reply: {active.responseTargetLabel}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold text-slate-900">{active.subject}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Opened {dateIN(active.createdAt, true)}
                      {active.business ? ` · Business: ${active.business.name}` : ""}
                      {active.firstAdminReplyAt ? ` · First reply ${dateIN(active.firstAdminReplyAt, true)}` : ""}
                    </p>
                  </div>

                  {active.status === "CLOSED" ? (
                    <Button size="sm" variant="secondary" loading={updatingStatus} onClick={() => handleStatusToggle("OPEN")}>
                      <RotateCcw className="size-3.5" /> Reopen
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" loading={updatingStatus} onClick={() => handleStatusToggle("CLOSED")}>
                      <CheckCircle2 className="size-3.5" /> Close Ticket
                    </Button>
                  )}
                </div>

                {active.status === "WAITING_FOR_CUSTOMER" && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800">
                    Support is waiting for your reply. Send a message below to move this ticket back to Open.
                  </div>
                )}

                <div className="my-4 max-h-[380px] flex-1 space-y-3 overflow-y-auto pr-1">
                  {(active.messages ?? []).map((m) => (
                    <div
                      key={m.id}
                      className={cx(
                        "rounded-2xl p-3.5 text-sm",
                        m.isAdmin ? "border border-brand-200 bg-brand-50/50" : "border border-slate-200 bg-slate-50/70",
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className={cx("font-bold", m.isAdmin ? "text-brand-700" : "text-slate-700")}>
                          {m.isAdmin ? "DEPIORO Support" : "You"}
                        </span>
                        <span className="text-slate-400">{dateIN(m.createdAt, true)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-800">{m.body}</p>
                      {m.attachmentUrl && (
                        <a
                          href={m.attachmentUrl}
                          download={m.attachmentName || "attachment"}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-slate-200 hover:bg-slate-50"
                        >
                          <Paperclip className="size-3.5" /> {m.attachmentName || "Attachment"}
                        </a>
                      )}
                    </div>
                  ))}
                </div>

                {active.status !== "CLOSED" ? (
                  <form onSubmit={handleSendReply} className="space-y-2 border-t border-slate-100 pt-3">
                    <Textarea
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="Write a reply..."
                      className="min-h-20"
                      required
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
                        <Paperclip className="size-3.5" />
                        <span>{replyAtt ? replyAtt.name : "Attach screenshot / file"}</span>
                        <input
                          type="file"
                          className="hidden"
                          accept="image/*,.pdf,.txt"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              setReplyAtt(await readFileAsDataUrl(f));
                            } catch (err) {
                              toast(errorText(err), "error");
                            }
                          }}
                        />
                      </label>
                      <Button type="submit" loading={sending} disabled={!reply.trim()}>
                        <Send className="size-4" /> Send Reply
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-center gap-2 rounded-xl bg-slate-50 py-3 text-xs font-medium text-slate-500">
                    <MessageSquare className="size-4" /> This ticket is closed. Reopen it above to send another reply.
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {/* New Ticket Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Create Support Ticket" wide>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Subject *">
            <Input
              required
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder="e.g. Need help connecting Google Business Profile"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="GENERAL">General</option>
                <option value="BILLING">Billing & Payments</option>
                <option value="INTEGRATIONS">Google / Meta / WhatsApp</option>
                <option value="BUG">Bug Report</option>
                <option value="FEATURE">Feature Request</option>
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TicketPriority })}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </Select>
            </Field>
          </div>
          <Field label="Description *">
            <Textarea
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe the issue or request with any relevant details..."
            />
          </Field>
          <Field label="Attachment (optional, max 1.4 MB)">
            <input
              type="file"
              accept="image/*,.pdf,.txt"
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-full file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const res = await readFileAsDataUrl(f);
                  setForm({ ...form, attachmentName: res.name, attachmentUrl: res.url });
                } catch (err) {
                  toast(errorText(err), "error");
                }
              }}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={creating}>
              Submit Ticket
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
