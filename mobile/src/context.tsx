import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BackHandler } from "react-native";
import {
  api,
  logoutRemote,
  post,
  refreshAccessToken,
  refreshTokenStore,
  setRefreshToken,
  setToken,
  setUnauthorizedHandler,
  tokenStore,
} from "./api";
import { hasWorkspacePermission, resolveWorkspaceRole, type WorkspacePermission, type WorkspaceRole } from "./rbac";
import type { Business, User } from "./types";

// ---------- Auth ----------

interface AuthState {
  ready: boolean;
  user: User | null;
  business: Business | null;
  businesses: Business[];
  workspaceRole: WorkspaceRole;
  can: (permission: WorkspacePermission) => boolean;
  login: (token: string, user: User, business: Business | null, businesses?: Business[], refreshToken?: string) => Promise<void>;
  logout: () => Promise<void>;
  setBusiness: (b: Business) => void;
  switchBusiness: (businessId: string) => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);

  const clearLocalSession = useCallback(async () => {
    setToken(null);
    setRefreshToken(null);
    await Promise.all([tokenStore.set(null), refreshTokenStore.set(null)]);
    setUser(null);
    setBusiness(null);
    setBusinesses([]);
  }, []);

  const logout = useCallback(async () => {
    await logoutRemote();
    await clearLocalSession();
  }, [clearLocalSession]);

  const refreshAuth = useCallback(async () => {
    const me = await api<{ user: User; business: Business | null; businesses?: Business[] }>("/auth/me");
    setUser(me.user);
    setBusiness(me.business);
    setBusinesses(me.businesses ?? (me.business ? [me.business] : []));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void clearLocalSession());
    (async () => {
      const [token, rt] = await Promise.all([tokenStore.get(), refreshTokenStore.get()]);
      if (rt) setRefreshToken(rt);
      if (token) setToken(token);
      if (token || rt) {
        try {
          if (!token && rt) {
            await refreshAccessToken();
          }
          await refreshAuth();
        } catch {
          await clearLocalSession();
        }
      }
      setReady(true);
    })();
  }, [clearLocalSession, refreshAuth]);

  const workspaceRole = resolveWorkspaceRole(business?.workspaceRole);
  const can = useCallback(
    (permission: WorkspacePermission) => hasWorkspacePermission(workspaceRole, permission),
    [workspaceRole],
  );

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      business,
      businesses,
      workspaceRole,
      can,
      async login(token, u, b, list, refreshToken) {
        setToken(token);
        await tokenStore.set(token);
        if (refreshToken) {
          setRefreshToken(refreshToken);
          await refreshTokenStore.set(refreshToken);
        }
        setUser(u);
        setBusiness(b);
        setBusinesses(list ?? (b ? [b] : []));
      },
      logout,
      setBusiness(b) {
        setBusiness(b);
        setBusinesses((prev) => (prev.some((x) => x.id === b.id) ? prev.map((x) => (x.id === b.id ? b : x)) : [...prev, b]));
      },
      async switchBusiness(businessId) {
        const next = await post<Business>("/business/switch", { businessId });
        setBusiness(next);
      },
      refreshAuth,
    }),
    [ready, user, business, businesses, workspaceRole, can, logout, refreshAuth],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}

// ---------- Navigation (simple tabs + stack, no native dependencies) ----------

export type Tab = "home" | "reviews" | "posts" | "ai" | "more" | "khata" | "bills";
export type Route =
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
  | { name: "billing" }
  | { name: "support" }
  | { name: "security" }
  | { name: "googleAudit" }
  | { name: "keywords" }
  | { name: "competitors" }
  | { name: "aiPosts"; occasion?: string };

interface NavState {
  tab: Tab;
  stack: Route[];
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  pop: () => void;
  replace: (r: Route) => void;
  /** bump to make screens refetch after a change elsewhere */
  version: number;
  refresh: () => void;
}

const NavCtx = createContext<NavState | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<Tab>("home");
  const [stack, setStack] = useState<Route[]>([]);
  const [version, setVersion] = useState(0);

  const pop = useCallback(() => setStack((st) => st.slice(0, -1)), []);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length) {
        pop();
        return true;
      }
      if (tab !== "home") {
        setTabState("home");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, pop]);

  const value = useMemo<NavState>(
    () => ({
      tab,
      stack,
      setTab: (t) => {
        setStack([]);
        setTabState(t);
      },
      push: (r) => setStack((st) => [...st, r]),
      pop,
      replace: (r) => setStack((st) => [...st.slice(0, -1), r]),
      version,
      refresh: () => setVersion((v) => v + 1),
    }),
    [tab, stack, pop, version],
  );
  return <NavCtx.Provider value={value}>{children}</NavCtx.Provider>;
}

export function useNav() {
  const ctx = useContext(NavCtx);
  if (!ctx) throw new Error("useNav outside provider");
  return ctx;
}
