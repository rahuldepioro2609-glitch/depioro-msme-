import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Minus,
  Plus,
  QrCode,
  Save,
  Send,
  ShoppingCart,
  Store,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, post, put, downloadFromApi } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Spinner, Textarea, errorText, useToast } from "./ui";

interface CommerceConfig {
  enabled: boolean;
  whatsappOrderPhone: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  catalogHeadline: string;
  defaultGreeting: string;
  includePriceInCard: boolean;
  includeUpiInCart: boolean;
  deliveryNote: string;
  sharedCount: number;
  updatedAt: string;
}

interface ProductCardItem {
  productId: string;
  name: string;
  pricePaise: number;
  priceFormatted: string;
  inStock: boolean;
  message: string;
  clickToOrderUrl: string;
  shareUrl: string;
}

interface ReadinessCheck {
  key: string;
  label: string;
  passed: boolean;
  weight: number;
}

interface CommerceOverviewResponse {
  config: CommerceConfig;
  defaultOrderPhone: string | null;
  storeUrl: string | null;
  readiness: { score: number; grade: string; checks: ReadinessCheck[] };
  cards: ProductCardItem[];
}

interface CartLinkResponse {
  ok: boolean;
  cart: {
    items: { productId: string; name: string; quantity: number; unitPricePaise: number; lineTotalPaise: number }[];
    totalPaise: number;
    totalFormatted: string;
    upiLink: string | null;
    message: string;
    clickToOrderUrl: string;
    shareUrl: string;
  };
}

export function WhatsAppCommerceCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-commerce"],
    queryFn: () => api<CommerceOverviewResponse>("/whatsapp/commerce"),
  });

  const [cfg, setCfg] = useState<CommerceConfig | null>(null);
  const [search, setSearch] = useState("");
  const [cartQty, setCartQty] = useState<Record<string, number>>({});
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [builtCart, setBuiltCart] = useState<CartLinkResponse["cart"] | null>(null);

  useEffect(() => {
    if (data?.config) {
      setCfg({
        ...data.config,
        whatsappOrderPhone: data.config.whatsappOrderPhone || data.defaultOrderPhone || "",
      });
    }
  }, [data?.config, data?.defaultOrderPhone]);

  const saveConfig = useMutation({
    mutationFn: (next: CommerceConfig) => put<{ ok: boolean; config: CommerceConfig }>("/whatsapp/commerce/config", next),
    onSuccess: (res) => {
      setCfg(res.config);
      qc.invalidateQueries({ queryKey: ["whatsapp-commerce"] });
      toast(tr("WhatsApp Commerce settings saved"), "success");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const buildCart = useMutation({
    mutationFn: () => {
      const items = Object.entries(cartQty)
        .filter(([, q]) => q > 0)
        .map(([productId, quantity]) => ({ productId, quantity }));
      return post<CartLinkResponse>("/whatsapp/commerce/cart-link", {
        items,
        customerName: customerName.trim() || undefined,
      });
    },
    onSuccess: (res) => {
      setBuiltCart(res.cart);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const sendCardOrCart = useMutation({
    mutationFn: (payload: { phone: string; message: string; kind?: string }) =>
      post<{ ok: boolean; result: { provider: string; error?: string } }>("/whatsapp/commerce/send-card", payload),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["whatsapp-commerce"] });
      toast(
        res.ok
          ? tr("Sent on WhatsApp via {p}", { p: res.result.provider })
          : res.result.error || tr("Send failed"),
        res.ok ? "success" : "error",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    toast(tr("{label} copied", { label }), "success");
  };

  if (isLoading || !data || !cfg) return <Spinner />;

  const filteredCards = data.cards.filter((c) =>
    search.trim() ? c.name.toLowerCase().includes(search.trim().toLowerCase()) : true,
  );
  const selectedEntries = Object.entries(cartQty).filter(([, q]) => q > 0);
  const selectedItemCount = selectedEntries.reduce((s, [, q]) => s + q, 0);

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Commerce Readiness")}</p>
          <div className="mt-1 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-[#10172D]">{data.readiness.score}/100</p>
            <Badge color={data.readiness.score >= 80 ? "green" : data.readiness.score >= 50 ? "amber" : "red"}>
              {tr("Grade")} {data.readiness.grade}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{tr("WhatsApp catalog & UPI setup")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Shareable Product Cards")}</p>
          <p className="mt-1 text-2xl font-bold text-indigo-700">{data.cards.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("Active catalog items")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("UPI Payment Link")}</p>
          <p className="mt-1 truncate text-sm font-bold text-emerald-700">
            {data.config.upiId ? data.config.upiId : tr("Not configured")}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.config.upiId ? tr("Auto-embedded in carts") : tr("Add UPI VPA below")}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Cards & Carts Shared")}</p>
          <p className="mt-1 text-2xl font-bold text-[#10172D]">{data.config.sharedCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">{tr("Dispatched via WhatsApp")}</p>
        </Card>
      </div>

      {/* Settings + Quick-Order Cart Builder */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Store className="size-4 text-[#7657F6]" />
              <h3 className="text-sm font-semibold text-[#10172D]">{tr("WhatsApp Commerce & UPI Settings")}</h3>
            </div>
            <button type="button" onClick={() => void downloadFromApi("/api/whatsapp/commerce/export")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Download className="size-3.5" /> {tr("Export Catalog CSV")}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tr("WhatsApp Order Number")}>
              <Input
                value={cfg.whatsappOrderPhone ?? ""}
                onChange={(e) => setCfg({ ...cfg, whatsappOrderPhone: e.target.value })}
                placeholder="9876543210"
              />
            </Field>
            <Field label={tr("Merchant UPI ID (VPA)")}>
              <Input
                value={cfg.upiId ?? ""}
                onChange={(e) => setCfg({ ...cfg, upiId: e.target.value })}
                placeholder="shopname@okhdfcbank"
              />
            </Field>
            <Field label={tr("UPI Payee Name")}>
              <Input
                value={cfg.upiPayeeName ?? ""}
                onChange={(e) => setCfg({ ...cfg, upiPayeeName: e.target.value })}
                placeholder="Sharma Kirana Store"
              />
            </Field>
            <Field label={tr("Delivery / Pickup Note")}>
              <Input
                value={cfg.deliveryNote}
                onChange={(e) => setCfg({ ...cfg, deliveryNote: e.target.value })}
              />
            </Field>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={cfg.includePriceInCard}
                onChange={(e) => setCfg({ ...cfg, includePriceInCard: e.target.checked })}
              />
              {tr("Show ₹ Price & Stock in Product Cards")}
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={cfg.includeUpiInCart}
                onChange={(e) => setCfg({ ...cfg, includeUpiInCart: e.target.checked })}
              />
              {tr("Include UPI Deep-Link in Quick Carts")}
            </label>
          </div>

          <div className="grid gap-1.5 rounded-xl bg-slate-50 p-3 text-xs">
            {data.readiness.checks.map((chk) => (
              <div key={chk.key} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-slate-700">
                  {chk.passed ? (
                    <CheckCircle2 className="size-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="size-3.5 text-slate-400" />
                  )}
                  {chk.label}
                </span>
                <span className="font-mono text-[11px] text-slate-500">+{chk.weight}</span>
              </div>
            ))}
          </div>

          <Button onClick={() => saveConfig.mutate(cfg)} loading={saveConfig.isPending}>
            <Save className="size-4" /> {tr("Save Commerce Settings")}
          </Button>
        </Card>

        {/* Quick-Order Cart & Payment Link Builder */}
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="size-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-[#10172D]">{tr("Quick-Order Cart & UPI Link Builder")}</h3>
            </div>
            <Badge color={selectedItemCount > 0 ? "green" : "gray"}>
              {selectedItemCount} {tr("items selected")}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            {tr("Pick products from the catalog below to build an itemized WhatsApp order & UPI payment link.")}
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tr("Customer Name (optional)")}>
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ramesh ji"
              />
            </Field>
            <Field label={tr("Customer WhatsApp Phone")}>
              <Input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="9876543210"
              />
            </Field>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={selectedItemCount === 0}
              loading={buildCart.isPending}
              onClick={() => buildCart.mutate()}
            >
              <QrCode className="size-3.5" /> {tr("Generate Cart & UPI Link")}
            </Button>
            {selectedItemCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setCartQty({});
                  setBuiltCart(null);
                }}
              >
                {tr("Clear Cart")}
              </Button>
            )}
          </div>

          {builtCart && (
            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-[#e7fbe9] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-900">
                  {tr("Order Total")}: {builtCart.totalFormatted}
                </span>
                {builtCart.upiLink && <Badge color="green">{tr("UPI Link Ready")}</Badge>}
              </div>
              <Textarea value={builtCart.message} readOnly className="min-h-28 bg-white text-xs" />
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={customerPhone.trim().length < 8}
                  loading={sendCardOrCart.isPending}
                  onClick={() =>
                    sendCardOrCart.mutate({
                      phone: customerPhone.trim(),
                      message: builtCart.message,
                      kind: "COMMERCE_CART_LINK",
                    })
                  }
                >
                  <Send className="size-3.5" /> {tr("Send Cart on WhatsApp")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copyText(builtCart.message, "Cart message")}
                >
                  <Copy className="size-3.5" /> {tr("Copy Message")}
                </Button>
                <a
                  href={builtCart.shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-[#128C7E] hover:underline"
                >
                  <ExternalLink className="size-3.5" /> {tr("Open wa.me")}
                </a>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Product Cards Catalog Grid */}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-[#10172D]">{tr("Click-to-WhatsApp Product Cards")}</h4>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Search products...")}
            className="w-56"
          />
        </div>
        {filteredCards.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {tr("No active products found. Add products in your Catalog to generate Click-to-WhatsApp cards.")}
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filteredCards.map((card) => {
              const qty = cartQty[card.productId] ?? 0;
              return (
                <div key={card.productId} className="flex flex-col justify-between rounded-xl border border-slate-200 p-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="text-sm font-semibold text-[#10172D]">{card.name}</h5>
                      <Badge color={card.inStock ? "green" : "red"}>
                        {card.inStock ? card.priceFormatted : tr("Out of Stock")}
                      </Badge>
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                      {card.message}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCartQty((prev) => ({
                            ...prev,
                            [card.productId]: Math.max(0, (prev[card.productId] ?? 0) - 1),
                          }))
                        }
                        className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        title={tr("Remove from cart")}
                      >
                        <Minus className="size-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-semibold">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCartQty((prev) => ({
                            ...prev,
                            [card.productId]: (prev[card.productId] ?? 0) + 1,
                          }))
                        }
                        className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        title={tr("Add to quick cart")}
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyText(card.clickToOrderUrl, "Order link")}
                        className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                      >
                        <Copy className="mr-1 inline size-3" /> {tr("Link")}
                      </button>
                      <a
                        href={card.clickToOrderUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-[#e7fbe9] px-2 py-1 text-[11px] font-semibold text-[#128C7E] hover:underline"
                      >
                        wa.me →
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
