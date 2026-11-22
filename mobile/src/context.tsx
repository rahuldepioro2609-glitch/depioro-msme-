import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BackHandler } from "react-native";
import { api, setToken, setUnauthorizedHandler, tokenStore } from "./api";
import type { Business, User } from "./types";

// ---------- Auth ----------

interface AuthState {
  ready: boolean;
  user: User | null;
  business: Business | null;
  login: (token: string, user: User, business: Business | null) => Promise<void>;
  logout: () => Promise<void>;
  setBusiness: (b: Business) => void;
}

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);

  const logout = useCallback(async () => {
    setToken(null);
    await tokenStore.set(null);
    setUser(null);
    setBusiness(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void logout());
    (async () => {
      const token = await tokenStore.get();
      if (token) {
        setToken(token);
        try {
          const me = await api<{ user: User; business: Business | null }>("/auth/me");
          setUser(me.user);
          setBusiness(me.business);
        } catch {
          setToken(null);
        }
      }
      setReady(true);
    })();
  }, [logout]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      business,
      async login(token, u, b) {
        setToken(token);
        await tokenStore.set(token);
        setUser(u);
        setBusiness(b);
      },
      logout,
      setBusiness,
    }),
    [ready, user, business, logout],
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
