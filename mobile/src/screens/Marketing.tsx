import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Share, Switch, Text, TextInput, View } from "react-native";
import { api, post, useApi } from "../api";
import { useAuth, useNav } from "../context";
import { initials, prettyPhone, timeAgo } from "../format";
import { Badge, Button, C, Card, EmptyState, ErrorBox, Input, Loading, Segmented, T, s, useToast } from "../ui";
import {
  applyReviewTemplate,
  draftReviewReplies,
  postReviewReplyToGoogle,
  requestReviewsOnWhatsApp,
  saveReviewReply,
  syncReviewsFromGoogle,
  type ReviewReplyTone,
  type ReviewTemplatesResponse,
} from "../reviews";
import { AiPostsScreen } from "./Ai";

type Section = "home" | "reviews" | "posts" | "chat";
interface AgentPost {
  id: string;
  headline: string;
  subtext: string;
  badge: string | null;
  caption: string;
  hashtags: string[];
  theme: string;
  approval: "PENDING" | "APPROVED" | "REJECTED";
  scheduledAt: string;
  forDate: string | null;
  kind: string;
}
interface AgentState {
  config: { enabled: boolean; autoPost: boolean; hour: number };
  next: AgentPost | null;
  upcoming: AgentPost[];
  pendingCount: number;
}
interface Overview {
  google: { score: number; label: string; change: number | null } | null;
  reviews: { total: number; pending: number; avgRating: number | null };
  keywords?: { total: number; top3: number; checked: number };
  competitors?: { count: number; ratingRank: number | null; sample: boolean } | null;
  postsLast30Days?: number;
}

// same four zones as the web meter; the zone name is always written next to the colour
const ZONES = [
  { to: 25, color: "#ef4444", soft: "#fee2e2", ink: "#b91c1c", label: "Poor" },
  { to: 50, color: "#f97316", soft: "#ffedd5", ink: "#c2410c", label: "Needs work" },
  { to: 75, color: "#eab308", soft: "#fef9c3", ink: "#854d0e", label: "Average" },
  { to: 100, color: "#16a34a", soft: "#dcfce7", ink: "#15803d", label: "Good" },
];
const zoneOf = (score: number) => ZONES.find((z) => score < z.to) ?? ZONES[ZONES.length - 1];

/** Four-zone score bar with a ring marker at the score. */
function ScoreMeter({ score, empty }: { score: number; empty: boolean }) {
  const zone = zoneOf(score);
  return (
    <View style={{ alignSelf: "stretch", marginTop: 14 }}>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {ZONES.map((z) => (
          <View key={z.to} style={{ flex: 1, height: 9, borderRadius: 999, backgroundColor: z.color, opacity: empty ? 0.25 : 1 }} />
        ))}
      </View>
      {!empty && (
        <View
          style={{ position: "absolute", top: -5, left: `${Math.max(2, Math.min(98, score))}%`, marginLeft: -9, width: 19, height: 19, borderRadius: 10, backgroundColor: "#fff", borderWidth: 4, borderColor: zone.color }}
        />
      )}
      <View style={[s.between, { marginTop: 6 }]}>
        <Text style={{ fontSize: 11, fontWeight: "800", color: "#ef4444" }}>0</Text>
        <Text style={{ fontSize: 11, fontWeight: "800", color: "#16a34a" }}>100</Text>
      </View>
    </View>
  );
}
interface Growth {
  done: number;
  actions: { key: string; title: string; done: boolean; progress: number; target: number }[];
}

const THEME_BG: Record<string, string> = { festive: "#ea580c", royal: "#7657F6", fresh: "#059669", night: "#10172D" };
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function PosterBlock({ p, small }: { p: AgentPost; small?: boolean }) {
  return (
    <View style={{ backgroundColor: THEME_BG[p.theme] ?? C.brand, padding: small ? 12 : 22, alignItems: "center", gap: 6, borderRadius: small ? 12 : 0, minHeight: small ? 0 : 180, justifyContent: "center" }}>
      {!!p.badge && <Badge text={p.badge} color={THEME_BG[p.theme] ?? C.brand} bg="#fde047" />}
      <Text style={{ color: "#fff", fontSize: small ? 15 : 24, fontWeight: "900", textAlign: "center" }} numberOfLines={3}>
        {p.headline}
      </Text>
      {!small && <Text style={{ color: "#ffffffdd", textAlign: "center" }}>{p.subtext}</Text>}
    </View>
  );
}

function useAgentActions(reload: () => void) {
  const toast = useToast();
  const nav = useNav();
  return {
    async accept(p: AgentPost) {
      try {
        await post(`/ai/agent/posts/${p.id}/approve`);
        toast("Approved ✅ (open it on the web app once to add the poster image for Instagram)");
        reload();
        nav.refresh();
      } catch (e) {
        toast((e as Error).message, true);
      }
    },
    async reject(p: AgentPost) {
      try {
        await post(`/ai/agent/posts/${p.id}/reject`);
        toast("Rejected. DEPIORO AI made a new post for that day");
        reload();
        nav.refresh();
      } catch (e) {
        toast((e as Error).message, true);
      }
    },
  };
}

export function MarketingHome() {
  const nav = useNav();
  const { user, business, refreshAuth } = useAuth();
  const onGo = (s: Section) => nav.setTab(s === "chat" ? "ai" : s === "home" ? "home" : s);
  const overview = useApi<Overview>("/ai/overview", nav.version);
  const agent = useApi<AgentState>("/ai/agent", nav.version);
  const growth = useApi<Growth>("/ai/growth", nav.version);
  const [showGoals, setShowGoals] = useState(false);
  const [more, setMore] = useState(false);
  const actions = useAgentActions(() => {
    agent.reload();
    growth.reload();
  });
  const reloadAll = () => {
    overview.reload();
    agent.reload();
    growth.reload();
    void refreshAuth().catch(() => {});
  };

  if (overview.error) return <ErrorBox message={overview.error} onRetry={reloadAll} />;
  if (!overview.data || !agent.data) return <Loading />;
  const g = overview.data.google;
  const next = agent.data.next;
  const week = agent.data.upcoming.slice(0, 7);

  const zone = zoneOf(g?.score ?? 0);
  const connections = [
    { label: "Google", done: Boolean(business?.gbpConnected) },
    { label: "Facebook", done: Boolean(business?.metaConnected && business?.metaPageId) },
    { label: "Instagram", done: Boolean(business?.metaConnected && business?.metaIgUserId) },
  ];
  const connected = connections.filter((x) => x.done).length;
  const alerts = overview.data.reviews.pending + agent.data.pendingCount;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32, gap: 14 }} refreshControl={<RefreshControl refreshing={overview.loading} onRefresh={reloadAll} />}>
      {/* header: business + AI credits + help + notifications */}
      <View style={[s.row, { backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 14, gap: 10 }]}>
        <View style={{ width: 42, height: 42, borderRadius: 21, padding: 2, backgroundColor: C.teal }}>
          <View style={{ flex: 1, borderRadius: 19, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontWeight: "900" }}>{initials(business?.name ?? "")}</Text>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }} numberOfLines={1}>
            {business?.name}
          </Text>
          <Text style={{ color: "#ffffff99", fontSize: 12 }} numberOfLines={1}>
            {user?.phone ? prettyPhone(user.phone) : user?.email ?? "DEPIORO AI"}
          </Text>
        </View>
        <Pressable onPress={() => nav.push({ name: "billing" })} style={{ backgroundColor: C.brand, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>⚡ {business?.aiCredits ?? 0}</Text>
        </Pressable>
        <Pressable onPress={() => nav.push({ name: "support" })} style={{ backgroundColor: "#ffffff1f", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>? Help</Text>
        </Pressable>
        <Pressable
          onPress={() => onGo(overview.data!.reviews.pending > 0 ? "reviews" : "posts")}
          accessibilityLabel={`Notifications: ${alerts}`}
          style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "#ffffff1f", alignItems: "center", justifyContent: "center" }}
        >
          <Text style={{ fontSize: 15 }}>🔔</Text>
          {alerts > 0 && (
            <View style={{ position: "absolute", top: -3, right: -3, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: "#ef4444", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}>
              <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}>{alerts}</Text>
            </View>
          )}
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        {/* Phase 1: 1-Tap Quick Actions Bar */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {(
            [
              { icon: "✨", label: "AI Post", onPress: () => onGo("posts") },
              { icon: "📣", label: "Send Offer", onPress: () => nav.push({ name: "campaign" }) },
              { icon: "💬", label: "Reply Reviews", onPress: () => onGo("reviews") },
              { icon: "📊", label: "Google Audit", onPress: () => nav.push({ name: "googleAudit" }) },
              { icon: "🗝️", label: "Keywords", onPress: () => nav.push({ name: "keywords" }) },
              { icon: "🏆", label: "Competitors", onPress: () => nav.push({ name: "competitors" }) },
              { icon: "🗺️", label: "Geo-Grid", onPress: () => nav.push({ name: "geoGrid" }) },
            ] as const
          ).map((q) => (
            <Pressable
              key={q.label}
              onPress={q.onPress}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: "#e8ebf2",
                borderRadius: 999,
                paddingHorizontal: 13,
                paddingVertical: 9,
              }}
            >
              <Text style={{ fontSize: 15 }}>{q.icon}</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: C.text }}>{q.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Phase 1: Today's 3 Guided Tasks ("Aaj ke 3 Kaam") */}
        <Card style={{ gap: 10 }}>
          <View style={s.between}>
            <View>
              <T bold size={16}>
                Aaj ke 3 Kaam
              </T>
              <T muted size={12}>
                Tap any step to grow your business today
              </T>
            </View>
            <Badge text="Daily Guide" color={C.brandDark} bg={C.brandSoft} />
          </View>
          {[
            {
              done: Boolean(g && g.score >= 75),
              title: !g ? "Run your free Google Score Audit" : g.score < 75 ? `Improve your Google Score (${g.score}%)` : `Google Score is strong (${g.score}%)`,
              sub: !g ? "Takes 30 seconds · see what's holding back calls" : "View breakdown & AI action steps",
              onPress: () => nav.push({ name: "googleAudit" }),
            },
            {
              done: overview.data.reviews.pending === 0 && overview.data.reviews.total > 0,
              title: overview.data.reviews.pending > 0 ? `Reply to ${overview.data.reviews.pending} pending Google review${overview.data.reviews.pending > 1 ? "s" : ""}` : "Ask 5 customers for a Google review",
              sub: overview.data.reviews.pending > 0 ? "1-tap AI reply ready" : "Send polite WhatsApp review link",
              onPress: () => onGo("reviews"),
            },
            {
              done: agent.data.pendingCount === 0 && Boolean(next),
              title: agent.data.pendingCount > 0 ? `Approve ${agent.data.pendingCount} upcoming AI post${agent.data.pendingCount > 1 ? "s" : ""}` : "Create today's festival or offer post",
              sub: agent.data.pendingCount > 0 ? "Review caption before it goes live" : "Ready in 10 seconds with DEPIORO AI",
              onPress: () => onGo("posts"),
            },
          ].map((task, idx) => (
            <Pressable
              key={idx}
              onPress={task.onPress}
              style={({ pressed }) => [
                s.row,
                {
                  gap: 12,
                  padding: 11,
                  borderRadius: 14,
                  backgroundColor: task.done ? "#f0fdf4" : C.bg,
                  borderWidth: 1,
                  borderColor: task.done ? "#bbf7d0" : "#e8ebf2",
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: task.done ? C.got : C.brandSoft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: task.done ? "#fff" : C.brandDark, fontWeight: "900", fontSize: 12 }}>{task.done ? "✓" : idx + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <T bold size={13} style={{ color: task.done ? C.got : C.text }}>
                  {task.title}
                </T>
                <T muted size={11}>
                  {task.sub}
                </T>
              </View>
              <Text style={{ color: C.brand, fontSize: 18, fontWeight: "700" }}>›</Text>
            </Pressable>
          ))}
        </Card>

        {connected < connections.length && (
          <View style={{ backgroundColor: C.ink, borderRadius: 22, padding: 16, gap: 8 }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "900" }}>
              Activate <Text style={{ color: C.teal }}>DEPIORO AI marketing</Text>
            </Text>
            <Text style={{ color: "#ffffffb3", fontSize: 13 }}>
              Connect once. DEPIORO AI then posts, replies to reviews and grows your business every day.
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {connections.map((x) => (
                <Text key={x.label} style={{ fontSize: 12, fontWeight: "700", color: x.done ? C.teal : "#ffffffbf", backgroundColor: "#ffffff1a", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
                  {x.done ? "✓" : "○"} {x.label}
                </Text>
              ))}
            </View>
            <T size={12} style={{ color: "#ffffff99" }}>
              Connect in the web app → Marketing Settings ({connected}/{connections.length} done)
            </T>
          </View>
        )}

        <Card style={{ alignItems: "center" }}>
          <T muted bold>
            Google Marketing Score
          </T>
          <Text style={{ fontSize: 52, fontWeight: "900", color: C.text, marginTop: 4 }}>
            {g ? g.score : "–"}
            {g && <Text style={{ fontSize: 26 }}>%</Text>}
          </Text>
          {g ? (
            <Text style={{ backgroundColor: zone.soft, color: zone.ink, fontWeight: "800", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 4, overflow: "hidden" }}>{zone.label}</Text>
          ) : (
            <T muted size={12}>
              Tap below to run your free Google visibility audit
            </T>
          )}
          <ScoreMeter score={g?.score ?? 0} empty={!g} />
          <Button
            small
            title={g ? "Re-check Google Score" : "✨ Run Free Google Audit"}
            onPress={() => nav.push({ name: "googleAudit" })}
            style={{ marginTop: 14, alignSelf: "stretch" }}
          />
        </Card>

        {/* Dhanda-style Local Growth Radar */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={() => nav.push({ name: "keywords" })} style={{ flex: 1 }}>
            <Card style={{ padding: 12, alignItems: "center", gap: 4 }}>
              <Text style={{ fontSize: 20 }}>🗝️</Text>
              <T bold size={16}>
                {overview.data.keywords ? `${overview.data.keywords.top3}/${overview.data.keywords.total}` : "0"}
              </T>
              <T muted size={11} style={{ textAlign: "center" }}>
                Top 3 Keywords
              </T>
            </Card>
          </Pressable>
          <Pressable onPress={() => nav.push({ name: "competitors" })} style={{ flex: 1 }}>
            <Card style={{ padding: 12, alignItems: "center", gap: 4 }}>
              <Text style={{ fontSize: 20 }}>🏆</Text>
              <T bold size={16}>
                {overview.data.competitors?.ratingRank ? `#${overview.data.competitors.ratingRank}` : "Check"}
              </T>
              <T muted size={11} style={{ textAlign: "center" }}>
                Local Rank
              </T>
            </Card>
          </Pressable>
          <Pressable onPress={() => onGo("posts")} style={{ flex: 1 }}>
            <Card style={{ padding: 12, alignItems: "center", gap: 4 }}>
              <Text style={{ fontSize: 20 }}>📱</Text>
              <T bold size={16}>
                {overview.data.postsLast30Days ?? 0}
              </T>
              <T muted size={11} style={{ textAlign: "center" }}>
                Posts (30d)
              </T>
            </Card>
          </Pressable>
        </View>

        {growth.data && (
          <Pressable onPress={() => setShowGoals(!showGoals)} style={{ backgroundColor: C.ink, borderRadius: 18, padding: 14 }}>
            <View style={[s.row, { gap: 12 }]}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.brandSoft, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 18 }}>⚡</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>Growth actions</Text>
                <Text style={{ color: "#ffffffaa", fontSize: 12 }}>
                  {growth.data.done} of {growth.data.actions.length} done · {growth.data.actions.length - growth.data.done} left this week
                </Text>
              </View>
              <Text style={{ color: C.teal, fontSize: 18, fontWeight: "800" }}>{showGoals ? "˄" : "›"}</Text>
            </View>
            {showGoals &&
              growth.data.actions.map((a) => (
                <View key={a.key} style={[s.between, { marginTop: 10 }]}>
                  <Text style={{ color: a.done ? C.teal : "#fff", flex: 1, fontSize: 13, textDecorationLine: a.done ? "line-through" : "none" }}>
                    {a.done ? "✓ " : "○ "}
                    {a.title}
                  </Text>
                  <Text style={{ color: "#ffffff99", fontSize: 12 }}>
                    {a.progress}/{a.target}
                  </Text>
                </View>
              ))}
          </Pressable>
        )}

        {overview.data.reviews.pending > 0 && (
          <Pressable onPress={() => onGo("reviews")}>
            <Card style={{ backgroundColor: "#fef2f2", borderColor: "#fecaca" }}>
              <T bold style={{ color: C.gave }}>
                💬 {overview.data.reviews.pending} Google reviews need a reply
              </T>
              <T size={12} muted>
                Tap to reply with DEPIORO AI
              </T>
            </Card>
          </Pressable>
        )}

        {next ? (
          <Card style={{ padding: 0, overflow: "hidden" }}>
            <Text style={{ textAlign: "center", padding: 12, fontWeight: "700", color: C.text }}>
              Next post at <Text style={{ color: C.brand }}>{when(next.scheduledAt)}</Text>
            </Text>
            <PosterBlock p={next} />
            <View style={{ padding: 14, gap: 8 }}>
              <Text style={{ color: C.text, fontSize: 14 }} numberOfLines={more ? undefined : 4}>
                {next.caption}
              </Text>
              <Pressable onPress={() => setMore(!more)}>
                <T style={{ color: C.brand, fontWeight: "700" }}>{more ? "See less" : "See more"}</T>
              </Pressable>
              {next.approval === "PENDING" ? (
                <>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Pressable onPress={() => actions.reject(next)} style={{ flex: 1, borderWidth: 2, borderColor: "#ef4444", borderRadius: 999, paddingVertical: 11, alignItems: "center" }}>
                      <Text style={{ color: "#dc2626", fontWeight: "800" }}>✕ Reject</Text>
                    </Pressable>
                    <Pressable onPress={() => actions.accept(next)} style={{ flex: 1, borderWidth: 2, borderColor: C.brand, backgroundColor: C.brandSoft, borderRadius: 999, paddingVertical: 11, alignItems: "center" }}>
                      <Text style={{ color: C.brandDark, fontWeight: "800" }}>✓ Accept</Text>
                    </Pressable>
                  </View>
                  <T muted size={12} style={{ textAlign: "center" }}>
                    {agent.data.config.autoPost ? "If not rejected, it will be approved 2 hours before posting." : "If not approved in time, it won't be posted."}
                  </T>
                </>
              ) : (
                <T style={{ color: C.got, textAlign: "center", fontWeight: "700" }}>✓ Approved, goes out on time</T>
              )}
            </View>
          </Card>
        ) : (
          <EmptyState
            icon="✨"
            title={agent.data.config.enabled ? "No post planned yet" : "AI content agent is paused"}
            subtitle={agent.data.config.enabled ? "DEPIORO AI plans new posts automatically, or you can create one right now." : "Turn on the AI agent in the web app → Settings, or create a post manually."}
            action={{ label: "Create AI post", onPress: () => onGo("posts") }}
          />
        )}

        {week.length > 0 && (
          <Card>
            <View style={[s.between, { marginBottom: 10 }]}>
              <T bold size={16}>
                Social calendar
              </T>
              {agent.data.pendingCount > 0 && <Badge text={`${agent.data.pendingCount} pending`} color={C.amber} bg={C.amberSoft} />}
            </View>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {week.map((p) => (
                <Pressable key={p.id} onPress={() => onGo("posts")} style={{ alignItems: "center", width: 44 }}>
                  <Text style={{ fontSize: 10, color: C.muted }}>{new Date(p.scheduledAt).toLocaleDateString("en-IN", { weekday: "short" }).toUpperCase()}</Text>
                  <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginTop: 4, backgroundColor: p.approval === "APPROVED" ? C.brand : "#fcd34d" }}>
                    <Text style={{ fontWeight: "800", color: p.approval === "APPROVED" ? "#fff" : "#422006" }}>{new Date(p.scheduledAt).getDate()}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 10 }}>
              <T size={11} muted>
                🟡 Generated
              </T>
              <T size={11} muted>
                🟣 Approved
              </T>
            </View>
          </Card>
        )}
      </View>
    </ScrollView>
  );
}

interface Review {
  id: string;
  author: string;
  rating: number;
  text: string;
  reply: string | null;
  replyStatus: "PENDING" | "DRAFTED" | "REPLIED";
  googleName: string | null;
}

export function ReviewsScreen() {
  const toast = useToast();
  const nav = useNav();
  const [filter, setFilter] = useState<"" | "PENDING" | "REPLIED">("");
  const [tone, setTone] = useState<ReviewReplyTone>("friendly");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const { data, loading, error, reload } = useApi<{
    reviews: Review[];
    counts: Record<string, number>;
    gbpConnected: boolean;
    canSync?: boolean;
  }>(`/ai/reviews${filter === "REPLIED" ? "?status=REPLIED" : ""}`, nav.version);
  const templatesRes = useApi<ReviewTemplatesResponse>("/ai/reviews/templates", nav.version);
  const [busy, setBusy] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    try {
      await fn();
      toast(msg);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const list = filter === "PENDING" ? data.reviews.filter((r) => r.replyStatus !== "REPLIED") : data.reviews;
  const total = Object.values(data.counts).reduce((a, b) => a + b, 0);
  const repliedCount = data.counts.REPLIED ?? 0;
  const pendingCount = Math.max(0, total - repliedCount);
  const avgRating =
    data.reviews.length > 0
      ? (data.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / data.reviews.length).toFixed(1)
      : "–";
  const quickTemplates = (templatesRes.data?.templates ?? []).slice(0, 6);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      {/* Phase 165: KPI strip + Sync */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          { label: "Total", value: String(total), color: C.text },
          { label: "Pending", value: String(pendingCount), color: pendingCount > 0 ? C.gave : C.got },
          { label: "Replied", value: String(repliedCount), color: C.got },
          { label: "Avg ★", value: avgRating, color: "#d97706" },
        ].map((kpi) => (
          <Card key={kpi.label} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 6, alignItems: "center", gap: 2 }}>
            <Text style={{ fontSize: 18, fontWeight: "900", color: kpi.color }}>{kpi.value}</Text>
            <T muted size={10} bold>{kpi.label}</T>
          </Card>
        ))}
      </View>

      {/* Phase 165: 1-Tap QR Standee Sharing Card */}
      <Pressable onPress={() => nav.push({ name: "reviewQrStandee" })}>
        <Card style={{ backgroundColor: C.ink, borderColor: C.ink, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: "#14b8a626", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 22 }}>📲</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>1-Tap QR Review Standee</Text>
            <Text style={{ color: "#ffffffb3", fontSize: 12 }}>Preview standee & share review link on WhatsApp</Text>
          </View>
          <Text style={{ color: C.teal, fontSize: 20, fontWeight: "800" }}>›</Text>
        </Card>
      </Pressable>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {(
          [
            ["", `All (${total})`],
            ["PENDING", `Pending (${pendingCount})`],
            ["REPLIED", `Replied (${repliedCount})`],
          ] as const
        ).map(([k, label]) => (
          <Pressable key={k} onPress={() => setFilter(k)} style={{ flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: "center", backgroundColor: filter === k ? C.ink : "#fff", borderWidth: 1, borderColor: filter === k ? C.ink : C.border }}>
            <Text style={{ fontWeight: "700", fontSize: 12, color: filter === k ? "#fff" : C.muted }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Card style={{ gap: 8 }}>
        <T muted size={11} bold>AI REPLY TONE</T>
        <Segmented
          value={tone}
          onChange={setTone}
          options={[
            ["friendly", "Friendly"],
            ["professional", "Professional"],
            ["concise", "Concise"],
          ]}
        />
        <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
          <Button
            small
            title="✨ Reply all with AI"
            onPress={() => act("all", () => draftReviewReplies({ tone }), `AI ${tone} replies ready`)}
            loading={busy === "all"}
            style={{ flex: 1 }}
          />
          {data.canSync && (
            <Button
              small
              variant="secondary"
              title="↻ Sync"
              loading={busy === "sync"}
              onPress={() => act("sync", () => syncReviewsFromGoogle(), "Reviews synced from Google")}
            />
          )}
        </View>
        <Button
          small
          title="🙏 Ask 5 customers for a review"
          variant="whatsapp"
          onPress={() => act("ask", () => requestReviewsOnWhatsApp(5), "Review requests sent on WhatsApp")}
          loading={busy === "ask"}
        />
      </Card>

      {list.length === 0 && (
        <EmptyState icon="💬" title="No reviews in this view" subtitle="Ask recent customers for a Google review on WhatsApp to build trust." />
      )}
      {list.map((r) => {
        const isEditing = editingId === r.id;
        return (
          <Card key={r.id}>
            <View style={s.between}>
              <T bold>{r.author}</T>
              <Text style={{ color: "#f59e0b" }}>{"★".repeat(r.rating)}</Text>
            </View>
            {!!r.text && <T style={{ marginTop: 4 }}>{r.text}</T>}

            {isEditing ? (
              <View style={{ marginTop: 10, gap: 8 }}>
                <TextInput
                  value={draftText}
                  onChangeText={setDraftText}
                  multiline
                  placeholder="Write your reply..."
                  placeholderTextColor={C.faint}
                  style={[s.input, { minHeight: 84, textAlignVertical: "top", marginBottom: 0 }]}
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button
                    small
                    title="Save draft"
                    loading={busy === `s${r.id}`}
                    disabled={!draftText.trim()}
                    onPress={() =>
                      act(
                        `s${r.id}`,
                        async () => {
                          await saveReviewReply(r.id, draftText.trim(), "DRAFTED");
                          setEditingId(null);
                        },
                        "Reply draft saved",
                      )
                    }
                    style={{ flex: 1 }}
                  />
                  {data.gbpConnected && !!r.googleName && (
                    <Button
                      small
                      variant="success"
                      title="Post"
                      loading={busy === `pg${r.id}`}
                      disabled={!draftText.trim()}
                      onPress={() =>
                        act(
                          `pg${r.id}`,
                          async () => {
                            await postReviewReplyToGoogle(r.id, draftText.trim());
                            setEditingId(null);
                          },
                          "Reply posted on Google ✅",
                        )
                      }
                    />
                  )}
                  <Button small variant="secondary" title="Cancel" onPress={() => setEditingId(null)} />
                </View>
              </View>
            ) : r.reply ? (
              <View style={{ marginTop: 10, backgroundColor: C.brandSoft, borderRadius: 12, padding: 10 }}>
                <T size={12} bold style={{ color: C.brandDark }}>
                  {r.replyStatus === "REPLIED" ? "Your reply" : "AI reply draft"}
                </T>
                <T size={13} style={{ marginTop: 2 }}>
                  {r.reply}
                </T>
              </View>
            ) : null}

            {quickTemplates.length > 0 && r.replyStatus !== "REPLIED" && !isEditing && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 10 }}>
                {quickTemplates.map((tpl) => (
                  <Pressable
                    key={tpl.id}
                    disabled={busy === `tpl${r.id}${tpl.id}`}
                    onPress={() =>
                      act(`tpl${r.id}${tpl.id}`, () => applyReviewTemplate(tpl.id, r.id), `Applied "${tpl.name}"`)
                    }
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: "#dbe2ee",
                      backgroundColor: "#f8fafc",
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "700", color: C.muted }}>⚡ {tpl.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            {!isEditing && (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                {r.replyStatus !== "REPLIED" && (
                  <Button
                    small
                    variant="secondary"
                    title={r.reply ? "Rewrite" : "✨ Reply with AI"}
                    loading={busy === r.id}
                    onPress={() => act(r.id, () => draftReviewReplies({ ids: [r.id], tone }), "AI reply ready")}
                  />
                )}
                <Button
                  small
                  variant="secondary"
                  title={r.reply ? "Edit" : "Write"}
                  onPress={() => {
                    setEditingId(r.id);
                    setDraftText(r.reply ?? "");
                  }}
                />
                {!!r.reply && data.gbpConnected && !!r.googleName && r.replyStatus !== "REPLIED" && (
                  <Button
                    small
                    title="Post to Google"
                    loading={busy === `g${r.id}`}
                    onPress={() => act(`g${r.id}`, () => postReviewReplyToGoogle(r.id, r.reply!), "Reply posted on Google ✅")}
                  />
                )}
                {!!r.reply && <Button small variant="secondary" title="Copy / share" onPress={() => Share.share({ message: r.reply! })} />}
                {!!r.reply && r.replyStatus !== "REPLIED" && !(data.gbpConnected && r.googleName) && (
                  <Button
                    small
                    title="✓ Mark replied"
                    loading={busy === `m${r.id}`}
                    onPress={() => act(`m${r.id}`, () => saveReviewReply(r.id, r.reply!, "REPLIED"), "Marked as replied")}
                  />
                )}
              </View>
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}

export function PostsSection() {
  const nav = useNav();
  const agent = useApi<AgentState>("/ai/agent", nav.version);
  const actions = useAgentActions(() => agent.reload());
  const pending = agent.data?.upcoming.filter((p) => p.approval === "PENDING") ?? [];
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      {pending.length > 0 && (
        <View style={{ padding: 16, paddingBottom: 0, gap: 10 }}>
          <T bold size={16}>
            Review {pending.length} pending posts
          </T>
          {pending.map((p) => (
            <Card key={p.id} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ width: 96 }}>
                <PosterBlock p={p} small />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <T size={13} style={{ color: C.text }}>
                  {p.caption.slice(0, 90)}…
                </T>
                <T size={12} style={{ color: C.amber, fontWeight: "700" }}>
                  Pending for {when(p.scheduledAt)}
                </T>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Button small variant="secondary" title="Reject" onPress={() => actions.reject(p)} />
                  <Button small variant="success" title="Accept" onPress={() => actions.accept(p)} />
                </View>
              </View>
            </Card>
          ))}
        </View>
      )}
      <AiPostsScreen />
    </ScrollView>
  );
}

// ---------------------------------------------------------------- Dhanda-style Growth Screens

interface AuditItem {
  id: string;
  score: number;
  createdAt: string;
  breakdown: { label: string; score: number; max: number; tip?: string }[];
  actions: { summary?: string; steps?: string[] } | string[];
}
interface GoogleState {
  latest: AuditItem | null;
  placesEnabled: boolean;
  placeId: string | null;
}

export function GoogleAuditScreen() {
  const nav = useNav();
  const toast = useToast();
  const { business } = useAuth();
  const { data, loading, error, reload } = useApi<GoogleState>("/ai/google", nav.version);
  const [query, setQuery] = useState(`${business?.name ?? ""} ${business?.city ?? ""}`.trim());
  const [places, setPlaces] = useState<{ placeId: string; name: string; address: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const [running, setRunning] = useState(false);
  const [manual, setManual] = useState({
    rating: "4.2",
    reviewCount: "18",
    photoCount: "8",
    hasHours: true,
    hasPhone: true,
    hasWebsite: Boolean(business?.storeSlug),
    hasDescription: true,
  });

  async function search() {
    if (query.trim().length < 3) return;
    setSearching(true);
    try {
      setPlaces(await post<{ placeId: string; name: string; address: string }[]>("/ai/google/search", { query: query.trim() }));
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSearching(false);
    }
  }

  async function runAudit(placeId?: string) {
    setRunning(true);
    try {
      await post("/ai/google/audit", placeId ? { placeId } : {
        manual: {
          name: business?.name ?? "My Business",
          rating: Number(manual.rating) || 4.0,
          reviewCount: Number(manual.reviewCount) || 0,
          photoCount: Number(manual.photoCount) || 0,
          hasHours: manual.hasHours,
          hasPhone: manual.hasPhone,
          hasWebsite: manual.hasWebsite,
          hasDescription: manual.hasDescription,
          latestReviewDays: 14,
        },
      });
      toast("Google Score Audit complete ✅");
      setPlaces([]);
      reload();
      nav.refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setRunning(false);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const latest = data.latest;
  const zone = zoneOf(latest?.score ?? 0);
  const actionSteps = Array.isArray(latest?.actions) ? latest.actions : latest?.actions?.steps ?? [];

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
      {latest && (
        <Card style={{ alignItems: "center" }}>
          <T muted bold>Latest Google Score</T>
          <Text style={{ fontSize: 48, fontWeight: "900", color: C.text, marginTop: 4 }}>{latest.score}%</Text>
          <Badge text={zone.label} color={zone.ink} bg={zone.soft} />
          <ScoreMeter score={latest.score} empty={false} />
          <T muted size={11} style={{ marginTop: 8 }}>Checked {timeAgo(latest.createdAt)}</T>
        </Card>
      )}

      <Card style={{ gap: 10 }}>
        <T bold size={16}>Run Google Audit</T>
        {data.placesEnabled ? (
          <>
            <T muted size={12}>Search your shop on Google Maps to pull live score & reviews:</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput value={query} onChangeText={setQuery} placeholder="Shop name + city" placeholderTextColor={C.faint} style={[s.input, { flex: 1 }]} />
              <Button small title="Search" onPress={search} loading={searching} />
            </View>
            {places.map((p) => (
              <Pressable key={p.placeId} onPress={() => runAudit(p.placeId)} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, padding: 12 }}>
                <T bold>{p.name}</T>
                <T muted size={12}>{p.address}</T>
              </Pressable>
            ))}
            {data.placeId && <Button title="Re-audit linked Google profile" onPress={() => runAudit(data.placeId!)} loading={running} />}
          </>
        ) : (
          <>
            <T muted size={12}>Enter your current Google profile stats for an instant AI audit:</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}><Input label="Rating (1-5)" keyboardType="decimal-pad" value={manual.rating} onChangeText={(rating) => setManual({ ...manual, rating })} /></View>
              <View style={{ flex: 1 }}><Input label="Reviews" keyboardType="number-pad" value={manual.reviewCount} onChangeText={(reviewCount) => setManual({ ...manual, reviewCount })} /></View>
              <View style={{ flex: 1 }}><Input label="Photos" keyboardType="number-pad" value={manual.photoCount} onChangeText={(photoCount) => setManual({ ...manual, photoCount })} /></View>
            </View>
            {(
              [
                ["hasHours", "Opening hours added"],
                ["hasPhone", "Phone number added"],
                ["hasWebsite", "Website / store link added"],
                ["hasDescription", "Business description added"],
              ] as const
            ).map(([key, label]) => (
              <View key={key} style={[s.between, { paddingVertical: 4 }]}>
                <T size={13}>{label}</T>
                <Switch value={manual[key]} onValueChange={(v) => setManual({ ...manual, [key]: v })} trackColor={{ true: C.brand, false: "#cbd5e1" }} thumbColor="#fff" />
              </View>
            ))}
            <Button title="✨ Calculate Google Score" onPress={() => runAudit()} loading={running} style={{ marginTop: 6 }} />
          </>
        )}
      </Card>

      {latest && (
        <Card style={{ gap: 10 }}>
          <T bold size={16}>Score Breakdown & AI Action Plan</T>
          {latest.breakdown.map((b, i) => (
            <View key={i} style={[s.between, { paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9" }]}>
              <View style={{ flex: 1 }}>
                <T bold size={13}>{b.label}</T>
                {!!b.tip && <T muted size={11}>{b.tip}</T>}
              </View>
              <Badge text={`${b.score}/${b.max}`} color={b.score >= b.max ? C.got : C.amber} bg={b.score >= b.max ? "#ecfdf5" : C.amberSoft} />
            </View>
          ))}
          {actionSteps.length > 0 && (
            <View style={{ backgroundColor: C.brandSoft, borderRadius: 12, padding: 12, gap: 6, marginTop: 4 }}>
              <T bold size={13} style={{ color: C.brandDark }}>Recommended Next Steps</T>
              {actionSteps.map((step, i) => (
                <T key={i} size={12}>• {typeof step === "string" ? step : JSON.stringify(step)}</T>
              ))}
            </View>
          )}
        </Card>
      )}
    </ScrollView>
  );
}

interface KeywordItem {
  id: string;
  keyword: string;
  popularity: string;
  rank: number | null;
  checkedAt: string | null;
}

export function KeywordsScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<{ keywords: KeywordItem[]; placesEnabled: boolean }>("/ai/keywords", nav.version);
  const [kw, setKw] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    try {
      await fn();
      toast(msg);
      reload();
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
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button small title="✨ AI Suggest Keywords" onPress={() => act("suggest", () => post("/ai/keywords/suggest"), "AI keywords added ✅")} loading={busy === "suggest"} style={{ flex: 1 }} />
        <Button small variant="secondary" title="Check Ranks" onPress={() => act("check", () => post("/ai/keywords/check"), "Keyword ranks updated ✅")} loading={busy === "check"} style={{ flex: 1 }} />
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={kw} onChangeText={setKw} placeholder="Add keyword, e.g. best salon indore" placeholderTextColor={C.faint} style={[s.input, { flex: 1 }]} />
        <Button small title="Add" disabled={kw.trim().length < 3} loading={busy === "add"} onPress={() => act("add", async () => { await post("/ai/keywords", { keyword: kw.trim() }); setKw(""); }, "Keyword added")} />
      </View>

      {data.keywords.length === 0 ? (
        <EmptyState icon="🗝️" title="No keywords tracked yet" subtitle="Tap 'AI Suggest Keywords' to find high-intent local search terms customers use on Google." />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {data.keywords.map((k, i) => (
            <View key={k.id} style={[s.between, { paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9", gap: 10 }]}>
              <View style={{ flex: 1 }}>
                <T bold>{k.keyword}</T>
                <T muted size={11}>{k.popularity} search demand {k.checkedAt ? `· checked ${timeAgo(k.checkedAt)}` : ""}</T>
              </View>
              <Badge
                text={k.rank ? `Rank #${k.rank}` : "Not ranked"}
                color={k.rank && k.rank <= 3 ? C.got : k.rank ? C.brandDark : C.muted}
                bg={k.rank && k.rank <= 3 ? "#ecfdf5" : k.rank ? C.brandSoft : "#f1f5f9"}
              />
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

interface CompetitorSnapshot {
  query: string;
  you: { name: string; rating: number | null; reviewCount: number; photoCount: number };
  rows: { name: string; rating: number | null; reviewCount: number; address?: string }[];
  insights: { summary?: string; actions?: string[] } | string[] | null;
  createdAt: string;
}

interface CompetitorRadarResponse {
  hasSnapshot: boolean;
  snapshotDate: string | null;
  sample: boolean;
  radar: {
    you: {
      name: string;
      authorityScore: number;
      marketRank: number;
      totalEntities: number;
      sovPct: number;
      rating: number | null;
      reviewCount: number;
      photoCount: number;
    };
    benchmarks: {
      marketAvgRating: number | null;
      marketAvgReviews: number;
      marketAvgPhotos: number;
      leaderName: string | null;
      reviewsNeededToBeatAvg: number;
      photosGapToAvg: number;
    };
    entities: {
      id: string;
      name: string;
      isYou: boolean;
      rating: number | null;
      reviewCount: number;
      photoCount: number;
      authorityScore: number;
      sovPct: number;
      threatLevel: "HIGH" | "MEDIUM" | "LOW" | null;
    }[];
    shareOfVoice: { name: string; isYou: boolean; appearances: number; sharePct: number }[];
    playbook: { title: string; detail: string; priority: "HIGH" | "MEDIUM" }[];
  };
}

export function CompetitorsScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<{ snapshot: CompetitorSnapshot | null; defaultQuery: string }>("/ai/competitors", nav.version);
  const radarRes = useApi<CompetitorRadarResponse>("/ai/competitors/radar", nav.version);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  async function analyze() {
    setBusy(true);
    try {
      await post("/ai/competitors/analyze", { query: (query || data?.defaultQuery || "").trim() || undefined });
      toast("Competitor analysis updated ✅");
      reload();
      radarRes.reload();
      nav.refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const snap = data.snapshot;
  const radar = radarRes.data?.radar;
  const insightList = Array.isArray(snap?.insights) ? snap.insights : snap?.insights?.actions ?? [];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={loading || radarRes.loading}
          onRefresh={() => {
            reload();
            radarRes.reload();
          }}
        />
      }
    >
      {/* Phase 166: 1-Tap Geo-Grid Heatmap entry */}
      <Pressable onPress={() => nav.push({ name: "geoGrid" })}>
        <Card style={{ backgroundColor: C.ink, borderColor: C.ink, flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ fontSize: 24 }}>🗺️</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>Open Geo-Grid Heatmap</Text>
            <Text style={{ color: "#ffffffb3", fontSize: 12 }}>See pin-by-pin Google Maps ranks across your city</Text>
          </View>
          <Text style={{ color: C.teal, fontSize: 20, fontWeight: "800" }}>›</Text>
        </Card>
      </Pressable>

      <Card style={{ gap: 10 }}>
        <T bold size={15}>Analyze Nearby Competitors</T>
        <TextInput value={query || data.defaultQuery} onChangeText={setQuery} placeholder="Category + city" placeholderTextColor={C.faint} style={s.input} />
        <Button title="🏆 Run Competitor Radar" onPress={analyze} loading={busy} />
      </Card>

      {radar && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[
            { label: "Rank", value: `#${radar.you.marketRank}/${radar.you.totalEntities}`, color: C.brandDark },
            { label: "Authority", value: `${radar.you.authorityScore}/100`, color: C.text },
            { label: "SoV", value: `${radar.you.sovPct}%`, color: C.got },
          ].map((kpi) => (
            <Card key={kpi.label} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 4, alignItems: "center", gap: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: "900", color: kpi.color }}>{kpi.value}</Text>
              <T muted size={10} bold>{kpi.label}</T>
            </Card>
          ))}
        </View>
      )}

      {!snap && !radar ? (
        <EmptyState icon="🏆" title="No competitor report yet" subtitle="See how your rating and review count compare to top businesses near you." />
      ) : (
        <>
          {radar && radar.entities.length > 0 && (
            <Card style={{ paddingVertical: 4 }}>
              <T bold size={14} style={{ paddingVertical: 8 }}>Competitor Authority Leaderboard</T>
              {radar.entities.map((e, i) => {
                const threatColor = e.threatLevel === "HIGH" ? "#b91c1c" : e.threatLevel === "MEDIUM" ? "#b45309" : "#047857";
                const threatBg = e.threatLevel === "HIGH" ? "#fee2e2" : e.threatLevel === "MEDIUM" ? "#fef3c7" : "#d1fae5";
                return (
                  <View key={e.id} style={[s.between, { paddingVertical: 11, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <T bold>{i + 1}. {e.name}</T>
                        {e.isYou ? (
                          <Badge text="YOU" color="#fff" bg={C.brand} />
                        ) : (
                          <Badge text={e.threatLevel === "HIGH" ? "High" : e.threatLevel === "MEDIUM" ? "Med" : "Low"} color={threatColor} bg={threatBg} />
                        )}
                      </View>
                      <T muted size={11}>
                        ★ {e.rating ?? "–"} · {e.reviewCount} reviews · {e.photoCount} photos · SoV {e.sovPct}%
                      </T>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <T bold style={{ color: C.ink }}>{e.authorityScore}</T>
                      <T muted size={10}>score</T>
                    </View>
                  </View>
                );
              })}
            </Card>
          )}

          {radar && radar.shareOfVoice.length > 0 && (
            <Card style={{ gap: 8 }}>
              <T bold size={14}>Share of Voice (Top 5)</T>
              {radar.shareOfVoice.slice(0, 5).map((sv, i) => (
                <View key={i} style={{ gap: 3 }}>
                  <View style={s.between}>
                    <T size={12} bold={sv.isYou} style={{ color: sv.isYou ? C.brandDark : C.text }}>
                      {sv.name}{sv.isYou ? " (You)" : ""}
                    </T>
                    <T size={12} bold>{sv.sharePct}%</T>
                  </View>
                  <View style={{ height: 7, backgroundColor: "#f1f5f9", borderRadius: 999, overflow: "hidden" }}>
                    <View
                      style={{
                        height: 7,
                        borderRadius: 999,
                        width: `${Math.max(4, Math.min(100, sv.sharePct))}%`,
                        backgroundColor: sv.isYou ? C.brand : "#94a3b8",
                      }}
                    />
                  </View>
                </View>
              ))}
            </Card>
          )}

          {radar && radar.playbook.length > 0 && (
            <Card style={{ backgroundColor: C.brandSoft, borderColor: "#d8ccff", gap: 8 }}>
              <T bold size={14} style={{ color: C.brandDark }}>🎯 Gap-Closing Playbook</T>
              {radar.playbook.map((item, i) => (
                <View key={i} style={{ gap: 2 }}>
                  <T bold size={12}>{item.priority === "HIGH" ? "🔥 " : "• "}{item.title}</T>
                  <T size={12} muted>{item.detail}</T>
                </View>
              ))}
            </Card>
          )}

          {insightList.length > 0 && (
            <Card style={{ gap: 6 }}>
              <T bold size={14}>✨ AI Strategy to Beat Competitors</T>
              {insightList.map((tip, i) => (
                <T key={i} size={13}>• {typeof tip === "string" ? tip : JSON.stringify(tip)}</T>
              ))}
            </Card>
          )}
        </>
      )}
    </ScrollView>
  );
}
