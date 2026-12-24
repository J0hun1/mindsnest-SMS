import { CheckCircle2, Clock, Flag, Users } from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import type { DashboardKpis } from "@/features/admin/types";
import { cn } from "@/lib/utils";

interface KpiSummaryBarProps {
  kpis?: DashboardKpis;
  isLoading: boolean;
  onQuickFilter: (preset: "pending_verification" | "flagged" | "active" | "all") => void;
}

export function KpiSummaryBar({ kpis, isLoading, onQuickFilter }: KpiSummaryBarProps) {
  if (isLoading || !kpis) {
    return (
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Skeleton className="h-28 rounded-[20px]" />
        <Skeleton className="h-28 rounded-[20px]" />
        <Skeleton className="h-28 rounded-[20px]" />
        <Skeleton className="h-28 rounded-[20px]" />
      </div>
    );
  }

  const totalRemaining = kpis.by_program.reduce((acc, item) => acc + item.remaining_slots, 0);
  const totalCapacity = kpis.by_program.reduce((acc, item) => acc + item.total_capacity, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onQuickFilter("all")}
          className="surface-card flex cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left transition duration-150 hover:border-gold-400 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-navy-500">Pre-Reg Today</span>
            <Users className="h-4 w-4 text-gold-500" />
          </div>
          <p className="tnum mt-3 text-[26px] font-semibold leading-[32px] tracking-[-0.025em] text-navy-900">
            {kpis.preregistrations_today}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onQuickFilter("pending_verification")}
          className="surface-card flex cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left transition duration-150 hover:border-gold-400 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-navy-500">Pending Queue</span>
            <Clock className="h-4 w-4 text-gold-500" />
          </div>
          <p className="tnum mt-3 text-[26px] font-semibold leading-[32px] tracking-[-0.025em] text-gold-600">
            {kpis.pending_verifications}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onQuickFilter("active")}
          className="surface-card flex cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left transition duration-150 hover:border-gold-400 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-navy-500">Confirmed Enrollees</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="tnum mt-3 text-[26px] font-semibold leading-[32px] tracking-[-0.025em] text-emerald-600">
            {kpis.confirmed_enrollees_total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onQuickFilter(kpis.flagged_payments > 0 ? "flagged" : "all")}
          className="surface-card flex cursor-pointer flex-col justify-between rounded-[20px] p-4 text-left transition duration-150 hover:border-gold-400 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-navy-500">
              {kpis.flagged_payments > 0 ? "Flagged Receipts" : "Remaining Slots"}
            </span>
            <Flag
              className={cn(
                "h-4 w-4",
                kpis.flagged_payments > 0 ? "text-crimson-600" : "text-navy-500",
              )}
            />
          </div>
          {kpis.flagged_payments > 0 ? (
            <p className="tnum mt-3 text-[26px] font-semibold leading-[32px] tracking-[-0.025em] text-crimson-600">
              {kpis.flagged_payments}
            </p>
          ) : (
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="tnum text-[26px] font-semibold leading-[32px] tracking-[-0.025em] text-navy-900">
                {totalRemaining}
              </span>
              <span className="tnum text-xs text-navy-500">/ {totalCapacity}</span>
            </div>
          )}
        </button>
      </div>

      {/* Live Open Batch Capacity Strip */}
      {kpis.batches.filter((b) => b.is_open_for_registration).length > 0 && (
        <div className="surface-card rounded-[20px] p-4 sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {kpis.batches
              .filter((b) => b.is_open_for_registration)
              .map((batch) => {
                const pct =
                  batch.capacity > 0
                    ? Math.min(100, Math.round((batch.confirmed_count / batch.capacity) * 100))
                    : 0;
                return (
                  <div key={batch.batch_id} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-navy-900">
                        {batch.name}{" "}
                        <span className="font-normal text-navy-500">({batch.code})</span>
                      </span>
                      <span className="tnum shrink-0 font-semibold text-navy-900">
                        {batch.confirmed_count} / {batch.capacity}
                        <span className="ml-1.5 font-normal text-navy-500">
                          ({batch.pending_count} pending)
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-mist-100">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-200",
                          pct >= 95
                            ? "bg-crimson-600"
                            : pct >= 80
                              ? "bg-gold-500"
                              : "bg-navy-900",
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
