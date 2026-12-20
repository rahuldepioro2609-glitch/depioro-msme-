import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bot,
  BookOpen,
  Building2,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CreditCard,
  Eye,
  ExternalLink,
  FileText,
  Globe,
  House,
  Images,
  LifeBuoy,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageSquareReply,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Swords,
  Users,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { AI_TABS, BUSINESS_TOOLS, aiHref, type AiTab } from "../lib/features";
import { initials } from "../lib/format";
import { tr } from "../lib/i18n";
import { WORKSPACE_ROLE_META, resolveWorkspaceRole, type WorkspacePermission } from "../lib/rbac";
import { useTheme } from "../lib/theme";
import type { Business } from "../lib/types";
import { ActivityDrawer } from "./ActivityDrawer";
import { CommandPalette } from "./CommandPalette";
import { EmailVerifyBanner } from "./EmailVerifyBanner";
import { PlatformBannerBar } from "./PlatformBannerBar";
import { ErrorBoundary } from "./ErrorBoundary";
import { GeminiChatbox } from "./GeminiChatbox";
import { HelpButton, NotificationsButton } from "./HeaderActions";
import { LanguageSwitch } from "./LanguageSwitch";
import { Logo } from "./Logo";
import { ShortcutsModal } from "./ShortcutsModal";
import { Button, Field, Input, Kbd, Modal, PageSkeleton, cx, errorText, useToast } from "./ui";

interface NavItem {
  label: string;
  mobileLabel?: string;
  icon: React.ElementType;
  tab?: AiTab;
  to?: string;
  badge?: "orders" | "reviews";
  permission?: WorkspacePermission;
  allowViewer?: boolean;
}

const SIDEBAR_STORAGE_KEY = "depioro.sidebar.collapsed";

const OVERVIEW: NavItem[] = [
  { label: tr("Home"), mobileLabel: tr("Home"), icon: House, tab: "overview" },
  { label: tr("DEPIORO AI Gemini"), icon: Bot, tab: "assistant" },
];

const MARKETING: NavItem[] = [
  { label: tr("Create Post & Poster"), mobileLabel: tr("Posts"), icon: Wand2, tab: "posts", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("WhatsApp Campaigns"), mobileLabel: tr("WhatsApp"), icon: Megaphone, to: "/marketing", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Google Reviews"), mobileLabel: tr("Reviews"), icon: MessageSquareReply, tab: "reviews", badge: "reviews", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Google Profile"), icon: MapPin, tab: "google", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Google Updates"), icon: CalendarPlus, tab: "gposts", permission: "workspace.marketing.manage", allowViewer: true },
];

const ADVANCED_MARKETING: NavItem[] = [
  { label: tr("Google Photos"), icon: Images, tab: "gmedia", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Competitors"), icon: Swords, tab: "competitors", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Search Keywords"), icon: Search, tab: "keywords", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Marketing Settings"), icon: SlidersHorizontal, tab: "settings", permission: "workspace.marketing.manage" },
];

const STORE_CUSTOMERS: NavItem[] = [
  { label: tr("Customers"), icon: Users, to: "/customers", permission: "workspace.operations.write", allowViewer: true },
  { label: tr("Online Store"), mobileLabel: tr("Store"), icon: Globe, to: "/store", permission: "workspace.marketing.manage", allowViewer: true },
  { label: tr("Products"), icon: Package, to: "/products", permission: "workspace.operations.write", allowViewer: true },
  { label: tr("Orders"), icon: ShoppingBag, to: "/orders", badge: "orders", permission: "workspace.operations.write", allowViewer: true },
];

const BUSINESS_NAV: NavItem[] = [
  { label: tr("Khata"), icon: BookOpen, to: "/khata", permission: "workspace.operations.write", allowViewer: true },
  { label: tr("GST Bills"), icon: FileText, to: "/bills", permission: "workspace.operations.write", allowViewer: true },
  { label: tr("GST Reports"), icon: BarChart3, to: "/reports", permission: "workspace.operations.write", allowViewer: true },
  { label: tr("Automation"), icon: Zap, to: "/automation", permission: "workspace.operations.write" },
];

const ACCOUNT: NavItem[] = [
  { label: tr("Agency & Branches"), icon: Building2, to: "/agency" },
  { label: tr("Billing & Credits"), icon: CreditCard, to: "/billing", permission: "workspace.billing" },
  { label: tr("Help & Support"), icon: LifeBuoy, to: "/support" },
  { label: tr("Business Settings"), icon: Settings, to: "/settings" },
];

const ADMIN: NavItem = { label: tr("Super Admin"), icon: ShieldCheck, to: "/admin" };
const BOTTOM: NavItem[] = [
  OVERVIEW[0],
  MARKETING[0],
  MARKETING[1],
  MARKETING[2],
  STORE_CUSTOMERS[1],
];

const NAV_GROUPS: Array<{ section: string; items: NavItem[] }> = [
  { section: tr("Overview"), items: OVERVIEW },
  { section: tr("Marketing"), items: [...MARKETING, ...ADVANCED_MARKETING] },
  { section: tr("Store & Customers"), items: STORE_CUSTOMERS },
  { section: tr("Billing & Khata"), items: BUSINESS_NAV },
  { section: tr("Account"), items: [...ACCOUNT, ADMIN] },
];

function readInitialCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function Layout() {
  const business = useBusiness();
  const { user, businesses, workspaceRole, can, switchBusiness, addBusiness, logout } = useAuth();
  const roleMeta = WORKSPACE_ROLE_META[workspaceRole];
  const canBilling = can("workspace.billing");
  const canSeeNav = (n: NavItem) => {
    if (!n.permission) return true;
    if (can(n.permission)) return true;
    if (n.allowViewer && workspaceRole === "VIEWER") return true;
    return false;
  };
  const ownedWorkspaces = useMemo(
    () => businesses.filter((b) => resolveWorkspaceRole(b.workspaceRole) === "OWNER"),
    [businesses],
  );
  const sharedWorkspaces = useMemo(
    () => businesses.filter((b) => resolveWorkspaceRole(b.workspaceRole) !== "OWNER"),
    [businesses],
  );
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newBiz, setNewBiz] = useState({ name: "", category: "Services", city: "", phone: user?.phone ?? "" });
  const [creating, setCreating] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const onAiPage = location.pathname === "/" || location.pathname === "/ai";
  const currentTab = (AI_TABS as readonly string[]).includes(params.get("tab") ?? "") ? params.get("tab") : "overview";

  // Persist sidebar collapsed state
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // ignore
    }
  }, [collapsed]);

  // Keyboard shortcut Cmd/Ctrl+B to toggle desktop sidebar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        setCollapsed((c) => !c);
      }
      if (e.key === "Escape") {
        setSwitcherOpen(false);
        setOpen(false);
      }
    };
    const onOpenActivity = () => setActivityOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("depioro:open-activity-drawer", onOpenActivity);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("depioro:open-activity-drawer", onOpenActivity);
    };
  }, []);

  // Close workspace switcher on outside click
  useEffect(() => {
    if (!switcherOpen) return;
    const onDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [switcherOpen]);

  const { data: overview } = useQuery({
    queryKey: ["ai-overview", business.id],
    queryFn: () => api<{ reviews: { pending: number } }>("/ai/overview"),
    refetchInterval: 60_000,
  });
  const { data: orders } = useQuery({
    queryKey: ["orders", business.id, "NEW"],
    queryFn: () => api<unknown[]>("/orders?status=NEW"),
    refetchInterval: 60_000,
  });
  const badges = { reviews: overview?.reviews.pending ?? 0, orders: orders?.length ?? 0 };

  const hrefOf = (n: NavItem) => (n.tab ? aiHref(n.tab) : n.to!);
  const isActive = (n: NavItem) => (n.tab ? onAiPage && currentTab === n.tab : location.pathname.startsWith(n.to!));
  const onAdvancedTab = onAiPage && ADVANCED_MARKETING.some((n) => n.tab === currentTab);

  // Dynamic breadcrumb from active route/tab
  const breadcrumb = useMemo(() => {
    for (const grp of NAV_GROUPS) {
      for (const n of grp.items) {
        if (n.tab ? onAiPage && currentTab === n.tab : location.pathname.startsWith(n.to!)) {
          return { section: grp.section, page: n.label };
        }
      }
    }
    return { section: tr("Workspace"), page: tr("Dashboard") };
  }, [onAiPage, currentTab, location.pathname]);

  async function handleCreateBusiness(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await post<Business>("/business", newBiz);
      addBusiness(created);
      setAddOpen(false);
      setSwitcherOpen(false);
      setNewBiz({ name: "", category: "Services", city: "", phone: user?.phone ?? "" });
      toast(`Switched to ${created.name}`);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setCreating(false);
    }
  }

  const item = (n: NavItem, compact = false) => (
    <Link
      key={n.label}
      to={hrefOf(n)}
      title={compact ? n.label : undefined}
      onClick={() => setOpen(false)}
      className={cx(
        "relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
        compact && "justify-center px-2",
        isActive(n) ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      <n.icon className="size-[18px] shrink-0" />
      {!compact && <span className="flex-1 truncate">{n.label}</span>}
      {!compact && n.badge && badges[n.badge] > 0 && (
        <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{badges[n.badge]}</span>
      )}
      {compact && n.badge && badges[n.badge] > 0 && (
        <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-600" />
      )}
    </Link>
  );

  const group = (title: string, items: NavItem[], compact = false) => {
    const visible = items.filter(canSeeNav);
    if (visible.length === 0) return null;
    return (
      <div className="mt-4">
        {!compact && <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{title}</p>}
        <nav className="flex flex-col gap-0.5">{visible.map((n) => item(n, compact))}</nav>
      </div>
    );
  };

  const renderWorkspaceRow = (b: Business) => {
    const bRole = resolveWorkspaceRole(b.workspaceRole);
    const bRoleMeta = WORKSPACE_ROLE_META[bRole];
    const active = b.id === business.id;
    return (
      <button
        key={b.id}
        type="button"
        onClick={async () => {
          if (!active) {
            await switchBusiness(b.id);
            toast(`Switched to ${b.name} (${bRoleMeta.label})`);
          }
          setSwitcherOpen(false);
        }}
        className={cx(
          "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition",
          active ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50",
        )}
      >
        <Building2 className="size-3.5 shrink-0" />
        <span className="flex-1 truncate">{b.name}</span>
        <span className={cx("shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold leading-none", bRoleMeta.badgeClass)}>
          {bRoleMeta.shortLabel}
        </span>
        {active && <Check className="size-3.5 shrink-0 text-brand-600" />}
      </button>
    );
  };

  const visibleAdvanced = ADVANCED_MARKETING.filter(canSeeNav);

  const renderSidebar = (compact = false) => (
    <div className="flex h-full flex-col">
      <div className={cx("flex items-center justify-between pb-3 pt-1", compact ? "flex-col gap-2 px-0" : "px-2")}>
        <Link to="/" className="min-w-0">
          <Logo size="md" markOnly={compact} />
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:inline-flex"
          title={compact ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
        >
          {compact ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>

      <div ref={!compact ? switcherRef : undefined} className={cx("relative mb-3", compact && "flex justify-center")}>
        {compact ? (
          <button
            type="button"
            onClick={() => {
              setCollapsed(false);
              setSwitcherOpen(true);
            }}
            title={`${business.name} (${roleMeta.label}) — Switch workspace`}
            className="bg-night flex size-9 items-center justify-center rounded-xl text-xs font-bold text-white shadow-sm transition hover:opacity-90"
          >
            {initials(business.name)}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setSwitcherOpen((s) => !s)}
              className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-2 text-left transition hover:border-brand-200 hover:bg-brand-50/40"
              aria-expanded={switcherOpen}
            >
              <div className="bg-night flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white">
                {initials(business.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-xs font-bold text-slate-900">{business.name}</p>
                  {workspaceRole !== "OWNER" && (
                    <span className={cx("shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none", roleMeta.badgeClass)}>
                      {roleMeta.shortLabel}
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-slate-500">{business.city || business.category || "DEPIORO AI"}</p>
              </div>
              <ChevronsUpDown className="size-3.5 shrink-0 text-slate-400" />
            </button>

            {switcherOpen && (
              <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-elevated">
                {ownedWorkspaces.length > 0 && (
                  <>
                    <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {sharedWorkspaces.length > 0 ? `Your Businesses (${ownedWorkspaces.length})` : `Workspaces (${businesses.length})`}
                    </p>
                    {ownedWorkspaces.map(renderWorkspaceRow)}
                  </>
                )}
                {sharedWorkspaces.length > 0 && (
                  <>
                    <p className={cx("px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400", ownedWorkspaces.length > 0 && "mt-1 border-t border-slate-100 pt-2")}>
                      Shared With You ({sharedWorkspaces.length})
                    </p>
                    {sharedWorkspaces.map(renderWorkspaceRow)}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setAddOpen(true);
                  }}
                  className="mt-1 flex w-full items-center gap-2 border-t border-slate-100 px-2.5 pt-2 pb-1 text-left text-xs font-semibold text-brand-700 hover:text-brand-900"
                >
                  <Plus className="size-3.5" /> Add another business
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {group(tr("Overview"), OVERVIEW, compact)}
      {group(tr("Marketing"), MARKETING, compact)}

      {!compact && visibleAdvanced.length > 0 && (
        <div className="mt-1">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            aria-expanded={advancedOpen || onAdvancedTab}
            className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <span>{tr("Advanced SEO tools")}</span>
            <ChevronDown className={cx("size-3.5 transition", (advancedOpen || onAdvancedTab) && "rotate-180")} />
          </button>
          {(advancedOpen || onAdvancedTab) && <nav className="mt-0.5 flex flex-col gap-0.5 pl-1">{visibleAdvanced.map((n) => item(n, false))}</nav>}
        </div>
      )}

      {group(tr("Store & Customers"), STORE_CUSTOMERS, compact)}
      {BUSINESS_TOOLS && group(tr("Billing & Khata"), BUSINESS_NAV, compact)}
      {group(tr("Account"), user?.isAdmin ? [...ACCOUNT, ADMIN] : ACCOUNT, compact)}

      {!compact && (
        <div className="mt-auto space-y-3 pt-6">
          {canBilling ? (
            <Link
              to="/billing"
              className="block rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white p-3.5 transition hover:border-brand-200 hover:shadow-sm"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-bold text-brand-700">
                  <Sparkles className="size-3.5" /> AI Credits
                </span>
                <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">{business.aiCredits ?? 50}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-600">Manage plan, invoices & usage →</p>
            </Link>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-bold text-slate-700">
                  <Sparkles className="size-3.5 text-brand-600" /> AI Credits
                </span>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-white">{business.aiCredits ?? 50}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">Workspace balance · {roleMeta.label} access</p>
            </div>
          )}

          <a
            href={`/s/${business.storeSlug}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-brand-200 hover:text-brand-700"
          >
            <Globe className="size-4" /> {tr("View my website")} <ExternalLink className="ml-auto size-3.5" />
          </a>

          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <div className="flex size-9 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white">{initials(user?.name || business.name)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900">{user?.name || business.name}</p>
              <p className="truncate text-xs text-slate-500">{user?.email || user?.phone}</p>
            </div>
            <button onClick={logout} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800" title={tr("Log out")} aria-label={tr("Log out")}>
              <LogOut className="size-4" />
            </button>
          </div>
          <LanguageSwitch />
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-ink-900 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <aside className={cx("no-print fixed inset-y-0 left-0 z-30 hidden overflow-y-auto border-r border-slate-200/80 bg-white p-4 transition-all lg:block", collapsed ? "w-20" : "w-64")}>
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile Sticky Header */}
      <header className="no-print sticky top-0 z-30 flex items-center gap-2 bg-night px-3 py-3 text-white min-[360px]:gap-3 min-[360px]:px-4 lg:hidden">
        <button onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-1.5 hover:bg-white/10" aria-label={tr("Menu")}>
          <Menu className="size-5" />
        </button>
        <Link to="/settings" className="bg-brand-gradient flex size-10 shrink-0 items-center justify-center rounded-full p-[2px]" aria-label={tr("Business profile")}>
          <span className="flex size-full items-center justify-center rounded-full bg-night text-sm font-extrabold text-white">{initials(business.name)}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold leading-tight">{business.name}</p>
          <p className="truncate text-[11px] text-white/70">{breadcrumb.page}</p>
        </div>
        <button
          type="button"
          onClick={() => setActivityOpen(true)}
          className="hidden rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white sm:inline-flex"
          title="Workspace Activity"
          aria-label="Workspace Activity"
        >
          <Activity className="size-4" />
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
        <HelpButton dark />
        <NotificationsButton dark />
      </header>

      {/* Mobile Drawer */}
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]" />
          <div className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-lg p-1.5 hover:bg-slate-100" aria-label={tr("Close menu")}>
              <X className="size-5" />
            </button>
            {renderSidebar(false)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className={cx("flex min-h-screen flex-col transition-all", collapsed ? "lg:ml-20" : "lg:ml-64")}>
        {/* Desktop Sticky Enterprise Top Bar */}
        <header className="no-print sticky top-0 z-20 hidden border-b border-slate-200/70 bg-white/85 backdrop-blur-md lg:block">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-8 py-3">
            {/* Dynamic Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
              <Link to="/" className="truncate font-semibold text-slate-500 hover:text-slate-900">
                {business.name}
              </Link>
              {workspaceRole !== "OWNER" && (
                <Link
                  to="/settings"
                  title={roleMeta.summary}
                  className={cx("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold", roleMeta.badgeClass)}
                >
                  {workspaceRole === "VIEWER" && <Eye className="size-3" />}
                  <span>{workspaceRole === "VIEWER" ? "Read-only · Viewer" : roleMeta.label}</span>
                </Link>
              )}
              <ChevronRight className="size-3.5 shrink-0 text-slate-400" />
              <span className="truncate text-slate-500">{breadcrumb.section}</span>
              <ChevronRight className="size-3.5 shrink-0 text-slate-400" />
              <span className="truncate font-bold text-slate-900">{breadcrumb.page}</span>
            </nav>

            <div className="ml-auto flex items-center gap-2">
              {/* Command Palette Trigger (wired in Phase 14) */}
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("depioro:open-command-palette"))}
                className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-500 transition hover:border-brand-200 hover:bg-white hover:text-slate-800"
                title="Quick jump & search"
              >
                <Search className="size-3.5" />
                <span className="hidden xl:inline">Quick jump...</span>
                <Kbd>⌘K</Kbd>
              </button>

              {canBilling ? (
                <Link
                  to="/billing"
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-700 transition hover:border-brand-200"
                  title="AI Credits balance"
                >
                  <Sparkles className="size-3.5" />
                  <span>{business.aiCredits ?? 50}</span>
                </Link>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-600"
                  title={`AI Credits balance (${roleMeta.label} access)`}
                >
                  <Sparkles className="size-3.5 text-brand-500" />
                  <span>{business.aiCredits ?? 50}</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => setActivityOpen(true)}
                className="rounded-full border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                title="Workspace Activity Feed"
                aria-label="Workspace Activity Feed"
              >
                <Activity className="size-4" />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-full border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>

              <HelpButton />
              <NotificationsButton />
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 px-4 pb-32 pt-5 outline-none sm:px-6 lg:px-8 lg:pb-10 lg:pt-6">
          <div key={`${business.id}:${location.pathname}`} className="mx-auto max-w-6xl">
            <PlatformBannerBar />
            <EmailVerifyBanner />
            <ErrorBoundary compact resetKey={`${business.id}:${location.pathname}${location.search}`}>
              <Suspense fallback={<PageSkeleton />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-white/10 bg-night pb-[env(safe-area-inset-bottom)] lg:hidden">
        {BOTTOM.map((n) => (
          <Link
            key={n.label}
            to={hrefOf(n)}
            className={cx("relative mx-0.5 my-1.5 flex h-13 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold", isActive(n) ? "bg-white/12 text-white" : "text-white/65")}
          >
            <n.icon className="size-[19px] shrink-0" />
            <span className="w-full truncate text-center leading-none">{n.mobileLabel ?? n.label}</span>
            {n.badge && badges[n.badge] > 0 && <span className="absolute right-[22%] top-1.5 size-2 rounded-full bg-red-500" />}
          </Link>
        ))}
      </nav>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add another business">
        <form onSubmit={handleCreateBusiness} className="space-y-4">
          <Field label="Business name *">
            <Input required value={newBiz.name} onChange={(e) => setNewBiz({ ...newBiz, name: e.target.value })} placeholder="e.g. Depioro Cafe" />
          </Field>
          <Field label="Category">
            <Input value={newBiz.category} onChange={(e) => setNewBiz({ ...newBiz, category: e.target.value })} placeholder="Restaurant, Clinic, Salon..." />
          </Field>
          <Field label="City">
            <Input value={newBiz.city} onChange={(e) => setNewBiz({ ...newBiz, city: e.target.value })} placeholder="Indore" />
          </Field>
          <Field label="Business mobile *">
            <Input required inputMode="numeric" maxLength={10} value={newBiz.phone} onChange={(e) => setNewBiz({ ...newBiz, phone: e.target.value.replace(/\D/g, "") })} placeholder="9876543210" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={creating}>
              Create & switch
            </Button>
          </div>
        </form>
      </Modal>
      <CommandPalette
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleSidebar={() => setCollapsed((c) => !c)}
        onAddBusiness={() => setAddOpen(true)}
      />
      <ActivityDrawer open={activityOpen} onClose={() => setActivityOpen(false)} />
      <ShortcutsModal />
      <GeminiChatbox />
    </div>
  );
}
