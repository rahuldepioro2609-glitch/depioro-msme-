export type PosterTheme = "festive" | "royal" | "fresh" | "night";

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

/** Draws a 1080×1080 offer/festival poster (WhatsApp status, Instagram, Facebook). */
export function drawPoster(canvas: HTMLCanvasElement, p: PosterContent) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const S = 1080;
  canvas.width = S;
  canvas.height = S;
  const theme = THEMES.find((t) => t.id === p.theme) ?? THEMES[0];

  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, theme.from);
  g.addColorStop(1, theme.to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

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
  ctx.textAlign = "center";
  ctx.fillStyle = theme.text;
  ctx.font = font(700, 44);
  ctx.fillText(p.businessName.toUpperCase(), S / 2, 130, S - 120);

  let y = 230;
  if (p.badge) {
    ctx.font = font(900, 72);
    const bw = Math.min(ctx.measureText(p.badge).width + 100, S - 120);
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect((S - bw) / 2, 200, bw, 130, 65);
    ctx.fill();
    ctx.fillStyle = theme.from;
    ctx.fillText(p.badge, S / 2, 290, bw - 60);
    y = 470;
  } else {
    y = 400;
  }

  ctx.fillStyle = theme.text;
  ctx.font = font(900, 104);
  const head = wrap(ctx, p.headline, S - 140).slice(0, 3);
  head.forEach((l, i) => ctx.fillText(l, S / 2, y + i * 116));

  ctx.font = font(500, 44);
  ctx.globalAlpha = 0.92;
  const sub = wrap(ctx, p.subtext, S - 200).slice(0, 3);
  const subY = y + head.length * 116 + 30;
  sub.forEach((l, i) => ctx.fillText(l, S / 2, subY + i * 58));
  ctx.globalAlpha = 1;

  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(0, S - 170, S, 170);
  ctx.fillStyle = theme.text;
  ctx.font = font(700, 46);
  ctx.fillText(p.footerLine1, S / 2, S - 100, S - 80);
  ctx.font = font(500, 34);
  ctx.globalAlpha = 0.85;
  ctx.fillText(p.footerLine2, S / 2, S - 48, S - 80);
  ctx.globalAlpha = 1;
}

export function downloadCanvas(canvas: HTMLCanvasElement, fileName: string) {
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = fileName;
  a.click();
}
