export type PosterTheme = "festive" | "royal" | "fresh" | "night";
export type PosterAspect = "square" | "portrait" | "story" | "landscape";

export const POSTER_ASPECTS: { id: PosterAspect; label: string; width: number; height: number }[] = [
  { id: "square", label: "1:1", width: 1080, height: 1080 },
  { id: "portrait", label: "4:5", width: 1080, height: 1350 },
  { id: "story", label: "9:16", width: 1080, height: 1920 },
  { id: "landscape", label: "16:9", width: 1200, height: 675 },
];

export const THEMES: { id: PosterTheme; name: string; from: string; to: string; accent: string; text: string }[] = [
  { id: "festive", name: "Festive", from: "#f97316", to: "#be123c", accent: "#fde047", text: "#ffffff" },
  { id: "royal", name: "Royal", from: "#4338ca", to: "#7c3aed", accent: "#fbbf24", text: "#ffffff" },
  { id: "fresh", name: "Fresh", from: "#059669", to: "#0f766e", accent: "#fef08a", text: "#ffffff" },
  { id: "night", name: "Night", from: "#0f172a", to: "#334155", accent: "#f43f5e", text: "#ffffff" },
];

export interface PosterContent {
  businessName: string;
  headline: string;
  subtext: string;
  badge?: string | null;
  footerLine1: string;
  footerLine2: string;
  theme: PosterTheme;
  aspect?: PosterAspect;
  customColor?: string | null;
  photoImg?: HTMLImageElement | null;
  logoImg?: HTMLImageElement | null;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean);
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

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number) {
  const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

/** Draws an offer/festival poster in 1:1, 4:5, 9:16 (Story/Status), or 16:9 with optional photo & logo. */
export function drawPoster(canvas: HTMLCanvasElement, p: PosterContent) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const spec = POSTER_ASPECTS.find((a) => a.id === p.aspect) ?? POSTER_ASPECTS[0];
  const W = spec.width;
  const H = spec.height;
  const compact = H < 800;
  const tall = H >= 1700;
  canvas.width = W;
  canvas.height = H;
  const theme = THEMES.find((t) => t.id === p.theme) ?? THEMES[0];
  const fromColor = p.customColor || theme.from;
  const toColor = p.customColor ? "#10172D" : theme.to;

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, fromColor);
  g.addColorStop(1, toColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (p.photoImg && p.photoImg.complete && p.photoImg.naturalWidth > 0) {
    drawCoverImage(ctx, p.photoImg, W, H);
    const scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, "rgba(15, 23, 42, 0.58)");
    scrim.addColorStop(0.5, "rgba(15, 23, 42, 0.46)");
    scrim.addColorStop(1, "rgba(15, 23, 42, 0.84)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(W - 120, 140, compact ? 180 : 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, H - 80, compact ? 140 : 200, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const font = (w: number, size: number) => `${w} ${size}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";

  let headerY = compact ? 75 : tall ? 210 : 130;
  if (p.logoImg && p.logoImg.complete && p.logoImg.naturalWidth > 0) {
    const r = compact ? 40 : 58;
    const cy = compact ? 64 : tall ? 180 : 108;
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, cy, r - 3, 0, Math.PI * 2);
    ctx.clip();
    const s = Math.max((r * 2) / p.logoImg.naturalWidth, (r * 2) / p.logoImg.naturalHeight);
    const lw = p.logoImg.naturalWidth * s;
    const lh = p.logoImg.naturalHeight * s;
    ctx.drawImage(p.logoImg, W / 2 - lw / 2, cy - lh / 2, lw, lh);
    ctx.restore();
    headerY = cy + r + (compact ? 38 : 54);
  }

  ctx.fillStyle = theme.text;
  ctx.font = font(700, compact ? 34 : 44);
  ctx.fillText(p.businessName.toUpperCase(), W / 2, headerY, W - 120);

  let y = compact ? 150 : tall ? H * 0.4 : 230;
  if (p.badge) {
    ctx.font = font(900, compact ? 48 : 72);
    const bw = Math.min(ctx.measureText(p.badge).width + 90, W - 120);
    const bh = compact ? 84 : 130;
    const by = headerY + (compact ? 26 : tall ? 130 : 60);
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect((W - bw) / 2, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = fromColor;
    ctx.fillText(p.badge, W / 2, by + (compact ? 58 : 90), bw - 60);
    y = by + bh + (compact ? 84 : tall ? 150 : 120);
  } else {
    y = Math.max(headerY + (compact ? 110 : 180), compact ? 235 : H * 0.38);
  }

  ctx.fillStyle = theme.text;
  const headSize = compact ? 74 : tall ? 112 : 104;
  const lineH = compact ? 84 : tall ? 128 : 116;
  ctx.font = font(900, headSize);
  const head = wrap(ctx, p.headline, W - 140).slice(0, compact ? 2 : 3);
  head.forEach((l, i) => ctx.fillText(l, W / 2, y + i * lineH));

  ctx.font = font(500, compact ? 34 : tall ? 50 : 44);
  ctx.globalAlpha = 0.94;
  const sub = wrap(ctx, p.subtext, W - 200).slice(0, compact ? 2 : 3);
  const subY = y + head.length * lineH + (compact ? 18 : 34);
  sub.forEach((l, i) => ctx.fillText(l, W / 2, subY + i * (compact ? 44 : 62)));
  ctx.globalAlpha = 1;

  const footerH = compact ? 120 : tall ? 210 : 170;
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.fillRect(0, H - footerH, W, footerH);
  ctx.fillStyle = theme.text;
  ctx.font = font(700, compact ? 36 : 46);
  ctx.fillText(p.footerLine1, W / 2, H - (compact ? 70 : tall ? 120 : 100), W - 80);
  ctx.font = font(500, compact ? 26 : 34);
  ctx.globalAlpha = 0.88;
  ctx.fillText(p.footerLine2, W / 2, H - (compact ? 32 : tall ? 62 : 48), W - 80);
  ctx.globalAlpha = 1;
}

export function downloadCanvas(canvas: HTMLCanvasElement, fileName: string) {
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = fileName;
  a.click();
}
