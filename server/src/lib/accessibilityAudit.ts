export interface ContrastResult {
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
}

export interface ThemePairAudit {
  theme: "light" | "dark";
  pair: string;
  fg: string;
  bg: string;
  ratio: number;
  passesAa: boolean;
}

export interface HtmlA11yAudit {
  passed: boolean;
  issues: string[];
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function linearizeChannel(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Exact WCAG 2.1 relative luminance (0.0 black .. 1.0 white). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

/** Exact WCAG 2.1 contrast ratio rounded to 2 decimals. */
export function computeContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function evaluateContrastCompliance(fgHex: string, bgHex: string): ContrastResult {
  const ratio = computeContrastRatio(fgHex, bgHex);
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3.0,
    aaaNormal: ratio >= 7.0,
    aaaLarge: ratio >= 4.5,
  };
}

/** Audits DEPIORO AI's canonical light & dark theme surface/text token pairs against WCAG 2.1 AA (4.5:1). */
export function auditDepioroThemeTokens(): { passed: boolean; pairs: ThemePairAudit[] } {
  const pairs: Array<{ theme: "light" | "dark"; pair: string; fg: string; bg: string }> = [
    { theme: "light", pair: "text on canvas", fg: "#0f172a", bg: "#f6f7fb" },
    { theme: "light", pair: "text on surface", fg: "#0f172a", bg: "#ffffff" },
    { theme: "light", pair: "text-secondary on surface", fg: "#334155", bg: "#ffffff" },
    { theme: "light", pair: "text-muted on surface", fg: "#64748b", bg: "#ffffff" },
    { theme: "light", pair: "brand-dark on surface", fg: "#5b3ce6", bg: "#ffffff" },
    { theme: "dark", pair: "text on canvas", fg: "#f8fafc", bg: "#0b1020" },
    { theme: "dark", pair: "text on surface", fg: "#f8fafc", bg: "#121a30" },
    { theme: "dark", pair: "text-secondary on surface", fg: "#cbd5e1", bg: "#121a30" },
    { theme: "dark", pair: "text-muted on surface", fg: "#94a3b8", bg: "#121a30" },
    { theme: "dark", pair: "brand on surface", fg: "#8b72ff", bg: "#121a30" },
  ];

  const results: ThemePairAudit[] = pairs.map((item) => {
    const ratio = computeContrastRatio(item.fg, item.bg);
    return {
      ...item,
      ratio,
      passesAa: ratio >= 4.5,
    };
  });

  return {
    passed: results.every((r) => r.passesAa),
    pairs: results,
  };
}

export function auditHtmlA11y(html: string): HtmlA11yAudit {
  const issues: string[] = [];
  if (!/<html[^>]*\blang=["'][a-zA-Z-]+["']/i.test(html)) {
    issues.push("Missing <html lang=\"...\"> attribute.");
  }
  if (!/<title>[^<]+<\/title>/i.test(html)) {
    issues.push("Missing non-empty <title> element.");
  }
  const viewportMatch = html.match(/<meta[^>]*name=["']viewport["'][^>]*content=["']([^"']+)["']/i);
  if (!viewportMatch) {
    issues.push("Missing viewport meta tag.");
  } else {
    const content = viewportMatch[1].toLowerCase();
    if (content.includes("user-scalable=no") || /maximum-scale\s*=\s*1(\.0+)?(?![0-9.])/.test(content)) {
      issues.push("Viewport disables pinch-to-zoom (violates WCAG 1.4.4 Resize Text).");
    }
  }
  return {
    passed: issues.length === 0,
    issues,
  };
}
