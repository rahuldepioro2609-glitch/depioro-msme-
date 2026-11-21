import { Download, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useBusiness } from "../lib/auth";
import { prettyPhone } from "../lib/format";
import { Button, Card, Field, Input, cx, useToast } from "./ui";

const THEMES = [
  { id: "festive", name: "Festive", from: "#f97316", to: "#be123c", accent: "#fde047", text: "#ffffff" },
  { id: "royal", name: "Royal", from: "#4338ca", to: "#7c3aed", accent: "#fbbf24", text: "#ffffff" },
  { id: "fresh", name: "Fresh", from: "#059669", to: "#0f766e", accent: "#fef08a", text: "#ffffff" },
  { id: "night", name: "Night", from: "#0f172a", to: "#334155", accent: "#f43f5e", text: "#ffffff" },
];

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Makes a 1080×1080 offer poster for WhatsApp status / Instagram. */
export function PosterMaker() {
  const business = useBusiness();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [theme, setTheme] = useState(THEMES[0]);
  const [f, setF] = useState({ headline: "Diwali Dhamaka Sale", sub: "Sabhi products par bhari chhoot. Aaj hi order karein!", badge: "FLAT 20% OFF", footer: `${location.host}/s/${business.storeSlug}` });

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const S = 1080;
    c.width = S;
    c.height = S;
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, theme.from);
    g.addColorStop(1, theme.to);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // decorative circles
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(S - 120, 140, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, S - 80, 200, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const font = (w: number, size: number) => `${w} ${size}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = theme.text;
    ctx.textAlign = "center";

    ctx.font = font(700, 44);
    ctx.fillText(business.name.toUpperCase(), S / 2, 130);

    // badge
    ctx.font = font(900, 72);
    const bw = Math.min(ctx.measureText(f.badge).width + 100, S - 120);
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect((S - bw) / 2, 210, bw, 130, 65);
    ctx.fill();
    ctx.fillStyle = theme.from;
    ctx.fillText(f.badge, S / 2, 300, bw - 60);

    // headline
    ctx.fillStyle = theme.text;
    ctx.font = font(900, 104);
    const head = wrap(ctx, f.headline, S - 140).slice(0, 3);
    head.forEach((l, i) => ctx.fillText(l, S / 2, 480 + i * 116));

    // sub text
    ctx.font = font(500, 44);
    ctx.globalAlpha = 0.92;
    const sub = wrap(ctx, f.sub, S - 200).slice(0, 3);
    const subY = 480 + head.length * 116 + 30;
    sub.forEach((l, i) => ctx.fillText(l, S / 2, subY + i * 58));
    ctx.globalAlpha = 1;

    // footer bar
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(0, S - 170, S, 170);
    ctx.fillStyle = theme.text;
    ctx.font = font(700, 46);
    ctx.fillText(`Call / WhatsApp: ${prettyPhone(business.phone)}`, S / 2, S - 100);
    ctx.font = font(500, 34);
    ctx.globalAlpha = 0.85;
    ctx.fillText(f.footer, S / 2, S - 48);
    ctx.globalAlpha = 1;
  }, [theme, f, business]);

  const fileName = `${business.storeSlug}-offer.png`;
  const download = () => {
    const a = document.createElement("a");
    a.href = canvas.current!.toDataURL("image/png");
    a.download = fileName;
    a.click();
  };
  const share = async () => {
    const blob: Blob | null = await new Promise((r) => canvas.current!.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: `${f.headline} · ${business.name}` }).catch(() => {});
    } else {
      download();
      toast("Poster downloaded. Share it on WhatsApp status or groups.");
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-4 p-5">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Theme</p>
          <div className="flex gap-2">
            {THEMES.map((t) => (
              <button key={t.id} onClick={() => setTheme(t)} className={cx("flex-1 rounded-xl p-0.5", theme.id === t.id ? "ring-2 ring-slate-900" : "")} title={t.name}>
                <div className="h-10 rounded-[10px]" style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }} />
                <p className="mt-1 text-xs text-slate-600">{t.name}</p>
              </button>
            ))}
          </div>
        </div>
        <Field label="Offer badge">
          <Input value={f.badge} maxLength={22} onChange={(e) => setF({ ...f, badge: e.target.value })} />
        </Field>
        <Field label="Headline">
          <Input value={f.headline} maxLength={50} onChange={(e) => setF({ ...f, headline: e.target.value })} />
        </Field>
        <Field label="Details">
          <Input value={f.sub} maxLength={110} onChange={(e) => setF({ ...f, sub: e.target.value })} />
        </Field>
        <Field label="Footer (store link / address)">
          <Input value={f.footer} maxLength={60} onChange={(e) => setF({ ...f, footer: e.target.value })} />
        </Field>
        <div className="flex gap-2">
          <Button onClick={share} variant="whatsapp" className="flex-1">
            <Share2 className="size-4" /> Share
          </Button>
          <Button onClick={download} variant="secondary" className="flex-1">
            <Download className="size-4" /> Download PNG
          </Button>
        </div>
      </Card>
      <Card className="p-3">
        <canvas ref={canvas} className="aspect-square w-full rounded-xl" />
      </Card>
    </div>
  );
}
