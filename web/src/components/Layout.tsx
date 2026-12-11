import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bot,
  BookOpen,
  Building2,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronsUpDown,
  CreditCard,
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
  Swords,
  Users,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { AI_TABS, BUSINESS_TOOLS, aiHref, type AiTab } from "../lib/features";
import { initials } from "../lib/format";
import { tr } from "../lib/i18n";
import type { Business } from "../lib/types";
import { GeminiChatbox } from "./GeminiChatbox";
import { HelpButton, NotificationsButton } from "./HeaderActions";
import { LanguageSwitch } from "./LanguageSwitch";
import { Logo } from "./Logo";
import { Button, Field, Input, Modal, cx, errorText, useToast } from "./ui";

interface NavItem {
  label: string;
  icon: React.ElementType;
  tab?: AiTab;
  to?: string;
  badge?: "orders" | "reviews";
}

const OVERVIEW: NavItem[] = [
  { label: tr("Home"), icon: House, tab: "overview" },
  { label: tr("DEPIORO AI Gemini"), icon: Bot, tab: "assistant" },
];

const MARKETING: NavItem[] = [
  { label: tr("Create Post & Poster"), icon: Wand2, tab: "posts" },
  { label: tr("WhatsApp Campaigns"), icon: Megaphone, to: "/marketing" },
  { label: tr("Google Reviews"), icon: MessageSquareReply, tab: "reviews", badge: "reviews" },
  { label: tr("Google Profile"), icon: MapPin, tab: "google" },
  { label: tr("Google Updates"), icon: CalendarPlus, tab: "gposts" },
];

const ADVANCED_MARKETING: NavItem[] = [
  { label: tr("Google Photos"), icon: Images, tab: "gmedia" },
  { label: tr("Competitors"), icon: Swords, tab: "competitors" },
  { label: tr("Search Keywords"), icon: Search, tab: "keywords" },
  { label: tr("Marketing Settings"), icon: SlidersHorizontal, tab: "settings" },
];

const STORE_CUSTOMERS: NavItem[] = [
  { label: tr("Customers"), icon: Users, to: "/customers" },
  { label: tr("Online Store"), icon: Globe, to: "/store" },
  { label: tr("Products"), icon: Package, to: "/products" },
  { label: tr("Orders"), icon: ShoppingBag, to: "/orders", badge: "orders" },
];

const BUSINESS_NAV: NavItem[] = [
  { label: tr("Khata"), icon: BookOpen, to: "/khata" },
  { label: tr("GST Bills"), icon: FileText, to: "/bills" },
  { label: tr("GST Reports"), icon: BarChart3, to: "/reports" },
  { label: tr("Automation"), icon: Zap, to: "/automation" },
];

const ACCOUNT: NavItem[] = [
  { label: tr("Billing & Credits"), icon: CreditCard, to: "/billing" },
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

export function Layout() {
  const business = useBusiness();
  const { user, businesses, switchBusiness, addBusiness, logout } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newBiz, setNewBiz] = useState({ name: "", category: "Services", city: "", phone: user?.phone ?? "" });
  const [creating, setCreating] = useState(false);

  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const onAiPage = location.pathname === "/" || location.pathname === "/ai";
  const currentTab = (AI_TABS as readonly string[]).includes(params.get("tab") ?? "") ? params.get("tab") : "overview";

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
        "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
        compact && "justify-center px-2",
        isActive(n) ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      <n.icon className="size-[18px] shrink-0" />
      {!compact && <span className="flex-1 truncate">{n.label}</span>}
      {!compact && n.badge && badges[n.badge] > 0 && (
        <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{badges[n.badge]}</span>
      )}
    </Link>
  );

  const group = (title: string, items: NavItem[], compact = false) => (
    <div className="mt-4">
      {!compact && <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{title}</p>}
      <nav className="flex flex-col gap-0.5">{items.map((n) => item(n, compact))}</nav>
    </div>
  );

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
          title={compact ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
        >
          {compact ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>

      {!compact && (
        <div className="relative mb-3">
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
              <p className="truncate text-xs font-bold text-slate-900">{business.name}</p>
              <p className="truncate text-[11px] text-slate-500">{business.city || business.category || "DEPIORO AI"}</p>
            </div>
            <ChevronsUpDown className="size-3.5 shrink-0 text-slate-400" />
          </button>

          {switcherOpen && (
            <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              {businesses.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={async () => {
                    if (b.id !== business.id) await switchBusiness(b.id);
                    setSwitcherOpen(false);
                  }}
                  className={cx(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium",
                    b.id === business.id ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-50",
                  )}
                >
                  <Building2 className="size-3.5 shrink-0" />
                  <span className="flex-1 truncate">{b.name}</span>
                  {b.id === business.id && <Check className="size-3.5 shrink-0" />}
                </button>
              ))}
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
        </div>
      )}

      {group(tr("Overview"), OVERVIEW, compact)}
      {group(tr("Marketing"), MARKETING, compact)}

      {!compact && (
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
          {(advancedOpen || onAdvancedTab) && <nav className="mt-0.5 flex flex-col gap-0.5 pl-1">{ADVANCED_MARKETING.map((n) => item(n, false))}</nav>}
        </div>
      )}

      {group(tr("Store & Customers"), STORE_CUSTOMERS, compact)}
      {BUSINESS_TOOLS && group(tr("Billing & Khata"), BUSINESS_NAV, compact)}
      {group(tr("Account"), user?.isAdmin ? [...ACCOUNT, ADMIN] : ACCOUNT, compact)}

      {!compact && (
        <div className="mt-auto space-y-3 pt-6">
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
      <aside className={cx("no-print fixed inset-y-0 left-0 hidden overflow-y-auto border-r border-slate-200/80 bg-white p-4 transition-all lg:block", collapsed ? "w-20" : "w-64")}>
        {renderSidebar(collapsed)}
      </aside>

      <header className="no-print sticky top-0 z-30 flex items-center gap-2 bg-night px-3 py-3 text-white min-[360px]:gap-3 min-[360px]:px-4 lg:hidden">
        <button onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-1.5 hover:bg-white/10" aria-label={tr("Menu")}>
          <Menu className="size-5" />
        </button>
        <Link to="/settings" className="bg-brand-gradient flex size-10 shrink-0 items-center justify-center rounded-full p-[2px]" aria-label={tr("Business profile")}>
          <span className="flex size-full items-center justify-center rounded-full bg-night text-sm font-extrabold text-white">{initials(business.name)}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold leading-tight">{business.name}</p>
          <p className="truncate text-[11px] text-white/70">{user?.email || user?.phone}</p>
        </div>
        <HelpButton dark />
        <NotificationsButton dark />
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <div className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-lg p-1.5 hover:bg-slate-100" aria-label={tr("Close menu")}>
              <X className="size-5" />
            </button>
            {renderSidebar(false)}
          </div>
        </div>
      )}

      <main className={cx("px-4 pb-28 pt-5 transition-all sm:px-6 lg:px-8 lg:pb-10 lg:pt-8", collapsed ? "lg:ml-20" : "lg:ml-64")}>
        <div key={`${business.id}:${location.pathname}`} className="mx-auto max-w-6xl">
          <div className="no-print mb-5 hidden items-center justify-end gap-2 lg:flex">
            <div className="mr-auto flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="font-bold text-slate-900">DEPIORO AI</span>
              <span>·</span>
              <span>{business.name}</span>
            </div>
            <Link to="/support" className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Help & Support
            </Link>
            <HelpButton />
            <NotificationsButton />
          </div>
          <Outlet />
        </div>
      </main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-night pb-[env(safe-area-inset-bottom)] lg:hidden">
        {BOTTOM.map((n) => (
          <Link
            key={n.label}
            to={hrefOf(n)}
            className={cx("relative mx-0.5 my-1.5 flex flex-col items-center gap-1 rounded-2xl px-0.5 py-1.5 text-[10px] font-semibold", isActive(n) ? "bg-white/10 text-white" : "text-white/65")}
          >
            <n.icon className="size-5" />
            <span className="line-clamp-2 w-full px-0.5 text-center leading-[1.15]">{n.label}</span>
            {n.badge && badges[n.badge] > 0 && <span className="absolute right-[22%] top-1 size-2 rounded-full bg-red-500" />}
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
      <GeminiChatbox />
    </div>
  );
}
