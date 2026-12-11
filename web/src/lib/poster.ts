export type PosterTheme = "festive" | "royal" | "fresh" | "night";
export type PosterAspect = "square" | "portrait" | "landscape";

export const POSTER_ASPECTS: { id: PosterAspect; label: string; width: number; height: number }[] = [
  { id: "square", label: "1:1", width: 1080, height: 1080 },
  { id: "portrait", label: "4:5", width: 1080, height: 1350 },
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

/** Draws an offer/festival poster in 1:1, 4:5, or 16:9 (WhatsApp status, Instagram, Facebook). */
export function drawPoster(canvas: HTMLCanvasElement, p: PosterContent) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const spec = POSTER_ASPECTS.find((a) => a.id === p.aspect) ?? POSTER_ASPECTS[0];
  const W = spec.width;
  const H = spec.height;
  const compact = H < 800;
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

  ctx.globalAlpha = 0.12;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(W - 120, 140, compact ? 180 : 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(80, H - 80, compact ? 140 : 200, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const font = (w: number, size: number) => `${w} ${size}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillStyle = theme.text;
  ctx.font = font(700, compact ? 34 : 44);
  ctx.fillText(p.businessName.toUpperCase(), W / 2, compact ? 75 : 130, W - 120);

  let y = compact ? 150 : 230;
  if (p.badge) {
    ctx.font = font(900, compact ? 48 : 72);
    const bw = Math.min(ctx.measureText(p.badge).width + 90, W - 120);
    const bh = compact ? 84 : 130;
    const by = compact ? 110 : 200;
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect((W - bw) / 2, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = fromColor;
    ctx.fillText(p.badge, W / 2, by + (compact ? 58 : 90), bw - 60);
    y = compact ? 280 : H * 0.43;
  } else {
    y = compact ? 235 : H * 0.37;
  }

  ctx.fillStyle = theme.text;
  const headSize = compact ? 74 : 104;
  const lineH = compact ? 84 : 116;
  ctx.font = font(900, headSize);
  const head = wrap(ctx, p.headline, W - 140).slice(0, compact ? 2 : 3);
  head.forEach((l, i) => ctx.fillText(l, W / 2, y + i * lineH));

  ctx.font = font(500, compact ? 34 : 44);
  ctx.globalAlpha = 0.92;
  const sub = wrap(ctx, p.subtext, W - 200).slice(0, compact ? 2 : 3);
  const subY = y + head.length * lineH + (compact ? 18 : 30);
  sub.forEach((l, i) => ctx.fillText(l, W / 2, subY + i * (compact ? 44 : 58)));
  ctx.globalAlpha = 1;

  const footerH = compact ? 120 : 170;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(0, H - footerH, W, footerH);
  ctx.fillStyle = theme.text;
  ctx.font = font(700, compact ? 36 : 46);
  ctx.fillText(p.footerLine1, W / 2, H - (compact ? 70 : 100), W - 80);
  ctx.font = font(500, compact ? 26 : 34);
  ctx.globalAlpha = 0.85;
  ctx.fillText(p.footerLine2, W / 2, H - (compact ? 32 : 48), W - 80);
  ctx.globalAlpha = 1;
}

export function downloadCanvas(canvas: HTMLCanvasElement, fileName: string) {
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = fileName;
  a.click();
}
