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

// Module-level single-flight promise prevents React 19 <StrictMode> double-mounts
// or concurrent callers from sending two /auth/refresh calls with the same rotated cookie.
let sessionRefreshInFlight: Promise<AuthTokenResponse | null> | null = null;

async function fetchRefreshedSession(): Promise<AuthTokenResponse | null> {
  if (sessionRefreshInFlight) {
    return sessionRefreshInFlight;
  }
  sessionRefreshInFlight = apiFetch<AuthTokenResponse>("/auth/refresh", {
    method: "POST",
    skipAuthRefresh: true,
  })
    .catch(() => null)
    .finally(() => {
      sessionRefreshInFlight = null;
    });
  return sessionRefreshInFlight;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    const data = await fetchRefreshedSession();
    if (!data) {
      setAccessToken(null);
      setUser(null);
      return null;
    }
    setAccessToken(data.access_token);
    setUser(data.user);
    return data.user;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const data = await fetchRefreshedSession();
      if (!active) return;
      if (data) {
        setAccessToken(data.access_token);
        setUser(data.user);
      } else {
        setAccessToken(null);
        setUser(null);
      }
      setIsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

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
