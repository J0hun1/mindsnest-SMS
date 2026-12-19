import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  Calendar,
  GraduationCap,
  Lock,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";

import { useAuth } from "@/features/auth/AuthContext";
import type { ProgramCode } from "@/features/batches/types";
import { useOpenBatches } from "@/features/batches/useOpenBatches";
import { SYNAPSE_APP_URL } from "@/lib/api";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const PROGRAM_TABS: Array<{ label: string; value: ProgramCode | "ALL" }> = [
  { label: "All F2F Batches", value: "ALL" },
  { label: "Nursing (PNLE)", value: "PNLE" },
  { label: "Respiratory Therapy (RTLE)", value: "RTLE" },
];

export function PortalHome() {
  const { user, startGoogleLogin } = useAuth();
  const [selectedProgram, setSelectedProgram] = useState<ProgramCode | "ALL">("ALL");

  const batchesQuery = useOpenBatches(
    selectedProgram === "ALL" ? undefined : selectedProgram,
  );

  const dashboardRoute = user?.role === "student" ? "/dashboard" : "/admin";

  return (
    <div className="min-h-screen bg-cool-mist text-deep-navy">
      <header className="border-b border-border bg-pure-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-deep-navy text-burnished-gold">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-deep-navy">
                Mind&apos;s Nest Review Center Davao
              </p>
              <p className="text-xs text-deep-navy-muted">
                PNLE &amp; RTLE Face-to-Face Student Portal · Est. 2009
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <a
              href={SYNAPSE_APP_URL}
              className="hidden items-center gap-1.5 rounded-md border border-border bg-pure-white px-3 py-2 text-xs font-medium text-deep-navy transition hover:border-burnished-gold sm:inline-flex"
            >
              Synapse PWA
              <ArrowRight className="h-3.5 w-3.5 text-burnished-gold-dark" />
            </a>

            {user ? (
              <Link
                to={dashboardRoute}
                className="inline-flex items-center gap-1.5 rounded-md bg-deep-navy px-3.5 py-2 text-xs font-semibold text-pure-white transition hover:bg-deep-navy-muted"
              >
                Open Dashboard
                <ArrowRight className="h-3.5 w-3.5 text-burnished-gold" />
              </Link>
            ) : (
              <Link
                to="/staff/login"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-cool-mist px-3 py-2 text-xs font-medium text-deep-navy transition hover:border-deep-navy"
              >
                <Lock className="h-3.5 w-3.5 text-deep-navy-muted" />
                Staff / Admin
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12">
        {/* Hero Card */}
        <section className="rounded-2xl border border-border bg-pure-white p-8 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-burnished-gold/40 bg-burnished-gold/10 px-3 py-1 text-xs font-semibold text-burnished-gold-dark">
            <ShieldCheck className="h-3.5 w-3.5" />
            Face-to-Face (F2F) Review Enrollment · Davao Campus
          </span>

          <h1 className="mt-5 max-w-3xl text-3xl font-bold tracking-tight text-deep-navy sm:text-4xl">
            Pre-Register for Your Licensure Review Batch
          </h1>

          <p className="mt-3 max-w-2xl text-base leading-relaxed text-deep-navy-muted">
            Reserve your seat for upcoming Nursing (PNLE) and Respiratory Therapy (RTLE)
            face-to-face review batches. Once your front-desk payment is recorded by our
            Davao staff, your Synapse Adaptive Review access unlocks immediately.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {user ? (
              <Link
                to={dashboardRoute}
                className="inline-flex items-center gap-2 rounded-lg bg-deep-navy px-5 py-3 text-sm font-semibold text-pure-white transition hover:bg-deep-navy-muted"
              >
                Continue to My Portal ({user.full_name})
                <ArrowRight className="h-4 w-4 text-burnished-gold" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => startGoogleLogin("/dashboard")}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg bg-deep-navy px-5 py-3 text-sm font-semibold text-pure-white transition hover:bg-deep-navy-muted"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-pure-white text-xs font-bold text-deep-navy">
                  G
                </span>
                Continue with Google
              </button>
            )}

            <p className="text-xs text-deep-navy-muted">
              No TOR, diploma, or School ID upload required. Latin Honors verified offline.
            </p>
          </div>
        </section>

        {/* Open Batches Catalog */}
        <section className="mt-10">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-deep-navy">
                Open Face-to-Face Review Batches
              </h2>
              <p className="text-sm text-deep-navy-muted">
                Live slot capacity updates automatically as enrollments are confirmed.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-border bg-pure-white p-1">
              {PROGRAM_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setSelectedProgram(tab.value)}
                  className={cn(
                    "cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition",
                    selectedProgram === tab.value
                      ? "bg-deep-navy text-pure-white"
                      : "text-deep-navy-muted hover:text-deep-navy",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {batchesQuery.isLoading && (
              <div className="col-span-full rounded-xl border border-border bg-pure-white p-8 text-center text-sm text-deep-navy-muted">
                Loading open F2F batches…
              </div>
            )}

            {batchesQuery.isError && (
              <div className="col-span-full rounded-xl border border-border bg-pure-white p-8 text-center text-sm text-deep-navy-muted">
                Unable to load open batches right now. Please try again in a moment.
              </div>
            )}

            {batchesQuery.isSuccess && batchesQuery.data.length === 0 && (
              <div className="col-span-full rounded-xl border border-border bg-pure-white p-8 text-center text-sm text-deep-navy-muted">
                No open review batches are currently listed for this program. Check back soon
                or contact our Davao office.
              </div>
            )}

            {batchesQuery.data?.map((batch) => {
              const isFull = batch.remaining_slots <= 0;
              return (
                <article
                  key={batch.id}
                  className="flex flex-col justify-between rounded-xl border border-border bg-pure-white p-6 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-md bg-deep-navy px-2.5 py-1 text-xs font-semibold text-burnished-gold">
                        {batch.program} · {batch.modality}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums",
                          isFull
                            ? "bg-red-50 text-red-700"
                            : "bg-emerald-50 text-emerald-700",
                        )}
                      >
                        <Users className="h-3.5 w-3.5" />
                        {isFull
                          ? "Batch Full"
                          : `${batch.remaining_slots} / ${batch.capacity} slots left`}
                      </span>
                    </div>

                    <h3 className="mt-3 text-lg font-bold text-deep-navy">{batch.name}</h3>
                    <p className="mt-0.5 font-mono text-xs text-deep-navy-muted">{batch.code}</p>

                    <div className="mt-4 space-y-1.5 text-xs text-deep-navy-muted">
                      <p className="flex items-center gap-2">
                        <Calendar className="h-3.5 w-3.5 text-burnished-gold-dark" />
                        {batch.start_date} to {batch.end_date}
                      </p>
                      {batch.schedule_summary && (
                        <p className="flex items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-burnished-gold-dark" />
                          {batch.schedule_summary}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-3 rounded-lg bg-cool-mist p-3.5">
                      <div>
                        <p className="text-[11px] font-medium text-deep-navy-muted">
                          Full Tuition
                        </p>
                        <p className="text-base font-bold text-deep-navy tabular-nums">
                          {formatCentavosToPHP(batch.tuition_centavos)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-deep-navy-muted">
                          Min. Downpayment
                        </p>
                        <p className="text-base font-bold text-burnished-gold-dark tabular-nums">
                          {formatCentavosToPHP(batch.min_downpayment_centavos)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                    <span className="text-[11px] text-deep-navy-muted">
                      Latin Honors discounts available
                    </span>
                    <button
                      type="button"
                      disabled={isFull}
                      onClick={() =>
                        user
                          ? (window.location.href = `/dashboard?batch=${batch.id}`)
                          : startGoogleLogin(`/dashboard?batch=${batch.id}`)
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition",
                        isFull
                          ? "cursor-not-allowed bg-border text-deep-navy-muted"
                          : "cursor-pointer bg-burnished-gold text-deep-navy hover:bg-burnished-gold-dark hover:text-pure-white",
                      )}
                    >
                      {isFull ? "Closed" : "Pre-Register"}
                      {!isFull && <ArrowRight className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
