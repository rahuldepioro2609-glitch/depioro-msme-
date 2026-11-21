import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler, tokenStore } from "./api";
import type { Business, User } from "./types";

interface AuthState {
  ready: boolean;
  user: User | null;
  business: Business | null;
  login: (token: string, user: User, business: Business | null) => void;
  logout: () => void;
  setBusiness: (b: Business) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);

  const logout = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
    setBusiness(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!tokenStore.get()) {
      setReady(true);
      return;
    }
    api<{ user: User; business: Business | null }>("/auth/me")
      .then((d) => {
        setUser(d.user);
        setBusiness(d.business);
      })
      .catch(() => tokenStore.set(null))
      .finally(() => setReady(true));
  }, [logout]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      business,
      login: (token, u, b) => {
        tokenStore.set(token);
        setUser(u);
        setBusiness(b);
      },
      logout,
      setBusiness,
    }),
    [ready, user, business, logout],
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
