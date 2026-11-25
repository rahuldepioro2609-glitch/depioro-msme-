import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bot,
  BookOpen,
  ExternalLink,
  FileText,
  Globe,
  House,
  Images,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  MessageSquareReply,
  Package,
  Search,
  Settings,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Swords,
  Users,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { AI_TABS, BUSINESS_TOOLS, aiHref, type AiTab } from "../lib/features";
import { initials } from "../lib/format";
import { HelpButton, NotificationsButton } from "./HeaderActions";
import { Logo } from "./Logo";
import { tr } from "../lib/i18n";
import { LanguageSwitch } from "./LanguageSwitch";
import { cx } from "./ui";

interface NavItem {
  label: string;
  icon: React.ElementType;
  tab?: AiTab; // marketing sections on the AI page
  to?: string; // other pages
  badge?: "orders" | "reviews";
}

const MARKETING: NavItem[] = [
  { label: tr("Home"), icon: House, tab: "overview" },
  { label: tr("Review Replies"), icon: MessageSquareReply, tab: "reviews", badge: "reviews" },
  { label: tr("AI Post"), icon: Wand2, tab: "posts" },
  { label: tr("Google Post"), icon: FileText, tab: "gposts" },
  { label: tr("Google Media"), icon: Images, tab: "gmedia" },
  { label: tr("Google Score"), icon: MapPin, tab: "google" },
  { label: tr("Competitors"), icon: Swords, tab: "competitors" },
  { label: tr("Keywords"), icon: Search, tab: "keywords" },
  { label: tr("AI Assistant"), icon: Bot, tab: "assistant" },
];

const GROW: NavItem[] = [
  { label: tr("WhatsApp Marketing"), icon: Megaphone, to: "/marketing" },
  { label: tr("Customers"), icon: Users, to: "/customers" },
  { label: tr("Website"), icon: Globe, to: "/store" },
  { label: tr("Products"), icon: Package, to: "/products" },
  { label: tr("Website Orders"), icon: ShoppingBag, to: "/orders", badge: "orders" },
];

const BUSINESS: NavItem[] = [
  { label: tr("Khata"), icon: BookOpen, to: "/khata" },
  { label: tr("Bills (GST)"), icon: FileText, to: "/bills" },
  { label: tr("GST Reports"), icon: BarChart3, to: "/reports" },
  { label: tr("Automation"), icon: Zap, to: "/automation" },
];

const ACCOUNT: NavItem[] = [
  { label: tr("Marketing Settings"), icon: Settings2, tab: "settings" },
  { label: tr("Business Profile"), icon: Settings, to: "/settings" },
];

const ADMIN: NavItem = { label: tr("Admin panel"), icon: ShieldCheck, to: "/admin" };

// Dhanda-style bottom bar on phones
const BOTTOM: NavItem[] = [MARKETING[0], MARKETING[1], MARKETING[2], MARKETING[3], MARKETING[4]];

export function Layout() {
  const business = useBusiness();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const onAiPage = location.pathname === "/" || location.pathname === "/ai";
  const currentTab = (AI_TABS as readonly string[]).includes(params.get("tab") ?? "") ? params.get("tab") : "overview";

  const { data: overview } = useQuery({
    queryKey: ["ai-overview"],
    queryFn: () => api<{ reviews: { pending: number } }>("/ai/overview"),
    refetchInterval: 60_000,
  });
  const { data: orders } = useQuery({ queryKey: ["orders", "NEW"], queryFn: () => api<unknown[]>("/orders?status=NEW"), refetchInterval: 60_000 });
  const badges = { reviews: overview?.reviews.pending ?? 0, orders: orders?.length ?? 0 };

  const hrefOf = (n: NavItem) => (n.tab ? aiHref(n.tab) : n.to!);
  const isActive = (n: NavItem) => (n.tab ? onAiPage && currentTab === n.tab : location.pathname.startsWith(n.to!));

  const item = (n: NavItem) => (
    <Link
      key={n.label}
      to={hrefOf(n)}
      onClick={() => setOpen(false)}
      className={cx(
        "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
        isActive(n) ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      <n.icon className="size-[18px]" />
      <span className="flex-1">{n.label}</span>
      {n.badge && badges[n.badge] > 0 && <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{badges[n.badge]}</span>}
    </Link>
  );

  const group = (title: string, items: NavItem[]) => (
    <div className="mt-4">
      <p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{title}</p>
      <nav className="flex flex-col gap-0.5">{items.map(item)}</nav>
    </div>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-3 pb-2 pt-1">
        <Logo size="md" />
        <p className="mt-1 text-[11px] font-medium text-slate-500">{tr("AI marketing for local businesses")}</p>
      </div>
      <nav className="flex flex-col gap-0.5">{MARKETING.map(item)}</nav>
      {group(tr("Grow"), GROW)}
      {BUSINESS_TOOLS && group(tr("Business tools"), BUSINESS)}
      {group(tr("Account"), user?.isAdmin ? [...ACCOUNT, ADMIN] : ACCOUNT)}
      <div className="mt-auto space-y-3 pt-6">
        <a
          href={`/s/${business.storeSlug}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-xl border border-dashed border-brand-200 bg-brand-50/50 px-3 py-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
        >
          <Globe className="size-4" /> {tr("View my website")} <ExternalLink className="ml-auto size-3.5" />
        </a>
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="flex size-9 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white">{initials(business.name)}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{business.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.phone}</p>
          </div>
          <button onClick={logout} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={tr("Log out")}>
            <LogOut className="size-4" />
          </button>
        </div>
        <LanguageSwitch />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 hidden w-64 overflow-y-auto border-r border-slate-200 bg-white p-4 lg:block">{sidebar}</aside>

      <header className="no-print sticky top-0 z-30 flex items-center gap-2 bg-night px-3 py-3 min-[360px]:gap-3 min-[360px]:px-4 text-white lg:hidden">
        <button onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-1.5 hover:bg-white/10" aria-label={tr("Menu")}>
          <Menu className="size-5" />
        </button>
        <Link to="/settings" className="bg-brand-gradient flex size-10 shrink-0 items-center justify-center rounded-full p-[2px]" aria-label={tr("Business profile")}>
          <span className="flex size-full items-center justify-center rounded-full bg-night text-sm font-extrabold text-white">{initials(business.name)}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold leading-tight">{business.name}</p>
          <p className="truncate text-[11px] text-white/60">{user?.phone}</p>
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
            {sidebar}
          </div>
        </div>
      )}

      <main className="px-4 pb-28 pt-5 sm:px-6 lg:ml-64 lg:px-8 lg:pb-10 lg:pt-8">
        <div key={location.pathname} className="mx-auto max-w-6xl">
          <div className="no-print mb-4 hidden items-center justify-end gap-2 lg:flex">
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
            className={cx("relative mx-0.5 my-1.5 flex flex-col items-center gap-1 rounded-2xl px-0.5 py-1.5 text-[10px] font-semibold", isActive(n) ? "bg-white/10 text-white" : "text-white/55")}
          >
            <n.icon className="size-5" />
            <span className="line-clamp-2 w-full px-0.5 text-center leading-[1.15]">{n.label}</span>
            {n.badge && badges[n.badge] > 0 && <span className="absolute right-[22%] top-1 size-2 rounded-full bg-red-500" />}
          </Link>
        ))}
      </nav>
    </div>
  );
}
