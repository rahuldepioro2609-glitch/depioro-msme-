import { useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { post, useApi } from "../api";
import { useNav } from "../context";
import { dateIN, initials, prettyPhone, rupees, timeAgo, toPaise } from "../format";
import type { Customer, LedgerEntry } from "../types";
import { Badge, Button, C, Card, ErrorBox, Input, Loading, Segmented, Sheet, T, s, useToast } from "../ui";

export function KhataScreen() {
  const nav = useNav();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "due" | "advance">("all");
  const [adding, setAdding] = useState(false);
  const { data, loading, error, reload } = useApi<{ customers: Customer[]; summary: { toCollect: number; toPay: number } }>(
    `/customers?q=${encodeURIComponent(q)}&filter=${filter}`,
    nav.version,
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <View style={[s.between, { marginBottom: 12 }]}>
          <Text style={s.h1}>Khata</Text>
          <Button title="+ Customer" small onPress={() => setAdding(true)} />
        </View>
        <View style={{ flexDirection: "row", gap: 12, marginBottom: 12 }}>
          <Card style={{ flex: 1, paddingVertical: 12 }}>
            <T muted size={12}>
              Lena hai
            </T>
            <T bold size={18} style={{ color: C.got }}>
              {rupees(data?.summary.toCollect ?? 0)}
            </T>
          </Card>
          <Card style={{ flex: 1, paddingVertical: 12 }}>
            <T muted size={12}>
              Dena hai
            </T>
            <T bold size={18} style={{ color: C.gave }}>
              {rupees(data?.summary.toPay ?? 0)}
            </T>
          </Card>
        </View>
        <TextInput placeholder="🔍  Search name or mobile" placeholderTextColor={C.faint} value={q} onChangeText={setQ} style={[s.input, { marginBottom: 10 }]} />
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            ["all", "All"],
            ["due", "Lena hai"],
            ["advance", "Dena hai"],
          ]}
        />
      </View>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && loading ? (
        <Loading />
      ) : (
        <FlatList
          data={data?.customers ?? []}
          keyExtractor={(c) => c.id}
          refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={reload} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ItemSeparatorComponent={() => <View style={s.divider} />}
          ListEmptyComponent={<T muted style={{ textAlign: "center", padding: 32 }}>No customers yet. Add your first customer.</T>}
          renderItem={({ item: c }) => (
            <Pressable onPress={() => nav.push({ name: "customer", id: c.id })} style={({ pressed }) => [s.row, { paddingVertical: 12, gap: 12, opacity: pressed ? 0.6 : 1 }]}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.brandSoft, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: C.brand, fontWeight: "800" }}>{initials(c.name)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <T bold>{c.name}</T>
                <T muted size={12}>
                  {c.phone ? prettyPhone(c.phone) : "No mobile"} · {timeAgo(c.updatedAt)}
                </T>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <T bold style={{ color: c.balance > 0 ? C.got : c.balance < 0 ? C.gave : C.faint }}>{rupees(Math.abs(c.balance))}</T>
                <T muted size={11}>
                  {c.balance > 0 ? "Lena hai" : c.balance < 0 ? "Dena hai" : "Settled"}
                </T>
              </View>
            </Pressable>
          )}
        />
      )}
      <AddCustomerSheet visible={adding} onClose={() => setAdding(false)} onCreated={(c) => nav.push({ name: "customer", id: c.id })} />
    </View>
  );
}

export function AddCustomerSheet({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: (c: Customer) => void }) {
  const toast = useToast();
  const nav = useNav();
  const [f, setF] = useState({ name: "", phone: "", opening: "", tags: "" });
  const [loading, setLoading] = useState(false);
  async function save() {
    setLoading(true);
    try {
      const c = await post<Customer>("/customers", {
        name: f.name,
        phone: f.phone,
        openingBalance: f.opening ? toPaise(f.opening) : undefined,
        tags: f.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      toast(`${c.name} added`);
      setF({ name: "", phone: "", opening: "", tags: "" });
      nav.refresh();
      onClose();
      onCreated(c);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Add customer">
      <Input label="Name *" value={f.name} onChangeText={(name) => setF({ ...f, name })} autoFocus />
      <Input label="Mobile (for WhatsApp reminders)" keyboardType="phone-pad" maxLength={10} value={f.phone} onChangeText={(t) => setF({ ...f, phone: t.replace(/\D/g, "") })} />
      <Input label="Opening balance (they owe you) ₹" keyboardType="decimal-pad" value={f.opening} onChangeText={(opening) => setF({ ...f, opening })} />
      <Input label="Tags (comma separated)" value={f.tags} onChangeText={(tags) => setF({ ...f, tags })} placeholder="regular, wholesale" />
      <Button title="Save customer" onPress={save} loading={loading} disabled={!f.name.trim()} style={{ marginBottom: 8 }} />
    </Sheet>
  );
}

interface Detail {
  customer: Customer;
  entries: LedgerEntry[];
  payLink: string;
  reminder: { text: string; waLink: string } | null;
}

export function CustomerScreen({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Detail>(`/customers/${id}`, nav.version);
  const [entry, setEntry] = useState<"GAVE" | "GOT" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function remind(channel: "WHATSAPP" | "CALL") {
    setBusy(channel);
    try {
      await post(`/customers/${id}/remind`, { channel });
      toast(channel === "CALL" ? "Reminder call placed ☎️" : "WhatsApp reminder sent ✅");
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const c = data.customer;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
        <Card>
          <T bold size={20}>
            {c.name}
          </T>
          <T muted>{c.phone ? prettyPhone(c.phone) : "No mobile number"}</T>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
            {c.tags.map((t) => (
              <Badge key={t} text={t} color={C.brand} bg={C.brandSoft} />
            ))}
          </View>
          <Text style={{ fontSize: 32, fontWeight: "800", marginTop: 12, color: c.balance > 0 ? C.got : c.balance < 0 ? C.gave : C.faint }}>{rupees(Math.abs(c.balance))}</Text>
          <T muted>{c.balance > 0 ? "You'll get (Lena hai)" : c.balance < 0 ? "You'll give (Dena hai)" : "All settled ✅"}</T>
          {c.lastReminderAt && (
            <T muted size={12} style={{ marginTop: 2 }}>
              Last reminder {timeAgo(c.lastReminderAt)}
            </T>
          )}
          {c.balance > 0 && c.phone && (
            <View style={{ gap: 8, marginTop: 14 }}>
              {data.reminder && <Button title="💬  Remind via my WhatsApp" variant="whatsapp" onPress={() => Linking.openURL(data.reminder!.waLink)} />}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button title="Auto WhatsApp" variant="secondary" small style={{ flex: 1 }} loading={busy === "WHATSAPP"} onPress={() => remind("WHATSAPP")} />
                <Button title="☎ Reminder call" variant="secondary" small style={{ flex: 1 }} loading={busy === "CALL"} onPress={() => remind("CALL")} />
              </View>
            </View>
          )}
        </Card>

        <View style={[s.between, { marginTop: 20, marginBottom: 8 }]}>
          <T bold size={16}>
            Entries
          </T>
          <Pressable onPress={() => nav.push({ name: "newBill", customerId: c.id })}>
            <T style={{ color: C.brand, fontWeight: "600" }}>+ New bill</T>
          </Pressable>
        </View>
        <Card style={{ paddingVertical: 4 }}>
          {data.entries.length === 0 && <T muted style={{ padding: 12 }}>No entries yet</T>}
          {data.entries.map((e, i) => (
            <View key={e.id}>
              {i > 0 && <View style={s.divider} />}
              <View style={[s.between, { paddingVertical: 10 }]}>
                <View style={{ flex: 1 }}>
                  <T bold>{e.note || (e.type === "GAVE" ? "Udhaar" : "Payment")}</T>
                  <T muted size={12}>
                    {dateIN(e.date)}
                  </T>
                </View>
                <T bold style={{ color: e.type === "GAVE" ? C.gave : C.got }}>
                  {e.type === "GAVE" ? "Gave " : "Got "}
                  {rupees(e.amount)}
                </T>
              </View>
            </View>
          ))}
        </Card>
      </ScrollView>

      <View style={{ position: "absolute", left: 16, right: 16, bottom: 16, flexDirection: "row", gap: 12 }}>
        <Button title="You gave ₹" variant="danger" style={{ flex: 1 }} onPress={() => setEntry("GAVE")} />
        <Button title="You got ₹" variant="success" style={{ flex: 1 }} onPress={() => setEntry("GOT")} />
      </View>
      <EntrySheet customer={c} type={entry} onClose={() => setEntry(null)} onSaved={() => nav.refresh()} />
    </View>
  );
}

function EntrySheet({ customer, type, onClose, onSaved }: { customer: Customer; type: "GAVE" | "GOT" | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  async function save() {
    setLoading(true);
    try {
      await post(`/customers/${customer.id}/entries`, { type, amount: toPaise(amount), note });
      toast(type === "GAVE" ? "Udhaar saved" : "Payment saved, receipt sent");
      setAmount("");
      setNote("");
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Sheet visible={type !== null} onClose={onClose} title={type === "GAVE" ? `You gave to ${customer.name}` : `You got from ${customer.name}`}>
      <Input label="Amount ₹" keyboardType="decimal-pad" value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.]/g, ""))} autoFocus style={{ fontSize: 22, fontWeight: "700" }} />
      <Input label="Note" value={note} onChangeText={setNote} placeholder={type === "GAVE" ? "e.g. Ration" : "e.g. Cash / UPI"} />
      <Button title="Save" variant={type === "GAVE" ? "danger" : "success"} onPress={save} loading={loading} disabled={!amount} style={{ marginBottom: 8 }} />
    </Sheet>
  );
}
