/**
 * Zero-dependency Mobile Navigation & Deep Linking contract.
 * Shared across `mobile` (runtime navigation + Linking API), `server` (push/email deep links),
 * and `web` (universal links).
 */

export const MOBILE_APP_SCHEME = "depioro";
export const MOBILE_UNIVERSAL_HOSTS = ["app.depioro.ai", "depioro.ai"] as const;
export const MOBILE_MAX_STACK_DEPTH = 20;

export type MobileTab = "home" | "reviews" | "posts" | "ai" | "more" | "khata" | "bills";

export type MobileRoute =
  | { name: "customer"; id: string }
  | { name: "newBill"; customerId?: string }
  | { name: "bill"; id: string }
  | { name: "orders" }
  | { name: "automation" }
  | { name: "campaign" }
  | { name: "products" }
  | { name: "aiChat" }
  | { name: "customers" }
  | { name: "khata" }
  | { name: "bills" }
  | { name: "billing"; tab?: "plans" | "topups" | "invoices" | "ledger" }
  | { name: "support"; ticketId?: string; view?: "tickets" | "kb" | "updates" }
  | { name: "security" }
  | { name: "googleAudit" }
  | { name: "keywords" }
  | { name: "competitors" }
  | { name: "aiPosts"; occasion?: string }
  | { name: "inbox"; section?: "whatsapp" | "crm"; threadId?: string; leadId?: string }
  | { name: "posterStudio"; headline?: string; subtext?: string; badge?: string }
  | {
      name: "reviewQrStandee";
      format?: "A4_POSTER" | "A5_TENT" | "COUNTER_CARD" | "RECEIPT_STICKER";
      theme?: "emerald" | "midnight" | "royal" | "saffron" | "minimal";
      language?: "hinglish" | "hindi" | "english";
    }
  | { name: "geoGrid"; keyword?: string; gridSize?: 3 | 5 | 7; radiusKm?: number };

export interface MobileNavSnapshot {
  tab: MobileTab;
  stack: MobileRoute[];
}

export interface ParsedMobileDeepLink {
  kind: "tab" | "route";
  tab: MobileTab;
  route?: MobileRoute;
  path: string;
  sourceUrl: string;
}

export const MOBILE_ROUTE_TITLES: Record<MobileRoute["name"], string> = {
  customer: "Customer",
  newBill: "New bill",
  bill: "Bill",
  orders: "Online orders",
  automation: "Automation",
  campaign: "WhatsApp campaign",
  products: "Products",
  aiChat: "DEPIORO AI Gemini",
  customers: "Customers",
  khata: "Khata",
  bills: "Bills",
  billing: "Billing & Credits",
  support: "Help & Support",
  security: "Security & Active Devices",
  googleAudit: "Google Score Audit",
  keywords: "SEO Keywords",
  competitors: "Competitor Analysis",
  aiPosts: "AI posts",
  inbox: "Inbox (WhatsApp & CRM)",
  posterStudio: "Poster Studio",
  reviewQrStandee: "QR Review Standee",
  geoGrid: "Geo-Grid Heatmap",
};

export const MOBILE_TAB_TITLES: Record<MobileTab, string> = {
  home: "Home",
  reviews: "Reviews",
  posts: "Create Post",
  ai: "Gemini AI",
  more: "More",
  khata: "Khata",
  bills: "Bills",
};

const VALID_TABS = new Set<MobileTab>(["home", "reviews", "posts", "ai", "more", "khata", "bills"]);
const ALLOWED_HOSTS = new Set<string>(MOBILE_UNIVERSAL_HOSTS);

/**
 * React-Navigation-compatible linking config map.
 * Acts as a single source of truth whether rendered with our zero-dependency
 * native-stack shell or `@react-navigation/native`.
 */
export const MOBILE_LINKING_SCREENS = {
  home: "home",
  reviews: "reviews",
  posts: "posts",
  ai: "ai",
  more: "more",
  customers: "customers",
  customer: "customers/:id",
  khata: "khata",
  bills: "bills",
  newBill: "bills/new",
  bill: "bills/:id",
  orders: "orders",
  automation: "automation",
  campaign: "campaign",
  products: "products",
  aiChat: "ai/chat",
  aiPosts: "ai/posts",
  billing: "billing",
  support: "support",
  security: "security",
  googleAudit: "google-audit",
  keywords: "keywords",
  competitors: "competitors",
  inbox: "inbox",
  posterStudio: "poster-studio",
  reviewQrStandee: "reviews/qr-standee",
  geoGrid: "geogrid",
} as const;

function sanitizeSegment(raw: string | undefined): string {
  if (!raw) return "";
  try {
    const decoded = decodeURIComponent(raw).trim();
    if (!decoded || decoded === "." || decoded === ".." || /[\u0000-\u001f/\\]/.test(decoded)) {
      return "";
    }
    return decoded.slice(0, 128);
  } catch {
    return "";
  }
}

function sanitizeParam(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f]/.test(trimmed)) return undefined;
  return trimmed.slice(0, 128);
}

/**
 * Parses custom scheme, universal app-host, or relative path URLs into a safe,
 * strongly typed navigation target. Returns `null` for unsupported schemes,
 * untrusted external hosts, or malformed paths.
 */
export function parseMobileDeepLink(rawUrl: string | null | undefined): ParsedMobileDeepLink | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const input = rawUrl.trim();
  if (!input || input.length > 1024) return null;
  if (/(^|[/\\])\.\.([/\\?#]|$)|%2e%2e/i.test(input)) return null;

  let pathPart = "";
  let queryString = "";

  if (input.startsWith("/")) {
    const [p, q] = input.split("?", 2);
    pathPart = p ?? "";
    queryString = (q ?? "").split("#", 1)[0] ?? "";
  } else {
    let parsed: URL;
    try {
      parsed = new URL(input);
    } catch {
      return null;
    }

    const protocol = parsed.protocol.toLowerCase();
    if (protocol === `${MOBILE_APP_SCHEME}:`) {
      const hostSeg = parsed.host ? `/${parsed.host}` : "";
      pathPart = `${hostSeg}${parsed.pathname || ""}`;
    } else if (protocol === "https:" || protocol === "http:") {
      if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) return null;
      pathPart = parsed.pathname || "/";
    } else {
      return null;
    }
    queryString = parsed.search.startsWith("?") ? parsed.search.slice(1) : parsed.search;
  }

  const segments = pathPart
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);

  const params = new URLSearchParams(queryString);
  const first = (segments[0] ?? "").toLowerCase();
  const secondRaw = segments[1];

  if (!first || first === "home" || first === "dashboard") {
    return { kind: "tab", tab: "home", path: "/home", sourceUrl: input };
  }

  if (first === "reviews" || first === "qr-standee") {
    const sub = first === "qr-standee" ? "qr-standee" : (secondRaw ?? "").toLowerCase();
    if (sub === "qr-standee" || sub === "qr" || sub === "standee") {
      const f = params.get("format");
      const t = params.get("theme");
      const l = params.get("language");
      const format =
        f === "A4_POSTER" || f === "A5_TENT" || f === "COUNTER_CARD" || f === "RECEIPT_STICKER" ? f : undefined;
      const theme =
        t === "emerald" || t === "midnight" || t === "royal" || t === "saffron" || t === "minimal" ? t : undefined;
      const language = l === "hinglish" || l === "hindi" || l === "english" ? l : undefined;
      const route: MobileRoute = {
        name: "reviewQrStandee",
        ...(format ? { format } : {}),
        ...(theme ? { theme } : {}),
        ...(language ? { language } : {}),
      };
      return { kind: "route", tab: "reviews", route, path: buildRoutePath({ route }), sourceUrl: input };
    }
    return { kind: "tab", tab: "reviews", path: "/reviews", sourceUrl: input };
  }
  if (first === "posts" || first === "studio") {
    return { kind: "tab", tab: "posts", path: "/posts", sourceUrl: input };
  }
  if (first === "more" || first === "settings") {
    return { kind: "tab", tab: "more", path: "/more", sourceUrl: input };
  }

  if (first === "ai") {
    const sub = (secondRaw ?? "").toLowerCase();
    if (!sub) return { kind: "tab", tab: "ai", path: "/ai", sourceUrl: input };
    if (sub === "chat" || sub === "assistant") {
      return { kind: "route", tab: "ai", route: { name: "aiChat" }, path: "/ai/chat", sourceUrl: input };
    }
    if (sub === "posts") {
      const occasion = sanitizeParam(params.get("occasion"));
      const route: MobileRoute = occasion ? { name: "aiPosts", occasion } : { name: "aiPosts" };
      return {
        kind: "route",
        tab: "posts",
        route,
        path: occasion ? `/ai/posts?occasion=${encodeURIComponent(occasion)}` : "/ai/posts",
        sourceUrl: input,
      };
    }
    return null;
  }

  if (first === "customers") {
    if (secondRaw) {
      const id = sanitizeSegment(secondRaw);
      if (!id) return null;
      return {
        kind: "route",
        tab: "more",
        route: { name: "customer", id },
        path: `/customers/${encodeURIComponent(id)}`,
        sourceUrl: input,
      };
    }
    return { kind: "route", tab: "more", route: { name: "customers" }, path: "/customers", sourceUrl: input };
  }

  if (first === "bills" || first === "invoices") {
    if (!secondRaw) {
      return { kind: "route", tab: "more", route: { name: "bills" }, path: "/bills", sourceUrl: input };
    }
    if (secondRaw.toLowerCase() === "new") {
      const customerId = sanitizeParam(params.get("customerId"));
      const route: MobileRoute = customerId ? { name: "newBill", customerId } : { name: "newBill" };
      return {
        kind: "route",
        tab: "more",
        route,
        path: customerId ? `/bills/new?customerId=${encodeURIComponent(customerId)}` : "/bills/new",
        sourceUrl: input,
      };
    }
    const id = sanitizeSegment(secondRaw);
    if (!id) return null;
    return {
      kind: "route",
      tab: "more",
      route: { name: "bill", id },
      path: `/bills/${encodeURIComponent(id)}`,
      sourceUrl: input,
    };
  }

  if (first === "khata") {
    return { kind: "route", tab: "more", route: { name: "khata" }, path: "/khata", sourceUrl: input };
  }
  if (first === "orders") {
    return { kind: "route", tab: "more", route: { name: "orders" }, path: "/orders", sourceUrl: input };
  }
  if (first === "automation") {
    return { kind: "route", tab: "more", route: { name: "automation" }, path: "/automation", sourceUrl: input };
  }
  if (first === "campaign" || first === "campaigns") {
    return { kind: "route", tab: "more", route: { name: "campaign" }, path: "/campaign", sourceUrl: input };
  }
  if (first === "products") {
    return { kind: "route", tab: "more", route: { name: "products" }, path: "/products", sourceUrl: input };
  }
  if (first === "billing") {
    const sub = (secondRaw ?? "").toLowerCase();
    const tabVal =
      sub === "topups" || sub === "topup" || sub === "credits"
        ? "topups"
        : sub === "invoices" || sub === "invoice" || sub === "payments"
          ? "invoices"
          : sub === "ledger" || sub === "history"
            ? "ledger"
            : sub === "plans"
              ? "plans"
              : undefined;
    const route: MobileRoute = tabVal ? { name: "billing", tab: tabVal } : { name: "billing" };
    return { kind: "route", tab: "more", route, path: buildRoutePath({ route }), sourceUrl: input };
  }
  if (first === "support") {
    const sub = (secondRaw ?? "").toLowerCase();
    if (sub === "tickets" && segments[2]) {
      const ticketId = sanitizeSegment(segments[2]);
      if (ticketId) {
        const route: MobileRoute = { name: "support", ticketId };
        return { kind: "route", tab: "more", route, path: buildRoutePath({ route }), sourceUrl: input };
      }
    }
    if (sub === "kb" || sub === "docs" || sub === "articles") {
      const route: MobileRoute = { name: "support", view: "kb" };
      return { kind: "route", tab: "more", route, path: "/support/kb", sourceUrl: input };
    }
    if (sub === "updates" || sub === "announcements" || sub === "changelog") {
      const route: MobileRoute = { name: "support", view: "updates" };
      return { kind: "route", tab: "more", route, path: "/support/updates", sourceUrl: input };
    }
    const ticketIdParam = sanitizeParam(params.get("ticketId"));
    const route: MobileRoute = ticketIdParam ? { name: "support", ticketId: ticketIdParam } : { name: "support" };
    return { kind: "route", tab: "more", route, path: buildRoutePath({ route }), sourceUrl: input };
  }
  if (first === "security") {
    return { kind: "route", tab: "more", route: { name: "security" }, path: "/security", sourceUrl: input };
  }
  if (first === "google-audit" || first === "googleaudit" || first === "seo-audit") {
    return { kind: "route", tab: "home", route: { name: "googleAudit" }, path: "/google-audit", sourceUrl: input };
  }
  if (first === "keywords") {
    return { kind: "route", tab: "home", route: { name: "keywords" }, path: "/keywords", sourceUrl: input };
  }
  if (first === "competitors") {
    return { kind: "route", tab: "home", route: { name: "competitors" }, path: "/competitors", sourceUrl: input };
  }
  if (first === "geogrid" || first === "geo-grid" || first === "heatmap") {
    const keyword = sanitizeParam(params.get("keyword"));
    const gs = Number(params.get("gridSize"));
    const gridSize: 3 | 5 | 7 | undefined = gs === 3 || gs === 5 || gs === 7 ? gs : undefined;
    const rk = Number(params.get("radiusKm"));
    const radiusKm = Number.isFinite(rk) && rk >= 1 && rk <= 25 ? Math.round(rk) : undefined;
    const route: MobileRoute = {
      name: "geoGrid",
      ...(keyword ? { keyword } : {}),
      ...(gridSize ? { gridSize } : {}),
      ...(radiusKm ? { radiusKm } : {}),
    };
    return { kind: "route", tab: "home", route, path: buildRoutePath({ route }), sourceUrl: input };
  }
  if (first === "inbox") {
    const sub = (secondRaw ?? "").toLowerCase();
    const third = sanitizeSegment(segments[2]);
    if (sub === "whatsapp" || sub === "wa") {
      const route: MobileRoute = third
        ? { name: "inbox", section: "whatsapp", threadId: third }
        : { name: "inbox", section: "whatsapp" };
      return {
        kind: "route",
        tab: "more",
        route,
        path: third ? `/inbox/whatsapp/${encodeURIComponent(third)}` : "/inbox/whatsapp",
        sourceUrl: input,
      };
    }
    if (sub === "crm" || sub === "leads") {
      const route: MobileRoute = third
        ? { name: "inbox", section: "crm", leadId: third }
        : { name: "inbox", section: "crm" };
      return {
        kind: "route",
        tab: "more",
        route,
        path: third ? `/inbox/crm/${encodeURIComponent(third)}` : "/inbox/crm",
        sourceUrl: input,
      };
    }
    const sectionParam = params.get("section");
    const section: "whatsapp" | "crm" | undefined =
      sectionParam === "crm" || sectionParam === "whatsapp" ? sectionParam : undefined;
    const threadId = sanitizeParam(params.get("threadId"));
    const leadId = sanitizeParam(params.get("leadId"));
    const route: MobileRoute = {
      name: "inbox",
      ...(section ? { section } : {}),
      ...(threadId ? { threadId } : {}),
      ...(leadId ? { leadId } : {}),
    };
    return { kind: "route", tab: "more", route, path: buildRoutePath({ route }), sourceUrl: input };
  }
  if (first === "whatsapp") {
    const threadId = sanitizeSegment(secondRaw);
    const route: MobileRoute = threadId
      ? { name: "inbox", section: "whatsapp", threadId }
      : { name: "inbox", section: "whatsapp" };
    return {
      kind: "route",
      tab: "more",
      route,
      path: threadId ? `/inbox/whatsapp/${encodeURIComponent(threadId)}` : "/inbox/whatsapp",
      sourceUrl: input,
    };
  }
  if (first === "crm" || first === "leads") {
    const maybeId = first === "crm" && (secondRaw ?? "").toLowerCase() === "leads" ? segments[2] : secondRaw;
    const leadId = sanitizeSegment(maybeId);
    const route: MobileRoute = leadId
      ? { name: "inbox", section: "crm", leadId }
      : { name: "inbox", section: "crm" };
    return {
      kind: "route",
      tab: "more",
      route,
      path: leadId ? `/inbox/crm/${encodeURIComponent(leadId)}` : "/inbox/crm",
      sourceUrl: input,
    };
  }
  if (first === "poster-studio" || first === "posters" || first === "poster") {
    const headline = sanitizeParam(params.get("headline"));
    const subtext = sanitizeParam(params.get("subtext"));
    const badge = sanitizeParam(params.get("badge"));
    const route: MobileRoute = {
      name: "posterStudio",
      ...(headline ? { headline } : {}),
      ...(subtext ? { subtext } : {}),
      ...(badge ? { badge } : {}),
    };
    return { kind: "route", tab: "posts", route, path: buildRoutePath({ route }), sourceUrl: input };
  }

  return null;
}

export function buildRoutePath(target: { tab: MobileTab } | { route: MobileRoute }): string {
  if ("tab" in target) {
    const safeTab = VALID_TABS.has(target.tab) ? target.tab : "home";
    return `/${safeTab}`;
  }
  const r = target.route;
  switch (r.name) {
    case "customer":
      return `/customers/${encodeURIComponent(r.id)}`;
    case "newBill":
      return r.customerId ? `/bills/new?customerId=${encodeURIComponent(r.customerId)}` : "/bills/new";
    case "bill":
      return `/bills/${encodeURIComponent(r.id)}`;
    case "orders":
      return "/orders";
    case "automation":
      return "/automation";
    case "campaign":
      return "/campaign";
    case "products":
      return "/products";
    case "aiChat":
      return "/ai/chat";
    case "customers":
      return "/customers";
    case "khata":
      return "/khata";
    case "bills":
      return "/bills";
    case "billing":
      return r.tab ? `/billing/${encodeURIComponent(r.tab)}` : "/billing";
    case "support":
      if (r.ticketId) return `/support/tickets/${encodeURIComponent(r.ticketId)}`;
      if (r.view && r.view !== "tickets") return `/support/${encodeURIComponent(r.view)}`;
      return "/support";
    case "security":
      return "/security";
    case "googleAudit":
      return "/google-audit";
    case "keywords":
      return "/keywords";
    case "competitors":
      return "/competitors";
    case "aiPosts":
      return r.occasion ? `/ai/posts?occasion=${encodeURIComponent(r.occasion)}` : "/ai/posts";
    case "inbox": {
      if (r.threadId) return `/inbox/whatsapp/${encodeURIComponent(r.threadId)}`;
      if (r.leadId) return `/inbox/crm/${encodeURIComponent(r.leadId)}`;
      if (r.section) return `/inbox/${r.section}`;
      return "/inbox";
    }
    case "posterStudio": {
      const parts: string[] = [];
      if (r.headline) parts.push(`headline=${encodeURIComponent(r.headline)}`);
      if (r.subtext) parts.push(`subtext=${encodeURIComponent(r.subtext)}`);
      if (r.badge) parts.push(`badge=${encodeURIComponent(r.badge)}`);
      return parts.length ? `/poster-studio?${parts.join("&")}` : "/poster-studio";
    }
    case "reviewQrStandee": {
      const parts: string[] = [];
      if (r.format) parts.push(`format=${encodeURIComponent(r.format)}`);
      if (r.theme) parts.push(`theme=${encodeURIComponent(r.theme)}`);
      if (r.language) parts.push(`language=${encodeURIComponent(r.language)}`);
      return parts.length ? `/reviews/qr-standee?${parts.join("&")}` : "/reviews/qr-standee";
    }
    case "geoGrid": {
      const parts: string[] = [];
      if (r.keyword) parts.push(`keyword=${encodeURIComponent(r.keyword)}`);
      if (r.gridSize) parts.push(`gridSize=${encodeURIComponent(String(r.gridSize))}`);
      if (r.radiusKm) parts.push(`radiusKm=${encodeURIComponent(String(r.radiusKm))}`);
      return parts.length ? `/geogrid?${parts.join("&")}` : "/geogrid";
    }
  }
}

export function buildMobileDeepLink(
  target: { tab: MobileTab } | { route: MobileRoute },
  mode: "scheme" | "universal" = "scheme",
): string {
  const path = buildRoutePath(target);
  if (mode === "universal") {
    return `https:${"//"}${MOBILE_UNIVERSAL_HOSTS[0]}${path}`;
  }
  return `${MOBILE_APP_SCHEME}:${"/"}${path}`;
}

export function buildInitialNavState(rawUrl: string | null | undefined): MobileNavSnapshot {
  const parsed = parseMobileDeepLink(rawUrl);
  if (!parsed) return { tab: "home", stack: [] };
  if (parsed.kind === "tab" || !parsed.route) {
    return { tab: parsed.tab, stack: [] };
  }
  return { tab: parsed.tab, stack: [parsed.route] };
}

export function areRoutesEqual(a: MobileRoute | undefined, b: MobileRoute | undefined): boolean {
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Deduplicates consecutive identical route pushes and enforces a bounded stack depth.
 */
export function pushRouteWithHistory(
  stack: MobileRoute[],
  next: MobileRoute,
  maxDepth: number = MOBILE_MAX_STACK_DEPTH,
): MobileRoute[] {
  const top = stack[stack.length - 1];
  if (areRoutesEqual(top, next)) {
    return stack;
  }
  const merged = [...stack, next];
  return merged.length > maxDepth ? merged.slice(merged.length - maxDepth) : merged;
}

export function getActiveNavTitle(tab: MobileTab, stack: MobileRoute[]): string {
  const top = stack[stack.length - 1];
  if (top) return MOBILE_ROUTE_TITLES[top.name];
  return MOBILE_TAB_TITLES[tab] ?? "DEPIORO AI";
}
