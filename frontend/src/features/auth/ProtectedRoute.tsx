import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";

import { Skeleton } from "@/components/ui/Skeleton";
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
      <div className="min-h-screen bg-mist-50 px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[1280px] space-y-6">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-[20px]" />
          <div className="grid gap-6 lg:grid-cols-12">
            <Skeleton className="h-72 w-full rounded-[20px] lg:col-span-7" />
            <Skeleton className="h-72 w-full rounded-[20px] lg:col-span-5" />
          </div>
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
