import { useEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { API_URL, api, post, put, useApi } from "../api";

/** Khata / GST billing come back with EXPO_PUBLIC_BUSINESS_TOOLS=true. */
const BUSINESS_TOOLS = process.env.EXPO_PUBLIC_BUSINESS_TOOLS === "true";
import { useAuth, useNav } from "../context";
import { prettyPhone, rupees, timeAgo } from "../format";
import { WORKSPACE_ROLE_META, resolveWorkspaceRole, type WorkspacePermission } from "../rbac";
import type { AutomationRule, Order, Product } from "../types";
import { Badge, Button, C, Card, EmptyState, ErrorBox, Input, Loading, Segmented, T, s, useToast } from "../ui";

async function shareStore(toast: (m: string, e?: boolean) => void) {
  try {
    const store = await api<{ waShare: string }>("/store");
    await Linking.openURL(store.waShare);
  } catch (e) {
    toast((e as Error).message, true);
  }
}

export function MoreScreen() {
  const nav = useNav();
  const toast = useToast();
  const { business, businesses, user, workspaceRole, can, logout, switchBusiness } = useAuth();
  const [switching, setSwitching] = useState(false);
  const roleMeta = WORKSPACE_ROLE_META[workspaceRole];
  const canBilling = can("workspace.billing");

  async function onSwitch(id: string) {
    if (id === business?.id || switching) return;
    setSwitching(true);
    try {
      await switchBusiness(id);
      nav.refresh();
      const target = businesses.find((x) => x.id === id);
      const targetRole = WORKSPACE_ROLE_META[resolveWorkspaceRole(target?.workspaceRole)].label;
      toast(target ? `Switched to ${target.name} (${targetRole})` : "Business switched");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSwitching(false);
    }
  }

  const allItems: { icon: string; title: string; sub: string; permission?: WorkspacePermission; allowViewer?: boolean; onPress: () => void }[] = [
    { icon: "📊", title: "Google Score Audit", sub: "Check your 0–100% Google Maps profile health", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "googleAudit" }) },
    { icon: "🗝️", title: "SEO Keywords & Rank", sub: "Track local Google search rankings with AI", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "keywords" }) },
    { icon: "🏆", title: "Competitor Analysis", sub: "Compare ratings, reviews & photos nearby", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "competitors" }) },
    { icon: "🗺️", title: "Geo-Grid Heatmap", sub: "Multi-point local rank matrix & SoLV %", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "geoGrid" }) },
    { icon: "💳", title: "Billing & AI Credits", sub: `${business?.aiCredits ?? 0} credits available · plans & usage`, permission: "workspace.billing", onPress: () => nav.push({ name: "billing" }) },
    { icon: "🛡️", title: "Security & Active Devices", sub: "Manage signed-in devices & security activity", onPress: () => nav.push({ name: "security" }) },
    { icon: "🛟", title: "Help & Support", sub: "Raise a ticket or track existing issues", onPress: () => nav.push({ name: "support" }) },
    { icon: "💬", title: "Inbox (WhatsApp & CRM)", sub: "2-way chats, AI smart replies & lead pipeline", onPress: () => nav.push({ name: "inbox" }) },
    { icon: "📣", title: "WhatsApp offer", sub: "Send offers & festival wishes to customers", permission: "workspace.marketing.manage", onPress: () => nav.push({ name: "campaign" }) },
    { icon: "👥", title: "Customers", sub: "Your contacts for offers and review requests", permission: "workspace.operations.write", allowViewer: true, onPress: () => nav.push({ name: "customers" }) },
    { icon: "🎨", title: "AI posts & festival calendar", sub: "Write festival / offer posts with AI", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "aiPosts" }) },
    { icon: "🖼️", title: "Poster Studio", sub: "Render branded posters & share to WhatsApp", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "posterStudio" }) },
    { icon: "📲", title: "QR Review Standee", sub: "1-tap standee preview & WhatsApp review link", permission: "workspace.marketing.manage", allowViewer: true, onPress: () => nav.push({ name: "reviewQrStandee" }) },
    { icon: "🌐", title: "Share my website", sub: `/s/${business?.storeSlug}`, permission: "workspace.marketing.manage", allowViewer: true, onPress: () => shareStore(toast) },
    { icon: "📦", title: "Products", sub: "Items and prices on your website", permission: "workspace.operations.write", allowViewer: true, onPress: () => nav.push({ name: "products" }) },
    { icon: "🛒", title: "Website orders", sub: "Orders from your website", permission: "workspace.operations.write", allowViewer: true, onPress: () => nav.push({ name: "orders" }) },
    { icon: "⚙️", title: "Marketing settings", sub: "AI agent, daily report, auto-replies", permission: "workspace.marketing.manage", onPress: () => nav.push({ name: "automation" }) },
    ...(BUSINESS_TOOLS
      ? [
          { icon: "📒", title: "Khata", sub: "Udhaar and payments", permission: "workspace.operations.write" as const, allowViewer: true, onPress: () => nav.push({ name: "khata" as const }) },
          { icon: "🧾", title: "Bills (GST)", sub: "GST invoices", permission: "workspace.operations.write" as const, allowViewer: true, onPress: () => nav.push({ name: "bills" as const }) },
        ]
      : []),
  ];
  const items = allItems.filter((it) => !it.permission || can(it.permission) || (it.allowViewer && workspaceRole === "VIEWER"));
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={[s.h1, { marginBottom: 14 }]}>More</Text>
      <Card style={{ marginBottom: 14, backgroundColor: C.ink, borderColor: C.ink }}>
        <View style={s.between}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 17 }}>{business?.name}</Text>
              <Badge text={roleMeta.label} color={roleMeta.color} bg={roleMeta.bg} />
            </View>
            <Text style={{ color: "#ffffffaa", fontSize: 13, marginTop: 2 }}>{user?.phone ? prettyPhone(user.phone) : user?.email ?? ""}</Text>
            {business?.gstin && (
              <Text style={{ color: "#ffffff88", fontSize: 11, marginTop: 2 }}>GSTIN {business.gstin}</Text>
            )}
          </View>
          <Pressable
            disabled={!canBilling}
            onPress={() => canBilling && nav.push({ name: "billing" })}
            style={{ backgroundColor: C.brand, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, opacity: canBilling ? 1 : 0.85 }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>⚡ {business?.aiCredits ?? 0} credits</Text>
          </Pressable>
        </View>
        {businesses.length > 1 && (
          <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#ffffff1f", gap: 6 }}>
            <Text style={{ color: C.teal, fontSize: 11, fontWeight: "800" }}>SWITCH BUSINESS ({businesses.length})</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {businesses.map((b) => {
                const active = b.id === business?.id;
                const bRole = resolveWorkspaceRole(b.workspaceRole);
                const bRoleLabel = WORKSPACE_ROLE_META[bRole].label;
                return (
                  <Pressable
                    key={b.id}
                    onPress={() => onSwitch(b.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: active ? C.teal : "#ffffff1a",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Text style={{ color: active ? C.ink : "#fff", fontWeight: "700", fontSize: 12 }}>{b.name}</Text>
                    <Text style={{ color: active ? "#0f172a99" : "#ffffff99", fontWeight: "700", fontSize: 10 }}>· {bRoleLabel}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
      </Card>
      <Card style={{ paddingVertical: 4 }}>
        {items.map((it, i) => (
          <Pressable key={it.title} onPress={it.onPress} style={({ pressed }) => [s.row, { gap: 14, paddingVertical: 14, opacity: pressed ? 0.6 : 1, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9" }]}>
            <Text style={{ fontSize: 22 }}>{it.icon}</Text>
            <View style={{ flex: 1 }}>
              <T bold>{it.title}</T>
              <T muted size={12}>
                {it.sub}
              </T>
            </View>
            <T muted>›</T>
          </Pressable>
        ))}
      </Card>
      <T muted size={12} style={{ marginTop: 16, textAlign: "center" }}>
        Google Post, Google Media, competitors, keywords and the poster maker are in the DEPIORO AI web app.
      </T>
      <T muted size={11} style={{ marginTop: 4, textAlign: "center" }}>
        Server: {API_URL}
      </T>
      <Button title="Log out" variant="secondary" onPress={logout} style={{ marginTop: 16 }} />
    </ScrollView>
  );
}

interface BillingPlan {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyCredits: number;
  maxBusinesses: number;
  features: string[];
}
interface BillingOverview {
  aiCredits: number;
  subscription: { status: string; billingCycle: string; currentPeriodEnd: string; plan: BillingPlan } | null;
  payments?: { id: string; invoiceNumber: string | null; amount: number; status: string; notes: string | null; createdAt: string }[];
  ledger: { id: string; delta: number; balanceAfter: number; reason: string; createdAt: string }[];
  creditCosts: Record<string, number>;
}
interface PortalSnapResp {
  snapshot: {
    healthScore: number;
    statusLabel: "HEALTHY" | "ATTENTION" | "ACTION_REQUIRED";
    attentionReasons: string[];
    referralCode: string;
    paidInvoicesCount: number;
  };
}

export function BillingScreen() {
  const nav = useNav();
  const toast = useToast();
  const { can } = useAuth();
  const canBilling = can("workspace.billing");
  const overview = useApi<BillingOverview>("/billing/overview", nav.version);
  const plans = useApi<BillingPlan[]>("/billing/plans", nav.version);
  const portal = useApi<PortalSnapResp>("/billing/portal", nav.version);

  const [cycle, setCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [promoCode, setPromoCode] = useState("");
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);

  if (overview.error) return <ErrorBox message={overview.error} onRetry={overview.reload} />;
  if (!overview.data || !plans.data) return <Loading />;

  const sub = overview.data.subscription;
  const snap = portal.data?.snapshot;

  async function refreshBilling() {
    overview.reload();
    portal.reload();
    nav.refresh();
  }

  async function handleSelectPlan(p: BillingPlan) {
    if (!canBilling) return;
    setBusyPlan(p.code);
    try {
      const res = await post<{ free: boolean; sandbox?: boolean; orderId?: string }>("/billing/subscribe", {
        planCode: p.code,
        billingCycle: cycle,
      });
      if (res.free) {
        toast(`Switched to ${p.name} plan`);
        await refreshBilling();
        return;
      }
      if (res.sandbox && res.orderId) {
        await post("/billing/verify", {
          razorpay_order_id: res.orderId,
          razorpay_payment_id: `pay_mob_sbx_${Date.now()}`,
          razorpay_signature: `sig_mob_sbx_${Date.now()}`,
          planCode: p.code,
          billingCycle: cycle,
        });
        toast(`${p.name} (${cycle}) activated via mobile checkout!`);
        await refreshBilling();
        return;
      }
      toast("Order created — complete live Razorpay payment on Web.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusyPlan(null);
    }
  }

  async function handleRedeemPromo() {
    if (!promoCode.trim()) return;
    setPromoBusy(true);
    setPromoMsg(null);
    try {
      const res = await post<{ ok: boolean; result: { summary: string } }>("/billing/promos/redeem", {
        code: promoCode.trim(),
        planCode: sub?.plan.code ?? "FREE",
        billingCycle: cycle,
      });
      setPromoMsg(res.result.summary);
      toast(res.result.summary);
      setPromoCode("");
      await refreshBilling();
    } catch (e) {
      setPromoMsg((e as Error).message);
      toast((e as Error).message, true);
    } finally {
      setPromoBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }} refreshControl={<RefreshControl refreshing={overview.loading} onRefresh={refreshBilling} />}>
      <View style={{ backgroundColor: C.ink, borderRadius: 22, padding: 18, gap: 6 }}>
        <View style={s.between}>
          <Text style={{ color: C.teal, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 }}>AI CREDITS BALANCE</Text>
          {snap && (
            <Badge
              text={`Health ${snap.healthScore}/100`}
              color="#fff"
              bg={snap.statusLabel === "HEALTHY" ? "#059669" : snap.statusLabel === "ATTENTION" ? "#d97706" : "#dc2626"}
            />
          )}
        </View>
        <Text style={{ color: "#fff", fontSize: 36, fontWeight: "900" }}>{overview.data.aiCredits} credits</Text>
        <Text style={{ color: "#ffffffb3", fontSize: 13 }}>
          {sub ? `${sub.plan.name} plan (${sub.billingCycle.toLowerCase()}) · ${sub.status}` : "Free tier"}
        </Text>
        {snap?.referralCode && (
          <Text style={{ color: "#a5b4fc", fontSize: 12, marginTop: 4 }}>
            Referral code: {snap.referralCode} · {snap.paidInvoicesCount} paid invoice(s)
          </Text>
        )}
      </View>

      <Card>
        <View style={[s.between, { marginBottom: 10 }]}>
          <T bold size={16}>
            Plans & Mobile Checkout
          </T>
        </View>
        <Segmented
          value={cycle}
          onChange={setCycle}
          options={[
            ["MONTHLY", "Monthly"],
            ["ANNUAL", "Annual (-17%)"],
          ]}
        />
        <View style={{ gap: 10, marginTop: 12 }}>
          {plans.data.map((p) => {
            const current = sub?.plan.code === p.code && (p.code === "FREE" || sub?.billingCycle === cycle);
            const price = cycle === "ANNUAL" ? p.annualPrice : p.monthlyPrice;
            return (
              <View key={p.id} style={{ borderWidth: 1, borderColor: current ? C.brand : C.border, backgroundColor: current ? C.brandSoft : "#fff", borderRadius: 14, padding: 12, gap: 6 }}>
                <View style={s.between}>
                  <T bold size={15}>
                    {p.name}
                  </T>
                  {current ? (
                    <Badge text="Current" color="#fff" bg={C.brand} />
                  ) : (
                    <T bold>{price === 0 ? "Free" : `${rupees(price)}/${cycle === "ANNUAL" ? "yr" : "mo"}`}</T>
                  )}
                </View>
                <T muted size={12}>
                  {p.monthlyCredits} AI credits / month · up to {p.maxBusinesses} business{p.maxBusinesses > 1 ? "es" : ""}
                </T>
                {!current && canBilling && (
                  <Button
                    small
                    title={price === 0 ? "Switch to Free" : "Activate Plan"}
                    loading={busyPlan === p.code}
                    disabled={busyPlan !== null}
                    onPress={() => handleSelectPlan(p)}
                    style={{ marginTop: 4 }}
                  />
                )}
              </View>
            );
          })}
        </View>
      </Card>

      <Card style={{ gap: 8 }}>
        <T bold size={16}>
          Promo Code
        </T>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput
            value={promoCode}
            onChangeText={(t) => setPromoCode(t.toUpperCase())}
            placeholder="WELCOME20 or BONUS150"
            placeholderTextColor={C.faint}
            autoCapitalize="characters"
            style={[s.input, { flex: 1, marginBottom: 0 }]}
          />
          <Button small title="Redeem" loading={promoBusy} disabled={!canBilling || !promoCode.trim()} onPress={handleRedeemPromo} />
        </View>
        {promoMsg && (
          <T size={12} style={{ color: C.brandDark }}>
            {promoMsg}
          </T>
        )}
      </Card>

      <Card>
        <T bold size={16} style={{ marginBottom: 8 }}>
          Recent credit activity
        </T>
        {overview.data.ledger.length === 0 ? (
          <T muted size={13}>
            No credit transactions yet.
          </T>
        ) : (
          overview.data.ledger.slice(0, 12).map((l, i) => (
            <View key={l.id} style={[s.between, { paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9" }]}>
              <View style={{ flex: 1 }}>
                <T bold size={13}>
                  {l.reason.replace(/_/g, " ")}
                </T>
                <T muted size={11}>
                  {timeAgo(l.createdAt)} · Balance {l.balanceAfter}
                </T>
              </View>
              <T bold style={{ color: l.delta >= 0 ? C.got : C.gave }}>
                {l.delta >= 0 ? `+${l.delta}` : l.delta}
              </T>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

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
  firstAdminReplyAt?: string | null;
  lastMessage?: { body: string; isAdmin: boolean; createdAt: string } | null;
  _count?: { messages: number };
  messages?: SupportMessage[];
}

function statusBadgeStyle(status: string): { color: string; bg: string } {
  if (status === "WAITING_FOR_CUSTOMER") return { color: "#b45309", bg: "#fef3c7" };
  if (status === "OPEN") return { color: "#1d4ed8", bg: "#eff6ff" };
  if (status === "IN_PROGRESS") return { color: C.amber, bg: C.amberSoft };
  if (status === "RESOLVED") return { color: C.got, bg: "#ecfdf5" };
  return { color: C.muted, bg: "#f1f5f9" };
}

export function SupportScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Ticket[]>("/support/tickets", nav.version);
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "AWAITING_REPLY" | "CLOSED">("ALL");

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<"GENERAL" | "BILLING" | "INTEGRATIONS" | "BUG" | "FEATURE">("GENERAL");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const detail = useApi<Ticket>(selectedId ? `/support/tickets/${selectedId}` : "", nav.version);

  async function submit() {
    setBusy(true);
    try {
      const created = await post<Ticket>("/support/tickets", {
        subject: subject.trim(),
        category,
        priority,
        description: description.trim(),
      });
      toast("Support ticket created ✅");
      setSubject("");
      setDescription("");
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
      await post(`/support/tickets/${selectedId}/messages`, { body: replyText.trim() });
      setReplyText("");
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
          <T bold size={17} style={{ marginTop: 4 }}>
            {t.subject}
          </T>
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
                <T muted size={11}>
                  {timeAgo(m.createdAt)}
                </T>
              </View>
              <T size={14} style={{ lineHeight: 20 }}>
                {m.body}
              </T>
              {m.attachmentUrl ? (
                <T size={11} style={{ color: C.brandDark, marginTop: 4 }}>
                  📎 {m.attachmentName || "Attachment"}
                </T>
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

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const awaitingCount = data.filter((t) => t.status === "WAITING_FOR_CUSTOMER").length;
  const filtered = data.filter((t) => {
    if (statusFilter === "ACTIVE" && (t.status === "RESOLVED" || t.status === "CLOSED")) return false;
    if (statusFilter === "AWAITING_REPLY" && t.status !== "WAITING_FOR_CUSTOMER") return false;
    if (statusFilter === "CLOSED" && t.status !== "RESOLVED" && t.status !== "CLOSED") return false;
    return true;
  });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      <View style={s.between}>
        <Text style={s.h1}>Help & Support</Text>
        <Button small title={creating ? "Close" : "+ New ticket"} variant={creating ? "secondary" : "primary"} onPress={() => setCreating(!creating)} />
      </View>

      {creating && (
        <Card>
          <Input label="Subject *" value={subject} onChangeText={setSubject} placeholder="e.g. Google Business connection help" />
          <T muted size={12} style={{ marginBottom: 6 }}>
            Category
          </T>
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
          <T muted size={12} style={{ marginBottom: 6 }}>
            Priority
          </T>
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
          <Button title="Submit ticket" onPress={submit} loading={busy} disabled={subject.trim().length < 3 || description.trim().length < 5} />
        </Card>
      )}

      {data.length > 0 && (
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
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon="🛟"
          title={data.length === 0 ? "No support tickets yet" : "No tickets in this filter"}
          subtitle={data.length === 0 ? "Need help connecting Google, Instagram, or billing? Raise a ticket anytime." : "Try switching the status filter above."}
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
                <T bold size={15}>
                  {t.subject}
                </T>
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
    </ScrollView>
  );
}

const ORDER_STATUS: Record<Order["status"], { text: string; color: string; bg: string; next?: Order["status"] }> = {
  NEW: { text: "New", color: C.amber, bg: C.amberSoft, next: "ACCEPTED" },
  ACCEPTED: { text: "Accepted", color: "#1d4ed8", bg: "#eff6ff", next: "READY" },
  READY: { text: "Ready", color: C.brand, bg: C.brandSoft, next: "DELIVERED" },
  DELIVERED: { text: "Delivered", color: C.got, bg: "#ecfdf5" },
  CANCELLED: { text: "Cancelled", color: C.muted, bg: "#f1f5f9" },
};

export function OrdersScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Order[]>("/orders", nav.version);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(o: Order, kind: "next" | "bill") {
    setBusy(o.id + kind);
    try {
      if (kind === "next") {
        const next = ORDER_STATUS[o.status].next!;
        await put(`/orders/${o.id}/status`, { status: next });
        toast(`Order ${ORDER_STATUS[next].text.toLowerCase()}, customer notified`);
      } else {
        const inv = await post<{ id: string; number: string }>(`/orders/${o.id}/invoice`, { paid: true });
        toast(`Bill ${inv.number} created`);
      }
      nav.refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      <Text style={s.h1}>Online orders</Text>
      {data.length === 0 && <EmptyState icon="🛒" title="No orders yet" subtitle="Share your website link on WhatsApp to start receiving orders." />}
      {data.map((o) => {
        const st = ORDER_STATUS[o.status];
        return (
          <Card key={o.id}>
            <View style={s.between}>
              <View style={[s.row, { gap: 8 }]}>
                <T bold size={16}>
                  #{o.number}
                </T>
                <Badge text={st.text} color={st.color} bg={st.bg} />
              </View>
              <T bold size={16}>
                {rupees(o.total)}
              </T>
            </View>
            <T style={{ marginTop: 6 }} bold>
              {o.customerName}
            </T>
            <T muted size={12}>
              {prettyPhone(o.customerPhone)} · {timeAgo(o.createdAt)}
            </T>
            {o.address && (
              <T muted size={12}>
                📍 {o.address}
              </T>
            )}
            <View style={{ marginTop: 8 }}>
              {o.items.map((it) => (
                <T key={it.id} size={13}>
                  {it.qty} × {it.name}
                </T>
              ))}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {st.next && <Button small title={`Mark ${ORDER_STATUS[st.next].text.toLowerCase()}`} loading={busy === o.id + "next"} onPress={() => act(o, "next")} />}
              {o.invoice ? (
                <Button small variant="secondary" title={`Bill ${o.invoice.number}`} onPress={() => nav.push({ name: "bill", id: o.invoice!.id })} />
              ) : (
                o.status !== "CANCELLED" && <Button small variant="secondary" title="Create bill" loading={busy === o.id + "bill"} onPress={() => act(o, "bill")} />
              )}
              <Button small variant="ghost" title="Chat" onPress={() => Linking.openURL(`https://wa.me/${o.customerPhone.replace(/\D/g, "")}`)} />
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

export function ProductsScreen() {
  const nav = useNav();
  const toast = useToast();
  const [q, setQ] = useState("");
  const { data, loading, error, reload } = useApi<Product[]>(`/products?q=${encodeURIComponent(q)}`, nav.version);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", price: "", gstRate: "0", stock: "" });
  async function add() {
    try {
      await post("/products", { name: f.name, price: Math.round(Number(f.price) * 100), gstRate: Number(f.gstRate), stock: f.stock ? Number(f.stock) : null });
      toast("Product added");
      setF({ name: "", price: "", gstRate: "0", stock: "" });
      setAdding(false);
      nav.refresh();
    } catch (e) {
      toast((e as Error).message, true);
    }
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      <View style={[s.between, { marginBottom: 12 }]}>
        <Text style={s.h1}>Products</Text>
        <Button small title={adding ? "Close" : "+ Add"} variant={adding ? "secondary" : "primary"} onPress={() => setAdding(!adding)} />
      </View>
      {adding && (
        <Card style={{ marginBottom: 12 }}>
          <Input label="Name" value={f.name} onChangeText={(name) => setF({ ...f, name })} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Input label="Price ₹ (before GST)" keyboardType="decimal-pad" value={f.price} onChangeText={(price) => setF({ ...f, price })} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Stock" keyboardType="number-pad" value={f.stock} onChangeText={(stock) => setF({ ...f, stock })} />
            </View>
          </View>
          <T muted size={12} style={{ marginBottom: 6 }}>
            GST rate
          </T>
          <Segmented
            value={f.gstRate}
            onChange={(gstRate) => setF({ ...f, gstRate })}
            options={[
              ["0", "0%"],
              ["5", "5%"],
              ["18", "18%"],
              ["40", "40%"],
            ]}
          />
          <Button title="Save product" onPress={add} disabled={!f.name || !f.price} style={{ marginTop: 12 }} />
        </Card>
      )}
      <TextInput placeholder="🔍  Search products" placeholderTextColor={C.faint} value={q} onChangeText={setQ} style={[s.input, { marginBottom: 12 }]} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      <Card style={{ paddingVertical: 4 }}>
        {(data ?? []).length === 0 ? (
          <T muted style={{ paddingVertical: 16, textAlign: "center" }}>
            No products added yet.
          </T>
        ) : (
          (data ?? []).map((p, i) => (
            <View key={p.id} style={[s.between, { paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9" }]}>
              <View style={{ flex: 1 }}>
                <T bold>{p.name}</T>
                <T muted size={12}>
                  GST {p.gstRate}% {p.stock != null ? `· Stock ${p.stock}` : ""}
                </T>
              </View>
              <T bold>
                {rupees(p.price)}/{p.unit}
              </T>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

export function CampaignScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data: templates } = useApi<{ id: string; title: string; message: string }[]>("/campaigns/templates");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"WHATSAPP" | "CALL">("WHATSAPP");
  const [audience, setAudience] = useState<"ALL" | "DUE">("ALL");
  const [preview, setPreview] = useState<{ count: number; sample: string | null } | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (message.length < 5) return setPreview(null);
    const t = setTimeout(() => {
      post<{ count: number; sample: string | null }>("/campaigns/preview", { message, audience, channel })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 400);
    return () => clearTimeout(t);
  }, [message, audience, channel]);

  async function send() {
    setSending(true);
    try {
      const c = await post<{ sentCount: number; failedCount: number }>("/campaigns", { name: name || "Mobile campaign", message, channel, audience, sendNow: true });
      toast(`Sent to ${c.sentCount} customers ✅`);
      nav.pop();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSending(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
      <Text style={[s.h1, { marginBottom: 4 }]}>Send offer</Text>
      <T muted size={13} style={{ marginBottom: 14 }}>
        1. Choose audience → 2. Pick or write message → 3. Preview & send
      </T>
      <T bold size={13} style={{ marginBottom: 8 }}>
        Quick templates
      </T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        {templates?.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => {
              setMessage(t.message);
              setName(t.title);
            }}
            style={{ borderWidth: 1, borderColor: name === t.title ? C.brand : C.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: name === t.title ? C.brandSoft : "#fff" }}
          >
            <T size={13} style={{ color: name === t.title ? C.brandDark : C.text, fontWeight: "600" }}>
              {t.title}
            </T>
          </Pressable>
        ))}
      </View>
      <T bold size={13} style={{ marginBottom: 6 }}>
        1. Channel & Audience
      </T>
      <Segmented
        value={channel}
        onChange={setChannel}
        options={[
          ["WHATSAPP", "WhatsApp"],
          ["CALL", "Voice call"],
        ]}
      />
      <View style={{ height: 10 }} />
      <Segmented
        value={audience}
        onChange={setAudience}
        options={[
          ["ALL", "All customers"],
          ["DUE", "With dues"],
        ]}
      />
      <View style={{ height: 14 }} />
      <Input label="2. Message ({name}, {business}, {balance}, {store})" value={message} onChangeText={setMessage} multiline style={{ minHeight: 120, textAlignVertical: "top" }} />
      {preview && (
        <Card style={{ backgroundColor: C.brandSoft, borderColor: "#d8ccff", marginBottom: 12 }}>
          <T bold size={12} style={{ color: C.brandDark, marginBottom: 4 }}>
            3. Preview · {preview.count} customer{preview.count === 1 ? "" : "s"}
          </T>
          <T size={13}>{preview.sample}</T>
        </Card>
      )}
      <Button title={`Send now to ${preview?.count ?? 0}`} onPress={send} loading={sending} disabled={!preview?.count} />
    </ScrollView>
  );
}

export function AutomationScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data, error, reload, setData } = useApi<{ rules: AutomationRule[]; providers: { whatsapp: string; voice: string } }>("/automations", nav.version);
  const reportPreview = useApi<{ text: string }>("/ai/report/preview", nav.version);
  const [running, setRunning] = useState(false);
  const [sendingReport, setSendingReport] = useState(false);

  async function toggle(rule: AutomationRule, enabled: boolean) {
    setData((d) => (d ? { ...d, rules: d.rules.map((r) => (r.id === rule.id ? { ...r, enabled } : r)) } : d));
    try {
      await put(`/automations/${rule.type}`, { enabled });
    } catch (e) {
      toast((e as Error).message, true);
      reload();
    }
  }
  async function runNow() {
    setRunning(true);
    try {
      const r = await post<{ checked: number; whatsapp: number; calls: number }>("/automations/PAYMENT_REMINDER/run");
      toast(`${r.checked} checked: ${r.whatsapp} WhatsApp, ${r.calls} calls`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setRunning(false);
    }
  }
  async function sendReportNow() {
    setSendingReport(true);
    try {
      await post("/ai/report/send");
      toast("Daily WhatsApp report sent ✅");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSendingReport(false);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const testMode = data.providers.whatsapp === "mock" || data.providers.voice === "mock";
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}>
      <Text style={s.h1}>Marketing settings</Text>
      {testMode && (
        <Card style={{ backgroundColor: C.amberSoft, borderColor: "#fde68a" }}>
          <T size={13} style={{ color: C.amber }}>
            Test mode: WhatsApp ({data.providers.whatsapp}) and calls ({data.providers.voice}) are logged, not delivered. Add API keys in server/.env to go live.
          </T>
        </Card>
      )}
      {data.rules.map((r) => (
        <Card key={r.id}>
          <View style={[s.between, { gap: 12 }]}>
            <View style={{ flex: 1 }}>
              <T bold>{r.title}</T>
              <T muted size={12} style={{ marginTop: 2 }}>
                {r.description}
              </T>
            </View>
            <Switch value={r.enabled} onValueChange={(v) => toggle(r, v)} trackColor={{ true: C.brand, false: "#cbd5e1" }} thumbColor="#fff" />
          </View>
          {r.type === "PAYMENT_REMINDER" && <Button small variant="secondary" title="Run reminders now" loading={running} onPress={runNow} style={{ marginTop: 12, alignSelf: "flex-start" }} />}
        </Card>
      ))}
      <Card style={{ backgroundColor: C.ink, borderColor: C.ink, gap: 10 }}>
        <View style={s.between}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>Daily WhatsApp Report</Text>
          <Badge text="Preview" color={C.ink} bg={C.teal} />
        </View>
        <Text style={{ color: "#ffffffcc", fontSize: 13, lineHeight: 19 }}>
          {reportPreview.data?.text ?? "Loading today's WhatsApp report preview..."}
        </Text>
        <Button title="📲 Send Test Report on WhatsApp" variant="whatsapp" loading={sendingReport} onPress={sendReportNow} />
      </Card>
    </ScrollView>
  );
}
