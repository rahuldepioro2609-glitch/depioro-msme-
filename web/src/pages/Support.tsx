import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, LifeBuoy, MessageSquare, Paperclip, Plus, RotateCcw, Send } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, cx, errorText, useToast } from "../components/ui";
import { api, patch, post } from "../lib/api";
import { dateIN } from "../lib/format";
import type { SupportTicketT, TicketPriority, TicketStatus } from "../lib/types";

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

  const [selectedId, setSelectedId] = useState<string | null>(null);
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
    queryFn: () => api<SupportTicketT[]>("/support/tickets"),
  });

  const activeId = selectedId ?? ticketsQ.data?.[0]?.id ?? null;

  const detailQ = useQuery({
    queryKey: ["support-ticket", activeId],
    queryFn: () => api<SupportTicketT>(`/support/tickets/${activeId}`),
    enabled: Boolean(activeId),
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await post<SupportTicketT>("/support/tickets", {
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

  const tickets = ticketsQ.data ?? [];
  const active = detailQ.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help & Support"
        subtitle="Raise a support ticket, attach screenshots, and track replies from the DEPIORO team."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus className="size-4" /> New Ticket
          </Button>
        }
      />

      {ticketsQ.isLoading ? (
        <Spinner />
      ) : tickets.length === 0 ? (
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
          <Card className="divide-y divide-slate-100 overflow-hidden">
            <div className="bg-slate-50/70 px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Your Tickets ({tickets.length})
            </div>
            <div className="max-h-[620px] divide-y divide-slate-100 overflow-y-auto">
              {tickets.map((t) => (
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
                  <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                    <span>{t.category}</span>
                    <span>{dateIN(t.updatedAt)}</span>
                  </div>
                </button>
              ))}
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
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold text-slate-900">{active.subject}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Opened {dateIN(active.createdAt, true)}
                      {active.business ? ` · Business: ${active.business.name}` : ""}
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
