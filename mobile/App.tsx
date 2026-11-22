import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AuthProvider, NavProvider, useAuth, useNav, type Route, type Tab } from "./src/context";
import { AiChatScreen, AiPostsScreen } from "./src/screens/Ai";
import { MarketingHub } from "./src/screens/Marketing";
import { LoginScreen, OnboardingScreen } from "./src/screens/Auth";
import { BillScreen, BillsScreen, NewBillScreen } from "./src/screens/Bills";
import { HomeScreen } from "./src/screens/Home";
import { CustomerScreen, KhataScreen } from "./src/screens/Khata";
import { AutomationScreen, CampaignScreen, MoreScreen, OrdersScreen, ProductsScreen } from "./src/screens/More";
import { C, ToastProvider } from "./src/ui";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "home", label: "Home", icon: "🏠" },
  { key: "khata", label: "Khata", icon: "📒" },
  { key: "bills", label: "Bills", icon: "🧾" },
  { key: "ai", label: "Marketing", icon: "✨" },
  { key: "more", label: "More", icon: "☰" },
];

const TITLES: Record<Route["name"], string> = {
  customer: "Customer",
  newBill: "New bill",
  bill: "Bill",
  orders: "Online orders",
  automation: "Automation",
  campaign: "Campaign",
  products: "Products",
  aiChat: "Depioro AI",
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
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#eef0f4", backgroundColor: "#fff" }}>
          <Pressable onPress={pop} hitSlop={10} style={{ padding: 8 }}>
            <Text style={{ fontSize: 16, color: C.brand, fontWeight: "700" }}>‹ Back</Text>
          </Pressable>
          <Text style={{ fontSize: 16, fontWeight: "700", color: C.text, marginLeft: 4 }}>{TITLES[top.name]}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        {top ? (
          // key forces a fresh screen per route
          <View key={JSON.stringify(top)} style={{ flex: 1 }}>
            {renderRoute(top)}
          </View>
        ) : tab === "home" ? (
          <HomeScreen />
        ) : tab === "khata" ? (
          <KhataScreen />
        ) : tab === "bills" ? (
          <BillsScreen />
        ) : tab === "ai" ? (
          <MarketingHub />
        ) : (
          <MoreScreen />
        )}
      </View>
      <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: "#e2e8f0", backgroundColor: "#fff" }}>
        {TABS.map((t) => {
          const active = tab === t.key && !top;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={{ flex: 1, alignItems: "center", paddingVertical: 8 }}>
              <Text style={{ fontSize: 20, opacity: active ? 1 : 0.55 }}>{t.icon}</Text>
              <Text style={{ fontSize: 11, fontWeight: "700", color: active ? C.brand : C.muted, marginTop: 2 }}>{t.label}</Text>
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
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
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
        <ToastProvider>
          <AuthProvider>
            <Root />
          </AuthProvider>
        </ToastProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
