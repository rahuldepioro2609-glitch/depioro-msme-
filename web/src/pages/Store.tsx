import { tr } from "../lib/i18n";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, MessageCircle } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button, Card, Field, Input, PageHeader, Textarea, Toggle, errorText, useToast } from "../components/ui";
import { api, put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import type { Business } from "../lib/types";

export function StorePage() {
  const business = useBusiness();
  const { setBusiness } = useAuth();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ["store"], queryFn: () => api<{ products: number; newOrders: number }>("/store") });
  const link = `${location.origin}/s/${business.storeSlug}`;
  const shareText = `${business.name} ab online hai! 🛍️\nGhar baithe order karein: ${link}`;
  const [qr, setQr] = useState("");
  const [f, setF] = useState({
    storeEnabled: business.storeEnabled,
    storeSlug: business.storeSlug,
    storeTagline: business.storeTagline ?? "",
    storeDeliveryNote: business.storeDeliveryNote ?? "",
    brandColor: business.brandColor,
  });

  useEffect(() => {
    QRCode.toDataURL(link, { width: 480, margin: 1, color: { dark: "#0f172a" } }).then(setQr);
  }, [link]);

  const save = useMutation({
    mutationFn: () => put<Business>("/business", f),
    onSuccess: (b) => {
      setBusiness(b);
      toast(tr("Store settings saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <>
      <PageHeader title={tr("Your website")} subtitle={tr("Your Depioro website: products, prices and WhatsApp ordering. Share the link and add it to your Google profile.")} />
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <p className="text-sm font-medium text-slate-500">{tr("Your store link")}</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <div className="flex-1 truncate rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm">{link}</div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(link);
                  toast(tr("Link copied"));
                }}
              >
                <Copy className="size-4" /> {tr("Copy")}
              </Button>
              <a href={link} target="_blank" rel="noreferrer">
                <Button variant="secondary">
                  <ExternalLink className="size-4" /> {tr("Open")}
                </Button>
              </a>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-2xl font-bold">{data?.products ?? "-"}</p>
              <p className="text-xs text-slate-500">{tr("Products listed")}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-2xl font-bold">{data?.newOrders ?? "-"}</p>
              <p className="text-xs text-slate-500">{tr("New orders")}</p>
            </div>
          </div>
          <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="mt-4 block">
            <Button variant="whatsapp" size="lg" className="w-full">
              <MessageCircle className="size-5" /> {tr("Share store on WhatsApp")}
            </Button>
          </a>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
            className="mt-6 space-y-4 border-t border-slate-100 pt-6"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">{tr("Store is")} {tr(f.storeEnabled ? "live" : "offline")}</p>
                <p className="text-xs text-slate-500">{tr("Turn off to stop taking orders temporarily")}</p>
              </div>
              <Toggle checked={f.storeEnabled} onChange={(v) => setF({ ...f, storeEnabled: v })} />
            </div>
            <Field label={tr("Store link name")} hint={tr("a-z, 0-9 and - only")}>
              <div className="flex">
                <span className="flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 text-sm text-slate-500">/s/</span>
                <Input value={f.storeSlug} onChange={(e) => setF({ ...f, storeSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} className="rounded-l-none" />
              </div>
            </Field>
            <Field label={tr("Tagline")}>
              <Input value={f.storeTagline} onChange={(e) => setF({ ...f, storeTagline: e.target.value })} placeholder={tr("e.g. Fresh groceries delivered in 30 minutes")} />
            </Field>
            <Field label={tr("Delivery note")}>
              <Textarea value={f.storeDeliveryNote} onChange={(e) => setF({ ...f, storeDeliveryNote: e.target.value })} placeholder={tr("e.g. Free delivery above ₹499")} className="min-h-16" />
            </Field>
            <Field label={tr("Brand colour")}>
              <div className="flex items-center gap-3">
                <input type="color" value={f.brandColor} onChange={(e) => setF({ ...f, brandColor: e.target.value })} className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200" />
                <span className="font-mono text-sm text-slate-500">{f.brandColor}</span>
              </div>
            </Field>
            <Button type="submit" loading={save.isPending}>
              {tr("Save store settings")}
            </Button>
          </form>
        </Card>

        <Card className="p-5 text-center lg:col-span-2">
          <h2 className="font-semibold">{tr("Store QR code")}</h2>
          <p className="mt-1 text-sm text-slate-500">{tr("Print karke counter par lagaiye. Customers scan karke order karenge.")}</p>
          {qr && (
            <div className="mx-auto mt-4 max-w-64 rounded-2xl border-4 p-3" style={{ borderColor: f.brandColor }}>
              <img src={qr} alt="Store QR code" className="w-full" />
              <p className="mt-2 font-bold">{business.name}</p>
              <p className="text-xs text-slate-500">{tr("Scan to order online")}</p>
            </div>
          )}
          <a href={qr} download={`${business.storeSlug}-qr.png`} className="mt-4 inline-block">
            <Button variant="secondary">
              <Download className="size-4" /> {tr("Download QR")}
            </Button>
          </a>
        </Card>
      </div>
    </>
  );
}
