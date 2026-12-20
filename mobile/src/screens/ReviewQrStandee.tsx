import { useMemo, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { useAuth, useNav } from "../context";
import { useApi } from "../api";
import {
  buildDeterministicQrMatrix,
  buildStandeeShareMessage,
  buildStandeeWaUrl,
  requestReviewsOnWhatsApp,
  type QrKitFormat,
  type QrKitLanguage,
  type QrKitTheme,
  type ReviewQrKitResponse,
} from "../reviews";
import { Badge, Button, C, Card, ErrorBox, Input, Loading, Segmented, T, s, useToast } from "../ui";

interface Props {
  initialFormat?: QrKitFormat;
  initialTheme?: QrKitTheme;
  initialLanguage?: QrKitLanguage;
}

function NativeQrMatrix({ seed, color }: { seed: string; color: string }) {
  const matrix = useMemo(() => buildDeterministicQrMatrix(seed, 15), [seed]);
  return (
    <View style={{ backgroundColor: "#ffffff", padding: 14, borderRadius: 18, borderWidth: 1, borderColor: "#e2e8f0", alignSelf: "center" }}>
      {matrix.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: "row" }}>
          {row.map((on, cIdx) => (
            <View
              key={cIdx}
              style={{
                width: 9,
                height: 9,
                backgroundColor: on ? color : "#ffffff",
                borderRadius: on ? 1.5 : 0,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export function ReviewQrStandeeScreen({ initialFormat, initialTheme, initialLanguage }: Props) {
  const nav = useNav();
  const toast = useToast();
  const { business } = useAuth();
  const { data, loading, error, reload } = useApi<ReviewQrKitResponse>("/ai/reviews/qr-kit", nav.version);

  const [format, setFormat] = useState<QrKitFormat>(initialFormat ?? "COUNTER_CARD");
  const [themeId, setThemeId] = useState<QrKitTheme>(initialTheme ?? "emerald");
  const [language, setLanguage] = useState<QrKitLanguage>(initialLanguage ?? "hinglish");
  const [targetType, setTargetType] = useState<"GOOGLE_DIRECT" | "SMART_FUNNEL">("GOOGLE_DIRECT");
  const [campaignId, setCampaignId] = useState<string>("");
  const [customHeadline, setCustomHeadline] = useState("");
  const [incentiveNote, setIncentiveNote] = useState("");
  const [sending, setSending] = useState(false);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const activeTheme = data.themes.find((t) => t.id === themeId) ?? data.themes[0];
  const activeFormat = data.formats.find((f) => f.id === format) ?? data.formats[0];
  const activeCopy = data.languages.find((l) => l.id === language) ?? data.languages[0];
  const selectedCampaign =
    data.campaigns.find((c) => c.id === campaignId) ?? data.campaigns[0] ?? null;

  const targetUrl =
    targetType === "SMART_FUNNEL" && selectedCampaign
      ? selectedCampaign.funnelUrl
      : data.googleReviewLink || selectedCampaign?.funnelUrl || "";

  const headline = customHeadline.trim() || activeCopy.title;
  const businessName = data.business.name || business?.name || "Your Business";
  const city = data.business.city || business?.city || null;

  const shareMessage = buildStandeeShareMessage({
    businessName,
    city,
    targetUrl: targetUrl || "(Add your Google review link in Settings)",
    headline,
    steps: activeCopy.steps,
    thanks: activeCopy.thanks,
    incentiveNote: incentiveNote.trim() || null,
  });

  async function onShareWhatsApp() {
    if (!targetUrl) {
      toast("Add your Google review link or create a Smart Funnel campaign first.", true);
      return;
    }
    try {
      await Linking.openURL(buildStandeeWaUrl(shareMessage));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function onNativeShare() {
    try {
      await Share.share({ message: shareMessage });
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function onOpenLink() {
    if (!targetUrl) {
      toast("No review link configured yet.", true);
      return;
    }
    try {
      await Linking.openURL(targetUrl);
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function onSendBatch() {
    setSending(true);
    try {
      await requestReviewsOnWhatsApp(5);
      toast("Review requests queued for 5 customers on WhatsApp ✅");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSending(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 14 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
    >
      <View
        style={{
          backgroundColor: activeTheme.bgStart,
          borderRadius: 24,
          padding: 20,
          alignItems: "center",
          gap: 10,
          borderWidth: activeTheme.id === "minimal" ? 1.5 : 0,
          borderColor: activeTheme.borderColor,
        }}
      >
        <Badge
          text={`${activeFormat.label} · ${activeFormat.cardsPerSheet}-up`}
          color={activeTheme.id === "minimal" ? activeTheme.accentColor : activeTheme.bgStart}
          bg={activeTheme.id === "minimal" ? "#eef2ff" : activeTheme.accentColor}
        />
        <Text style={{ fontSize: 22, fontWeight: "900", color: activeTheme.textColor, textAlign: "center" }}>
          {businessName}
        </Text>
        {!!city && (
          <Text style={{ fontSize: 12, color: activeTheme.subtextColor, marginTop: -6 }}>{city}</Text>
        )}
        <Text style={{ fontSize: 15, fontWeight: "700", color: activeTheme.accentColor, textAlign: "center" }}>
          {headline}
        </Text>
        <Text style={{ fontSize: 24, color: "#fbbf24", letterSpacing: 4 }}>★★★★★</Text>
        <NativeQrMatrix seed={targetUrl || businessName} color={activeTheme.qrDarkColor} />
        <Text style={{ fontSize: 14, fontWeight: "800", color: activeTheme.textColor, textAlign: "center" }}>
          {activeCopy.sub}
        </Text>
        <Text style={{ fontSize: 11, fontWeight: "600", color: activeTheme.subtextColor, textAlign: "center" }}>
          {activeCopy.steps}
        </Text>
        {!!incentiveNote.trim() && (
          <View
            style={{
              backgroundColor: activeTheme.id === "minimal" ? "#fef3c7" : "rgba(251,191,36,0.18)",
              borderWidth: 1,
              borderColor: activeTheme.accentColor,
              borderRadius: 999,
              paddingHorizontal: 14,
              paddingVertical: 5,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: activeTheme.textColor }}>
              🎁 {incentiveNote.trim()}
            </Text>
          </View>
        )}
        <Text style={{ fontSize: 13, fontWeight: "700", color: activeTheme.accentColor }}>
          {activeCopy.thanks}
        </Text>
        {!!targetUrl && (
          <Text numberOfLines={1} style={{ fontSize: 10, color: activeTheme.subtextColor }}>
            {targetUrl}
          </Text>
        )}
      </View>

      <Card style={{ gap: 8 }}>
        <T bold size={14}>1-Tap Share Actions</T>
        <Button title="📲 Share Review Standee on WhatsApp" variant="whatsapp" onPress={onShareWhatsApp} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button small variant="secondary" title="Share / Copy" onPress={onNativeShare} style={{ flex: 1 }} />
          <Button small variant="secondary" title="Open Link" onPress={onOpenLink} style={{ flex: 1 }} />
        </View>
        <Button
          small
          title="🙏 Send to 5 Recent Customers"
          loading={sending}
          onPress={onSendBatch}
        />
        <T muted size={11} style={{ textAlign: "center" }}>
          Preview matrix uses your live review URL. Export full print-ready PDF/HTML standees from Web → Reviews → QR Kit.
        </T>
      </Card>

      <Card style={{ gap: 10 }}>
        <T bold size={14}>Target Link</T>
        <Segmented
          value={targetType}
          onChange={setTargetType}
          options={[
            ["GOOGLE_DIRECT", "Google Direct"],
            ["SMART_FUNNEL", "Smart Funnel"],
          ]}
        />
        {targetType === "SMART_FUNNEL" && (
          data.campaigns.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {data.campaigns.map((c) => {
                const active = (campaignId || data.campaigns[0]?.id) === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setCampaignId(c.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: active ? C.brand : C.border,
                      backgroundColor: active ? C.brandSoft : "#fff",
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "700", color: active ? C.brandDark : C.text }}>
                      {c.name} ({c.minHappyStars}★+)
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <T muted size={12}>No active smart funnel campaigns yet. Using your direct Google review link.</T>
          )
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <T bold size={14}>Standee Style</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {data.themes.map((t) => {
            const active = t.id === themeId;
            return (
              <Pressable
                key={t.id}
                onPress={() => setThemeId(t.id)}
                style={[
                  s.row,
                  {
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 999,
                    borderWidth: 1.5,
                    borderColor: active ? C.brand : C.border,
                    backgroundColor: active ? C.brandSoft : "#fff",
                  },
                ]}
              >
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.bgStart, borderWidth: 1, borderColor: "#cbd5e1" }} />
                <Text style={{ fontSize: 12, fontWeight: "700", color: active ? C.brandDark : C.text }}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <T muted size={12} bold>Format</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {data.formats.map((f) => {
            const active = f.id === format;
            return (
              <Pressable
                key={f.id}
                onPress={() => setFormat(f.id)}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 7,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: active ? C.brand : C.border,
                  backgroundColor: active ? C.brandSoft : "#fff",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: active ? C.brandDark : C.text }}>
                  {f.label}
                </Text>
                <Text style={{ fontSize: 10, color: C.muted }}>{f.dimensionsLabel}</Text>
              </Pressable>
            );
          })}
        </View>

        <T muted size={12} bold>Language</T>
        <Segmented
          value={language}
          onChange={setLanguage}
          options={[
            ["hinglish", "Hinglish"],
            ["hindi", "हिन्दी"],
            ["english", "English"],
          ]}
        />

        <Input
          label="Custom Headline (optional)"
          value={customHeadline}
          onChangeText={setCustomHeadline}
          placeholder={activeCopy.title}
        />
        <Input
          label="Incentive / Thank-You Note (optional)"
          value={incentiveNote}
          onChangeText={setIncentiveNote}
          placeholder="e.g. Show your review for 10% off next visit"
        />
      </Card>
    </ScrollView>
  );
}
