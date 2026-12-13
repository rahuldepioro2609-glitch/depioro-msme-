import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, post, setUnauthorizedHandler, tokenStore } from "./api";
import type { Business, User } from "./types";

interface AuthState {
  ready: boolean;
  user: User | null;
  business: Business | null;
  businesses: Business[];
  login: (token: string, user: User, business: Business | null, businesses?: Business[], refreshToken?: string) => void;
  logout: () => void;
  setBusiness: (b: Business) => void;
  setUser: (u: User) => void;
  switchBusiness: (businessId: string) => Promise<void>;
  addBusiness: (b: Business) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusinessState] = useState<Business | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);

  const clearLocalSession = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setBusinessState(null);
    setBusinesses([]);
    qc.clear();
  }, [qc]);

  const logout = useCallback(() => {
    const rt = tokenStore.getRefresh();
    const access = tokenStore.get();
    if (rt || access) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(access ? { Authorization: `Bearer ${access}` } : {}),
        },
        body: JSON.stringify(rt ? { refreshToken: rt } : {}),
      }).catch(() => {
        /* best-effort server revocation */
      });
    }
    clearLocalSession();
  }, [clearLocalSession]);

  useEffect(() => {
    setUnauthorizedHandler(clearLocalSession);
    if (!tokenStore.get() && !tokenStore.getRefresh()) {
      setReady(true);
      return;
    }
    api<{ user: User; business: Business | null; businesses?: Business[] }>("/auth/me")
      .then((d) => {
        setUser(d.user);
        setBusinessState(d.business);
        setBusinesses(d.businesses ?? (d.business ? [d.business] : []));
      })
      .catch(() => tokenStore.clear())
      .finally(() => setReady(true));
  }, [clearLocalSession]);

  const setBusiness = useCallback((b: Business) => {
    setBusinessState(b);
    setBusinesses((prev) => {
      const idx = prev.findIndex((x) => x.id === b.id);
      if (idx === -1) return [...prev, b];
      const next = [...prev];
      next[idx] = b;
      return next;
    });
  }, []);

  const addBusiness = useCallback(
    (b: Business) => {
      setBusinessState(b);
      setBusinesses((prev) => [...prev.filter((x) => x.id !== b.id), b]);
      qc.clear();
    },
    [qc],
  );

  const switchBusiness = useCallback(
    async (businessId: string) => {
      const switched = await post<Business>("/business/switch", { businessId });
      setBusiness(switched);
      setUser((u) => (u ? { ...u, activeBusinessId: switched.id } : u));
      qc.clear();
    },
    [qc, setBusiness],
  );

  const refresh = useCallback(async () => {
    if (!tokenStore.get() && !tokenStore.getRefresh()) return;
    const d = await api<{ user: User; business: Business | null; businesses?: Business[] }>("/auth/me");
    setUser(d.user);
    setBusinessState(d.business);
    setBusinesses(d.businesses ?? (d.business ? [d.business] : []));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      business,
      businesses,
      login: (token, u, b, list, refreshToken) => {
        tokenStore.set(token);
        if (refreshToken) tokenStore.setRefresh(refreshToken);
        setUser(u);
        setBusinessState(b);
        setBusinesses(list ?? (b ? [b] : []));
      },
      logout,
      setBusiness,
      setUser,
      switchBusiness,
      addBusiness,
      refresh,
    }),
    [ready, user, business, businesses, logout, setBusiness, switchBusiness, addBusiness, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}

/** Business is guaranteed inside the authenticated app shell. */
export function useBusiness(): Business {
  const { business } = useAuth();
  if (!business) throw new Error("No business");
  return business;
}
