import { ArrowRight, GraduationCap, LogOut } from "lucide-react";

import { useAuth } from "@/features/auth/AuthContext";
import { SYNAPSE_APP_URL } from "@/lib/api";

export function StudentDashboardPlaceholder() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-cool-mist text-deep-navy">
      <header className="border-b border-border bg-pure-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-deep-navy text-burnished-gold">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-deep-navy">Student Portal</p>
              <p className="text-xs text-deep-navy-muted">{user?.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-pure-white px-3 py-1.5 text-xs font-medium text-deep-navy transition hover:border-deep-navy"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="rounded-2xl border border-border bg-pure-white p-8 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-burnished-gold-dark">
            Authenticated as Student
          </p>
          <h1 className="mt-2 text-2xl font-bold text-deep-navy">
            Welcome, {user?.full_name}
          </h1>
          <p className="mt-2 text-sm text-deep-navy-muted">
            Your shared Mind&apos;s Nest session is active. Pre-registration form, payment
            ledger, and schedule announcements land in Milestone 2.
          </p>

          <div className="mt-6">
            {user?.has_active_synapse_access ? (
              <a
                href={SYNAPSE_APP_URL}
                className="inline-flex items-center gap-2 rounded-lg bg-deep-navy px-5 py-2.5 text-sm font-semibold text-pure-white"
              >
                Open Synapse
                <ArrowRight className="h-4 w-4 text-burnished-gold" />
              </a>
            ) : (
              <span className="inline-flex items-center rounded-lg border border-border bg-cool-mist px-4 py-2 text-xs font-medium text-deep-navy-muted">
                Synapse unlocks automatically once your F2F downpayment is recorded by staff.
              </span>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
