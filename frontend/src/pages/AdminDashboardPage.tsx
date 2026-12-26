import { useState } from "react";
import {
  CalendarRange,
  ClipboardList,
  LogOut,
  Megaphone,
  ShieldCheck,
  UserCog,
} from "lucide-react";

import { PortalHeader } from "@/components/ui/PortalHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { AnnouncementsTab } from "@/features/admin/AnnouncementsTab";
import { AuditLogTab } from "@/features/admin/AuditLogTab";
import { BatchesTab } from "@/features/admin/BatchesTab";
import { EnrollmentDetailDrawer } from "@/features/admin/EnrollmentDetailDrawer";
import { EnrollmentQueueTab } from "@/features/admin/EnrollmentQueueTab";
import { KpiSummaryBar } from "@/features/admin/KpiSummaryBar";
import { StaffUsersTab } from "@/features/admin/StaffUsersTab";
import { useAdminKpis } from "@/features/admin/hooks";
import type { AdminEnrollmentQueryParams } from "@/features/admin/types";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/lib/utils";

type AdminTabId = "enrollments" | "audit" | "batches" | "announcements" | "users";

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "admin";

  const [activeTab, setActiveTab] = useState<AdminTabId>("enrollments");
  const [queueSubTab, setQueueSubTab] = useState<"payments" | "students">("payments");
  const [selectedEnrollment, setSelectedEnrollment] = useState<{
    id: string;
    initialTab: "payments" | "profile";
  } | null>(null);
  const [queueFilters, setQueueFilters] = useState<AdminEnrollmentQueryParams>({
    search: "",
    program: "",
    batch_id: "",
    payment_status: "",
    application_status: "",
    latin_honors_status: "",
    sort_by: "created_at",
    sort_dir: "desc",
    page: 1,
    page_size: 25,
  });

  const kpisQuery = useAdminKpis();

  const tabs: Array<{
    id: AdminTabId;
    label: string;
    icon: typeof ClipboardList;
    adminOnly?: boolean;
  }> = [
    { id: "enrollments", label: "Enrollments", icon: ClipboardList },
    { id: "audit", label: "Audit Logs", icon: ShieldCheck, adminOnly: true },
    { id: "batches", label: "Batches", icon: CalendarRange },
    { id: "announcements", label: "Announcements", icon: Megaphone },
    { id: "users", label: "Staff & Admins", icon: UserCog, adminOnly: true },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || isAdmin);

  const handleQuickFilter = (
    preset: "pending_verification" | "flagged" | "active" | "all",
  ) => {
    setActiveTab("enrollments");
    if (preset === "all") {
      setQueueFilters((prev) => ({
        ...prev,
        payment_status: "",
        application_status: "",
        page: 1,
      }));
    } else if (preset === "pending_verification") {
      setQueueSubTab("payments");
      setQueueFilters((prev) => ({
        ...prev,
        payment_status: "",
        application_status: "pending",
        page: 1,
      }));
    } else if (preset === "flagged") {
      setQueueSubTab("payments");
      setQueueFilters((prev) => ({
        ...prev,
        payment_status: "flagged",
        application_status: "",
        page: 1,
      }));
    } else if (preset === "active") {
      setQueueFilters((prev) => ({
        ...prev,
        payment_status: "",
        application_status: "approved",
        page: 1,
      }));
    }
  };

  return (
    <div className="min-h-screen bg-mist-50 text-navy-900">
      <PortalHeader
        subtitle={`${isAdmin ? "Admin Console" : "Staff Desk"} · ${user?.email ?? ""}`}
        rightSlot={
          <>
            <StatusBadge
              tone={isAdmin ? "gold" : "navy"}
              label={isAdmin ? "Admin" : "Staff"}
              withDot={false}
              className="hidden sm:inline-flex"
            />
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-navy-900/15 bg-white px-3 py-2 text-xs font-semibold text-navy-900 transition duration-150 hover:border-navy-900 sm:min-w-0 sm:px-3.5"
            >
              <LogOut className="h-4 w-4 text-navy-500 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </>
        }
      />

      <main className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Top Title & Pill Navigation */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-navy-900 sm:text-[32px]">
                Operations Console
              </h1>
              <StatusBadge
                tone={isAdmin ? "gold" : "navy"}
                label={isAdmin ? "Admin" : "Staff"}
                withDot={false}
                className="sm:hidden"
              />
            </div>
            <p className="mt-1 text-sm text-navy-500">
              Mind&apos;s Nest Review Center Davao · Signed in as {user?.full_name}
            </p>
          </div>

          <nav
            aria-label="Operations console sections"
            className="flex flex-wrap gap-2"
          >
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition duration-150",
                    active
                      ? "bg-navy-900 text-white"
                      : "bg-white text-navy-500 hover:text-navy-900",
                  )}
                >
                  <Icon
                    className={cn("h-3.5 w-3.5", active ? "text-gold-400" : "text-navy-500")}
                  />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Live KPIs & Open Batch Capacity */}
        <KpiSummaryBar
          kpis={kpisQuery.data}
          isLoading={kpisQuery.isLoading}
          onQuickFilter={handleQuickFilter}
        />

        {/* Active Tab Workspace */}
        {activeTab === "enrollments" && (
          <EnrollmentQueueTab
            activeSubTab={queueSubTab}
            onSubTabChange={setQueueSubTab}
            filters={queueFilters}
            onFiltersChange={setQueueFilters}
            onSelectEnrollment={(id, initialTab) =>
              setSelectedEnrollment({ id, initialTab })
            }
          />
        )}
        {activeTab === "audit" && isAdmin && <AuditLogTab />}
        {activeTab === "batches" && <BatchesTab isAdmin={isAdmin} />}
        {activeTab === "announcements" && <AnnouncementsTab />}
        {activeTab === "users" && isAdmin && <StaffUsersTab />}
      </main>

      {selectedEnrollment && (
        <EnrollmentDetailDrawer
          enrollmentId={selectedEnrollment.id}
          initialTab={selectedEnrollment.initialTab}
          isAdmin={isAdmin}
          onClose={() => setSelectedEnrollment(null)}
        />
      )}
    </div>
  );
}

export default AdminDashboardPage;
