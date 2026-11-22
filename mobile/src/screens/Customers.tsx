import { useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { post, useApi } from "../api";
import { useNav } from "../context";
import { initials, prettyPhone } from "../format";
import { Badge, Button, C, ErrorBox, Input, Loading, Sheet, T, s, useToast } from "../ui";

interface Contact {
  id: string;
  name: string;
  phone: string | null;
  tags: string[];
}

/** Contact list for WhatsApp offers and review requests. */
export function CustomersScreen() {
  const nav = useNav();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", tags: "" });
  const [saving, setSaving] = useState(false);
  const { data, loading, error, reload } = useApi<{ customers: Contact[] }>(`/customers?q=${encodeURIComponent(q)}&sort=recent`, nav.version);

  async function save() {
    setSaving(true);
    try {
      await post("/customers", {
        name: f.name,
        phone: f.phone,
        tags: f.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      toast(`${f.name} added`);
      setF({ name: "", phone: "", tags: "" });
      setAdding(false);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, paddingBottom: 8, gap: 10 }}>
        <View style={s.between}>
          <Text style={s.h1}>Customers</Text>
          <Button title="+ Add" small onPress={() => setAdding(true)} />
        </View>
        <T muted size={12}>
          Used for WhatsApp offers, festival wishes and Google review requests
        </T>
        <TextInput placeholder="🔍  Search name or mobile" placeholderTextColor={C.faint} value={q} onChangeText={setQ} style={s.input} />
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
          ListEmptyComponent={<T muted style={{ textAlign: "center", padding: 32 }}>No customers yet. Add the people you want to send offers to.</T>}
          renderItem={({ item: c }) => (
            <View style={[s.row, { paddingVertical: 12, gap: 12 }]}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.brandSoft, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: C.brand, fontWeight: "800" }}>{initials(c.name)}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold>{c.name}</T>
                <T muted size={12}>
                  {c.phone ? prettyPhone(c.phone) : "No mobile"}
                </T>
                {c.tags.length > 0 && (
                  <View style={{ flexDirection: "row", gap: 4, flexWrap: "wrap" }}>
                    {c.tags.map((t) => (
                      <Badge key={t} text={t} color={C.brand} bg={C.brandSoft} />
                    ))}
                  </View>
                )}
              </View>
              {c.phone && (
                <Pressable onPress={() => Linking.openURL(`https://wa.me/${c.phone!.replace(/\D/g, "")}`)} hitSlop={8}>
                  <Text style={{ fontSize: 22 }}>💬</Text>
                </Pressable>
              )}
            </View>
          )}
        />
      )}
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add customer">
        <Input label="Name *" value={f.name} onChangeText={(name) => setF({ ...f, name })} autoFocus />
        <Input label="WhatsApp number" keyboardType="phone-pad" maxLength={10} value={f.phone} onChangeText={(t) => setF({ ...f, phone: t.replace(/\D/g, "") })} />
        <Input label="Tags (comma separated)" value={f.tags} onChangeText={(tags) => setF({ ...f, tags })} placeholder="regular, vip" />
        <Button title="Save customer" onPress={save} loading={saving} disabled={!f.name.trim()} style={{ marginBottom: 8 }} />
      </Sheet>
    </View>
  );
}
