import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { api, post, useApi } from "../api";
import { useNav } from "../context";
import { Badge, Button, C, Card, ErrorBox, Loading, Segmented, T, s, useToast } from "../ui";

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
}
interface ChatResult {
  message: ChatMsg;
  campaign: { name: string; message: string; audience: "ALL" | "DUE" } | null;
  post: { occasion: string; kind: string } | null;
  mode: "gemini" | "claude" | "mock";
}

const SUGGESTIONS = ["Google par zyada customers kaise aayein?", "Agle festival pe kya post karun?", "Weekend offer message likho", "Reviews badhane ke tips do"];

export function AiChatScreen() {
  const nav = useNav();
  const toast = useToast();
  const { data, error, reload, setData } = useApi<ChatMsg[]>("/ai/chat");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [extras, setExtras] = useState<Record<string, Pick<ChatResult, "campaign" | "post">>>({});
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [data, sending]);

  async function send(message: string) {
    const m = message.trim();
    if (!m || sending) return;
    setText("");
    setSending(true);
    setData((d) => [...(d ?? []), { id: `tmp-${Date.now()}`, role: "user", content: m }]);
    try {
      const r = await post<ChatResult>("/ai/chat", { message: m });
      if (r.campaign || r.post) setExtras((x) => ({ ...x, [r.message.id]: { campaign: r.campaign, post: r.post } }));
      await reload();
    } catch (e) {
      toast((e as Error).message, true);
      reload();
    } finally {
      setSending(false);
    }
  }

  async function createCampaign(c: NonNullable<ChatResult["campaign"]>) {
    try {
      await post("/campaigns", { ...c, channel: "WHATSAPP" });
      toast("Campaign draft saved. Open WhatsApp offer to send it.");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: C.bg }} keyboardVerticalOffset={90}>
      <View style={[s.between, { backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 12 }]}>
        <View>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>DEPIORO AI Gemini</Text>
          <Text style={{ color: C.teal, fontSize: 11, fontWeight: "700" }}>Marketing Assistant · Hindi & English</Text>
        </View>
        <Badge text="Gemini" color={C.ink} bg={C.teal} />
      </View>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 10 }}>
        {data.length === 0 && (
          <Card style={{ alignItems: "center", gap: 8, paddingVertical: 24 }}>
            <Text style={{ fontSize: 32 }}>✨</Text>
            <T bold size={16} style={{ textAlign: "center" }}>
              Namaste! Main DEPIORO AI Gemini hoon.
            </T>
            <T muted style={{ textAlign: "center", lineHeight: 20 }}>
              Google visibility, customer reviews, festival posts, WhatsApp offers ya competitors ke baare mein kuch bhi poochhiye.
            </T>
          </Card>
        )}
        {data.map((m) => (
          <View key={m.id} style={{ alignItems: m.role === "user" ? "flex-end" : "flex-start" }}>
            <View
              style={{
                maxWidth: "88%",
                backgroundColor: m.role === "user" ? C.brand : "#fff",
                borderRadius: 16,
                borderBottomRightRadius: m.role === "user" ? 4 : 16,
                borderBottomLeftRadius: m.role === "user" ? 16 : 4,
                padding: 12,
                borderWidth: m.role === "user" ? 0 : 1,
                borderColor: "#e8ebf2",
              }}
            >
              <Text style={{ color: m.role === "user" ? "#fff" : C.text, fontSize: 14, lineHeight: 20 }}>{m.content}</Text>
              {extras[m.id]?.campaign && (
                <View style={{ marginTop: 8, backgroundColor: C.brandSoft, borderRadius: 10, padding: 10, gap: 6 }}>
                  <T size={12}>{extras[m.id].campaign!.message}</T>
                  <Button small title="Save as campaign" onPress={() => createCampaign(extras[m.id].campaign!)} />
                </View>
              )}
              {extras[m.id]?.post && <Button small title={`Create post: ${extras[m.id].post!.occasion}`} onPress={() => nav.push({ name: "aiPosts", occasion: extras[m.id].post!.occasion })} style={{ marginTop: 8 }} />}
            </View>
          </View>
        ))}
        {sending && (
          <View style={{ alignItems: "flex-start" }}>
            <View style={{ backgroundColor: "#fff", borderRadius: 16, padding: 12, borderWidth: 1, borderColor: "#e8ebf2" }}>
              <T muted>DEPIORO AI Gemini soch raha hai…</T>
            </View>
          </View>
        )}
      </ScrollView>
      <View style={{ borderTopWidth: 1, borderTopColor: "#e8ebf2", backgroundColor: "#fff", padding: 10, gap: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {SUGGESTIONS.map((q) => (
            <Pressable key={q} onPress={() => send(q)} style={{ borderWidth: 1, borderColor: C.brandSoft, backgroundColor: C.brandSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ fontSize: 12, color: C.brandDark, fontWeight: "600" }}>{q}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput value={text} onChangeText={setText} placeholder="DEPIORO AI Gemini se poochhiye…" placeholderTextColor={C.faint} style={[s.input, { flex: 1 }]} onSubmitEditing={() => send(text)} returnKeyType="send" />
          <Button title="Send" onPress={() => send(text)} loading={sending} disabled={!text.trim()} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

interface Festival {
  date: string;
  name: string;
  daysLeft: number;
  approx?: boolean;
}
interface Idea {
  caption: string;
  hashtags: string[];
  headline: string;
  subtext: string;
  badge: string;
}
const THEME_BG: Record<string, string> = { festive: "#ea580c", royal: "#7657F6", fresh: "#059669", night: "#10172D" };

export function AiPostsScreen({ occasion: initial }: { occasion?: string }) {
  const nav = useNav();
  const toast = useToast();
  const { data: festivals } = useApi<Festival[]>("/ai/festivals");
  const [kind, setKind] = useState<"FESTIVAL" | "OFFER" | "GREETING">("FESTIVAL");
  const [occasion, setOccasion] = useState(initial ?? "");
  const [topic, setTopic] = useState("");
  const [ideas, setIdeas] = useState<(Idea & { theme: string })[]>([]);
  const [loading, setLoading] = useState(false);

  async function generate(occ = occasion, k = kind) {
    setLoading(true);
    try {
      const r = await post<{ ideas: (Idea & { theme: string })[] }>("/ai/posts/generate", { kind: k, occasion: occ || null, topic: topic || null, count: 3 });
      setIdeas(r.ideas);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initial) generate(initial, "FESTIVAL");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(i: Idea & { theme: string }) {
    try {
      await api("/ai/posts", { method: "POST", body: { ...i, badge: i.badge || null, kind, occasion: occasion || null } });
      toast("Saved to post library (add the poster from the web app)");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Create AI post</Text>
      <T muted size={12}>
        Upcoming festivals: tap to generate 3 ready-to-share posts
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {festivals?.slice(0, 10).map((f) => (
          <Pressable
            key={f.date + f.name}
            onPress={() => {
              setOccasion(f.name);
              setKind("FESTIVAL");
              generate(f.name, "FESTIVAL");
            }}
            style={{ backgroundColor: "#fff", borderWidth: 1, borderColor: occasion === f.name ? C.brand : C.border, borderRadius: 12, padding: 10, minWidth: 130 }}
          >
            <T bold size={13}>
              {f.name}
            </T>
            <T size={11} style={{ color: f.daysLeft <= 7 ? C.gave : C.brand, fontWeight: "700" }}>
              {f.daysLeft === 0 ? "Today" : `${f.daysLeft} days left`}
              {f.approx ? " (approx)" : ""}
            </T>
          </Pressable>
        ))}
      </ScrollView>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          ["FESTIVAL", "Festival"],
          ["OFFER", "Offer"],
          ["GREETING", "Greeting"],
        ]}
      />
      <TextInput value={occasion} onChangeText={setOccasion} placeholder="Occasion, e.g. Diwali / Weekend sale" placeholderTextColor={C.faint} style={s.input} />
      <TextInput value={topic} onChangeText={setTopic} placeholder="Real offer details (optional), e.g. 10% off sweets" placeholderTextColor={C.faint} style={s.input} />
      <Button title="✨  Generate 3 posts" onPress={() => generate()} loading={loading} />

      {ideas.map((i, idx) => {
        const full = `${i.caption}\n\n${i.hashtags.join(" ")}`;
        return (
          <Card key={idx} style={{ padding: 0, overflow: "hidden" }}>
            <View style={{ backgroundColor: THEME_BG[i.theme] ?? C.brand, padding: 20, alignItems: "center", gap: 6 }}>
              {!!i.badge && <Badge text={i.badge} color={THEME_BG[i.theme] ?? C.brand} bg="#fde047" />}
              <Text style={{ color: "#fff", fontSize: 22, fontWeight: "900", textAlign: "center" }}>{i.headline}</Text>
              <Text style={{ color: "#ffffffdd", textAlign: "center" }}>{i.subtext}</Text>
            </View>
            <View style={{ padding: 14, gap: 8 }}>
              <T size={13}>{i.caption}</T>
              <T size={12} style={{ color: C.brand }}>
                {i.hashtags.join(" ")}
              </T>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button small variant="whatsapp" title="WhatsApp" style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(full)}`)} />
                <Button small variant="secondary" title="Poster" style={{ flex: 1 }} onPress={() => nav.push({ name: "posterStudio", headline: i.headline, subtext: i.subtext, badge: i.badge || undefined })} />
                <Button small variant="secondary" title="Share" style={{ flex: 1 }} onPress={() => Share.share({ message: full })} />
                <Button small variant="secondary" title="Save" style={{ flex: 1 }} onPress={() => save(i)} />
              </View>
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}
