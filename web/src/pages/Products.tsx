import { tr } from "../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, MoneyInput, PageHeader, Select, Spinner, Toggle, errorText, useToast } from "../components/ui";
import { api, del, post, put } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { rupees, toPaise, toRupeeInput } from "../lib/format";
import { useMeta } from "../lib/hooks";
import type { Product } from "../lib/types";

export function ProductsPage() {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ["products", q], queryFn: () => api<Product[]>(`/products?q=${encodeURIComponent(q)}`), placeholderData: (p) => p });

  return (
    <>
      <PageHeader
        title={tr("Products")}
        subtitle={tr("Items for bills and your online store, with GST rate and stock")}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" /> {tr("Add product")}
          </Button>
        }
      />
      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder={tr("Search products")} value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
        </div>
        {isLoading ? (
          <Spinner />
        ) : !data?.length ? (
          <EmptyState icon={<Package className="size-6" />} title={tr("No products yet")} text={tr("Products add karein, bill banana aur online bechna aasaan ho jayega.")} action={<Button onClick={() => setEditing("new")}>{tr("Add product")}</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-3 font-medium">{tr("Product")}</th>
                  <th className="px-4 py-3 text-right font-medium">{tr("Price")}</th>
                  <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">GST</th>
                  <th className="px-4 py-3 text-right font-medium">{tr("Stock")}</th>
                  <th className="hidden px-4 py-3 text-right font-medium md:table-cell">{tr("Store")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((p) => {
                  const low = p.stock != null && p.lowStockAt != null && p.stock <= p.lowStockAt;
                  return (
                    <tr key={p.id} onClick={() => setEditing(p)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt="" className="size-10 rounded-lg object-cover" />
                          ) : (
                            <div className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                              <Package className="size-5" />
                            </div>
                          )}
                          <div>
                            <p className="font-medium">{p.name}</p>
                            <p className="text-xs text-slate-500">
                              {p.category ?? "Uncategorised"}
                              {p.hsnCode ? ` · HSN ${p.hsnCode}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-semibold">{rupees(p.price)}</p>
                        <p className="text-xs text-slate-500">{tr("per")} {p.unit}</p>
                      </td>
                      <td className="hidden px-4 py-3 text-right sm:table-cell">{p.gstRate}%</td>
                      <td className="px-4 py-3 text-right">{p.stock == null ? <span className="text-slate-400">-</span> : low ? <Badge color="amber">{p.stock} {tr("left")}</Badge> : p.stock}</td>
                      <td className="hidden px-4 py-3 text-right md:table-cell">{p.showInStore ? <Badge color="green">{tr("Visible")}</Badge> : <Badge>{tr("Hidden")}</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <ProductModal product={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function ProductModal({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const business = useBusiness();
  const { data: meta } = useMeta();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    name: product?.name ?? "",
    category: product?.category ?? "",
    unit: product?.unit ?? "pcs",
    price: toRupeeInput(product?.price),
    mrp: toRupeeInput(product?.mrp),
    hsnCode: product?.hsnCode ?? "",
    gstRate: product?.gstRate ?? (business.gstin ? 18 : 0),
    stock: product?.stock?.toString() ?? "",
    lowStockAt: product?.lowStockAt?.toString() ?? "",
    imageUrl: product?.imageUrl ?? "",
    description: product?.description ?? "",
    showInStore: product?.showInStore ?? true,
  });
  const done = (msg: string) => {
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    toast(msg);
    onClose();
  };
  const body = () => ({
    ...f,
    price: toPaise(f.price),
    mrp: f.mrp ? toPaise(f.mrp) : null,
    stock: f.stock === "" ? null : Number(f.stock),
    lowStockAt: f.lowStockAt === "" ? null : Number(f.lowStockAt),
  });
  const save = useMutation({
    mutationFn: () => (product ? put(`/products/${product.id}`, body()) : post("/products", body())),
    onSuccess: () => done(product ? tr("Product updated") : tr("Product added")),
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => del(`/products/${product!.id}`), onSuccess: () => done(tr("Product deleted")) });

  return (
    <Modal open onClose={onClose} title={product ? tr("Edit product") : tr("Add product")} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <Field label={tr("Product name *")} className="sm:col-span-2">
          <Input required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tr("e.g. Aashirvaad Atta 5kg")} />
        </Field>
        <Field label={`Selling price * ${business.gstin ? "(before GST)" : ""}`}>
          <MoneyInput required value={f.price} onChange={(v) => setF({ ...f, price: v })} />
        </Field>
        <Field label={tr("MRP (optional)")}>
          <MoneyInput value={f.mrp} onChange={(v) => setF({ ...f, mrp: v })} />
        </Field>
        <Field label={tr("Unit")}>
          <Select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>
            {["pcs", "kg", "g", "litre", "ml", "box", "pack", "bag", "dozen", "metre", "hour", "service"].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Category")}>
          <Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder={tr("e.g. Snacks")} />
        </Field>
        <Field label={tr("GST rate")}>
          <Select value={f.gstRate} onChange={(e) => setF({ ...f, gstRate: Number(e.target.value) })}>
            {meta?.gstRates.map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("HSN / SAC code")}>
          <Input inputMode="numeric" maxLength={8} value={f.hsnCode} onChange={(e) => setF({ ...f, hsnCode: e.target.value.replace(/\D/g, "") })} placeholder="e.g. 1905" />
        </Field>
        <Field label={tr("Stock")} hint={tr("Leave empty if you don't track stock")}>
          <Input inputMode="numeric" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value.replace(/[^\d-]/g, "") })} />
        </Field>
        <Field label={tr("Low stock alert at")} hint={tr("WhatsApp alert when stock reaches this")}>
          <Input inputMode="numeric" value={f.lowStockAt} onChange={(e) => setF({ ...f, lowStockAt: e.target.value.replace(/\D/g, "") })} />
        </Field>
        <Field label={tr("Image URL (optional)")} className="sm:col-span-2">
          <Input value={f.imageUrl} onChange={(e) => setF({ ...f, imageUrl: e.target.value })} placeholder="https://…" />
        </Field>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 sm:col-span-2">
          <div>
            <p className="text-sm font-medium">{tr("Show in online store")}</p>
            <p className="text-xs text-slate-500">{tr("Customers can order this from your store link")}</p>
          </div>
          <Toggle checked={f.showInStore} onChange={(v) => setF({ ...f, showInStore: v })} />
        </div>
        <div className="flex gap-2 sm:col-span-2">
          {product && (
            <Button type="button" variant="ghost" className="text-red-600" onClick={() => confirm(tr("Delete this product?")) && remove.mutate()}>
              <Trash2 className="size-4" /> {tr("Delete")}
            </Button>
          )}
          <Button type="submit" className="flex-1" loading={save.isPending}>
            {product ? tr("Save changes") : tr("Add product")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
