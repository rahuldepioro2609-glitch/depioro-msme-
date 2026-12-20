import { useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, post, useApi } from "../api";
import { useNav } from "../context";
import { timeAgo } from "../format";
import { Badge, Button, C, Card, EmptyState, ErrorBox, Input, Loading, Segmented, T, s, useToast } from "../ui";

type SupportView = "tickets" | "kb" | "updates";

interface SupportMessage {
  id: string;
  isAdmin: boolean;
  body: string;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  createdAt: string;
}

interface Ticket {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  updatedAt: string;
  createdAt?: string;
  awaitingReply?: boolean;
  publicMessageCount?: number;
  responseTargetLabel?: string;
  lastMessage?: { body: string; isAdmin: boolean; createdAt: string } | null;
  _count?: { messages: number };
  messages?: SupportMessage[];
}

interface KbArticle {
  slug: string;
  title: string;
  category: string;
  summary: string;
  body: string;
  readMinutes: number;
  helpfulYes: number;
  helpfulNo: number;
}

interface KbResponse {
  articles: KbArticle[];
  categories: { id: string; label: string; count: number }[];
}

interface AnnouncementsResponse {
  maintenance: { active: boolean; message: string; severity?: string } | null;
  announcements: { id: string; title: string; body: string; severity?: string; publishedAt?: string }[];
  changelog: { id: string; version: string; title: string; summary: string; releasedAt?: string }[];
}

function statusBadgeStyle(status: string): { color: string; bg: string } {
  if (status === "WAITING_FOR_CUSTOMER") return { color: "#b45309", bg: "#fef3c7" };
  if (status === "OPEN") return { color: "#1d4ed8", bg: "#eff6ff" };
  if (status === "IN_PROGRESS") return { color: C.amber, bg: C.amberSoft };
  if (status === "RESOLVED") return { color: C.got, bg: "#ecfdf5" };
  return { color: C.muted, bg: "#f1f5f9" };
}

export function SupportScreen({
  initialTicketId,
  initialView,
}: {
  initialTicketId?: string;
  initialView?: SupportView;
}) {
  const nav = useNav();
  const toast = useToast();

  const [view, setView] = useState<SupportView>(initialView ?? "tickets");
  const { data, loading, error, reload } = useApi<Ticket[]>("/support/tickets", nav.version);
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialTicketId ?? null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "AWAITING_REPLY" | "CLOSED">("ALL");
  const [ticketQuery, setTicketQuery] = useState("");

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<"GENERAL" | "BILLING" | "INTEGRATIONS" | "BUG" | "FEATURE">("GENERAL");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [description, setDescription] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [replyAttachmentUrl, setReplyAttachmentUrl] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const [kbCategory, setKbCategory] = useState("ALL");
  const [kbSearch, setKbSearch] = useState("");
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);

  const detail = useApi<Ticket>(selectedId ? `/support/tickets/${selectedId}` : "", nav.version);
  const kbRes = useApi<KbResponse>(
    view === "kb"
      ? `/support/kb?category=${encodeURIComponent(kbCategory)}&q=${encodeURIComponent(kbSearch)}`
      : "",
    nav.version,
  );
  const updatesRes = useApi<AnnouncementsResponse>(
    view === "updates" ? "/support/announcements" : "",
    nav.version,
  );

  async function submit() {
    setBusy(true);
    try {
      const safeAtt = /^https?:\/\//i.test(attachmentUrl.trim()) ? attachmentUrl.trim() : undefined;
      const created = await post<Ticket>("/support/tickets", {
        subject: subject.trim(),
        category,
        priority,
        description: description.trim(),
        ...(safeAtt ? { attachmentUrl: safeAtt, attachmentName: "Screenshot" } : {}),
      });
      toast("Support ticket created ✅");
      setSubject("");
      setDescription("");
      setAttachmentUrl("");
      setPriority("MEDIUM");
      setCreating(false);
      setStatusFilter("ALL");
      reload();
      setSelectedId(created.id);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    if (!selectedId || !replyText.trim()) return;
    setReplyBusy(true);
    try {
      const safeAtt = /^https?:\/\//i.test(replyAttachmentUrl.trim()) ? replyAttachmentUrl.trim() : undefined;
      await post(`/support/tickets/${selectedId}/messages`, {
        body: replyText.trim(),
        ...(safeAtt ? { attachmentUrl: safeAtt, attachmentName: "Attachment" } : {}),
      });
      setReplyText("");
      setReplyAttachmentUrl("");
      toast("Reply sent");
      detail.reload();
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setReplyBusy(false);
    }
  }

  async function toggleStatus(nextStatus: "OPEN" | "CLOSED") {
    if (!selectedId) return;
    setStatusBusy(true);
    try {
      await api(`/support/tickets/${selectedId}/status`, { method: "PATCH", body: { status: nextStatus } });
      toast(nextStatus === "CLOSED" ? "Ticket closed" : "Ticket reopened");
      detail.reload();
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setStatusBusy(false);
    }
  }

  async function sendKbFeedback(slug: string, helpful: boolean) {
    try {
      await post(`/support/kb/${slug}/feedback`, { helpful });
      toast(helpful ? "Thanks for the feedback!" : "Noted — we'll improve this guide.");
      kbRes.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  if (selectedId) {
    const t = detail.data;
    if (detail.error) return <ErrorBox message={detail.error} onRetry={detail.reload} />;
    if (!t) return <Loading />;
    const st = statusBadgeStyle(t.status);

    return (
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
        refreshControl={
          <RefreshControl
            refreshing={detail.loading}
            onRefresh={() => {
              detail.reload();
              reload();
            }}
          />
        }
      >
        <View style={s.between}>
          <Button small variant="secondary" title="← All tickets" onPress={() => setSelectedId(null)} />
          {t.status === "CLOSED" ? (
            <Button small variant="secondary" title="Reopen" loading={statusBusy} onPress={() => toggleStatus("OPEN")} />
          ) : (
            <Button small variant="secondary" title="Close ticket" loading={statusBusy} onPress={() => toggleStatus("CLOSED")} />
          )}
        </View>

        <Card style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Badge text={t.ticketNumber} color={C.brandDark} bg={C.brandSoft} />
            <Badge text={t.status.replace(/_/g, " ")} color={st.color} bg={st.bg} />
            <Badge
              text={t.priority}
              color={t.priority === "URGENT" ? "#b91c1c" : C.muted}
              bg={t.priority === "URGENT" ? "#fee2e2" : "#f1f5f9"}
            />
            <Badge text={t.category} color={C.muted} bg="#f1f5f9" />
          </View>
          <T bold size={17} style={{ marginTop: 4 }}>{t.subject}</T>
          <T muted size={12}>
            {t.responseTargetLabel && t.status !== "CLOSED" && t.status !== "RESOLVED"
              ? `Target reply: ${t.responseTargetLabel} · `
              : ""}
            Updated {timeAgo(t.updatedAt)}
          </T>
          {t.status === "WAITING_FOR_CUSTOMER" && (
            <View style={{ marginTop: 4, borderRadius: 10, backgroundColor: "#fef3c7", padding: 8 }}>
              <T size={12} style={{ color: "#92400e", fontWeight: "600" }}>
                Support is waiting for your reply. Send a message below to reopen.
              </T>
            </View>
          )}
        </Card>

        <View style={{ gap: 8 }}>
          {(t.messages ?? []).map((m) => (
            <Card
              key={m.id}
              style={{
                gap: 4,
                backgroundColor: m.isAdmin ? C.brandSoft : "#fff",
                borderColor: m.isAdmin ? "#d8ccff" : C.border,
              }}
            >
              <View style={s.between}>
                <T bold size={12} style={{ color: m.isAdmin ? C.brandDark : C.text }}>
                  {m.isAdmin ? "DEPIORO Support" : "You"}
                </T>
                <T muted size={11}>{timeAgo(m.createdAt)}</T>
              </View>
              <T size={14} style={{ lineHeight: 20 }}>{m.body}</T>
              {m.attachmentUrl ? (
                <Pressable onPress={() => Linking.openURL(m.attachmentUrl!).catch(() => {})}>
                  <T size={12} style={{ color: C.brandDark, marginTop: 4, fontWeight: "700" }}>
                    📎 {m.attachmentName || "Open Attachment"}
                  </T>
                </Pressable>
              ) : null}
            </Card>
          ))}
        </View>

        {t.status !== "CLOSED" ? (
          <Card style={{ gap: 10 }}>
            <Input
              label="Reply"
              value={replyText}
              onChangeText={setReplyText}
              multiline
              style={{ minHeight: 84, textAlignVertical: "top" }}
              placeholder="Write a message to DEPIORO Support..."
            />
            <Input
              label="Screenshot / Link URL (optional)"
              value={replyAttachmentUrl}
              onChangeText={setReplyAttachmentUrl}
              autoCapitalize="none"
              placeholder="https://..."
            />
            <Button title="Send reply" onPress={sendReply} loading={replyBusy} disabled={!replyText.trim()} />
          </Card>
        ) : (
          <Card style={{ backgroundColor: "#f8fafc" }}>
            <T muted size={12} style={{ textAlign: "center" }}>
              This ticket is closed. Tap Reopen above to send another reply.
            </T>
          </Card>
        )}
      </ScrollView>
    );
  }

  const awaitingCount = (data ?? []).filter((t) => t.status === "WAITING_FOR_CUSTOMER").length;
  const filtered = (data ?? []).filter((t) => {
    if (statusFilter === "ACTIVE" && (t.status === "RESOLVED" || t.status === "CLOSED")) return false;
    if (statusFilter === "AWAITING_REPLY" && t.status !== "WAITING_FOR_CUSTOMER") return false;
    if (statusFilter === "CLOSED" && t.status !== "RESOLVED" && t.status !== "CLOSED") return false;
    if (ticketQuery.trim()) {
      const q = ticketQuery.trim().toLowerCase();
      if (!t.subject.toLowerCase().includes(q) && !t.ticketNumber.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={loading || kbRes.loading || updatesRes.loading}
          onRefresh={() => {
            reload();
            if (view === "kb") kbRes.reload();
            if (view === "updates") updatesRes.reload();
          }}
        />
      }
    >
      <View style={s.between}>
        <Text style={s.h1}>Help & Support</Text>
        {view === "tickets" && (
          <Button small title={creating ? "Close" : "+ New ticket"} variant={creating ? "secondary" : "primary"} onPress={() => setCreating(!creating)} />
        )}
      </View>

      <Segmented
        value={view}
        onChange={setView}
        options={[
          ["tickets", `Tickets${awaitingCount > 0 ? ` (${awaitingCount})` : ""}`],
          ["kb", "Help Docs"],
          ["updates", "Updates"],
        ]}
      />

      {view === "tickets" && (
        error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : !data ? (
          <Loading />
        ) : (
          <>
            {creating && (
              <Card>
                <Input label="Subject *" value={subject} onChangeText={setSubject} placeholder="e.g. Google Business connection help" />
                <T muted size={12} style={{ marginBottom: 6 }}>Category</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                  {(["GENERAL", "BILLING", "INTEGRATIONS", "BUG", "FEATURE"] as const).map((cat) => (
                    <Pressable
                      key={cat}
                      onPress={() => setCategory(cat)}
                      style={{
                        borderRadius: 999,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        backgroundColor: category === cat ? C.brand : "#f1f5f9",
                      }}
                    >
                      <T size={12} style={{ color: category === cat ? "#fff" : C.text, fontWeight: "600" }}>
                        {cat === "INTEGRATIONS" ? "Connect" : cat[0] + cat.slice(1).toLowerCase()}
                      </T>
                    </Pressable>
                  ))}
                </View>
                <T muted size={12} style={{ marginBottom: 6 }}>Priority</T>
                <Segmented
                  value={priority}
                  onChange={setPriority}
                  options={[
                    ["LOW", "Low"],
                    ["MEDIUM", "Medium"],
                    ["HIGH", "High"],
                    ["URGENT", "Urgent"],
                  ]}
                />
                <View style={{ height: 12 }} />
                <Input label="Describe your issue *" value={description} onChangeText={setDescription} multiline style={{ minHeight: 96, textAlignVertical: "top" }} placeholder="Tell us what happened..." />
                <Input label="Screenshot URL (optional)" value={attachmentUrl} onChangeText={setAttachmentUrl} autoCapitalize="none" placeholder="https://..." />
                <Button title="Submit ticket" onPress={submit} loading={busy} disabled={subject.trim().length < 3 || description.trim().length < 5} />
              </Card>
            )}

            {data.length > 0 && (
              <>
                <TextInput
                  value={ticketQuery}
                  onChangeText={setTicketQuery}
                  placeholder="🔍 Search ticket # or subject"
                  placeholderTextColor={C.faint}
                  style={s.input}
                />
                <Segmented
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    ["ALL", "All"],
                    ["ACTIVE", "Active"],
                    ["AWAITING_REPLY", awaitingCount > 0 ? `Reply (${awaitingCount})` : "Needs Reply"],
                    ["CLOSED", "Closed"],
                  ]}
                />
              </>
            )}

            {filtered.length === 0 ? (
              <EmptyState
                icon="🛟"
                title={data.length === 0 ? "No support tickets yet" : "No tickets in this filter"}
                subtitle={data.length === 0 ? "Need help connecting Google, Instagram, or billing? Raise a ticket anytime." : "Try switching the status filter or search query."}
                action={data.length === 0 ? { label: "+ New ticket", onPress: () => setCreating(true) } : undefined}
              />
            ) : (
              filtered.map((t) => {
                const st = statusBadgeStyle(t.status);
                return (
                  <Pressable key={t.id} onPress={() => setSelectedId(t.id)}>
                    <Card style={{ gap: 6 }}>
                      <View style={s.between}>
                        <Badge text={t.ticketNumber} color={C.brandDark} bg={C.brandSoft} />
                        <Badge text={t.status.replace(/_/g, " ")} color={st.color} bg={st.bg} />
                      </View>
                      <T bold size={15}>{t.subject}</T>
                      {t.lastMessage ? (
                        <Text numberOfLines={1} style={{ color: C.muted, fontSize: 12 }}>
                          {t.lastMessage.isAdmin ? "Support: " : "You: "}
                          {t.lastMessage.body}
                        </Text>
                      ) : null}
                      <T muted size={12}>
                        {t.category}
                        {t.responseTargetLabel ? ` · Target ${t.responseTargetLabel}` : ""} · {t.publicMessageCount ?? t._count?.messages ?? 1} msg · {timeAgo(t.updatedAt)}
                      </T>
                    </Card>
                  </Pressable>
                );
              })
            )}
          </>
        )
      )}

      {view === "kb" && (
        kbRes.error ? (
          <ErrorBox message={kbRes.error} onRetry={kbRes.reload} />
        ) : !kbRes.data ? (
          <Loading />
        ) : (
          <>
            <TextInput
              value={kbSearch}
              onChangeText={setKbSearch}
              placeholder="🔍 Search help articles..."
              placeholderTextColor={C.faint}
              style={s.input}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Pressable
                onPress={() => setKbCategory("ALL")}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: kbCategory === "ALL" ? C.ink : "#fff", borderWidth: 1, borderColor: kbCategory === "ALL" ? C.ink : C.border }}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: kbCategory === "ALL" ? "#fff" : C.muted }}>All</Text>
              </Pressable>
              {kbRes.data.categories.map((cat) => (
                <Pressable
                  key={cat.id}
                  onPress={() => setKbCategory(cat.id)}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: kbCategory === cat.id ? C.ink : "#fff", borderWidth: 1, borderColor: kbCategory === cat.id ? C.ink : C.border }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: kbCategory === cat.id ? "#fff" : C.muted }}>
                    {cat.label} ({cat.count})
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {kbRes.data.articles.length === 0 ? (
              <EmptyState icon="📚" title="No articles found" subtitle="Try a different keyword or category." />
            ) : (
              kbRes.data.articles.map((art) => {
                const open = expandedSlug === art.slug;
                return (
                  <Card key={art.slug} style={{ gap: 6 }}>
                    <Pressable onPress={() => setExpandedSlug(open ? null : art.slug)} style={{ gap: 4 }}>
                      <View style={s.between}>
                        <Badge text={art.category} color={C.brandDark} bg={C.brandSoft} />
                        <T muted size={11}>{art.readMinutes} min read</T>
                      </View>
                      <T bold size={15}>{art.title}</T>
                      <T muted size={12}>{art.summary}</T>
                    </Pressable>
                    {open && (
                      <View style={{ marginTop: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 10 }}>
                        <T size={13} style={{ lineHeight: 20 }}>{art.body}</T>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <Button small variant="secondary" title={`👍 Helpful (${art.helpfulYes})`} onPress={() => sendKbFeedback(art.slug, true)} style={{ flex: 1 }} />
                          <Button small variant="secondary" title={`👎 (${art.helpfulNo})`} onPress={() => sendKbFeedback(art.slug, false)} />
                        </View>
                      </View>
                    )}
                  </Card>
                );
              })
            )}
          </>
        )
      )}

      {view === "updates" && (
        updatesRes.error ? (
          <ErrorBox message={updatesRes.error} onRetry={updatesRes.reload} />
        ) : !updatesRes.data ? (
          <Loading />
        ) : (
          <>
            {updatesRes.data.maintenance?.active && (
              <Card style={{ backgroundColor: "#fef3c7", borderColor: "#fde68a", gap: 4 }}>
                <T bold style={{ color: "#92400e" }}>Scheduled Maintenance</T>
                <T size={13} style={{ color: "#78350f" }}>{updatesRes.data.maintenance.message}</T>
              </Card>
            )}
            {(updatesRes.data.announcements ?? []).length > 0 && (
              <Card style={{ gap: 10 }}>
                <T bold size={15}>Announcements</T>
                {updatesRes.data.announcements.map((a, i) => (
                  <View key={a.id} style={{ paddingTop: i ? 8 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9", gap: 2 }}>
                    <T bold size={13}>{a.title}</T>
                    <T muted size={12}>{a.body}</T>
                  </View>
                ))}
              </Card>
            )}
            <Card style={{ gap: 10 }}>
              <T bold size={15}>Latest Product Updates</T>
              {(updatesRes.data.changelog ?? []).length === 0 ? (
                <T muted size={13}>You're on the latest release — no recent notes posted.</T>
              ) : (
                updatesRes.data.changelog.map((c, i) => (
                  <View key={c.id} style={{ paddingTop: i ? 8 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9", gap: 2 }}>
                    <View style={s.between}>
                      <Badge text={c.version} color={C.brandDark} bg={C.brandSoft} />
                      {c.releasedAt && <T muted size={11}>{timeAgo(c.releasedAt)}</T>}
                    </View>
                    <T bold size={13} style={{ marginTop: 2 }}>{c.title}</T>
                    <T muted size={12}>{c.summary}</T>
                  </View>
                ))
              )}
            </Card>
          </>
        )
      )}
    </ScrollView>
  );
}
