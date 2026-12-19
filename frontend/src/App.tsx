import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { AuthProvider } from "@/features/auth/AuthContext";
import { ProtectedRoute } from "@/features/auth/ProtectedRoute";
import { AdminDashboardPlaceholder } from "@/pages/AdminDashboardPlaceholder";
import { OAuthCallbackPage } from "@/pages/OAuthCallbackPage";
import { PortalHome } from "@/pages/PortalHome";
import { StaffLoginPage } from "@/pages/StaffLoginPage";
import { StudentDashboardPlaceholder } from "@/pages/StudentDashboardPlaceholder";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<PortalHome />} />
            <Route path="/staff/login" element={<StaffLoginPage />} />
            <Route path="/auth/callback" element={<OAuthCallbackPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={["student", "staff", "admin"]}>
                  <StudentDashboardPlaceholder />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["staff", "admin"]}>
                  <AdminDashboardPlaceholder />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
