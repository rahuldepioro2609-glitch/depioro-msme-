import { useMemo, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, post, useApi } from "../api";
import { useAuth, useNav } from "../context";
import { dateIN, rupees, toPaise } from "../format";
import type { Customer, Invoice, Product } from "../types";
import { Badge, Button, C, Card, ErrorBox, Input, Loading, Segmented, Sheet, T, s, useToast } from "../ui";

const STATUS = {
  PAID: { text: "Paid", color: C.got, bg: "#ecfdf5" },
  PARTIAL: { text: "Partial", color: C.amber, bg: C.amberSoft },
  UNPAID: { text: "Unpaid", color: C.gave, bg: "#fef2f2" },
  CANCELLED: { text: "Cancelled", color: C.muted, bg: "#f1f5f9" },
};

export function StatusBadge({ status }: { status: Invoice["status"] }) {
  const x = STATUS[status];
  return <Badge text={x.text} color={x.color} bg={x.bg} />;
}

export function BillsScreen() {
  const nav = useNav();
  const [q, setQ] = useState("");
  const { data, loading, error, reload } = useApi<Invoice[]>(`/invoices?q=${encodeURIComponent(q)}`, nav.version);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, paddingBottom: 8 }}>
        <View style={[s.between, { marginBottom: 12 }]}>
          <Text style={s.h1}>Bills</Text>
          <Button title="+ New bill" small onPress={() => nav.push({ name: "newBill" })} />
        </View>
        <TextInput placeholder="🔍  Search bill no. or customer" placeholderTextColor={C.faint} value={q} onChangeText={setQ} style={s.input} />
      </View>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && loading ? (
        <Loading />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(i) => i.id}
          refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={reload} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
          ItemSeparatorComponent={() => <View style={s.divider} />}
          ListEmptyComponent={<T muted style={{ textAlign: "center", padding: 32 }}>No bills yet</T>}
          renderItem={({ item: inv }) => (
            <Pressable onPress={() => nav.push({ name: "bill", id: inv.id })} style={({ pressed }) => [s.between, { paddingVertical: 12, opacity: pressed ? 0.6 : 1 }]}>
              <View>
                <T bold>{inv.customerName}</T>
                <T muted size={12}>
                  {inv.number} · {dateIN(inv.date)}
                </T>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <T bold>{rupees(inv.total)}</T>
                <StatusBadge status={inv.status} />
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

interface Line {
  product: Product;
  qty: number;
}

export function NewBillScreen({ customerId }: { customerId?: string }) {
  const nav = useNav();
  const toast = useToast();
  const { business } = useAuth();
  const { data: products } = useApi<Product[]>("/products");
  const { data: customers } = useApi<{ customers: Customer[] }>("/customers?sort=name");
  const [customer, setCustomer] = useState<string | undefined>(customerId);
  const [lines, setLines] = useState<Line[]>([]);
  const [payment, setPayment] = useState<"PAID" | "CREDIT">("PAID");
  const [picking, setPicking] = useState<"product" | "customer" | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);

  const selected = customers?.customers.find((c) => c.id === customer);
  const isGst = Boolean(business?.gstin);
  const interState = isGst && (selected?.stateCode ?? selected?.gstin?.slice(0, 2) ?? business?.stateCode) !== business?.stateCode;

  // same maths as the server
  const totals = useMemo(() => {
    let taxable = 0;
    let tax = 0;
    for (const l of lines) {
      const t = Math.round(l.qty * l.product.price);
      taxable += t;
      tax += isGst ? Math.round((t * l.product.gstRate) / 100) : 0;
    }
    const total = Math.round((taxable + tax) / 100) * 100;
    return { taxable, tax, total };
  }, [lines, isGst]);

  const setQty = (id: string, d: number) => setLines((ls) => ls.map((l) => (l.product.id === id ? { ...l, qty: Math.max(0, l.qty + d) } : l)).filter((l) => l.qty > 0));

  async function save() {
    setSaving(true);
    try {
      const inv = await post<Invoice>("/invoices", {
        customerId: customer ?? null,
        customerName: customer ? undefined : "Cash customer",
        items: lines.map((l) => ({ productId: l.product.id, name: l.product.name, hsnCode: l.product.hsnCode, unit: l.product.unit, qty: l.qty, unitPrice: l.product.price, gstRate: l.product.gstRate })),
        paidAmount: payment === "PAID" ? totals.total : 0,
        paymentMode: payment === "PAID" ? "CASH" : null,
      });
      toast(`Bill ${inv.number} created`);
      nav.refresh();
      nav.replace({ name: "bill", id: inv.id });
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  const filteredProducts = (products ?? []).filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
  const filteredCustomers = (customers?.customers ?? []).filter((c) => c.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140 }}>
        <Text style={[s.h1, { marginBottom: 4 }]}>New {isGst ? "GST bill" : "bill"}</Text>
        <T muted style={{ marginBottom: 16 }}>
          {isGst ? (interState ? "Inter-state: IGST applies" : "Intra-state: CGST + SGST apply") : "Non-GST bill (add GSTIN on web settings)"}
        </T>

        <Card>
          <T muted size={12}>
            Customer
          </T>
          <Pressable
            onPress={() => {
              setSearch("");
              setPicking("customer");
            }}
            style={[s.between, { marginTop: 6 }]}
          >
            <T bold size={16}>
              {selected?.name ?? "Walk-in / cash customer"}
            </T>
            <T style={{ color: C.brand, fontWeight: "600" }}>Change</T>
          </Pressable>
          {selected && selected.balance > 0 && (
            <T size={12} style={{ color: C.amber, marginTop: 4 }}>
              Previous due {rupees(selected.balance)}
            </T>
          )}
        </Card>

        <Card style={{ marginTop: 12 }}>
          <View style={[s.between, { marginBottom: 8 }]}>
            <T bold size={16}>
              Items
            </T>
            <Button
              title="+ Add item"
              small
              variant="secondary"
              onPress={() => {
                setSearch("");
                setPicking("product");
              }}
            />
          </View>
          {lines.length === 0 && <T muted>No items yet. Tap "Add item".</T>}
          {lines.map((l) => (
            <View key={l.product.id} style={[s.between, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9" }]}>
              <View style={{ flex: 1 }}>
                <T bold>{l.product.name}</T>
                <T muted size={12}>
                  {rupees(l.product.price)} / {l.product.unit}
                  {isGst ? ` · GST ${l.product.gstRate}%` : ""}
                </T>
              </View>
              <View style={[s.row, { gap: 10 }]}>
                <Pressable onPress={() => setQty(l.product.id, -1)} style={qtyBtn}>
                  <Text style={{ fontSize: 18, color: C.brand, fontWeight: "700" }}>−</Text>
                </Pressable>
                <T bold>{l.qty}</T>
                <Pressable onPress={() => setQty(l.product.id, 1)} style={qtyBtn}>
                  <Text style={{ fontSize: 18, color: C.brand, fontWeight: "700" }}>+</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </Card>

        <Card style={{ marginTop: 12, gap: 6 }}>
          <View style={s.between}>
            <T muted>Taxable value</T>
            <T>{rupees(totals.taxable, true)}</T>
          </View>
          {isGst && (
            <View style={s.between}>
              <T muted>{interState ? "IGST" : "CGST + SGST"}</T>
              <T>{rupees(totals.tax, true)}</T>
            </View>
          )}
          <View style={[s.between, { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 8, marginTop: 4 }]}>
            <T bold size={18}>
              Total
            </T>
            <T bold size={18}>
              {rupees(totals.total)}
            </T>
          </View>
          <View style={{ marginTop: 10 }}>
            <Segmented
              value={payment}
              onChange={(v) => (v === "CREDIT" && !customer ? toast("Pick a saved customer for udhaar bills", true) : setPayment(v))}
              options={[
                ["PAID", "Paid now"],
                ["CREDIT", "Udhaar (credit)"],
              ]}
            />
          </View>
        </Card>
      </ScrollView>

      <View style={{ position: "absolute", left: 16, right: 16, bottom: 16 }}>
        <Button title={`Save bill · ${rupees(totals.total)}`} onPress={save} loading={saving} disabled={lines.length === 0} />
      </View>

      <Sheet visible={picking !== null} onClose={() => setPicking(null)} title={picking === "product" ? "Add item" : "Pick customer"}>
        <TextInput placeholder="Search" placeholderTextColor={C.faint} value={search} onChangeText={setSearch} style={[s.input, { marginBottom: 8 }]} />
        {picking === "customer" && (
          <Pressable
            onPress={() => {
              setCustomer(undefined);
              setPayment("PAID");
              setPicking(null);
            }}
            style={{ paddingVertical: 12 }}
          >
            <T bold>Walk-in / cash customer</T>
          </Pressable>
        )}
        {picking === "customer" &&
          filteredCustomers.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => {
                setCustomer(c.id);
                setPicking(null);
              }}
              style={[s.between, { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "#f1f5f9" }]}
            >
              <T>{c.name}</T>
              {c.balance > 0 && <T style={{ color: C.got }}>{rupees(c.balance)}</T>}
            </Pressable>
          ))}
        {picking === "product" &&
          filteredProducts.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => {
                setLines((ls) => (ls.some((l) => l.product.id === p.id) ? ls.map((l) => (l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { product: p, qty: 1 }]));
                setPicking(null);
              }}
              style={[s.between, { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "#f1f5f9" }]}
            >
              <View style={{ flex: 1 }}>
                <T>{p.name}</T>
                {p.stock != null && (
                  <T muted size={12}>
                    Stock: {p.stock}
                  </T>
                )}
              </View>
              <T bold>{rupees(p.price)}</T>
            </Pressable>
          ))}
        <View style={{ height: 16 }} />
      </Sheet>
    </View>
  );
}

const qtyBtn = { width: 32, height: 32, borderRadius: 10, backgroundColor: C.brandSoft, alignItems: "center" as const, justifyContent: "center" as const };

interface BillDetail {
  invoice: Invoice & { items: NonNullable<Invoice["items"]> };
  shareLink: string;
  waLink: string | null;
  shareText: string;
}

export function BillScreen({ id }: { id: string }) {
  const nav = useNav();
  const toast = useToast();
  const { data, error, reload } = useApi<BillDetail>(`/invoices/${id}`, nav.version);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const inv = data.invoice;
  const due = inv.total - inv.paidAmount;

  async function autoSend() {
    setBusy(true);
    try {
      await post(`/invoices/${id}/send`);
      toast("Bill sent on WhatsApp ✅");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  async function recordPayment() {
    setBusy(true);
    try {
      await api(`/invoices/${id}/payments`, { method: "POST", body: { amount: toPaise(amount), mode: "UPI" } });
      toast("Payment recorded");
      setPaying(false);
      nav.refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <View style={[s.between, { marginBottom: 12 }]}>
        <Text style={s.h1}>{inv.number}</Text>
        <StatusBadge status={inv.status} />
      </View>
      <Card>
        <T muted size={12}>
          Bill to
        </T>
        <T bold size={16}>
          {inv.customerName}
        </T>
        <T muted size={12}>
          {dateIN(inv.date)}
        </T>
        <View style={{ marginTop: 12 }}>
          {inv.items.map((it) => (
            <View key={it.id} style={[s.between, { paddingVertical: 6 }]}>
              <View style={{ flex: 1 }}>
                <T>{it.name}</T>
                <T muted size={12}>
                  {it.qty} {it.unit} × {rupees(it.unitPrice, true)}
                  {inv.isGst ? ` · GST ${it.gstRate}%` : ""}
                </T>
              </View>
              <T bold>{rupees(it.total, true)}</T>
            </View>
          ))}
        </View>
        <View style={[s.divider, { marginVertical: 8 }]} />
        <Row label="Taxable value" value={rupees(inv.subtotal, true)} />
        {inv.cgst > 0 && <Row label="CGST" value={rupees(inv.cgst, true)} />}
        {inv.sgst > 0 && <Row label="SGST" value={rupees(inv.sgst, true)} />}
        {inv.igst > 0 && <Row label="IGST" value={rupees(inv.igst, true)} />}
        {inv.roundOff !== 0 && <Row label="Round off" value={rupees(inv.roundOff, true)} />}
        <View style={[s.between, { marginTop: 6 }]}>
          <T bold size={18}>
            Total
          </T>
          <T bold size={18}>
            {rupees(inv.total)}
          </T>
        </View>
        {due > 0 && inv.status !== "CANCELLED" && (
          <View style={[s.between, { marginTop: 4 }]}>
            <T style={{ color: C.gave, fontWeight: "700" }}>Balance due</T>
            <T style={{ color: C.gave, fontWeight: "700" }}>{rupees(due)}</T>
          </View>
        )}
      </Card>

      <View style={{ gap: 10, marginTop: 16 }}>
        {data.waLink && <Button title="💬  Share on my WhatsApp" variant="whatsapp" onPress={() => Linking.openURL(data.waLink!)} />}
        {inv.customerPhone && inv.status !== "CANCELLED" && <Button title="Auto-send on WhatsApp" variant="secondary" onPress={autoSend} loading={busy && !paying} />}
        <Button title="Open printable bill / PDF" variant="secondary" onPress={() => Linking.openURL(data.shareLink)} />
        {due > 0 && inv.status !== "CANCELLED" && (
          <Button
            title="Record payment"
            variant="success"
            onPress={() => {
              setAmount(String(due / 100));
              setPaying(true);
            }}
          />
        )}
      </View>

      <Sheet visible={paying} onClose={() => setPaying(false)} title="Record payment">
        <Input label={`Amount ₹ (due ${rupees(due)})`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Button title="Save payment" variant="success" onPress={recordPayment} loading={busy} style={{ marginBottom: 8 }} />
      </Sheet>
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={[s.between, { paddingVertical: 2 }]}>
      <T muted>{label}</T>
      <T>{value}</T>
    </View>
  );
}
