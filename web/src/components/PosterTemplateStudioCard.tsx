import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Image as ImageIcon, LayoutTemplate, Palette, Printer, RefreshCw, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Spinner, Textarea, cx, errorText, useToast } from "./ui";
import { api, post } from "../lib/api";
import { rupees } from "../lib/format";
import { tr } from "../lib/i18n";

type PosterFormatId = "SQUARE_POST" | "PORTRAIT_FEED" | "STORY_REEL" | "GBP_LANDSCAPE" | "WHATSAPP_BANNER";
type PosterTemplateId = "FESTIVE_ARCH" | "PRODUCT_SPOTLIGHT" | "FLASH_SALE_BOLT" | "MINIMAL_LUXE" | "LOCAL_TRUST_CARD";

interface PosterFormatSpec {
  id: PosterFormatId;
  label: string;
  aspectLabel: string;
  width: number;
  height: number;
  bestFor: string;
}

interface PosterTemplateMeta {
  id: PosterTemplateId;
  name: string;
  tagline: string;
  defaultPrimary: string;
  defaultSecondary: string;
  darkSurface: boolean;
}

interface PosterSpec {
  templateId: PosterTemplateId;
  formatId: PosterFormatId;
  primaryColor: string;
  secondaryColor: string;
  businessName: string;
  city: string;
  headline: string;
  subtext: string;
  badge: string;
  ctaText: string;
  phone: string;
  storeUrl: string;
  pricePaise: number | null;
  mrpPaise: number | null;
}

interface PosterCatalogResponse {
  formats: PosterFormatSpec[];
  templates: PosterTemplateMeta[];
  brandColors: { primaryColor: string; secondaryColor: string };
  defaultSpec: PosterSpec;
  defaultSvg: string;
  products: Array<{ id: string; name: string; price: number; mrp: number | null }>;
}

interface RenderResponse {
  spec: PosterSpec;
  svg: string;
  format: PosterFormatSpec;
  template: PosterTemplateMeta;
}

export function PosterTemplateStudioCard() {
  const toast = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["ai-poster-studio-catalog"],
    queryFn: () => api<PosterCatalogResponse>("/ai/poster-studio/catalog"),
    staleTime: 60_000,
  });

  const [open, setOpen] = useState(false);
  const [spec, setSpec] = useState<PosterSpec | null>(null);
  const [svg, setSvg] = useState<string>("");

  useEffect(() => {
    if (data && !spec) {
      setSpec(data.defaultSpec);
      setSvg(data.defaultSvg);
    }
  }, [data, spec]);

  const render = useMutation({
    mutationFn: (payload: Partial<PosterSpec> & { productId?: string }) =>
      post<RenderResponse>("/ai/poster-studio/render", payload),
    onSuccess: (res) => {
      setSpec(res.spec);
      setSvg(res.svg);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const downloadSvg = () => {
    if (!svg || !spec) return;
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depioro-${spec.templateId.toLowerCase()}-${spec.formatId.toLowerCase()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    toast(tr("SVG poster downloaded"));
  };

  const downloadPng = () => {
    if (!svg || !spec || !data) return;
    const fmt = data.formats.find((f) => f.id === spec.formatId) ?? { width: 1080, height: 1080 };
    const img = new Image();
    const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = fmt.width;
      canvas.height = fmt.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, fmt.width, fmt.height);
        const pngUrl = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `depioro-${spec.templateId.toLowerCase()}-${spec.formatId.toLowerCase()}.png`;
        a.click();
        toast(tr("High-res PNG poster downloaded"));
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast(tr("Could not convert SVG to PNG in this browser — use SVG or Print/PDF."), "error");
    };
    img.src = url;
  };

  const openPrintPdf = () => {
    if (!svg || !spec) return;
    const w = window.open("", "_blank", "noopener,noreferrer");
    if (!w) {
      toast(tr("Allow pop-ups to open Print/PDF view"), "error");
      return;
    }
    w.document.open();
    w.document.write(
      `<!DOCTYPE html><html><head><title>${spec.headline}</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#0f172a}svg{max-width:100vw;max-height:100vh;height:auto}@media print{body{background:#fff}svg{width:100%;max-height:none}}</style></head><body>${svg}</body></html>`,
    );
    w.document.close();
    setTimeout(() => w.print(), 250);
  };

  if (isLoading && !data) {
    return (
      <Card className="p-4">
        <Spinner />
      </Card>
    );
  }
  if (!data || !spec) return null;

  const activeFormat = data.formats.find((f) => f.id === spec.formatId) ?? data.formats[0];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <LayoutTemplate className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-ink-900">{tr("Visual Poster & Banner Template Studio")}</h2>
              <Badge color="amber">{tr("5 Layouts · 5 Aspect Ratios")}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Design crisp Instagram, Story/Status, GBP, and WhatsApp posters with Brand DNA colors and 1-click Product Spotlight cards.")}
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
          <ImageIcon className="size-3.5" /> {open ? tr("Hide Designer") : tr("Open Poster Studio")}
        </Button>
      </div>

      {open && (
        <div className="mt-5 grid gap-6 border-t border-slate-100 pt-5 lg:grid-cols-12">
          {/* Controls */}
          <div className="space-y-4 lg:col-span-7">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr("1. Visual template")}</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.templates.map((t) => {
                  const selected = spec.templateId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        const next = { ...spec, templateId: t.id };
                        setSpec(next);
                        render.mutate(next);
                      }}
                      className={cx(
                        "rounded-xl border p-2.5 text-left transition",
                        selected ? "border-brand-600 bg-brand-50/70 ring-1 ring-brand-600" : "border-slate-200 bg-white hover:border-slate-300",
                      )}
                    >
                      <div className="mb-1.5 flex items-center gap-1.5">
                        <span className="size-3 rounded-full" style={{ backgroundColor: t.defaultPrimary }} />
                        <span className="size-3 rounded-full" style={{ backgroundColor: t.defaultSecondary }} />
                        <span className="text-xs font-semibold text-ink-900">{t.name}</span>
                      </div>
                      <p className="line-clamp-2 text-[11px] text-slate-500">{t.tagline}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">{tr("2. Aspect ratio / channel size")}</p>
              <div className="flex flex-wrap gap-1.5">
                {data.formats.map((f) => {
                  const selected = spec.formatId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        const next = { ...spec, formatId: f.id };
                        setSpec(next);
                        render.mutate(next);
                      }}
                      className={cx(
                        "rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                        selected ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-300",
                      )}
                    >
                      {f.label} <span className="opacity-75">({f.aspectLabel})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {data.products.length > 0 && (
              <Field label={tr("Quick-fill from product catalog (optional)")}>
                <div className="flex items-center gap-2">
                  <ShoppingBag className="size-4 shrink-0 text-slate-400" />
                  <Select
                    defaultValue=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      render.mutate({ productId: e.target.value, formatId: spec.formatId });
                    }}
                  >
                    <option value="">{tr("Select a product to build a Product Spotlight card...")}</option>
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {rupees(p.price)}
                        {p.mrp && p.mrp > p.price ? ` (MRP ${rupees(p.mrp)})` : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              </Field>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tr("Headline")}>
                <Input
                  value={spec.headline}
                  onChange={(e) => setSpec({ ...spec, headline: e.target.value })}
                  placeholder={tr("Festive Sale — Flat 20% Off")}
                />
              </Field>
              <Field label={tr("Offer badge (optional)")}>
                <Input
                  value={spec.badge}
                  onChange={(e) => setSpec({ ...spec, badge: e.target.value })}
                  placeholder={tr("LIMITED OFFER")}
                />
              </Field>
            </div>

            <Field label={tr("Supporting line / subtext")}>
              <Textarea
                value={spec.subtext}
                onChange={(e) => setSpec({ ...spec, subtext: e.target.value })}
                className="min-h-14 text-xs"
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tr("CTA pill text")}>
                <Input
                  value={spec.ctaText}
                  onChange={(e) => setSpec({ ...spec, ctaText: e.target.value })}
                  placeholder={tr("Order on WhatsApp")}
                />
              </Field>
              <Field label={tr("Colors (Brand DNA synced)")}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={spec.primaryColor}
                    onChange={(e) => setSpec({ ...spec, primaryColor: e.target.value.toUpperCase() })}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 p-0.5"
                    title={tr("Primary color")}
                  />
                  <input
                    type="color"
                    value={spec.secondaryColor}
                    onChange={(e) => setSpec({ ...spec, secondaryColor: e.target.value.toUpperCase() })}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 p-0.5"
                    title={tr("Secondary color")}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const next = {
                        ...spec,
                        primaryColor: data.brandColors.primaryColor,
                        secondaryColor: data.brandColors.secondaryColor,
                      };
                      setSpec(next);
                      render.mutate(next);
                    }}
                  >
                    <Palette className="size-3.5" /> {tr("Brand DNA")}
                  </Button>
                </div>
              </Field>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" size="sm" onClick={() => render.mutate(spec)} loading={render.isPending}>
                <RefreshCw className="size-3.5" /> {tr("Update Preview")}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={downloadPng}>
                <Download className="size-3.5" /> {tr("Download PNG")}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={downloadSvg}>
                <Download className="size-3.5" /> {tr("Download SVG")}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={openPrintPdf}>
                <Printer className="size-3.5" /> {tr("Print / PDF")}
              </Button>
            </div>
          </div>

          {/* Live Preview */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-900/95 p-4 lg:col-span-5">
            <div className="mb-2 flex w-full items-center justify-between text-[11px] text-slate-300">
              <span>{activeFormat.label} ({activeFormat.aspectLabel})</span>
              <span className="font-mono">{activeFormat.width}×{activeFormat.height}px</span>
            </div>
            <div className="flex w-full items-center justify-center overflow-hidden rounded-xl bg-slate-800 shadow-lg">
              {svg ? (
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
                  alt={spec.headline}
                  className="max-h-[420px] w-auto object-contain"
                />
              ) : (
                <Spinner />
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
