import { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
  SlidersHorizontal,
} from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { downloadRosterExport, useAdminBatches, useAdminEnrollments } from "@/features/admin/hooks";
import type {
  AdminEnrollmentQueryParams,
  AdminEnrollmentQueueItem,
} from "@/features/admin/types";
import { REVIEW_PHASE_LABELS } from "@/features/student/mnrcPricing";
import type { EnrollmentStatus } from "@/features/student/types";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const APP_STATUS_BADGE: Record<EnrollmentStatus, { label: string; tone: BadgeTone }> = {
  active: { label: "Active", tone: "emerald" },
  pending: { label: "Pending", tone: "gold" },
  incomplete: { label: "Incomplete", tone: "crimson" },
  suspended: { label: "Suspended", tone: "crimson" },
  revoked: { label: "Revoked", tone: "crimson" },
  completed: { label: "Completed", tone: "navy" },
};

const PAY_STATUS_BADGE: Record<string, { label: string; tone: BadgeTone }> = {
  verified: { label: "Verified", tone: "emerald" },
  for_verification: { label: "For Verification", tone: "gold" },
  flagged: { label: "Flagged", tone: "crimson" },
  unpaid: { label: "Unpaid", tone: "neutral" },
};

const columnHelper = createColumnHelper<AdminEnrollmentQueueItem>();

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

interface EnrollmentQueueTabProps {
  filters: AdminEnrollmentQueryParams;
  onFiltersChange: (next: AdminEnrollmentQueryParams) => void;
  onSelectEnrollment: (enrollmentId: string) => void;
}

export function EnrollmentQueueTab({
  filters,
  onFiltersChange,
  onSelectEnrollment,
}: EnrollmentQueueTabProps) {
  const [exportingFmt, setExportingFmt] = useState<"xlsx" | "csv" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const batchesQuery = useAdminBatches();
  const enrollmentsQuery = useAdminEnrollments(filters);

  const items = enrollmentsQuery.data?.items ?? [];
  const meta = enrollmentsQuery.data?.meta;

  const handleSortToggle = (
    column: "created_at" | "reference_number" | "balance_centavos" | "full_name",
  ) => {
    const nextDir = filters.sort_by === column && filters.sort_dir === "desc" ? "asc" : "desc";
    onFiltersChange({ ...filters, sort_by: column, sort_dir: nextDir, page: 1 });
  };

  const handleExport = async (fmt: "xlsx" | "csv") => {
    setExportError(null);
    setExportingFmt(fmt);
    try {
      await downloadRosterExport(fmt, filters);
    } catch {
      setExportError(`Unable to export ${fmt.toUpperCase()} roster. Please try again.`);
    } finally {
      setExportingFmt(null);
    }
  };

  const columns = useMemo(
    () => [
      columnHelper.accessor("full_name", {
        header: () => (
          <button
            type="button"
            onClick={() => handleSortToggle("full_name")}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
          >
            Student &amp; Ref ID
            <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="min-w-0">
              <p className="truncate font-semibold text-navy-900">{row.full_name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-navy-500">
                <span className="tnum font-medium text-gold-600">{row.reference_number}</span>
                <span>·</span>
                <span className="truncate">{row.email}</span>
                {row.receipt_duplicate_warning && (
                  <span
                    className="inline-flex items-center gap-0.5 font-semibold text-crimson-600"
                    title="Duplicate payment proof hash detected"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Dup
                  </span>
                )}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor("batch_code", {
        header: "Program & Phase",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div>
              <p className="text-xs font-semibold text-navy-900">
                {row.program} · {row.batch_code}
              </p>
              <p className="mt-0.5 text-xs text-navy-500">
                {REVIEW_PHASE_LABELS[row.review_phase]}
              </p>
            </div>
          );
        },
      }),
      columnHelper.accessor("payment_status", {
        header: "Payment",
        cell: (info) => {
          const row = info.row.original;
          const pay = PAY_STATUS_BADGE[row.payment_status] ?? PAY_STATUS_BADGE.unpaid;
          return (
            <div className="space-y-1">
              <StatusBadge tone={pay.tone} label={pay.label} />
              {row.has_pending_receipt && (
                <p className="text-[11px] font-medium text-gold-600">Proof attached</p>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("status", {
        header: "Status",
        cell: (info) => {
          const row = info.row.original;
          const app = APP_STATUS_BADGE[row.status];
          return (
            <div className="space-y-1">
              <StatusBadge tone={app.tone} label={app.label} />
              {row.latin_honors_status === "pending" && (
                <p className="text-[11px] font-medium text-gold-600">Honors pending</p>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("balance_centavos", {
        header: () => (
          <button
            type="button"
            onClick={() => handleSortToggle("balance_centavos")}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
          >
            Balance
            <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="text-right">
              <p className="tnum font-semibold text-navy-900">
                {formatCentavosToPHP(row.balance_centavos)}
              </p>
              <p className="tnum text-[11px] text-navy-500">
                Paid {formatCentavosToPHP(row.total_paid_centavos)}
              </p>
            </div>
          );
        },
      }),
      columnHelper.accessor("created_at", {
        header: () => (
          <button
            type="button"
            onClick={() => handleSortToggle("created_at")}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
          >
            Registered
            <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => (
          <span className="tnum text-xs text-navy-500">
            {formatShortDate(info.getValue())}
          </span>
        ),
      }),
      columnHelper.display({
        id: "actions",
        header: "",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="text-right">
              <button
                type="button"
                onClick={() => onSelectEnrollment(row.id)}
                className="inline-flex min-h-9 cursor-pointer items-center rounded-[10px] bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white transition duration-150 hover:bg-navy-800"
              >
                Review
              </button>
            </div>
          );
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filters],
  );

  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    pageCount: meta?.total_pages ?? 1,
  });

  const activeDropdownCount = [
    filters.program,
    filters.batch_id,
    filters.payment_status,
    filters.application_status,
    filters.latin_honors_status,
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(filters.search) || activeDropdownCount > 0;

  const currentSortKey = `${filters.sort_by ?? "created_at"}:${filters.sort_dir ?? "desc"}`;

  const handleMobileSortChange = (value: string) => {
    const [sortBy, sortDir] = value.split(":") as [
      "created_at" | "reference_number" | "balance_centavos" | "full_name",
      "asc" | "desc",
    ];
    onFiltersChange({ ...filters, sort_by: sortBy, sort_dir: sortDir, page: 1 });
  };

  return (
    <section className="surface-card rounded-[20px] p-4 sm:p-6">
      {/* Toolbar Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-navy-900/10 pb-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
            Enrollment &amp; Payment Queue
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Verify submitted payment proofs, record F2F payments, confirm academic honors, and
            unlock Synapse access.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exportingFmt !== null}
            onClick={() => void handleExport("xlsx")}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-navy-900/15 bg-white px-4 py-2 text-xs font-semibold text-navy-900 transition duration-150 hover:border-gold-500 disabled:opacity-60 sm:flex-none"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-gold-500" />
            {exportingFmt === "xlsx" ? "Exporting…" : "Export Excel"}
          </button>
          <button
            type="button"
            disabled={exportingFmt !== null}
            onClick={() => void handleExport("csv")}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-navy-900/15 bg-white px-4 py-2 text-xs font-semibold text-navy-900 transition duration-150 hover:border-gold-500 disabled:opacity-60 sm:flex-none"
          >
            <Download className="h-3.5 w-3.5 text-navy-500" />
            {exportingFmt === "csv" ? "Exporting…" : "CSV"}
          </button>
        </div>
      </div>

      {exportError && (
        <p className="mt-4 rounded-xl bg-crimson-100 px-4 py-2.5 text-xs font-medium text-crimson-600">
          {exportError}
        </p>
      )}

      {/* Search & Filters (filters collapse behind toggle on phones so queue stays above fold) */}
      <div className="mt-5 space-y-3 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0 lg:grid-cols-6">
        <div className="flex gap-2 sm:col-span-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-500" />
            <input
              type="search"
              value={filters.search ?? ""}
              onChange={(e) =>
                onFiltersChange({ ...filters, search: e.target.value, page: 1 })
              }
              placeholder="Search name, email, MNRC ref, or OR no."
              className="h-11 w-full rounded-xl border border-mist-200 bg-white pl-10 pr-3.5 text-base text-navy-900 placeholder:text-navy-500/60 focus:border-gold-500 sm:text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((open) => !open)}
            aria-expanded={mobileFiltersOpen}
            className={cn(
              "inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition duration-150 sm:hidden",
              mobileFiltersOpen || activeDropdownCount > 0
                ? "border-navy-900 bg-navy-900 text-white"
                : "border-mist-200 bg-white text-navy-900",
            )}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Filters</span>
            {activeDropdownCount > 0 && (
              <span className="tnum inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-400 px-1 text-[11px] font-bold text-navy-950">
                {activeDropdownCount}
              </span>
            )}
          </button>
        </div>

        <div
          className={cn(
            "grid gap-3 sm:contents",
            mobileFiltersOpen ? "grid-cols-1" : "hidden sm:grid",
          )}
        >
          <select
            aria-label="Filter by program"
            value={filters.program ?? ""}
            onChange={(e) =>
              onFiltersChange({
                ...filters,
                program: (e.target.value || "") as "" | "PNLE" | "RTLE",
                batch_id: "",
                page: 1,
              })
            }
            className="h-11 rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm"
          >
            <option value="">All Programs</option>
            <option value="PNLE">Nursing (PNLE)</option>
            <option value="RTLE">Respiratory Therapy (RTLE)</option>
          </select>

          <select
            aria-label="Filter by batch"
            value={filters.batch_id ?? ""}
            onChange={(e) =>
              onFiltersChange({ ...filters, batch_id: e.target.value, page: 1 })
            }
            className="h-11 rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm"
          >
            <option value="">All Batches</option>
            {batchesQuery.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by payment status"
            value={filters.payment_status ?? ""}
            onChange={(e) =>
              onFiltersChange({ ...filters, payment_status: e.target.value, page: 1 })
            }
            className="h-11 rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm"
          >
            <option value="">All Payments</option>
            <option value="for_verification">For Verification</option>
            <option value="unpaid">Unpaid</option>
            <option value="verified">Verified</option>
            <option value="flagged">Flagged</option>
          </select>

          <select
            aria-label="Filter by application status"
            value={filters.application_status ?? ""}
            onChange={(e) =>
              onFiltersChange({ ...filters, application_status: e.target.value, page: 1 })
            }
            className="h-11 rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Active / Enrolled</option>
            <option value="incomplete">Incomplete</option>
            <option value="suspended">Suspended</option>
            <option value="revoked">Revoked</option>
            <option value="completed">Completed</option>
          </select>

          <select
            aria-label="Sort enrollments"
            value={currentSortKey}
            onChange={(e) => handleMobileSortChange(e.target.value)}
            className="h-11 rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 lg:hidden"
          >
            <option value="created_at:desc">Sort: Newest Registered</option>
            <option value="created_at:asc">Sort: Oldest Registered</option>
            <option value="balance_centavos:desc">Sort: Highest Balance</option>
            <option value="full_name:asc">Sort: Name (A–Z)</option>
          </select>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 text-navy-500">
            <SlidersHorizontal className="h-3.5 w-3.5 text-gold-500" />
            Showing filtered queue ({meta?.total_items ?? 0} matching)
          </span>
          <button
            type="button"
            onClick={() =>
              onFiltersChange({
                search: "",
                program: "",
                batch_id: "",
                payment_status: "",
                application_status: "",
                latin_honors_status: "",
                sort_by: "created_at",
                sort_dir: "desc",
                page: 1,
                page_size: filters.page_size ?? 25,
              })
            }
            className="cursor-pointer font-semibold text-gold-600 hover:underline"
          >
            Reset filters
          </button>
        </div>
      )}

      {/* Loading / Error / Empty */}
      {enrollmentsQuery.isLoading ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : enrollmentsQuery.isError ? (
        <div className="mt-6 rounded-xl bg-crimson-100 px-4 py-5 text-center text-sm text-crimson-600">
          Failed to load enrollment queue. Please refresh.
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl bg-mist-50 px-5 py-10 text-center">
          <p className="font-display text-lg font-semibold text-navy-900">
            No matching enrollments found
          </p>
          <p className="mt-1 text-xs text-navy-500">
            Try clearing your search or status filter to view all pre-registered students.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop TanStack Table */}
          <div className="mt-6 hidden overflow-x-auto lg:block">
            <table className="w-full text-left text-[13px]">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr
                    key={hg.id}
                    className="border-b border-navy-900/10 text-xs font-semibold text-navy-500"
                  >
                    {hg.headers.map((header) => (
                      <th
                        key={header.id}
                        className={cn(
                          "pb-3 pr-4 last:pr-0",
                          header.id === "balance_centavos" && "text-right",
                        )}
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-navy-900/10">
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition duration-150 hover:bg-mist-50/80"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="py-3.5 pr-4 align-middle last:pr-0">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="mt-5 divide-y divide-navy-900/10 lg:hidden">
            {items.map((row) => {
              const app = APP_STATUS_BADGE[row.status];
              const pay = PAY_STATUS_BADGE[row.payment_status] ?? PAY_STATUS_BADGE.unpaid;
              return (
                <div key={row.id} className="py-4 first:pt-1 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {row.full_name}
                      </p>
                      <p className="tnum mt-0.5 text-xs font-medium text-gold-600">
                        {row.reference_number} · {row.program} · {formatShortDate(row.created_at)}
                      </p>
                      <p className="mt-0.5 text-xs text-navy-500">
                        {REVIEW_PHASE_LABELS[row.review_phase]}
                      </p>
                    </div>
                    <StatusBadge tone={app.tone} label={app.label} />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-navy-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={pay.tone} label={pay.label} />
                      {row.has_pending_receipt && (
                        <span className="font-semibold text-gold-600">Proof attached</span>
                      )}
                      {row.latin_honors_status === "pending" && (
                        <span className="font-semibold text-gold-600">Honors pending</span>
                      )}
                      {row.receipt_duplicate_warning && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-crimson-600">
                          <AlertTriangle className="h-3 w-3" />
                          Duplicate proof
                        </span>
                      )}
                    </div>
                    <span className="tnum font-semibold text-navy-900">
                      Bal: {formatCentavosToPHP(row.balance_centavos)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectEnrollment(row.id)}
                    className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-navy-900 px-4 text-xs font-semibold text-white transition duration-150 hover:bg-navy-800"
                  >
                    Inspect &amp; Record Payment
                  </button>
                </div>
              );
            })}
          </div>

          {/* Server Pagination Footer */}
          {meta && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-navy-900/10 pt-4 text-xs text-navy-500">
              <span className="tnum">
                Page {meta.page} of {meta.total_pages} · {meta.total_items} total enrollment
                {meta.total_items === 1 ? "" : "s"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => onFiltersChange({ ...filters, page: meta.page - 1 })}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-navy-900/15 bg-white px-4 font-semibold text-navy-900 transition duration-150 hover:border-gold-500 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.total_pages}
                  onClick={() => onFiltersChange({ ...filters, page: meta.page + 1 })}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-navy-900/15 bg-white px-4 font-semibold text-navy-900 transition duration-150 hover:border-gold-500 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
