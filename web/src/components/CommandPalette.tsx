import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CalendarPlus,
  Check,
  CornerDownLeft,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  House,
  Images,
  Keyboard,
  LifeBuoy,
  MapPin,
  Megaphone,
  MessageSquareReply,
  Moon,
  Package,
  PanelLeft,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Swords,
  Users,
  Wand2,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, useBusiness } from "../lib/auth";
import { BUSINESS_TOOLS, aiHref } from "../lib/features";
import { tr } from "../lib/i18n";
import { WORKSPACE_ROLE_META, resolveWorkspaceRole } from "../lib/rbac";
import type { ThemeMode } from "../lib/theme";
import { Kbd, cx } from "./ui";

interface CommandItem {
  id: string;
  group: "Quick Actions" | "Navigate" | "Workspaces";
  label: string;
  hint?: string;
  badge?: string;
  badgeClass?: string;
  keywords?: string;
  icon: React.ElementType;
  active?: boolean;
  run: () => void | Promise<void>;
}

export function CommandPalette({
  theme,
  onToggleTheme,
  onToggleSidebar,
  onAddBusiness,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  onAddBusiness: () => void;
}) {
  const navigate = useNavigate();
  const business = useBusiness();
  const { user, businesses, workspaceRole, can, switchBusiness } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Open on Cmd/Ctrl+K or custom topbar event
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("depioro:open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("depioro:open-command-palette", onCustomOpen);
    };
  }, []);

  // Reset search and focus input on open
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const go = (path: string) => () => {
      setOpen(false);
      navigate(path);
    };

    const canMarketingWrite = can("workspace.marketing.manage");
    const canMarketing = canMarketingWrite || workspaceRole === "VIEWER";
    const canOps = can("workspace.operations.write") || workspaceRole === "VIEWER";
    const canBilling = can("workspace.billing");

    const quick: CommandItem[] = [
      ...(canMarketingWrite
        ? [
            {
              id: "act-post",
              group: "Quick Actions" as const,
              label: tr("Create AI Post & Poster"),
              hint: "Generate festival or offer creative",
              keywords: "poster social instagram facebook design ai image",
              icon: Wand2,
              run: go(aiHref("posts")),
            },
          ]
        : []),
      {
        id: "act-gemini",
        group: "Quick Actions",
        label: tr("Ask DEPIORO AI Gemini"),
        hint: "Chat with your AI business assistant",
        keywords: "chat assistant ai copilot help",
        icon: Bot,
        run: go(aiHref("assistant")),
      },
      ...(canMarketingWrite
        ? [
            {
              id: "act-wa",
              group: "Quick Actions" as const,
              label: tr("New WhatsApp Campaign"),
              hint: "Broadcast offers to customers",
              keywords: "whatsapp broadcast message campaign",
              icon: Megaphone,
              run: go("/marketing"),
            },
          ]
        : []),
      {
        id: "act-website",
        group: "Quick Actions",
        label: tr("Open Public Store Website"),
        hint: `/s/${business.storeSlug}`,
        keywords: "website public storefront link preview",
        icon: ExternalLink,
        run: () => {
          setOpen(false);
          window.open(`/s/${business.storeSlug}`, "_blank", "noopener,noreferrer");
        },
      },
      {
        id: "act-activity",
        group: "Quick Actions",
        label: "Open Workspace Activity Feed",
        hint: "Live timeline of orders, customers, posts & credits",
        keywords: "activity audit timeline log feed history",
        icon: Activity,
        run: () => {
          setOpen(false);
          window.dispatchEvent(new CustomEvent("depioro:open-activity-drawer"));
        },
      },
      {
        id: "act-shortcuts",
        group: "Quick Actions",
        label: "Keyboard Shortcuts (?)",
        hint: "View all global hotkeys",
        keywords: "keyboard shortcuts hotkeys help keys",
        icon: Keyboard,
        run: () => {
          setOpen(false);
          window.dispatchEvent(new CustomEvent("depioro:open-shortcuts"));
        },
      },
      {
        id: "act-theme",
        group: "Quick Actions",
        label: theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode",
        hint: "Toggle appearance theme",
        keywords: "dark light mode theme appearance color",
        icon: theme === "dark" ? Sun : Moon,
        run: () => {
          onToggleTheme();
          setOpen(false);
        },
      },
      {
        id: "act-sidebar",
        group: "Quick Actions",
        label: "Toggle Sidebar (⌘B)",
        hint: "Expand or collapse navigation rail",
        keywords: "sidebar collapse expand menu layout",
        icon: PanelLeft,
        run: () => {
          onToggleSidebar();
          setOpen(false);
        },
      },
      {
        id: "act-add-biz",
        group: "Quick Actions",
        label: "Add Another Business",
        hint: "Create a new workspace",
        keywords: "workspace branch business new create",
        icon: Plus,
        run: () => {
          setOpen(false);
          onAddBusiness();
        },
      },
    ];

    const nav: CommandItem[] = [
      { id: "nav-home", group: "Navigate", label: tr("Home"), hint: "Overview & growth score", keywords: "dashboard overview home", icon: House, run: go(aiHref("overview")) },
      ...(canMarketing
        ? [
            { id: "nav-reviews", group: "Navigate" as const, label: tr("Google Reviews"), hint: "Reply & boost rating", keywords: "reviews gbp rating reply stars", icon: MessageSquareReply, run: go(aiHref("reviews")) },
            { id: "nav-gbp", group: "Navigate" as const, label: tr("Google Profile"), hint: "GBP score & profile info", keywords: "google business profile maps local seo", icon: MapPin, run: go(aiHref("google")) },
            { id: "nav-gposts", group: "Navigate" as const, label: tr("Google Updates"), hint: "Schedule GBP updates", keywords: "google posts updates offers", icon: CalendarPlus, run: go(aiHref("gposts")) },
            { id: "nav-gmedia", group: "Navigate" as const, label: tr("Google Photos"), hint: "Manage GBP media", keywords: "photos gallery images media", icon: Images, run: go(aiHref("gmedia")) },
            { id: "nav-competitors", group: "Navigate" as const, label: tr("Competitors"), hint: "Local competitor radar", keywords: "competitors benchmark ranking seo", icon: Swords, run: go(aiHref("competitors")) },
            { id: "nav-keywords", group: "Navigate" as const, label: tr("Search Keywords"), hint: "Local search rankings", keywords: "keywords seo search rank", icon: Search, run: go(aiHref("keywords")) },
            ...(canMarketingWrite
              ? [{ id: "nav-msettings", group: "Navigate" as const, label: tr("Marketing Settings"), hint: "AI tone & brand voice", keywords: "marketing tone brand voice settings", icon: SlidersHorizontal, run: go(aiHref("settings")) }]
              : []),
            { id: "nav-store", group: "Navigate" as const, label: tr("Online Store"), hint: "Storefront & catalog", keywords: "store shop ecommerce website", icon: Globe, run: go("/store") },
          ]
        : []),
      ...(canOps
        ? [
            { id: "nav-customers", group: "Navigate" as const, label: tr("Customers"), hint: "CRM & customer directory", keywords: "crm contacts leads customers", icon: Users, run: go("/customers") },
            { id: "nav-products", group: "Navigate" as const, label: tr("Products"), hint: "Inventory & pricing", keywords: "products catalog items inventory", icon: Package, run: go("/products") },
            { id: "nav-orders", group: "Navigate" as const, label: tr("Orders"), hint: "Incoming customer orders", keywords: "orders checkout delivery", icon: ShoppingBag, run: go("/orders") },
          ]
        : []),
      ...(BUSINESS_TOOLS && canOps
        ? [
            { id: "nav-khata", group: "Navigate" as const, label: tr("Khata"), hint: "Udhaar & ledger", keywords: "khata ledger credit udhaar", icon: BookOpen, run: go("/khata") },
            { id: "nav-bills", group: "Navigate" as const, label: tr("GST Bills"), hint: "Invoices & billing", keywords: "gst invoice bill tax", icon: FileText, run: go("/bills") },
            { id: "nav-reports", group: "Navigate" as const, label: tr("GST Reports"), hint: "Sales & tax reports", keywords: "reports gst analytics summary", icon: BarChart3, run: go("/reports") },
            ...(can("workspace.operations.write")
              ? [{ id: "nav-auto", group: "Navigate" as const, label: tr("Automation"), hint: "Reminders & workflows", keywords: "automation reminders triggers", icon: Zap, run: go("/automation") }]
              : []),
          ]
        : []),
      ...(canBilling
        ? [{ id: "nav-billing", group: "Navigate" as const, label: tr("Billing & Credits"), hint: `${business.aiCredits ?? 50} AI credits available`, keywords: "billing plan credits subscription payment", icon: CreditCard, run: go("/billing") }]
        : []),
      { id: "nav-support", group: "Navigate", label: tr("Help & Support"), hint: "Tickets & guides", keywords: "support help ticket contact", icon: LifeBuoy, run: go("/support") },
      { id: "nav-settings", group: "Navigate", label: tr("Business Settings"), hint: "Profile, GSTIN, team & security", keywords: "settings profile gstin account team", icon: Settings, run: go("/settings") },
      ...(user?.isAdmin
        ? [{ id: "nav-admin", group: "Navigate" as const, label: tr("Super Admin"), hint: "Platform console", keywords: "admin super platform", icon: ShieldCheck, run: go("/admin") }]
        : []),
    ];

    const workspaceItems: CommandItem[] =
      businesses.length > 1
        ? businesses.map((b) => {
            const bRole = resolveWorkspaceRole(b.workspaceRole);
            const bMeta = WORKSPACE_ROLE_META[bRole];
            return {
              id: `ws-${b.id}`,
              group: "Workspaces",
              label: b.name,
              hint: b.city || b.category || "Switch workspace",
              badge: bMeta.shortLabel,
              badgeClass: bMeta.badgeClass,
              keywords: `workspace switch business ${b.name} ${b.city ?? ""} ${bMeta.label}`,
              icon: Building2,
              active: b.id === business.id,
              run: async () => {
                setOpen(false);
                if (b.id !== business.id) await switchBusiness(b.id);
              },
            };
          })
        : [];

    return [...quick, ...nav, ...workspaceItems];
  }, [navigate, business.id, business.storeSlug, business.aiCredits, businesses, workspaceRole, can, switchBusiness, user?.isAdmin, theme, onToggleTheme, onToggleSidebar, onAddBusiness]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    const tokens = q.split(/\s+/);
    return commands.filter((c) => {
      const haystack = `${c.label} ${c.hint ?? ""} ${c.keywords ?? ""} ${c.group}`.toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    });
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keep active row scrolled into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-cmd-idx="${selectedIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, open]);

  if (!open) return null;

  const grouped: Array<{ group: CommandItem["group"]; items: Array<{ item: CommandItem; flatIdx: number }> }> = [];
  let idx = 0;
  for (const grp of ["Quick Actions", "Navigate", "Workspaces"] as const) {
    const matches = filtered.filter((c) => c.group === grp);
    if (matches.length > 0) {
      grouped.push({
        group: grp,
        items: matches.map((item) => ({ item, flatIdx: idx++ })),
      });
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault();
      void filtered[selectedIndex].run();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={() => setOpen(false)}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <Search className="size-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, run an action, or switch business..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <Kbd>Esc</Kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="max-h-[55vh] overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500">
              No matching commands for &ldquo;{query}&rdquo;
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="mb-2 last:mb-0">
                <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {section.group}
                </p>
                {section.items.map(({ item, flatIdx }) => {
                  const selected = flatIdx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-cmd-idx={flatIdx}
                      onMouseEnter={() => setSelectedIndex(flatIdx)}
                      onClick={() => void item.run()}
                      className={cx(
                        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition cursor-pointer",
                        selected ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50",
                      )}
                    >
                      <item.icon className={cx("size-4 shrink-0", selected ? "text-brand-600" : "text-slate-400")} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{item.label}</p>
                        {item.hint && <p className="truncate text-xs text-slate-500">{item.hint}</p>}
                      </div>
                      {item.badge && (
                        <span className={cx("shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none", item.badgeClass)}>
                          {item.badge}
                        </span>
                      )}
                      {item.active && <Check className="size-4 shrink-0 text-brand-600" />}
                      {selected && !item.active && <CornerDownLeft className="size-3.5 shrink-0 text-brand-500" />}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>↵</Kbd> Open
            </span>
          </div>
          <span className="font-medium text-slate-400">DEPIORO AI</span>
        </div>
      </div>
    </div>
  );
}
