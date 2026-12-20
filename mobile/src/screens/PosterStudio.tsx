import { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { useNav } from "../context";
import { rupees } from "../format";
import {
  POSTER_COLOR_PRESETS,
  buildPosterWaUrl,
  fetchPosterCatalog,
  formatPosterCaption,
  renderPosterSpec,
  savePosterToLibrary,
  type PosterCatalogResponse,
  type PosterFormatId,
  type PosterProductItem,
  type PosterSpec,
  type PosterTemplateId,
} from "../poster";
import { Badge, Button, C, Card, ErrorBox, Input, Loading, T, s, useToast } from "../ui";

function NativePosterCanvas({
  spec,
  darkSurface,
  aspectRatio,
}: {
  spec: PosterSpec;
  darkSurface: boolean;
  aspectRatio: number;
}) {
  const isLight = !darkSurface;
  const textMain = isLight ? "#0F172A" : "#FFFFFF";
  const textMuted = isLight ? "#475569" : "rgba(255,255,255,0.88)";
  const bgColor = spec.templateId === "LOCAL_TRUST_CARD" ? "#F8FAFC" : spec.primaryColor;
  const brandLabel = spec.city
    ? `${spec.businessName.toUpperCase()} · ${spec.city.toUpperCase()}`
    : spec.businessName.toUpperCase();
  const hasSavings = Boolean(spec.pricePaise && spec.mrpPaise && spec.mrpPaise > spec.pricePaise);
  const clampedAspect = Math.min(1.8, Math.max(0.62, aspectRatio));

  return (
    <View
      style={{
        width: "100%",
        aspectRatio: clampedAspect,
        borderRadius: 22,
        overflow: "hidden",
        backgroundColor: bgColor,
        padding: 18,
        justifyContent: "space-between",
        alignItems: "center",
        borderWidth: spec.templateId === "MINIMAL_LUXE" ? 3 : spec.templateId === "LOCAL_TRUST_CARD" ? 2 : 0,
        borderColor:
          spec.templateId === "MINIMAL_LUXE"
            ? spec.secondaryColor
            : spec.templateId === "LOCAL_TRUST_CARD"
              ? `${spec.primaryColor}44`
              : "transparent",
      }}
    >
      {/* Decorative accent overlay */}
      {spec.templateId === "FLASH_SALE_BOLT" && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: -30,
            left: -40,
            right: -40,
            height: "52%",
            backgroundColor: "rgba(15,23,42,0.28)",
            transform: [{ rotate: "-6deg" }],
          }}
        />
      )}
      {spec.templateId === "FESTIVE_ARCH" && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            right: 12,
            bottom: 12,
            borderRadius: 18,
            borderWidth: 2,
            borderStyle: "dashed",
            borderColor: "rgba(255,255,255,0.34)",
          }}
        />
      )}
      {spec.templateId === "PRODUCT_SPOTLIGHT" && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: "18%",
            left: 18,
            right: 18,
            bottom: "20%",
            borderRadius: 20,
            backgroundColor: "rgba(255,255,255,0.12)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.26)",
          }}
        />
      )}

      <Text
        numberOfLines={1}
        style={{
          fontSize: 11,
          fontWeight: "800",
          letterSpacing: 1.8,
          color: isLight ? spec.primaryColor : "#FFFFFF",
          marginTop: 4,
        }}
      >
        {brandLabel}
      </Text>

      <View style={{ alignItems: "center", gap: 8, paddingHorizontal: 8 }}>
        {!!spec.badge.trim() && (
          <View
            style={{
              backgroundColor: spec.secondaryColor,
              paddingHorizontal: 14,
              paddingVertical: 4,
              borderRadius: 999,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "900", letterSpacing: 1 }}>
              {spec.badge.trim().toUpperCase()}
            </Text>
          </View>
        )}

        <Text
          numberOfLines={3}
          style={{
            color: textMain,
            fontSize: spec.headline.length > 34 ? 21 : 25,
            fontWeight: "900",
            textAlign: "center",
            lineHeight: spec.headline.length > 34 ? 26 : 30,
          }}
        >
          {spec.headline || "Your Offer Headline"}
        </Text>

        {!!spec.subtext.trim() && (
          <Text
            numberOfLines={3}
            style={{
              color: textMuted,
              fontSize: 13,
              fontWeight: "500",
              textAlign: "center",
              lineHeight: 18,
            }}
          >
            {spec.subtext}
          </Text>
        )}

        {spec.pricePaise && spec.pricePaise > 0 ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: 8,
              backgroundColor: isLight ? "#E2E8F0" : "rgba(15,23,42,0.42)",
              paddingHorizontal: 18,
              paddingVertical: 8,
              borderRadius: 16,
              marginTop: 2,
            }}
          >
            <Text style={{ color: isLight ? spec.primaryColor : "#FFFFFF", fontSize: 22, fontWeight: "900" }}>
              {rupees(spec.pricePaise)}
            </Text>
            {hasSavings && spec.mrpPaise ? (
              <Text
                style={{
                  color: isLight ? "#64748B" : "#CBD5E1",
                  fontSize: 14,
                  fontWeight: "600",
                  textDecorationLine: "line-through",
                }}
              >
                {rupees(spec.mrpPaise)}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={{ alignItems: "center", gap: 6, width: "100%", marginBottom: 2 }}>
        <View
          style={{
            backgroundColor: isLight ? spec.primaryColor : "#FFFFFF",
            paddingHorizontal: 20,
            paddingVertical: 8,
            borderRadius: 999,
          }}
        >
          <Text style={{ color: isLight ? "#FFFFFF" : spec.primaryColor, fontSize: 13, fontWeight: "800" }}>
            {spec.ctaText || "Order on WhatsApp"}
          </Text>
        </View>
        <Text numberOfLines={1} style={{ color: textMuted, fontSize: 11, fontWeight: "600" }}>
          {[spec.phone ? `WhatsApp: ${spec.phone}` : "", spec.storeUrl].filter(Boolean).join("  ·  ")}
        </Text>
      </View>
    </View>
  );
}

export function PosterStudioScreen({
  initialHeadline,
  initialSubtext,
  initialBadge,
}: {
  initialHeadline?: string;
  initialSubtext?: string;
  initialBadge?: string;
}) {
  const nav = useNav();
  const toast = useToast();
  const [catalog, setCatalog] = useState<PosterCatalogResponse | null>(null);
  const [spec, setSpec] = useState<PosterSpec | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPosterCatalog();
      setCatalog(data);
      setSpec((prev) => {
        if (prev) return prev;
        return {
          ...data.defaultSpec,
          ...(initialHeadline ? { headline: initialHeadline } : {}),
          ...(initialSubtext ? { subtext: initialSubtext } : {}),
          ...(initialBadge ? { badge: initialBadge } : {}),
        };
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [initialHeadline, initialSubtext, initialBadge]);

  useEffect(() => {
    load();
  }, [load, nav.version]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (loading && (!catalog || !spec)) return <Loading />;
  if (!catalog || !spec) return <Loading />;

  const activeTemplate =
    catalog.templates.find((t) => t.id === spec.templateId) ?? catalog.templates[0];
  const activeFormat =
    catalog.formats.find((f) => f.id === spec.formatId) ?? catalog.formats[0];
  const aspectRatio = activeFormat.width / activeFormat.height;

  async function applyProductPreset(product: PosterProductItem) {
    setSyncing(true);
    try {
      const res = await renderPosterSpec({ productId: product.id, formatId: spec?.formatId });
      setSpec(res.spec);
      toast(`Loaded "${product.name}"`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveToLibrary() {
    if (!spec) return;
    setSaving(true);
    try {
      await savePosterToLibrary({
        spec,
        caption: formatPosterCaption(spec),
      });
      toast("Poster saved to Post Library ✅");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleShareOs() {
    if (!spec) return;
    try {
      await Share.share({ message: formatPosterCaption(spec) });
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function handleShareWhatsApp() {
    if (!spec) return;
    try {
      await Linking.openURL(buildPosterWaUrl(spec));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function handleSyncSvgSpec() {
    if (!spec) return;
    setSyncing(true);
    try {
      const res = await renderPosterSpec(spec);
      setSpec(res.spec);
      toast(`Synced ${res.format.label} (${res.format.width}×${res.format.height})`);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 12 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
    >
      <View style={s.between}>
        <View>
          <Text style={s.h1}>Poster Studio</Text>
          <T muted size={12}>
            {activeTemplate.name} · {activeFormat.aspectLabel} ({activeFormat.width}×{activeFormat.height})
          </T>
        </View>
        <Badge text={activeFormat.label} color={C.brandDark} bg={C.brandSoft} />
      </View>

      <NativePosterCanvas
        spec={spec}
        darkSurface={activeTemplate.darkSurface}
        aspectRatio={aspectRatio}
      />

      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button small variant="whatsapp" title="WhatsApp" style={{ flex: 1 }} onPress={handleShareWhatsApp} />
        <Button small variant="secondary" title="Share" style={{ flex: 1 }} onPress={handleShareOs} />
        <Button small title="Save" loading={saving} style={{ flex: 1 }} onPress={handleSaveToLibrary} />
      </View>

      <Card style={{ gap: 10 }}>
        <T bold size={14}>
          Template
        </T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {catalog.templates.map((t) => {
            const active = spec.templateId === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() =>
                  setSpec((prev) =>
                    prev
                      ? {
                          ...prev,
                          templateId: t.id as PosterTemplateId,
                          primaryColor: t.defaultPrimary,
                          secondaryColor: t.defaultSecondary,
                        }
                      : prev,
                  )
                }
                style={{
                  borderWidth: 1,
                  borderColor: active ? C.brand : C.border,
                  backgroundColor: active ? C.brandSoft : "#fff",
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  minWidth: 120,
                  gap: 2,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: t.defaultPrimary }} />
                  <T bold size={12}>
                    {t.name}
                  </T>
                </View>
                <T muted size={10}>
                  {t.darkSurface ? "Bold dark" : "Clean light"}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>

        <T bold size={14}>
          Format / Aspect Ratio
        </T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {catalog.formats.map((f) => {
            const active = spec.formatId === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() =>
                  setSpec((prev) => (prev ? { ...prev, formatId: f.id as PosterFormatId } : prev))
                }
                style={{
                  borderWidth: 1,
                  borderColor: active ? C.brand : C.border,
                  backgroundColor: active ? C.brand : "#fff",
                  borderRadius: 999,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: active ? "#fff" : C.text }}>
                  {f.label} ({f.aspectLabel})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <T bold size={14}>
          Brand Palette
        </T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Pressable
            onPress={() =>
              setSpec((prev) =>
                prev
                  ? {
                      ...prev,
                      primaryColor: catalog.brandColors.primaryColor,
                      secondaryColor: catalog.brandColors.secondaryColor,
                    }
                  : prev,
              )
            }
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderWidth: 1,
              borderColor: C.border,
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 6,
              backgroundColor: "#fff",
            }}
          >
            <View style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: catalog.brandColors.primaryColor }} />
            <T bold size={11}>
              Brand DNA
            </T>
          </Pressable>
          {POSTER_COLOR_PRESETS.map((preset) => (
            <Pressable
              key={preset.label}
              onPress={() =>
                setSpec((prev) =>
                  prev
                    ? { ...prev, primaryColor: preset.primary, secondaryColor: preset.secondary }
                    : prev,
                )
              }
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderWidth: 1,
                borderColor: spec.primaryColor === preset.primary ? C.brand : C.border,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 6,
                backgroundColor: "#fff",
              }}
            >
              <View style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: preset.primary }} />
              <T size={11} bold={spec.primaryColor === preset.primary}>
                {preset.label}
              </T>
            </Pressable>
          ))}
        </ScrollView>
      </Card>

      {catalog.products.length > 0 && (
        <Card style={{ gap: 8 }}>
          <T bold size={14}>
            1-Tap Product Spotlight
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {catalog.products.slice(0, 10).map((p) => (
              <Pressable
                key={p.id}
                onPress={() => applyProductPreset(p)}
                style={{
                  borderWidth: 1,
                  borderColor: C.border,
                  backgroundColor: "#f8fafc",
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  minWidth: 124,
                }}
              >
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "700", color: C.text }}>
                  {p.name}
                </Text>
                <T muted size={11}>
                  {rupees(p.price)}
                </T>
              </Pressable>
            ))}
          </ScrollView>
        </Card>
      )}

      <Card style={{ gap: 4 }}>
        <T bold size={14} style={{ marginBottom: 6 }}>
          Poster Copy
        </T>
        <Input
          label="Headline"
          value={spec.headline}
          onChangeText={(headline) => setSpec((prev) => (prev ? { ...prev, headline } : prev))}
          maxLength={70}
        />
        <Input
          label="Subtitle"
          value={spec.subtext}
          onChangeText={(subtext) => setSpec((prev) => (prev ? { ...prev, subtext } : prev))}
          maxLength={140}
          multiline
        />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Badge"
              value={spec.badge}
              onChangeText={(badge) => setSpec((prev) => (prev ? { ...prev, badge } : prev))}
              placeholder="e.g. SAVE 20%"
              maxLength={28}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Button CTA"
              value={spec.ctaText}
              onChangeText={(ctaText) => setSpec((prev) => (prev ? { ...prev, ctaText } : prev))}
              maxLength={48}
            />
          </View>
        </View>
        <Button
          small
          variant="secondary"
          title="Sync & Validate Spec"
          loading={syncing}
          onPress={handleSyncSvgSpec}
        />
      </Card>
    </ScrollView>
  );
}
