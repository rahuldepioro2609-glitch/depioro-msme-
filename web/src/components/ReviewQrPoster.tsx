import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, FileCode2, Link2, Printer, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { api, csrfStore, put, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { downloadCanvas } from "../lib/poster";
import type { Business } from "../lib/types";
import { tr } from "../lib/i18n";
import { Badge, Button, Field, Input, Modal, Select, cx, errorText, useToast } from "./ui";

type QrKitFormat = "A4_POSTER" | "A5_TENT" | "COUNTER_CARD" | "RECEIPT_STICKER";
type QrKitTheme = "emerald" | "midnight" | "royal" | "saffron" | "minimal";
type Lang = "hinglish" | "hindi" | "english";

interface QrFormatSpec {
  id: QrKitFormat;
  label: string;
  dimensionsLabel: string;
  canvasWidth: number;
  canvasHeight: number;
  cardsPerSheet: number;
}

interface QrThemeSpec {
  id: QrKitTheme;
  label: string;
  bgStart: string;
  bgEnd: string;
  textColor: string;
  accentColor: string;
  qrDarkColor: string;
  subtextColor: string;
  borderColor: string;
}

interface QrCampaignTarget {
  id: string;
  name: string;
  slug: string;
  channel: string;
  minHappyStars: number;
  funnelUrl: string;
}

interface QrKitCatalog {
  googleReviewLink: string | null;
  campaigns: QrCampaignTarget[];
  formats: QrFormatSpec[];
  themes: QrThemeSpec[];
}

const LANGS: Record<Lang, { label: string; title: string; sub: string; steps: string; thanks: string }> = {
  hinglish: { label: "Hinglish", title: "Aapka anubhav kaisa raha?", sub: "Google par apna review dein", steps: "Camera kholein  •  QR scan karein  •  Review likhein", thanks: "Dhanyavaad!" },
  hindi: { label: "हिन्दी", title: "आपका अनुभव कैसा रहा?", sub: "Google पर अपना रिव्यू दें", steps: "कैमरा खोलें  •  QR स्कैन करें  •  रिव्यू लिखें", thanks: "धन्यवाद!" },
  english: { label: "English", title: "How was your experience?", sub: "Review us on Google", steps: "Open camera  •  Scan the QR  •  Write a review", thanks: "Thank you!" },
};

const DEFAULT_THEMES: QrThemeSpec[] = [
  { id: "emerald", label: "Emerald", bgStart: "#0b3b2c", bgEnd: "#041d15", textColor: "#ffffff", accentColor: "#2dd4bf", qrDarkColor: "#04170f", subtextColor: "rgba(255,255,255,0.82)", borderColor: "rgba(45,212,191,0.35)" },
  { id: "midnight", label: "Midnight", bgStart: "#0f172a", bgEnd: "#1e293b", textColor: "#ffffff", accentColor: "#38bdf8", qrDarkColor: "#0f172a", subtextColor: "rgba(255,255,255,0.8)", borderColor: "rgba(56,189,248,0.35)" },
  { id: "royal", label: "Royal", bgStart: "#4c1d95", bgEnd: "#1e1b4b", textColor: "#ffffff", accentColor: "#c084fc", qrDarkColor: "#2e1065", subtextColor: "rgba(255,255,255,0.85)", borderColor: "rgba(192,132,252,0.35)" },
  { id: "saffron", label: "Saffron", bgStart: "#9a3412", bgEnd: "#431407", textColor: "#ffffff", accentColor: "#fbbf24", qrDarkColor: "#431407", subtextColor: "rgba(255,255,255,0.85)", borderColor: "rgba(251,191,36,0.4)" },
  { id: "minimal", label: "Clean White", bgStart: "#ffffff", bgEnd: "#f8fafc", textColor: "#0f172a", accentColor: "#7657f6", qrDarkColor: "#0f172a", subtextColor: "#475569", borderColor: "#cbd5e1" },
];

const DEFAULT_FORMATS: QrFormatSpec[] = [
  { id: "A4_POSTER", label: "A4 Counter Poster", dimensionsLabel: "210 × 297 mm", canvasWidth: 1240, canvasHeight: 1754, cardsPerSheet: 1 },
  { id: "A5_TENT", label: "A5 Table Tent", dimensionsLabel: "148 × 210 mm", canvasWidth: 874, canvasHeight: 1240, cardsPerSheet: 1 },
  { id: "COUNTER_CARD", label: "Counter Standee (4×6 in)", dimensionsLabel: "102 × 152 mm (2-up)", canvasWidth: 800, canvasHeight: 1200, cardsPerSheet: 2 },
  { id: "RECEIPT_STICKER", label: "Bag / Bill Sticker (3×3 in)", dimensionsLabel: "76 × 76 mm (4-up)", canvasWidth: 800, canvasHeight: 800, cardsPerSheet: 4 },
];

const reviewLinkOf = (b: Business) =>
  b.googleReviewUrl || (b.googlePlaceId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(b.googlePlaceId)}` : null);

const FONT = '"Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';

function fitText(g: CanvasRenderingContext2D, text: string, y: number, w: number, size: number, min: number, weight = 800) {
  let s = size;
  let t = text;
  const maxW = w - Math.round(w * 0.14);
  const set = () => (g.font = `${weight} ${s}px ${FONT}`);
  set();
  while (g.measureText(t).width > maxW && s > min) {
    s -= 2;
    set();
  }
  const chars = Array.from(text);
  while (g.measureText(t).width > maxW && chars.length > 1) {
    chars.pop();
    t = `${chars.join("").trimEnd()}…`;
  }
  g.fillText(t, w / 2, y);
}

async function drawReviewPoster(
  canvas: HTMLCanvasElement,
  opts: {
    name: string;
    link: string;
    lang: Lang;
    format: QrFormatSpec;
    theme: QrThemeSpec;
    headline: string;
    incentiveNote: string;
  },
  isStale: () => boolean,
) {
  const { name, link, lang, format, theme, headline, incentiveNote } = opts;
  const t = LANGS[lang];
  const W = format.canvasWidth;
  const H = format.canvasHeight;
  const isSquare = W === H;
  const qrDim = Math.round(Math.min(W, H) * (isSquare ? 0.44 : 0.54));

  const qr = document.createElement("canvas");
  await Promise.all([
    QRCode.toCanvas(qr, link, {
      width: qrDim,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: theme.qrDarkColor, light: "#ffffff" },
    }),
    document.fonts.ready,
  ]);
  if (isStale()) return;

  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  g.textAlign = "center";

  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bgStart);
  bg.addColorStop(0.75, theme.bgEnd);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  if (theme.id === "minimal") {
    g.strokeStyle = theme.borderColor;
    g.lineWidth = Math.max(6, Math.round(W * 0.008));
    g.strokeRect(20, 20, W - 40, H - 40);
  }

  g.fillStyle = theme.textColor;
  fitText(g, name, Math.round(H * 0.11), W, Math.round(W * 0.068), 26, 800);

  g.fillStyle = theme.accentColor;
  fitText(g, headline || t.title, Math.round(H * 0.18), W, Math.round(W * 0.046), 20, 700);

  g.fillStyle = "#fbbf24";
  g.font = `${Math.round(W * (isSquare ? 0.065 : 0.088))}px ${FONT}`;
  g.fillText("★★★★★", W / 2, Math.round(H * 0.255));

  const boxPad = Math.round(qrDim * 0.075);
  const boxSize = qrDim + boxPad * 2;
  const boxY = Math.round(H * (isSquare ? 0.3 : 0.295));
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.roundRect((W - boxSize) / 2, boxY, boxSize, boxSize, Math.round(boxSize * 0.07));
  g.fill();
  if (theme.id === "minimal") {
    g.strokeStyle = "#e2e8f0";
    g.lineWidth = 3;
    g.stroke();
  }
  g.drawImage(qr, (W - qrDim) / 2, boxY + boxPad, qrDim, qrDim);

  const afterQrY = boxY + boxSize;
  g.fillStyle = theme.textColor;
  fitText(g, t.sub, afterQrY + Math.round(H * 0.065), W, Math.round(W * 0.052), 20, 800);

  g.fillStyle = theme.subtextColor;
  fitText(g, t.steps, afterQrY + Math.round(H * 0.115), W, Math.round(W * 0.028), 14, 600);

  if (incentiveNote.trim()) {
    g.fillStyle = theme.accentColor;
    fitText(g, incentiveNote.trim(), afterQrY + Math.round(H * 0.165), W, Math.round(W * 0.03), 14, 700);
  } else {
    g.fillStyle = theme.accentColor;
    fitText(g, t.thanks, afterQrY + Math.round(H * 0.165), W, Math.round(W * 0.036), 16, 700);
  }

  g.fillStyle = theme.subtextColor;
  fitText(g, "Made with Depioro AI", H - Math.round(H * 0.035), W, Math.round(W * 0.02), 12, 600);
}

/** Printable counter signage & QR poster studio: supports direct Google links and Smart Review Funnels. */
export function ReviewQrPosterModal({ onClose }: { onClose: () => void }) {
  const b = useBusiness();
  const { setBusiness } = useAuth();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);

  const { data: kit } = useQuery({
    queryKey: ["ai-reviews-qr-kit"],
    queryFn: () => api<QrKitCatalog>("/ai/reviews/qr-kit"),
  });

  const formats = kit?.formats ?? DEFAULT_FORMATS;
  const themes = kit?.themes ?? DEFAULT_THEMES;
  const campaigns = kit?.campaigns ?? [];

  const [lang, setLang] = useState<Lang>((b.aiLanguage as Lang) || "hinglish");
  const [formatId, setFormatId] = useState<QrKitFormat>("A4_POSTER");
  const [themeId, setThemeId] = useState<QrKitTheme>("emerald");
  const [targetType, setTargetType] = useState<"GOOGLE_DIRECT" | "SMART_FUNNEL">("GOOGLE_DIRECT");
  const [campaignId, setCampaignId] = useState<string>("");
  const [customHeadline, setCustomHeadline] = useState("");
  const [incentiveNote, setIncentiveNote] = useState("");
  const [exportingKit, setExportingKit] = useState(false);

  const directLink = kit?.googleReviewLink ?? reviewLinkOf(b);
  const selectedCampaign = campaigns.find((c) => c.id === campaignId) ?? campaigns[0] ?? null;
  const activeLink = targetType === "SMART_FUNNEL" && selectedCampaign ? selectedCampaign.funnelUrl : directLink;

  const [editing, setEditing] = useState(!directLink && campaigns.length === 0);
  const [url, setUrl] = useState(b.googleReviewUrl ?? "");

  const activeFormat = formats.find((f) => f.id === formatId) ?? formats[0];
  const activeTheme = themes.find((t) => t.id === themeId) ?? themes[0];
  const fileName = `${b.storeSlug}-${formatId.toLowerCase()}-qr.png`;

  useEffect(() => {
    if (!activeLink || editing || !canvas.current) return;
    let stale = false;
    drawReviewPoster(
      canvas.current,
      {
        name: b.name,
        link: activeLink,
        lang,
        format: activeFormat,
        theme: activeTheme,
        headline: customHeadline,
        incentiveNote,
      },
      () => stale,
    ).catch((e) => toast(errorText(e), "error"));
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLink, lang, formatId, themeId, customHeadline, incentiveNote, b.name, editing]);

  const save = useMutation({
    mutationFn: () => put<Business>("/business", { googleReviewUrl: url.trim() }),
    onSuccess: (nb) => {
      setBusiness(nb);
      setEditing(!reviewLinkOf(nb));
      toast(tr("Google review link saved"));
    },
    onError: (e) => toast(errorText(e).replace(/^googleReviewUrl: /, ""), "error"),
  });

  const share = async () => {
    const blob = await new Promise<Blob | null>((r) => canvas.current!.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => {});
    else {
      downloadCanvas(canvas.current!, fileName);
      toast(tr("Poster downloaded"));
    }
  };

  const print = () => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    const style = doc.createElement("style");
    style.textContent = "@page{size:A4;margin:0}body{margin:0}img{width:100vw;height:auto;display:block;print-color-adjust:exact;-webkit-print-color-adjust:exact}";
    doc.head.appendChild(style);
    const img = doc.createElement("img");
    img.onload = () => {
      frame.contentWindow!.onafterprint = () => frame.remove();
      frame.contentWindow!.print();
    };
    img.src = canvas.current!.toDataURL("image/png");
    doc.body.appendChild(img);
  };

  const downloadPrintableHtmlKit = async () => {
    if (!activeLink) return;
    setExportingKit(true);
    try {
      const qrDataUrl = await QRCode.toDataURL(activeLink, {
        width: 520,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: activeTheme.qrDarkColor, light: "#ffffff" },
      });
      const token = tokenStore.get();
      const csrf = csrfStore.get();
      const res = await apiFetch("/api/ai/reviews/qr-kit/export", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: JSON.stringify({
          format: formatId,
          theme: themeId,
          language: lang,
          targetType,
          campaignId: targetType === "SMART_FUNNEL" ? selectedCampaign?.id : undefined,
          customHeadline: customHeadline.trim() || null,
          incentiveNote: incentiveNote.trim() || null,
          qrDataUrl,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Export failed (${res.status})`);
      }
      const html = await res.text();
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${b.storeSlug}-${formatId.toLowerCase()}-print-kit.html`;
      a.click();
      URL.revokeObjectURL(blobUrl);
      toast(tr("Print-ready HTML/PDF kit downloaded"));
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExportingKit(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={tr("Review QR Poster Studio & Printable Kits")}>
      {editing ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Field label={tr("Your Google review link")} hint={tr("Google par apna business kholein → 'Ask for reviews' → link copy karke yahan paste karein.")}>
            <Input autoFocus type="url" required={!b.googlePlaceId} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/…/review" />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" loading={save.isPending}>
              {tr("Save link")}
            </Button>
            {(directLink || campaigns.length > 0) && (
              <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
                {tr("Cancel")}
              </Button>
            )}
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {/* Destination: Direct Google vs Smart Review Funnel */}
          {campaigns.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field label={tr("QR destination")}>
                <Select value={targetType} onChange={(e) => setTargetType(e.target.value as "GOOGLE_DIRECT" | "SMART_FUNNEL")}>
                  <option value="GOOGLE_DIRECT">{tr("Direct Google Review Link")}</option>
                  <option value="SMART_FUNNEL">{tr("Smart Review Funnel (/r/slug)")}</option>
                </Select>
              </Field>
              {targetType === "SMART_FUNNEL" && (
                <Field label={tr("Campaign")}>
                  <Select value={selectedCampaign?.id ?? ""} onChange={(e) => setCampaignId(e.target.value)}>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.minHappyStars}★+ → Google)
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          )}

          {/* Print Format & Language */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label={tr("Print format")}>
              <Select value={formatId} onChange={(e) => setFormatId(e.target.value as QrKitFormat)}>
                {formats.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label} · {f.dimensionsLabel}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={tr("Language")}>
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-medium">
                {(Object.keys(LANGS) as Lang[]).map((l) => (
                  <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l} className={cx("flex-1 rounded-lg px-2 py-1.5", lang === l ? "bg-white shadow-sm" : "text-slate-600")}>
                    {LANGS[l].label}
                  </button>
                ))}
              </div>
            </Field>
          </div>

          {/* Theme Swatches */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-600">{tr("Signage theme")}</p>
            <div className="flex flex-wrap gap-2">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setThemeId(t.id)}
                  className={cx(
                    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition",
                    themeId === t.id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <span className="size-3 rounded-full border border-black/15" style={{ background: t.bgStart }} />
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Copy */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label={tr("Custom headline (optional)")}>
              <Input value={customHeadline} onChange={(e) => setCustomHeadline(e.target.value)} placeholder={LANGS[lang].title} maxLength={90} />
            </Field>
            <Field label={tr("Offer / thank-you note (optional)")}>
              <Input value={incentiveNote} onChange={(e) => setIncentiveNote(e.target.value)} placeholder="e.g. Thank you for supporting local!" maxLength={120} />
            </Field>
          </div>

          {/* Live Preview */}
          <div className="flex flex-col items-center rounded-2xl bg-slate-50 p-3">
            <div className="mb-2 flex items-center gap-2">
              <Badge color="brand">{activeFormat.label}</Badge>
              {activeFormat.cardsPerSheet > 1 && <Badge color="green">{activeFormat.cardsPerSheet}-up print sheet</Badge>}
            </div>
            <canvas ref={canvas} role="img" aria-label={`Review QR poster for ${b.name}`} className="mx-auto max-h-80 w-auto rounded-2xl shadow" />
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => downloadCanvas(canvas.current!, fileName)}>
              <Download className="size-4" /> {tr("Download PNG")}
            </Button>
            <Button variant="secondary" onClick={downloadPrintableHtmlKit} loading={exportingKit}>
              <FileCode2 className="size-4" /> {activeFormat.cardsPerSheet > 1 ? tr("Download Print Sheet") : tr("Download Print Kit")}
            </Button>
            <Button variant="secondary" onClick={print}>
              <Printer className="size-4" /> {tr("Print")}
            </Button>
            <Button variant="secondary" onClick={share}>
              <Share2 className="size-4" /> {tr("Share")}
            </Button>
          </div>
          <p className="text-center text-xs text-slate-500">{tr("Print se pehle apne phone se QR scan karke check kar lein.")}</p>
          <button type="button" onClick={() => setEditing(true)} className="mx-auto flex items-center gap-1 text-sm font-semibold text-brand-700">
            <Link2 className="size-4" /> {tr("Change Google review link")}
          </button>
        </div>
      )}
    </Modal>
  );
}
