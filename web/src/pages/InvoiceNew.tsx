import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trash2, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button, Card, Field, Input, MoneyInput, Select, Textarea, cx, errorText, useToast } from "../components/ui";
import { api, post } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { rupees, toPaise, todayInput } from "../lib/format";
import { calcInvoice } from "../lib/gst";
import { useMeta, useStateName } from "../lib/hooks";
import type { Customer, Invoice, Product } from "../lib/types";
import { AddCustomerModal } from "./Khata";

interface Line {
  key: number;
  productId: string | null;
  name: string;
  hsnCode: string;
  unit: string;
  qty: string;
  price: string;
  gstRate: number;
}

let keySeq = 1;
const emptyLine = (): Line => ({ key: keySeq++, productId: null, name: "", hsnCode: "", unit: "pcs", qty: "1", price: "", gstRate: 0 });

export function InvoiceNewPage() {
  const business = useBusiness();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const { data: meta } = useMeta();
  const stateName = useStateName();
  const { data: customersData } = useQuery({ queryKey: ["customers", "", "all", "name"], queryFn: () => api<{ customers: Customer[] }>("/customers?sort=name") });
  const { data: products } = useQuery({ queryKey: ["products", ""], queryFn: () => api<Product[]>("/products") });
  const customers = customersData?.customers ?? [];

  const [customerId, setCustomerId] = useState(params.get("customer") ?? "");
  const [walkIn, setWalkIn] = useState({ name: "", phone: "" });
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [date, setDate] = useState(todayInput());
  const [pricesIncludeTax, setPricesIncludeTax] = useState(false);
  const [payment, setPayment] = useState<"FULL" | "CREDIT" | "PARTIAL">("FULL");
  const [partial, setPartial] = useState("");
  const [mode, setMode] = useState("CASH");
  const [notes, setNotes] = useState("");
  const [sendWa, setSendWa] = useState(true);
  const [addingCustomer, setAddingCustomer] = useState(false);

  const customer = customers.find((c) => c.id === customerId);
  const isGst = Boolean(business.gstin);
  const placeOfSupply = customer?.stateCode ?? customer?.gstin?.slice(0, 2) ?? business.stateCode;
  const interState = isGst && placeOfSupply !== business.stateCode;

  const totals = useMemo(
    () =>
      calcInvoice(
        lines.filter((l) => l.name && Number(l.qty) > 0).map((l) => ({ qty: Number(l.qty), unitPrice: toPaise(l.price), gstRate: l.gstRate })),
        { isGst, interState, pricesIncludeTax },
      ),
    [lines, isGst, interState, pricesIncludeTax],
  );
  const paidAmount = payment === "FULL" ? totals.total : payment === "CREDIT" ? 0 : Math.min(toPaise(partial), totals.total);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function pickProduct(key: number, name: string) {
    const p = products?.find((x) => x.name === name);
    if (p) update(key, { productId: p.id, name: p.name, hsnCode: p.hsnCode ?? "", unit: p.unit, price: String(p.price / 100), gstRate: p.gstRate });
    else update(key, { name, productId: null });
  }

  const save = useMutation({
    mutationFn: () =>
      post<Invoice>("/invoices", {
        customerId: customerId || null,
        customerName: customerId ? undefined : walkIn.name || "Cash customer",
        customerPhone: customerId ? undefined : walkIn.phone,
        date,
        pricesIncludeTax,
        items: lines
          .filter((l) => l.name && Number(l.qty) > 0)
          .map((l) => ({ productId: l.productId, name: l.name, hsnCode: l.hsnCode, unit: l.unit, qty: Number(l.qty), unitPrice: toPaise(l.price), gstRate: l.gstRate })),
        paidAmount,
        paymentMode: paidAmount > 0 ? mode : null,
        notes,
        sendWhatsApp: sendWa,
      }),
    onSuccess: (inv) => {
      ["invoices", "dashboard", "customers", "customer", "products"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(`Bill ${inv.number} created${sendWa && (customer?.phone || walkIn.phone) ? " and sent on WhatsApp" : ""}`);
      navigate(`/bills/${inv.id}`, { replace: true });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <>
      <Link to="/bills" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Bills
      </Link>
      <h1 className="mb-1 text-2xl font-bold">New {isGst ? "GST bill" : "bill"}</h1>
      <p className="mb-6 text-sm text-slate-500">
        {isGst
          ? interState
            ? `Inter-state supply to ${stateName(placeOfSupply)}: IGST will apply`
            : `Intra-state supply (${stateName(business.stateCode)}): CGST + SGST will apply`
          : "Add your GSTIN in Settings to make GST invoices"}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="grid gap-4 lg:grid-cols-3"
      >
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <Field label="Customer">
                <div className="flex gap-2">
                  <Select
                    value={customerId}
                    onChange={(e) => {
                      setCustomerId(e.target.value);
                      if (!e.target.value) setPayment("FULL");
                    }}
                  >
                    <option value="">Walk-in / cash customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` · ${c.phone.slice(-10)}` : ""}
                      </option>
                    ))}
                  </Select>
                  <Button type="button" variant="secondary" onClick={() => setAddingCustomer(true)} title="Add new customer">
                    <UserPlus className="size-4" />
                  </Button>
                </div>
              </Field>
              <Field label="Bill date">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>
            {!customerId && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Input placeholder="Customer name (optional)" value={walkIn.name} onChange={(e) => setWalkIn({ ...walkIn, name: e.target.value })} />
                <Input placeholder="Mobile, to send bill on WhatsApp" inputMode="numeric" maxLength={10} value={walkIn.phone} onChange={(e) => setWalkIn({ ...walkIn, phone: e.target.value.replace(/\D/g, "") })} />
              </div>
            )}
            {customer && customer.balance > 0 && <p className="mt-2 text-xs text-amber-700">Previous due: {rupees(customer.balance)}</p>}
          </Card>

          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Items</h2>
              {isGst && (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={pricesIncludeTax} onChange={(e) => setPricesIncludeTax(e.target.checked)} className="size-4 accent-brand-600" />
                  Prices include GST
                </label>
              )}
            </div>
            <datalist id="product-list">
              {products?.map((p) => (
                <option key={p.id} value={p.name}>
                  {rupees(p.price)}
                </option>
              ))}
            </datalist>
            <div className="space-y-3">
              {lines.map((l, i) => (
                <div key={l.key} className="grid grid-cols-12 gap-2 rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                  <div className="col-span-12 2xl:col-span-5">
                    <Input list="product-list" placeholder={`Item ${i + 1}: type or pick product`} value={l.name} onChange={(e) => pickProduct(l.key, e.target.value)} />
                  </div>
                  <div className="col-span-3 2xl:col-span-2">
                    <Input inputMode="decimal" placeholder="Qty" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value.replace(/[^\d.]/g, "") })} />
                  </div>
                  <div className="col-span-4 2xl:col-span-2">
                    <MoneyInput placeholder="Rate" value={l.price} onChange={(v) => update(l.key, { price: v })} />
                  </div>
                  <div className="col-span-4 2xl:col-span-2">
                    <Select value={l.gstRate} disabled={!isGst} onChange={(e) => update(l.key, { gstRate: Number(e.target.value) })}>
                      {meta?.gstRates.map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="col-span-1 flex items-center justify-end">
                    <button type="button" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [emptyLine()]))} className="p-1 text-slate-400 hover:text-red-600" title="Remove">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {l.name && (
                    <p className="col-span-12 text-right text-xs text-slate-500">
                      {isGst && l.hsnCode ? `HSN ${l.hsnCode} · ` : ""}
                      Line total: <b className="text-slate-700">{rupees(totals.lines[lines.filter((x) => x.name && Number(x.qty) > 0).findIndex((x) => x.key === l.key)]?.total ?? 0, { decimals: true })}</b>
                    </p>
                  )}
                </div>
              ))}
            </div>
            <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
              <Plus className="size-4" /> Add item
            </Button>
          </Card>

          <Card className="p-5">
            <Field label="Notes (optional)">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery details, warranty, etc." className="min-h-16" />
            </Field>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="sticky top-20 p-5">
            <h2 className="mb-3 font-semibold">Summary</h2>
            <div className="space-y-1.5 text-sm">
              <Row label={isGst ? "Taxable value" : "Subtotal"} value={rupees(totals.subtotal, { decimals: true })} />
              {isGst && !interState && (
                <>
                  <Row label="CGST" value={rupees(totals.cgst, { decimals: true })} />
                  <Row label="SGST" value={rupees(totals.sgst, { decimals: true })} />
                </>
              )}
              {isGst && interState && <Row label="IGST" value={rupees(totals.igst, { decimals: true })} />}
              {totals.roundOff !== 0 && <Row label="Round off" value={rupees(totals.roundOff, { decimals: true })} />}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold">
                <span>Total</span>
                <span>{rupees(totals.total)}</span>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <p className="text-sm font-medium text-slate-700">Payment</p>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
                {(
                  [
                    ["FULL", "Paid"],
                    ["PARTIAL", "Partial"],
                    ["CREDIT", "Udhaar"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    type="button"
                    key={k}
                    disabled={k !== "FULL" && !customerId}
                    onClick={() => setPayment(k)}
                    className={cx("rounded-lg py-1.5 disabled:opacity-40", payment === k ? "bg-white shadow-sm" : "text-slate-600")}
                    title={k !== "FULL" && !customerId ? "Pick a saved customer for credit bills" : undefined}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {payment === "PARTIAL" && <MoneyInput value={partial} onChange={setPartial} placeholder="Amount received" />}
              {paidAmount > 0 && (
                <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Card</option>
                  <option value="BANK">Bank transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </Select>
              )}
              {totals.total - paidAmount > 0 && <p className="text-sm text-amber-700">{rupees(totals.total - paidAmount)} will be added to {customer?.name ?? "the customer"}'s khata</p>}
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={sendWa} onChange={(e) => setSendWa(e.target.checked)} className="size-4 accent-brand-600" />
                Send bill on WhatsApp automatically
              </label>
            </div>
            <Button type="submit" size="lg" className="mt-5 w-full" loading={save.isPending} disabled={totals.total <= 0}>
              Save bill · {rupees(totals.total)}
            </Button>
          </Card>
        </div>
      </form>
      <AddCustomerModal open={addingCustomer} onClose={() => setAddingCustomer(false)} onCreated={(c) => {
        qc.invalidateQueries({ queryKey: ["customers"] });
        setCustomerId(c.id);
      }} />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <span className="font-medium text-slate-900">{value}</span>
    </div>
  );
}
