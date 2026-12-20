import { Link } from "react-router";
import { ArrowRight, Calendar, CheckCircle2, ClipboardList, LogIn } from "lucide-react";

import { PortalHeader } from "@/components/ui/PortalHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { useAuth } from "@/features/auth/AuthContext";
import { useOpenBatches } from "@/features/batches/useOpenBatches";
import { formatLongDate } from "@/lib/dates";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const HOW_IT_WORKS_STEPS = [
  {
    icon: LogIn,
    title: "Sign in with Google",
    detail: "Start using your Gmail account.",
  },
  {
    icon: ClipboardList,
    title: "Choose a batch & submit",
    detail: "Receive your MNRC reference number.",
  },
  {
    icon: CheckCircle2,
    title: "Pay ₱5,000 reg. fee",
    detail: "Secure your slot via F2F, BDO, GCash, or Security Bank.",
  },
];

function GoogleLogo() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

function cleanBatchTitle(name: string): string {
  return name.replace(/\s*[—–-]?\s*Batch\s+\d+\s*\(Face-to-Face\)/gi, "").trim();
}

function SlotCapacityMeter({
  confirmedCount,
  remainingSlots,
  capacity,
}: {
  confirmedCount: number;
  remainingSlots: number;
  capacity: number;
}) {
  const safeCapacity = Math.max(capacity, 1);
  const clampedFilled = Math.min(Math.max(confirmedCount, 0), safeCapacity);
  const fillPercent = Math.round((clampedFilled / safeCapacity) * 100);
  const isFull = remainingSlots <= 0;

  const tone: { label: string; badge: BadgeTone; fillBar: string } = isFull
    ? { label: "Batch Full", badge: "crimson", fillBar: "bg-crimson-600" }
    : fillPercent >= 80
      ? { label: "Almost Full", badge: "gold", fillBar: "bg-gold-500" }
      : fillPercent >= 50
        ? { label: "Filling Fast", badge: "gold", fillBar: "bg-gold-400" }
        : { label: "Slots Open", badge: "emerald", fillBar: "bg-emerald-600" };

  // 20 proportional blocks = 10 seats per block on a 200-seat batch
  const totalBlocks = 20;
  const openBlocks = isFull
    ? 0
    : Math.max(1, Math.round((remainingSlots / safeCapacity) * totalBlocks));
  const filledBlocks = totalBlocks - openBlocks;

  return (
    <div className="mt-4">
      {/* 20-block visual seat meter representing total capacity */}
      <div
        className="grid grid-cols-20 gap-0.5 sm:gap-1"
        role="progressbar"
        aria-label={`${remainingSlots} of ${safeCapacity} seats open`}
        aria-valuenow={remainingSlots}
        aria-valuemin={0}
        aria-valuemax={safeCapacity}
      >
        {Array.from({ length: totalBlocks }, (_, idx) => {
          const isOccupiedBlock = idx < filledBlocks;
          return (
            <span
              key={idx}
              className={cn(
                "h-2 rounded-full transition-colors duration-150",
                isOccupiedBlock
                  ? isFull
                    ? "bg-crimson-600"
                    : "bg-navy-900/25"
                  : tone.fillBar,
              )}
            />
          );
        })}
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-navy-500">
        <span className="tnum">0</span>
        <StatusBadge tone={tone.badge} label={tone.label} className="px-2.5 py-0.5 text-[11px]" />
        <span className="tnum">{safeCapacity} seats</span>
      </div>
    </div>
  );
}

export function PortalHome() {
  const { user, startGoogleLogin } = useAuth();
  const batchesQuery = useOpenBatches();
  const dashboardRoute = user?.role === "student" ? "/dashboard" : "/admin";

  return (
    <div className="min-h-screen bg-mist-50 text-navy-900">
      <PortalHeader
        subtitle="Est. 2009 · Davao"
        rightSlot={
          user ? (
            <Link
              to={dashboardRoute}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-navy-900 px-4 py-2 text-xs font-semibold text-white transition duration-150 hover:bg-navy-800"
            >
              Open Dashboard
              <ArrowRight className="h-3.5 w-3.5 text-gold-400" />
            </Link>
          ) : undefined
        }
      />

      <main className="mx-auto max-w-[1040px] px-4 py-6 sm:px-6 sm:py-12 lg:px-8">
        <section className="surface-card animate-surface rounded-[20px] p-5 sm:p-10 lg:p-12">
          {/* Centered Pre-Registration Section (Top) */}
          <div className="text-center">
            <h1 className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-navy-900 sm:text-[36px] sm:leading-[42px] sm:tracking-[-0.025em]">
              Pre-Registration
            </h1>

            <p className="mx-auto mt-2.5 text-[15px] leading-[24px] text-navy-500 md:whitespace-nowrap">
              Reserve your seat for upcoming Nursing (PNLE) and Respiratory Therapy (RTLE)
              review.
            </p>

            <div className="mt-6 flex justify-center">
              {user ? (
                <Link
                  to={dashboardRoute}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-navy-900 px-6 py-3 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800 sm:w-auto sm:px-7"
                >
                  <span className="truncate">Continue to My Portal ({user.full_name})</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-gold-400" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => startGoogleLogin("/dashboard")}
                  className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-full bg-navy-900 px-6 py-3 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800 sm:w-auto sm:px-7"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white">
                    <GoogleLogo />
                  </span>
                  Continue with Google
                </button>
              )}
            </div>

            {/* Concise 3-Step Guide */}
            <ol className="mx-auto mt-8 grid max-w-3xl gap-4 border-t border-navy-900/10 pt-7 text-left sm:grid-cols-3 sm:gap-6">
              {HOW_IT_WORKS_STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-100 text-gold-600">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="tnum text-[11px] font-semibold text-gold-600">
                        Step {index + 1}
                      </p>
                      <p className="text-[13px] font-semibold text-navy-900">{step.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-navy-500">{step.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Open Review Batches — Below Pre-Registration */}
          <div className="mt-8 border-t border-navy-900/10 pt-8 sm:mt-10 sm:pt-10">
            <h2 className="font-display text-lg font-semibold tracking-[-0.01em] text-navy-900 sm:text-[22px] sm:leading-[28px]">
              Open Review Batches
            </h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {batchesQuery.isLoading && (
                <>
                  <Skeleton className="h-40 w-full rounded-2xl" />
                  <Skeleton className="h-40 w-full rounded-2xl" />
                </>
              )}

              {batchesQuery.isError && (
                <p className="col-span-full rounded-2xl bg-mist-50 px-4 py-5 text-center text-sm text-navy-500">
                  Unable to load open batches right now. Please refresh in a moment.
                </p>
              )}

              {batchesQuery.isSuccess && batchesQuery.data.length === 0 && (
                <p className="col-span-full rounded-2xl bg-mist-50 px-4 py-5 text-center text-sm text-navy-500">
                  No open review batches are currently listed.
                </p>
              )}

              {batchesQuery.data?.map((batch) => (
                <div
                  key={batch.id}
                  className="flex flex-col justify-between rounded-2xl bg-mist-50 px-4 py-4 sm:px-5"
                >
                  <div>
                    <h3 className="font-display text-base font-semibold leading-snug text-navy-900">
                      {cleanBatchTitle(batch.name)}
                    </h3>

                    <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-navy-500">
                      <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-500" />
                      <span>
                        {formatLongDate(batch.start_date)} – {formatLongDate(batch.end_date)}{" "}
                        <span className="text-navy-500/80">(tentative)</span>
                      </span>
                    </p>

                    {batch.schedule_summary && (
                      <p className="mt-1 text-xs font-medium text-navy-900">
                        {batch.schedule_summary}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-xs">
                      <span className="text-navy-500">
                        Full Tuition{" "}
                        <strong className="tnum font-semibold text-navy-900">
                          {formatCentavosToPHP(batch.tuition_centavos)}
                        </strong>
                      </span>
                      <span className="text-navy-500">
                        Reg. Fee{" "}
                        <strong className="tnum font-semibold text-gold-600">
                          {formatCentavosToPHP(batch.min_downpayment_centavos)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <SlotCapacityMeter
                    confirmedCount={batch.confirmed_count}
                    remainingSlots={batch.remaining_slots}
                    capacity={batch.capacity}
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
