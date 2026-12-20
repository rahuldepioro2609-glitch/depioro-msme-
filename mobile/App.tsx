import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { OfflineSyncBar } from "./src/components/OfflineSyncBar";
import { AuthProvider, NavProvider, useAuth, useNav, type Route, type Tab } from "./src/context";
import { ErrorBoundary } from "./src/ErrorBoundary";
import { MOBILE_ROUTE_TITLES } from "./src/linking";
import { AiChatScreen, AiPostsScreen } from "./src/screens/Ai";
import { LoginScreen, OnboardingScreen } from "./src/screens/Auth";
import { BillScreen, BillsScreen, NewBillScreen } from "./src/screens/Bills";
import { CustomersScreen } from "./src/screens/Customers";
import { CustomerScreen, KhataScreen } from "./src/screens/Khata";
import { CompetitorsScreen, GoogleAuditScreen, KeywordsScreen, MarketingHome, PostsSection, ReviewsScreen } from "./src/screens/Marketing";
import { AutomationScreen, CampaignScreen, MoreScreen, OrdersScreen, ProductsScreen } from "./src/screens/More";
import { BillingScreen } from "./src/screens/Billing";
import { SupportScreen } from "./src/screens/Support";
import { InboxScreen } from "./src/screens/Inbox";
import { PosterStudioScreen } from "./src/screens/PosterStudio";
import { ReviewQrStandeeScreen } from "./src/screens/ReviewQrStandee";
import { GeoGridScreen } from "./src/screens/GeoGrid";
import { SecurityScreen } from "./src/screens/Security";
import { C, ToastProvider } from "./src/ui";

// Marketing-first app (khata & billing are optional "business tools" in More)
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "home", label: "Home", icon: "🏠" },
  { key: "reviews", label: "Reviews", icon: "💬" },
  { key: "posts", label: "Create Post", icon: "✨" },
  { key: "ai", label: "Gemini AI", icon: "🤖" },
  { key: "more", label: "More", icon: "☰" },
];

function renderRoute(r: Route) {
  switch (r.name) {
    case "customer":
      return <CustomerScreen id={r.id} />;
    case "newBill":
      return <NewBillScreen customerId={r.customerId} />;
    case "bill":
      return <BillScreen id={r.id} />;
    case "orders":
      return <OrdersScreen />;
    case "automation":
      return <AutomationScreen />;
    case "campaign":
      return <CampaignScreen />;
    case "products":
      return <ProductsScreen />;
    case "aiChat":
      return <AiChatScreen />;
    case "customers":
      return <CustomersScreen />;
    case "khata":
      return <KhataScreen />;
    case "bills":
      return <BillsScreen />;
    case "billing":
      return <BillingScreen initialTab={r.tab} />;
    case "support":
      return <SupportScreen initialTicketId={r.ticketId} initialView={r.view} />;
    case "security":
      return <SecurityScreen />;
    case "googleAudit":
      return <GoogleAuditScreen />;
    case "keywords":
      return <KeywordsScreen />;
    case "competitors":
      return <CompetitorsScreen />;
    case "aiPosts":
      return <AiPostsScreen occasion={r.occasion} />;
    case "inbox":
      return <InboxScreen initialSection={r.section} initialThreadId={r.threadId} initialLeadId={r.leadId} />;
    case "posterStudio":
      return <PosterStudioScreen initialHeadline={r.headline} initialSubtext={r.subtext} initialBadge={r.badge} />;
    case "reviewQrStandee":
      return <ReviewQrStandeeScreen initialFormat={r.format} initialTheme={r.theme} initialLanguage={r.language} />;
    case "geoGrid":
      return <GeoGridScreen initialKeyword={r.keyword} initialGridSize={r.gridSize} initialRadiusKm={r.radiusKm} />;
  }
}

function Shell() {
  const { tab, stack, setTab, pop, popToTop } = useNav();
  const top = stack[stack.length - 1];
  const transitionKey = top ? JSON.stringify(top) : `tab:${tab}`;
  const slideX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    slideX.setValue(top ? 18 : 0);
    opacity.setValue(0.86);
    Animated.parallel([
      Animated.timing(slideX, { toValue: 0, duration: 170, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 170, useNativeDriver: true }),
    ]).start();
  }, [transitionKey, slideX, opacity, top]);

  return (
    <View style={{ flex: 1 }}>
      <OfflineSyncBar />
      {top && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 8,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: "#e8ebf2",
            backgroundColor: "#fff",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 }}>
            <Pressable onPress={pop} hitSlop={10} style={{ padding: 8 }} accessibilityRole="button" accessibilityLabel="Go back">
              <Text style={{ fontSize: 16, color: C.brand, fontWeight: "700" }}>‹ Back</Text>
            </Pressable>
            <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "800", color: C.text, marginLeft: 4, flexShrink: 1 }}>
              {MOBILE_ROUTE_TITLES[top.name]}
            </Text>
          </View>
          {stack.length > 1 && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 4 }}>
              <View style={{ backgroundColor: "#eef0fb", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: C.brand }}>{stack.length}</Text>
              </View>
              <Pressable onPress={popToTop} hitSlop={10} style={{ padding: 6 }} accessibilityRole="button" accessibilityLabel="Return to tab root">
                <Text style={{ fontSize: 13, fontWeight: "700", color: C.muted }}>⌂</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
      <Animated.View style={{ flex: 1, opacity, transform: [{ translateX: slideX }] }}>
        {top ? (
          <View key={transitionKey} style={{ flex: 1 }}>
            {renderRoute(top)}
          </View>
        ) : tab === "home" ? (
          <MarketingHome />
        ) : tab === "reviews" ? (
          <ReviewsScreen />
        ) : tab === "posts" ? (
          <PostsSection />
        ) : tab === "ai" ? (
          <AiChatScreen />
        ) : tab === "khata" ? (
          <KhataScreen />
        ) : tab === "bills" ? (
          <BillsScreen />
        ) : (
          <MoreScreen />
        )}
      </Animated.View>
      <View style={{ flexDirection: "row", backgroundColor: C.ink, paddingHorizontal: 4, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1e2949" }}>
        {TABS.map((t) => {
          const active = tab === t.key && !top;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={{ flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 14, backgroundColor: active ? C.brand : "transparent" }}
            >
              <Text style={{ fontSize: 18, opacity: active ? 1 : 0.7 }}>{t.icon}</Text>
              <Text style={{ fontSize: 11, fontWeight: "700", color: active ? "#fff" : "#ffffff99", marginTop: 2 }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Root() {
  const { ready, user, business } = useAuth();
  if (!ready)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg }}>
        <ActivityIndicator color={C.brand} size="large" />
      </View>
    );
  if (!user) return <LoginScreen />;
  if (!business) return <OnboardingScreen />;
  return (
    <NavProvider>
      <Shell />
    </NavProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top", "bottom"]}>
        <ErrorBoundary>
          <ToastProvider>
            <AuthProvider>
              <Root />
            </AuthProvider>
          </ToastProvider>
        </ErrorBoundary>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
