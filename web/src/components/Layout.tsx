import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  BookOpen,
  ExternalLink,
  FileText,
  Home,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  X,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { initials } from "../lib/format";
import { cx } from "./ui";

const NAV = [
  { to: "/", label: "Dashboard", icon: Home, end: true },
  { to: "/ai", label: "Depioro AI", icon: Sparkles, badge: "ai" },
  { to: "/khata", label: "Khata", icon: BookOpen },
  { to: "/bills", label: "Bills (GST)", icon: FileText },
  { to: "/products", label: "Products", icon: Package },
  { to: "/orders", label: "Online Orders", icon: ShoppingBag, badge: "orders" },
  { to: "/store", label: "Online Store", icon: Store },
  { to: "/marketing", label: "Marketing", icon: Megaphone },
  { to: "/automation", label: "Automation", icon: Zap },
  { to: "/reports", label: "GST Reports", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

// mobile bottom bar: Dashboard, Depioro AI, Khata, Bills
const BOTTOM = [NAV[0], NAV[1], NAV[2], NAV[3]];

export function Layout() {
  const business = useBusiness();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { data: dash } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<{ newOrders: number }>("/reports/dashboard"),
    refetchInterval: 60_000,
  });
  const newOrders = dash?.newOrders ?? 0;

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
              isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )
          }
        >
          <n.icon className="size-[18px]" />
          <span className="flex-1">{n.label}</span>
          {n.badge === "orders" && newOrders > 0 && (
            <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{newOrders}</span>
          )}
          {n.badge === "ai" && <span className="rounded-full bg-gradient-to-r from-brand-600 to-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">NEW</span>}
        </NavLink>
      ))}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-3 pb-5 pt-1">
        <img src="/favicon.svg" alt="" className="size-9" />
        <div>
          <p className="text-lg font-extrabold leading-tight tracking-tight">Depioro</p>
          <p className="text-[11px] font-medium text-slate-500">Business app for MSMEs</p>
        </div>
      </div>
      {nav}
      <div className="mt-auto space-y-3 pt-6">
        <a
          href={`/s/${business.storeSlug}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-xl border border-dashed border-brand-200 bg-brand-50/50 px-3 py-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
        >
          <Store className="size-4" /> View my online store <ExternalLink className="ml-auto size-3.5" />
        </a>
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="flex size-9 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{initials(business.name)}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{business.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.phone}</p>
          </div>
          <button onClick={logout} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Log out">
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      {/* desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white p-4 lg:block">{sidebar}</aside>

      {/* mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="-ml-1 rounded-lg p-1.5 hover:bg-slate-100" aria-label="Menu">
          <Menu className="size-5" />
        </button>
        <img src="/favicon.svg" alt="" className="size-7" />
        <p className="truncate font-bold">{business.name}</p>
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <div className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-lg p-1.5 hover:bg-slate-100" aria-label="Close menu">
              <X className="size-5" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <main className="px-4 pb-28 pt-5 sm:px-6 lg:ml-64 lg:px-8 lg:pb-10 lg:pt-8">
        <div key={location.pathname} className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* mobile bottom nav */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {BOTTOM.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => cx("relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold", isActive ? "text-brand-600" : "text-slate-500")}
          >
            <n.icon className="size-5" />
            {n.label.replace(" (GST)", "").replace("Online ", "").replace("Depioro AI", "AI")}
            {n.badge === "orders" && newOrders > 0 && <span className="absolute right-[30%] top-1.5 size-2 rounded-full bg-red-500" />}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
