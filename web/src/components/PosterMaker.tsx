import { tr } from "../lib/i18n";
import { Download, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useBusiness } from "../lib/auth";
import { prettyPhone } from "../lib/format";
import { THEMES, downloadCanvas, drawPoster, type PosterTheme } from "../lib/poster";
import { Button, Card, Field, Input, cx, useToast } from "./ui";

/** Manual 1080×1080 offer poster maker (the AI Studio fills the same poster automatically). */
export function PosterMaker() {
  const business = useBusiness();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [theme, setTheme] = useState<PosterTheme>("festive");
  const [f, setF] = useState({ headline: "Diwali Dhamaka Sale", sub: "Sabhi products par bhari chhoot. Aaj hi order karein!", badge: "FLAT 20% OFF", footer: `${location.host}/s/${business.storeSlug}` });

  useEffect(() => {
    if (!canvas.current) return;
    drawPoster(canvas.current, {
      businessName: business.name,
      headline: f.headline,
      subtext: f.sub,
      badge: f.badge,
      footerLine1: `Call / WhatsApp: ${prettyPhone(business.phone)}`,
      footerLine2: f.footer,
      theme,
    });
  }, [theme, f, business]);

  const fileName = `${business.storeSlug}-offer.png`;
  const share = async () => {
    const blob: Blob | null = await new Promise((r) => canvas.current!.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: `${f.headline} · ${business.name}` }).catch(() => {});
    } else {
      downloadCanvas(canvas.current!, fileName);
      toast(tr("Poster downloaded. Share it on WhatsApp status or groups."));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-4 p-5">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">{tr("Theme")}</p>
          <div className="flex gap-2">
            {THEMES.map((t) => (
              <button key={t.id} onClick={() => setTheme(t.id)} className={cx("flex-1 rounded-xl p-0.5", theme === t.id ? "ring-2 ring-slate-900" : "")} title={t.name}>
                <div className="h-10 rounded-[10px]" style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }} />
                <p className="mt-1 text-xs text-slate-600">{t.name}</p>
              </button>
            ))}
          </div>
        </div>
        <Field label={tr("Offer badge")}>
          <Input value={f.badge} maxLength={22} onChange={(e) => setF({ ...f, badge: e.target.value })} />
        </Field>
        <Field label={tr("Headline")}>
          <Input value={f.headline} maxLength={50} onChange={(e) => setF({ ...f, headline: e.target.value })} />
        </Field>
        <Field label={tr("Details")}>
          <Input value={f.sub} maxLength={110} onChange={(e) => setF({ ...f, sub: e.target.value })} />
        </Field>
        <Field label={tr("Footer (store link / address)")}>
          <Input value={f.footer} maxLength={60} onChange={(e) => setF({ ...f, footer: e.target.value })} />
        </Field>
        <div className="flex gap-2">
          <Button onClick={share} variant="whatsapp" className="flex-1">
            <Share2 className="size-4" /> {tr("Share")}
          </Button>
          <Button onClick={() => downloadCanvas(canvas.current!, fileName)} variant="secondary" className="flex-1">
            <Download className="size-4" /> {tr("Download PNG")}
          </Button>
        </div>
      </Card>
      <Card className="p-3">
        <canvas ref={canvas} className="aspect-square w-full rounded-xl" />
      </Card>
    </div>
  );
}
