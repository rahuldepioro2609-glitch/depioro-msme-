import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BackHandler, Linking } from "react-native";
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
import {
  buildInitialNavState,
  buildMobileDeepLink,
  getActiveNavTitle,
  parseMobileDeepLink,
  pushRouteWithHistory,
  type MobileRoute,
  type MobileTab,
} from "./linking";
import { clearAllOfflineCache } from "./offlineCache";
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
    clearAllOfflineCache();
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

// ---------- Navigation (Native-Stack semantics + Deep Linking, zero extra dependencies) ----------

export type Tab = MobileTab;
export type Route = MobileRoute;

interface NavState {
  tab: Tab;
  stack: Route[];
  canGoBack: boolean;
  activeTitle: string;
  currentLink: string;
  lastDeepLink: string | null;
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  pop: () => void;
  popToTop: () => void;
  replace: (r: Route) => void;
  reset: (tab: Tab, stack?: Route[]) => void;
  navigateByUrl: (url: string) => boolean;
  /** bump to make screens refetch after a change elsewhere */
  version: number;
  refresh: () => void;
}

const NavCtx = createContext<NavState | null>(null);

export function NavProvider({ children, initialUrl }: { children: ReactNode; initialUrl?: string | null }) {
  const [nav, setNav] = useState(() => buildInitialNavState(initialUrl));
  const [lastDeepLink, setLastDeepLink] = useState<string | null>(initialUrl ?? null);
  const [version, setVersion] = useState(0);

  const navigateByUrl = useCallback((rawUrl: string): boolean => {
    const parsed = parseMobileDeepLink(rawUrl);
    if (!parsed) return false;
    setLastDeepLink(rawUrl);
    setNav(parsed.kind === "tab" || !parsed.route ? { tab: parsed.tab, stack: [] } : { tab: parsed.tab, stack: [parsed.route] });
    return true;
  }, []);

  // Cold-start URL resolution + live incoming deep-link listener
  useEffect(() => {
    let mounted = true;
    Linking.getInitialURL()
      .then((url) => {
        if (mounted && url) navigateByUrl(url);
      })
      .catch(() => {});

    const sub = Linking.addEventListener("url", (event) => {
      if (event?.url) navigateByUrl(event.url);
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, [navigateByUrl]);

  const pop = useCallback(() => setNav((prev) => ({ ...prev, stack: prev.stack.slice(0, -1) })), []);
  const popToTop = useCallback(() => setNav((prev) => ({ ...prev, stack: [] })), []);

  // Android hardware back gesture integration
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (nav.stack.length) {
        pop();
        return true;
      }
      if (nav.tab !== "home") {
        setNav({ tab: "home", stack: [] });
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [nav.stack.length, nav.tab, pop]);

  const value = useMemo<NavState>(() => {
    const top = nav.stack[nav.stack.length - 1];
    const currentLink = top ? buildMobileDeepLink({ route: top }, "scheme") : buildMobileDeepLink({ tab: nav.tab }, "scheme");
    return {
      tab: nav.tab,
      stack: nav.stack,
      canGoBack: nav.stack.length > 0,
      activeTitle: getActiveNavTitle(nav.tab, nav.stack),
      currentLink,
      lastDeepLink,
      setTab: (t) => setNav({ tab: t, stack: [] }),
      push: (r) => setNav((prev) => ({ ...prev, stack: pushRouteWithHistory(prev.stack, r) })),
      pop,
      popToTop,
      replace: (r) =>
        setNav((prev) => ({
          ...prev,
          stack: prev.stack.length ? [...prev.stack.slice(0, -1), r] : [r],
        })),
      reset: (tab, stack = []) => setNav({ tab, stack }),
      navigateByUrl,
      version,
      refresh: () => setVersion((v) => v + 1),
    };
  }, [nav, lastDeepLink, pop, popToTop, navigateByUrl, version]);

  return <NavCtx.Provider value={value}>{children}</NavCtx.Provider>;
}

export function useNav() {
  const ctx = useContext(NavCtx);
  if (!ctx) throw new Error("useNav outside provider");
  return ctx;
}
