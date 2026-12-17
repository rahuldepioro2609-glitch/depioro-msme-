import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, ExternalLink, Globe, MessageCircle, Minus, Package, Phone, Plus, Search, ShieldCheck, ShoppingCart, Star, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Field, Input, Spinner, Textarea, cx, errorText } from "../../components/ui";
import { api, post } from "../../lib/api";
import { prettyPhone, rupees } from "../../lib/format";

interface StoreProduct {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  price: number;
  mrp: number | null;
  imageUrl: string | null;
  inStock: boolean;
}
interface StoreData {
  business: {
    name: string;
    phone: string;
    address: string | null;
    city: string | null;
    storeTagline: string | null;
    storeDeliveryNote: string | null;
    brandColor: string;
    category: string | null;
    logoUrl?: string | null;
    coverUrl?: string | null;
    description?: string | null;
    websiteUrl?: string | null;
    branchLabel?: string | null;
    socialLinks?: { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null;
    openStatus?: { isOpen: boolean; label: string; todayHours: string } | null;
  };
  products: StoreProduct[];
  reviews?: {
    summary: { averageRating: number; totalReviews: number; fiveStarCount: number; trustLabel: string };
    items: { id: string; author: string; initials: string; rating: number; text: string; reply: string | null; dateIso: string }[];
    ctaUrl: string | null;
    ctaText: string;
    showDate: boolean;
    showWriteReviewCta: boolean;
  } | null;
  seo?: {
    meta: {
      title: string;
      description: string;
      canonicalUrl: string;
      ogTitle: string;
      ogDescription: string;
      ogImage: string | null;
    };
    jsonLd: Record<string, unknown>;
  };
}

export function PublicStorePage() {
  const { slug } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["public-store", slug], queryFn: () => api<StoreData>(`/public/store/${slug}`), retry: false });

  useEffect(() => {
    if (!data?.seo) return;
    const prevTitle = document.title;
    document.title = data.seo.meta.title;

    const setMeta = (attr: "name" | "property", key: string, content: string) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = content;
    };
    setMeta("name", "description", data.seo.meta.description);
    setMeta("property", "og:title", data.seo.meta.ogTitle);
    setMeta("property", "og:description", data.seo.meta.ogDescription);
    if (data.seo.meta.ogImage) setMeta("property", "og:image", data.seo.meta.ogImage);

    const scriptId = "depioro-store-jsonld";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(data.seo.jsonLd);

    return () => {
      document.title = prevTitle;
      document.getElementById(scriptId)?.remove();
    };
  }, [data?.seo]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [inquireOpen, setInquireOpen] = useState(() => new URLSearchParams(window.location.search).get("inquire") === "1");
  const [inquireDone, setInquireDone] = useState<string | null>(null);
  const [inquireForm, setInquireForm] = useState({ name: "", phone: "", email: "", productInterest: "", notes: "" });
  const [placed, setPlaced] = useState<{ number: number; total: number } | null>(null);
  const [form, setForm] = useState({ customerName: "", customerPhone: "", address: "", note: "" });

  const categories = useMemo(() => [...new Set(data?.products.map((p) => p.category).filter(Boolean) as string[])], [data]);
  const visible = data?.products.filter((p) => (!category || p.category === category) && p.name.toLowerCase().includes(q.toLowerCase())) ?? [];
  const items = Object.entries(cart).filter(([, n]) => n > 0);
  const count = items.reduce((s, [, n]) => s + n, 0);
  const total = items.reduce((s, [id, n]) => s + (data?.products.find((p) => p.id === id)?.price ?? 0) * n, 0);
  const add = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));

  const order = useMutation({
    mutationFn: () => post<{ number: number; total: number }>(`/public/store/${slug}/orders`, { ...form, items: items.map(([productId, qty]) => ({ productId, qty })) }),
    onSuccess: (o) => {
      setPlaced(o);
      setCart({});
      setCheckout(false);
    },
  });

  const inquire = useMutation({
    mutationFn: () => {
      const qs = new URLSearchParams(window.location.search);
      return post<{ message: string }>(`/public/store/${slug}/inquire`, {
        channel: "MICROSITE",
        name: inquireForm.name,
        phone: inquireForm.phone || null,
        email: inquireForm.email || null,
        productInterest: inquireForm.productInterest || null,
        notes: inquireForm.notes || null,
        utmSource: qs.get("utm_source"),
        utmMedium: qs.get("utm_medium"),
        utmCampaign: qs.get("utm_campaign"),
      });
    },
    onSuccess: (res) => {
      setInquireDone(res.message);
      setInquireForm({ name: "", phone: "", email: "", productInterest: "", notes: "" });
    },
  });

  if (isLoading) return <Spinner className="min-h-screen" />;
  if (error || !data)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
        <Package className="size-10 text-slate-300" />
        <p className="mt-3 font-semibold">This store is not available</p>
        <p className="text-sm text-slate-500">Please check the link or contact the shop.</p>
      </div>
    );
  const b = data.business;
  const color = b.brandColor;

  if (placed)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm text-center">
          <CheckCircle2 className="mx-auto size-16" style={{ color }} />
          <h1 className="mt-4 text-2xl font-bold">Order placed!</h1>
          <p className="mt-1 text-slate-600">
            Order #{placed.number} · {rupees(placed.total)}
          </p>
          <p className="mt-3 text-sm text-slate-500">{b.name} will confirm your order on WhatsApp shortly.</p>
          <a href={`https://wa.me/${b.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Namaste, maine order #${placed.number} place kiya hai.`)}`} target="_blank" rel="noreferrer" className="mt-6 block">
            <Button variant="whatsapp" size="lg" className="w-full">
              <MessageCircle className="size-5" /> Chat with shop
            </Button>
          </a>
          <button onClick={() => setPlaced(null)} className="mt-4 text-sm font-medium text-slate-500 hover:text-slate-800">
            Continue shopping
          </button>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen pb-28">
      <header
        className="relative overflow-hidden px-4 pb-8 pt-8 text-white"
        style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}
      >
        {b.coverUrl && (
          <img
            src={b.coverUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full object-cover opacity-20 mix-blend-luminosity"
          />
        )}
        <div className="relative mx-auto max-w-5xl">
          <div className="flex items-center gap-4">
            {b.logoUrl && (
              <img
                src={b.logoUrl}
                alt={`${b.name} logo`}
                className="size-16 shrink-0 rounded-2xl border-2 border-white/40 bg-white object-cover shadow-md"
              />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {b.category && <p className="text-xs font-semibold uppercase tracking-wider text-white/75">{b.category}</p>}
                {b.branchLabel && (
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold text-white">{b.branchLabel}</span>
                )}
                {b.openStatus && (
                  <span
                    className={cx(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                      b.openStatus.isOpen ? "bg-emerald-400/25 text-emerald-50" : "bg-slate-900/35 text-white/85",
                    )}
                  >
                    <Clock className="size-3" /> {b.openStatus.label}
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-3xl font-extrabold">{b.name}</h1>
            </div>
          </div>
          {b.storeTagline && <p className="mt-2 text-white/90">{b.storeTagline}</p>}
          {b.description && <p className="mt-1.5 max-w-2xl text-sm text-white/80">{b.description}</p>}
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            <a href={`tel:${b.phone}`} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/25">
              <Phone className="size-3.5" /> {prettyPhone(b.phone)}
            </a>
            <a href={`https://wa.me/${b.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/25">
              <MessageCircle className="size-3.5" /> WhatsApp
            </a>
            <button
              type="button"
              onClick={() => {
                setInquireDone(null);
                setInquireOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-semibold text-slate-900 shadow-sm hover:bg-white/90"
            >
              <Phone className="size-3.5" /> Request Callback
            </button>
            {(b.address || b.city) && <span className="rounded-full bg-white/15 px-3 py-1.5">{[b.address, b.city].filter(Boolean).join(", ")}</span>}
            {b.websiteUrl && (
              <a href={b.websiteUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/25">
                <Globe className="size-3.5" /> Website
              </a>
            )}
            {b.socialLinks?.instagram && (
              <a href={b.socialLinks.instagram} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/25">
                Instagram <ExternalLink className="size-3" />
              </a>
            )}
            {b.socialLinks?.facebook && (
              <a href={b.socialLinks.facebook} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 hover:bg-white/25">
                Facebook <ExternalLink className="size-3" />
              </a>
            )}
          </div>
          {b.storeDeliveryNote && <p className="mt-3 inline-block rounded-lg bg-white/90 px-3 py-1.5 text-sm font-medium text-slate-800">🛵 {b.storeDeliveryNote}</p>}
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4">
        <div className="sticky top-0 z-10 -mx-4 bg-[#f6f7fb]/95 px-4 py-3 backdrop-blur">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          {categories.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {["", ...categories].map((c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={cx("whitespace-nowrap rounded-full border px-3 py-1 text-sm font-medium", category === c ? "border-transparent text-white" : "border-slate-200 bg-white text-slate-600")}
                  style={category === c ? { background: color } : undefined}
                >
                  {c || "All"}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((p) => {
            const n = cart[p.id] ?? 0;
            return (
              <div key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex aspect-square items-center justify-center bg-slate-50">
                  {p.imageUrl ? <img src={p.imageUrl} alt={p.name} className="size-full object-cover" /> : <Package className="size-10 text-slate-300" />}
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <p className="line-clamp-2 text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-slate-500">per {p.unit}</p>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-bold">{rupees(p.price)}</span>
                    {p.mrp && p.mrp > p.price && <span className="text-xs text-slate-400 line-through">{rupees(p.mrp)}</span>}
                  </div>
                  <div className="mt-auto pt-3">
                    {!p.inStock ? (
                      <p className="rounded-xl bg-slate-100 py-2 text-center text-xs font-medium text-slate-500">Out of stock</p>
                    ) : n === 0 ? (
                      <button onClick={() => add(p.id, 1)} className="w-full rounded-xl py-2 text-sm font-semibold text-white" style={{ background: color }}>
                        Add
                      </button>
                    ) : (
                      <div className="flex items-center justify-between rounded-xl text-white" style={{ background: color }}>
                        <button onClick={() => add(p.id, -1)} className="p-2" aria-label="Decrease">
                          <Minus className="size-4" />
                        </button>
                        <span className="text-sm font-bold">{n}</span>
                        <button onClick={() => add(p.id, 1)} className="p-2" aria-label="Increase">
                          <Plus className="size-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {visible.length === 0 && <p className="py-12 text-center text-sm text-slate-500">No products found</p>}

        {data.reviews && data.reviews.items.length > 0 && (
          <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Customer Reviews">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div
                  className="flex size-12 items-center justify-center rounded-2xl text-xl font-extrabold text-white"
                  style={{ background: color }}
                >
                  {data.reviews.summary.averageRating.toFixed(1)}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">Verified Customer Reviews</h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      <ShieldCheck className="size-3" /> {data.reviews.summary.trustLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    <span>{data.reviews.summary.totalReviews} Google reviews</span>
                  </p>
                </div>
              </div>
              {data.reviews.showWriteReviewCta && data.reviews.ctaUrl && (
                <a
                  href={data.reviews.ctaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white"
                  style={{ background: color }}
                >
                  {data.reviews.ctaText} <ExternalLink className="size-3" />
                </a>
              )}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.reviews.items.map((rev) => (
                <article key={rev.id} className="flex flex-col gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ background: color }}
                    >
                      {rev.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{rev.author}</p>
                      <p className="text-[11px] text-amber-500">
                        {"★".repeat(rev.rating)}
                        {data.reviews?.showDate && (
                          <span className="ml-1.5 text-slate-400">
                            {new Date(rev.dateIso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">
                    {rev.text || `Rated ${rev.rating} out of 5 stars on Google.`}
                  </p>
                  {rev.reply && (
                    <p className="rounded-lg border-l-2 bg-white px-2.5 py-1.5 text-[11px] text-slate-600" style={{ borderColor: color }}>
                      <span className="font-semibold text-slate-800">Owner reply:</span> {rev.reply}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        <p className="py-8 text-center text-xs text-slate-400">Powered by Depioro</p>
      </div>

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 p-4">
          <button onClick={() => setCheckout(true)} className="mx-auto flex w-full max-w-md items-center justify-between rounded-2xl px-5 py-4 text-white shadow-xl" style={{ background: color }}>
            <span className="flex items-center gap-2 font-semibold">
              <ShoppingCart className="size-5" /> {count} items
            </span>
            <span className="font-bold">{rupees(total)} · Checkout →</span>
          </button>
        </div>
      )}

      {checkout && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => setCheckout(false)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Your order</h2>
              <button onClick={() => setCheckout(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <ul className="mb-4 space-y-2 text-sm">
              {items.map(([id, n]) => {
                const p = data.products.find((x) => x.id === id)!;
                return (
                  <li key={id} className="flex justify-between">
                    <span>
                      {n} × {p.name}
                    </span>
                    <span className="font-medium">{rupees(p.price * n)}</span>
                  </li>
                );
              })}
              <li className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold">
                <span>Total</span>
                <span>{rupees(total)}</span>
              </li>
            </ul>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                order.mutate();
              }}
              className="space-y-3"
            >
              <Field label="Your name">
                <Input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} />
              </Field>
              <Field label="Mobile (WhatsApp)">
                <Input required inputMode="numeric" maxLength={10} value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value.replace(/\D/g, "") })} />
              </Field>
              <Field label="Delivery address">
                <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="min-h-16" />
              </Field>
              <Field label="Note for shop (optional)">
                <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </Field>
              {order.error && <p className="text-sm text-red-600">{errorText(order.error)}</p>}
              <button type="submit" disabled={order.isPending} className="w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60" style={{ background: color }}>
                {order.isPending ? "Placing order…" : `Place order · ${rupees(total)}`}
              </button>
              <p className="text-center text-xs text-slate-500">Pay on delivery or via UPI. Order updates come on WhatsApp.</p>
            </form>
          </div>
        </div>
      )}

      {inquireOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={() => setInquireOpen(false)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Request Callback / Enquiry</h2>
              <button onClick={() => setInquireOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            {inquireDone ? (
              <div className="py-6 text-center">
                <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
                <p className="mt-3 text-base font-bold text-slate-900">Enquiry Sent!</p>
                <p className="mt-1 text-sm text-slate-600">{inquireDone}</p>
                <Button className="mt-5 w-full" onClick={() => setInquireOpen(false)}>Done</Button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  inquire.mutate();
                }}
                className="space-y-3"
              >
                <Field label="Your name">
                  <Input required value={inquireForm.name} onChange={(e) => setInquireForm({ ...inquireForm, name: e.target.value })} />
                </Field>
                <Field label="Mobile / WhatsApp">
                  <Input required inputMode="numeric" maxLength={10} value={inquireForm.phone} onChange={(e) => setInquireForm({ ...inquireForm, phone: e.target.value.replace(/\D/g, "") })} placeholder="9876543210" />
                </Field>
                <Field label="Email (optional)">
                  <Input type="email" value={inquireForm.email} onChange={(e) => setInquireForm({ ...inquireForm, email: e.target.value })} />
                </Field>
                <Field label="Product / service interest (optional)">
                  <Input value={inquireForm.productInterest} onChange={(e) => setInquireForm({ ...inquireForm, productInterest: e.target.value })} placeholder="Bulk order, pricing, demo..." />
                </Field>
                <Field label="Message (optional)">
                  <Textarea value={inquireForm.notes} onChange={(e) => setInquireForm({ ...inquireForm, notes: e.target.value })} className="min-h-16" />
                </Field>
                {inquire.error && <p className="text-sm text-red-600">{errorText(inquire.error)}</p>}
                <button type="submit" disabled={inquire.isPending} className="w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60" style={{ background: color }}>
                  {inquire.isPending ? "Sending…" : "Send Enquiry"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
