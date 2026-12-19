import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { API_BASE_URL, apiFetch, setAccessToken } from "@/lib/api";
import type { AuthTokenResponse, AuthUser } from "@/features/auth/types";

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  loginWithPassword: (email: string, password: string) => Promise<AuthUser>;
  refreshSession: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  startGoogleLogin: (redirectTo?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const data = await apiFetch<AuthTokenResponse>("/auth/refresh", {
        method: "POST",
        skipAuthRefresh: true,
      });
      setAccessToken(data.access_token);
      setUser(data.user);
      return data.user;
    } catch {
      setAccessToken(null);
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await refreshSession();
      if (active) {
        setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshSession]);

  const loginWithPassword = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const data = await apiFetch<AuthTokenResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
        skipAuthRefresh: true,
      });
      setAccessToken(data.access_token);
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch<void>("/auth/logout", {
        method: "POST",
        skipAuthRefresh: true,
      });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const startGoogleLogin = useCallback((redirectTo = "/dashboard") => {
    const query = new URLSearchParams({ redirect_to: redirectTo });
    window.location.href = `${API_BASE_URL}/auth/google/start?${query.toString()}`;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      loginWithPassword,
      refreshSession,
      logout,
      startGoogleLogin,
    }),
    [user, isLoading, loginWithPassword, refreshSession, logout, startGoogleLogin],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
