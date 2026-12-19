import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";

import { useAuth } from "@/features/auth/AuthContext";
import type { UserRole } from "@/features/auth/types";

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  children: ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cool-mist text-deep-navy">
        <div className="flex items-center gap-3 rounded-xl border border-border bg-pure-white px-6 py-4 shadow-xs">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-burnished-gold border-t-transparent" />
          <span className="text-sm font-medium">Verifying your session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    const isAdminPath = location.pathname.startsWith("/admin");
    return (
      <Navigate
        to={isAdminPath ? "/staff/login" : "/"}
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback = user.role === "student" ? "/dashboard" : "/admin";
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
}
