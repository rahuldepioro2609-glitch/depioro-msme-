import { useMutation } from "@tanstack/react-query";
import { Download, Link2, Printer, Share2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { downloadCanvas } from "../lib/poster";
import type { Business } from "../lib/types";
import { tr } from "../lib/i18n";
import { Button, Field, Input, Modal, cx, errorText, useToast } from "./ui";

const LANGS = {
  hinglish: { label: "Hinglish", title: "Aapka anubhav kaisa raha?", sub: "Google par apna review dein", steps: "Camera kholein  •  QR scan karein  •  Review likhein", thanks: "Dhanyavaad!" },
  hindi: { label: "हिन्दी", title: "आपका अनुभव कैसा रहा?", sub: "Google पर अपना रिव्यू दें", steps: "कैमरा खोलें  •  QR स्कैन करें  •  रिव्यू लिखें", thanks: "धन्यवाद!" },
  english: { label: "English", title: "How was your experience?", sub: "Review us on Google", steps: "Open camera  •  Scan the QR  •  Write a review", thanks: "Thank you!" },
};
type Lang = keyof typeof LANGS;

const reviewLinkOf = (b: Business) => b.googleReviewUrl || (b.googlePlaceId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(b.googlePlaceId)}` : null);

// A4 at 150 dpi
const W = 1240;
const H = 1754;
const FONT = '"Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';

/** Shrinks the text until it fits on one line (cuts it with … if it is still too long). */
function fitText(g: CanvasRenderingContext2D, text: string, y: number, size: number, min: number, weight = 800) {
  let s = size;
  let t = text;
  const set = () => (g.font = `${weight} ${s}px ${FONT}`);
  set();
  while (g.measureText(t).width > W - 160 && s > min) {
    s -= 2;
    set();
  }
  const chars = Array.from(text);
  while (g.measureText(t).width > W - 160 && chars.length > 1) {
    chars.pop();
    t = `${chars.join("").trimEnd()}…`;
  }
  g.fillText(t, W / 2, y);
}

async function drawReviewPoster(canvas: HTMLCanvasElement, name: string, link: string, lang: Lang, isStale: () => boolean) {
  const t = LANGS[lang];
  const qr = document.createElement("canvas");
  await Promise.all([QRCode.toCanvas(qr, link, { width: 680, margin: 2, errorCorrectionLevel: "M", color: { dark: "#04170f", light: "#ffffff" } }), document.fonts.ready]);
  if (isStale()) return;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  g.textAlign = "center";
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0b3b2c");
  bg.addColorStop(0.6, "#041d15");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#ffffff";
  fitText(g, name, 190, 84, 44);
  g.fillStyle = "#2dd4bf";
  fitText(g, t.title, 320, 60, 36, 700);
  g.fillStyle = "#fbbf24";
  g.font = `110px ${FONT}`;
  g.fillText("★★★★★", W / 2, 460);
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.roundRect(W / 2 - 390, 520, 780, 780, 56);
  g.fill();
  g.drawImage(qr, W / 2 - 340, 570, 680, 680);
  fitText(g, t.sub, 1430, 70, 40);
  g.fillStyle = "rgba(255,255,255,0.8)";
  fitText(g, t.steps, 1520, 38, 24, 600);
  g.fillStyle = "#2dd4bf";
  fitText(g, t.thanks, 1620, 46, 30, 700);
  g.fillStyle = "rgba(255,255,255,0.5)";
  fitText(g, "Made with Depioro", 1700, 26, 20, 600);
}

/** Printable counter poster: customers scan it and land on the shop's Google review page. */
export function ReviewQrPosterModal({ onClose }: { onClose: () => void }) {
  const b = useBusiness();
  const { setBusiness } = useAuth();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [lang, setLang] = useState<Lang>(b.aiLanguage ?? "hinglish");
  const link = reviewLinkOf(b);
  const [editing, setEditing] = useState(!link);
  const [url, setUrl] = useState(b.googleReviewUrl ?? "");
  const fileName = `${b.storeSlug}-google-review-qr.png`;

  useEffect(() => {
    if (!link || editing || !canvas.current) return;
    let stale = false;
    drawReviewPoster(canvas.current, b.name, link, lang, () => stale).catch((e) => toast(errorText(e), "error"));
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, lang, b.name, editing]);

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

  return (
    <Modal open onClose={onClose} title={tr("Google review QR poster")}>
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
            {link && (
              <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
                {tr("Cancel")}
              </Button>
            )}
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
            {(Object.keys(LANGS) as Lang[]).map((l) => (
              <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l} className={cx("flex-1 rounded-lg px-2 py-1.5", lang === l ? "bg-white shadow-sm" : "text-slate-600")}>
                {LANGS[l].label}
              </button>
            ))}
          </div>
          <canvas ref={canvas} role="img" aria-label={`Google review QR poster for ${b.name}`} className="mx-auto w-full max-w-64 rounded-2xl shadow" />
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => downloadCanvas(canvas.current!, fileName)}>
              <Download className="size-4" /> {tr("Download")}
            </Button>
            <Button variant="secondary" onClick={print}>
              <Printer className="size-4" /> {tr("Print")}
            </Button>
            <Button variant="secondary" onClick={share}>
              <Share2 className="size-4" /> {tr("Share")}
            </Button>
          </div>
          <p className="text-center text-xs text-slate-500">{tr("Print se pehle apne phone se QR scan karke check kar lein.")}</p>
          <button onClick={() => setEditing(true)} className="mx-auto flex items-center gap-1 text-sm font-semibold text-brand-700">
            <Link2 className="size-4" /> {tr("Change review link")}
          </button>
        </div>
      )}
    </Modal>
  );
}
