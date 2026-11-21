import { useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { api, post, useApi } from "../api";
import { useAuth, useNav } from "../context";
import { rupees, timeAgo } from "../format";
import type { Customer, Invoice, LedgerEntry } from "../types";
import { C, Card, ErrorBox, Loading, T, s, useToast } from "../ui";

interface Dashboard {
  toCollect: number;
  dueCustomersCount: number;
  toPay: number;
  todaySales: number;
  todayBills: number;
  monthSales: number;
  newOrders: number;
  messagesToday: number;
  dueCustomers: Customer[];
  recentEntries: (LedgerEntry & { customer: { name: string } })[];
  recentInvoices: Invoice[];
  lowStock: { id: string; name: string; stock: number; unit: string }[];
}

export function HomeScreen() {
  const { business, user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Dashboard>("/reports/dashboard", nav.version);
  const [reminding, setReminding] = useState(false);

  async function remindAll() {
    setReminding(true);
    try {
      const r = await post<{ whatsapp: number; calls: number; failed: number }>("/automations/PAYMENT_REMINDER/run");
      toast(`Sent: ${r.whatsapp} WhatsApp, ${r.calls} calls`);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setReminding(false);
    }
  }

  async function shareStore() {
    try {
      const store = await api<{ waShare: string }>("/store");
      await Linking.openURL(store.waShare);
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={reload} />}>
      <T muted>Namaste{user?.name ? `, ${user.name.split(" ")[0]}` : ""} 👋</T>
      <Text style={[s.h1, { marginBottom: 16 }]}>{business?.name}</Text>

      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && loading && <Loading />}
      {data && (
        <>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Card style={{ flex: 1 }}>
              <T muted size={12}>
                You'll get (Lena hai)
              </T>
              <Text style={{ fontSize: 22, fontWeight: "800", color: C.got, marginTop: 4 }}>{rupees(data.toCollect)}</Text>
              <T muted size={11}>
                {data.dueCustomersCount} customers
              </T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T muted size={12}>
                You'll give (Dena hai)
              </T>
              <Text style={{ fontSize: 22, fontWeight: "800", color: C.gave, marginTop: 4 }}>{rupees(data.toPay)}</Text>
              <T muted size={11}>
                Advance received
              </T>
            </Card>
          </View>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
            <Card style={{ flex: 1 }}>
              <T muted size={12}>
                Today's sales
              </T>
              <Text style={{ fontSize: 20, fontWeight: "800", color: C.text, marginTop: 4 }}>{rupees(data.todaySales)}</Text>
              <T muted size={11}>
                {data.todayBills} bills
              </T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T muted size={12}>
                This month
              </T>
              <Text style={{ fontSize: 20, fontWeight: "800", color: C.text, marginTop: 4 }}>{rupees(data.monthSales)}</Text>
              <T muted size={11}>
                {data.messagesToday} messages today
              </T>
            </Card>
          </View>

          <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
            <Action label="New bill" icon="🧾" color={C.brand} onPress={() => nav.push({ name: "newBill" })} />
            <Action label={reminding ? "Sending…" : "Remind dues"} icon="🔔" color={C.got} onPress={remindAll} />
            <Action label={`Orders${data.newOrders ? ` (${data.newOrders})` : ""}`} icon="🛒" color="#d97706" onPress={() => nav.push({ name: "orders" })} />
            <Action label="Share store" icon="📣" color={C.whatsapp} onPress={shareStore} />
          </View>

          <Pressable onPress={() => nav.setTab("ai")} style={({ pressed }) => [{ marginTop: 16, borderRadius: 18, padding: 16, backgroundColor: C.brand, opacity: pressed ? 0.9 : 1 }]}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }}>✨ Depioro AI</Text>
            <Text style={{ color: "#ffffffcc", marginTop: 4, fontSize: 13 }}>Poochhiye: "Is mahine kitni sale hui?" ya "Diwali ka post banao"</Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
              <Pressable onPress={() => nav.push({ name: "aiPosts" })} style={{ backgroundColor: "#ffffff26", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>AI posts</Text>
              </Pressable>
              <Pressable onPress={() => nav.setTab("ai")} style={{ backgroundColor: "#ffffff26", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>Ask AI</Text>
              </Pressable>
            </View>
          </Pressable>

          {data.lowStock.length > 0 && (
            <Card style={{ marginTop: 16, backgroundColor: C.amberSoft, borderColor: "#fde68a" }}>
              <T bold style={{ color: C.amber, marginBottom: 6 }}>
                ⚠️ Low stock
              </T>
              {data.lowStock.map((p) => (
                <View key={p.id} style={s.between}>
                  <T>{p.name}</T>
                  <T bold style={{ color: C.amber }}>
                    {p.stock} {p.unit}
                  </T>
                </View>
              ))}
            </Card>
          )}

          <Card style={{ marginTop: 16 }}>
            <View style={[s.between, { marginBottom: 8 }]}>
              <T bold size={16}>
                Top dues
              </T>
              <Pressable onPress={() => nav.setTab("khata")}>
                <T style={{ color: C.brand, fontWeight: "600" }}>See all</T>
              </Pressable>
            </View>
            {data.dueCustomers.length === 0 && <T muted>No pending dues 🎉</T>}
            {data.dueCustomers.map((c) => (
              <Pressable key={c.id} onPress={() => nav.push({ name: "customer", id: c.id })} style={[s.between, { paddingVertical: 10 }]}>
                <View>
                  <T bold>{c.name}</T>
                  <T muted size={12}>
                    {c.lastReminderAt ? `Reminded ${timeAgo(c.lastReminderAt)}` : "Not reminded yet"}
                  </T>
                </View>
                <T bold style={{ color: C.got }}>
                  {rupees(c.balance)}
                </T>
              </Pressable>
            ))}
          </Card>

          <Card style={{ marginTop: 16 }}>
            <T bold size={16} style={{ marginBottom: 8 }}>
              Recent activity
            </T>
            {data.recentEntries.map((e) => (
              <View key={e.id} style={[s.between, { paddingVertical: 8 }]}>
                <View style={{ flex: 1 }}>
                  <T bold>{e.customer.name}</T>
                  <T muted size={12}>
                    {e.note || (e.type === "GAVE" ? "Udhaar diya" : "Payment mila")} · {timeAgo(e.date)}
                  </T>
                </View>
                <T bold style={{ color: e.type === "GAVE" ? C.gave : C.got }}>
                  {e.type === "GAVE" ? "−" : "+"}
                  {rupees(e.amount)}
                </T>
              </View>
            ))}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

function Action({ label, icon, color, onPress }: { label: string; icon: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flex: 1, alignItems: "center", opacity: pressed ? 0.7 : 1 }]}>
      <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 22 }}>{icon}</Text>
      </View>
      <Text style={{ fontSize: 11, fontWeight: "600", color: C.text, marginTop: 6, textAlign: "center" }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
