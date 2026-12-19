import { LogOut, Shield, ShieldCheck } from "lucide-react";

import { useAuth } from "@/features/auth/AuthContext";

export function AdminDashboardPlaceholder() {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "admin";

  return (
    <div className="min-h-screen bg-cool-mist text-deep-navy">
      <header className="border-b border-border bg-deep-navy text-pure-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-burnished-gold/20 text-burnished-gold">
              {isAdmin ? <ShieldCheck className="h-5 w-5" /> : <Shield className="h-5 w-5" />}
            </div>
            <div>
              <p className="text-sm font-semibold">
                Mind&apos;s Nest {isAdmin ? "Admin Console" : "Staff Desk"}
              </p>
              <p className="text-xs text-pure-white/70">
                {user?.full_name} · {user?.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-pure-white/20 px-3 py-1.5 text-xs font-medium text-pure-white transition hover:bg-pure-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="rounded-2xl border border-border bg-pure-white p-8 shadow-xs">
          <span className="inline-flex rounded-full bg-burnished-gold/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-burnished-gold-dark">
            Role: {user?.role}
          </span>
          <h1 className="mt-3 text-2xl font-bold text-deep-navy">
            {isAdmin
              ? "Admin Oversight, Verification Queue & Audit Explorer"
              : "Staff Enrollment & F2F Payment Desk"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-deep-navy-muted">
            {isAdmin
              ? "Full Admin access verified. KPIs, TanStack verification queue, F2F payment recording, payment voiding, Audit Log Explorer (before/after diffs), and staff management land in Milestone 3."
              : "Staff role verified. KPIs, enrollment queue, F2F payment recording, Latin Honors verification, and roster export land in Milestone 3. Payment voiding and audit logs remain Admin-only."}
          </p>
        </div>
      </main>
    </div>
  );
}
