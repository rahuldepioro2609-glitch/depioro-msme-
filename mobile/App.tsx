import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AuthProvider, NavProvider, useAuth, useNav, type Route, type Tab } from "./src/context";
import { ErrorBoundary } from "./src/ErrorBoundary";
import { AiChatScreen, AiPostsScreen } from "./src/screens/Ai";
import { CustomersScreen } from "./src/screens/Customers";
import { CompetitorsScreen, GoogleAuditScreen, KeywordsScreen, MarketingHome, PostsSection, ReviewsScreen } from "./src/screens/Marketing";
import { LoginScreen, OnboardingScreen } from "./src/screens/Auth";
import { BillScreen, BillsScreen, NewBillScreen } from "./src/screens/Bills";
import { CustomerScreen, KhataScreen } from "./src/screens/Khata";
import { AutomationScreen, BillingScreen, CampaignScreen, MoreScreen, OrdersScreen, ProductsScreen, SupportScreen } from "./src/screens/More";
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

const TITLES: Record<Route["name"], string> = {
  customer: "Customer",
  newBill: "New bill",
  bill: "Bill",
  orders: "Online orders",
  automation: "Automation",
  campaign: "WhatsApp campaign",
  products: "Products",
  aiChat: "DEPIORO AI Gemini",
  customers: "Customers",
  khata: "Khata",
  bills: "Bills",
  billing: "Billing & Credits",
  support: "Help & Support",
  security: "Security & Active Devices",
  googleAudit: "Google Score Audit",
  keywords: "SEO Keywords",
  competitors: "Competitor Analysis",
  aiPosts: "AI posts",
};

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
      return <BillingScreen />;
    case "support":
      return <SupportScreen />;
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
  }
}

function Shell() {
  const { tab, stack, setTab, pop } = useNav();
  const top = stack[stack.length - 1];
  return (
    <View style={{ flex: 1 }}>
      {top && (
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#e8ebf2", backgroundColor: "#fff" }}>
          <Pressable onPress={pop} hitSlop={10} style={{ padding: 8 }}>
            <Text style={{ fontSize: 16, color: C.brand, fontWeight: "700" }}>‹ Back</Text>
          </Pressable>
          <Text style={{ fontSize: 16, fontWeight: "800", color: C.text, marginLeft: 4 }}>{TITLES[top.name]}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        {top ? (
          // key forces a fresh screen per route
          <View key={JSON.stringify(top)} style={{ flex: 1 }}>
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
      </View>
      <View style={{ flexDirection: "row", backgroundColor: C.ink, paddingHorizontal: 4, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#1e2949" }}>
        {TABS.map((t) => {
          const active = tab === t.key && !top;
          return (
            <Pressable
              key={t.key}
              onPress={() => setTab(t.key)}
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
