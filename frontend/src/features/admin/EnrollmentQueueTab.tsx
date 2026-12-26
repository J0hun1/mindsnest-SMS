import { useEffect, useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FileSpreadsheet,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";

import { FilterDropdown, type FilterDropdownOption } from "@/components/ui/FilterDropdown";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { downloadRosterExport, useAdminBatches, useAdminEnrollments } from "@/features/admin/hooks";
import type {
  AdminEnrollmentQueryParams,
  AdminEnrollmentQueueItem,
} from "@/features/admin/types";
import { HONORS_LABELS, REVIEW_PHASE_LABELS } from "@/features/student/mnrcPricing";
import type { EnrollmentStatus, PaymentChannel, PreferredPaymentMethod } from "@/features/student/types";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

type QueueSubTab = "payments" | "students";
type SortColumn = "created_at" | "reference_number" | "balance_centavos" | "full_name";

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

const PREFERRED_METHOD_LABELS: Record<PreferredPaymentMethod, string> = {
  cash: "Cash / Walk-In",
  gcash: "GCash",
  bdo: "BDO",
  security_bank: "Security Bank",
};

const CHANNEL_SHORT_LABELS: Record<PaymentChannel, string> = {
  manual_cash: "Cash",
  manual_gcash: "GCash",
  manual_bdo: "BDO",
  manual_security_bank: "Security Bank",
  manual_bank_transfer: "Bank Transfer",
  paymongo_gcash: "PayMongo GCash",
  paymongo_maya: "PayMongo Maya",
  paymongo_qrph: "PayMongo QRPh",
};

const PROGRAM_OPTIONS: FilterDropdownOption[] = [
  { value: "", label: "All Programs" },
  { value: "PNLE", label: "Nursing (PNLE)" },
  { value: "RTLE", label: "Respiratory Therapy (RTLE)" },
];

const PAYMENT_STATUS_OPTIONS: FilterDropdownOption[] = [
  { value: "", label: "All Payments" },
  { value: "for_verification", label: "For Verification" },
  { value: "unpaid", label: "Unpaid" },
  { value: "verified", label: "Verified" },
  { value: "flagged", label: "Flagged" },
];

const ENROLLMENT_STATUS_OPTIONS: FilterDropdownOption[] = [
  { value: "", label: "All Statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Active / Enrolled" },
  { value: "incomplete", label: "Incomplete" },
  { value: "suspended", label: "Suspended" },
  { value: "revoked", label: "Revoked" },
  { value: "completed", label: "Completed" },
];

const HONORS_OPTIONS: FilterDropdownOption[] = [
  { value: "", label: "All Honors" },
  { value: "pending", label: "Pending Review" },
  { value: "confirmed", label: "Confirmed" },
  { value: "declined", label: "Declined" },
  { value: "not_applicable", label: "No Claim" },
];

const PAYMENT_SORT_OPTIONS: FilterDropdownOption[] = [
  { value: "created_at:desc", label: "Sort: Newest Registered" },
  { value: "balance_centavos:desc", label: "Sort: Highest Balance" },
  { value: "balance_centavos:asc", label: "Sort: Lowest Balance" },
  { value: "full_name:asc", label: "Sort: Name (A–Z)" },
];

const STUDENT_SORT_OPTIONS: FilterDropdownOption[] = [
  { value: "created_at:desc", label: "Sort: Newest Registered" },
  { value: "created_at:asc", label: "Sort: Oldest Registered" },
  { value: "full_name:asc", label: "Sort: Name (A–Z)" },
  { value: "reference_number:asc", label: "Sort: Reference No." },
];

const PAYMENT_STATUS_LABELS = Object.fromEntries(
  PAYMENT_STATUS_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label]),
);
const ENROLLMENT_STATUS_LABELS = Object.fromEntries(
  ENROLLMENT_STATUS_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label]),
);
const HONORS_FILTER_LABELS = Object.fromEntries(
  HONORS_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label]),
);

const columnHelper = createColumnHelper<AdminEnrollmentQueueItem>();

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

function getDocSummary(row: AdminEnrollmentQueueItem) {
  const coreCount = [row.has_id_photo, row.has_valid_id, row.has_signature].filter(Boolean).length;
  return {
    coreCount,
    complete: coreCount === 3,
    hasBack: row.has_valid_id_back,
  };
}

interface EnrollmentQueueTabProps {
  activeSubTab: QueueSubTab;
  onSubTabChange: (tab: QueueSubTab) => void;
  filters: AdminEnrollmentQueryParams;
  onFiltersChange: (next: AdminEnrollmentQueryParams) => void;
  onSelectEnrollment: (enrollmentId: string, initialTab: "payments" | "profile") => void;
}

export function EnrollmentQueueTab({
  activeSubTab,
  onSubTabChange,
  filters,
  onFiltersChange,
  onSelectEnrollment,
}: EnrollmentQueueTabProps) {
  const [searchInput, setSearchInput] = useState(filters.search ?? "");
  const [exportingFmt, setExportingFmt] = useState<"xlsx" | "csv" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const batchesQuery = useAdminBatches();
  const enrollmentsQuery = useAdminEnrollments(filters);

  const items = enrollmentsQuery.data?.items ?? [];
  const meta = enrollmentsQuery.data?.meta;

  // Keep local search input aligned when filters are cleared externally (e.g., KPI preset or reset)
  useEffect(() => {
    setSearchInput(filters.search ?? "");
  }, [filters.search]);

  // Debounce search API calls by 250ms
  useEffect(() => {
    const trimmedInput = searchInput;
    if (trimmedInput === (filters.search ?? "")) return;
    const timer = window.setTimeout(() => {
      onFiltersChange({ ...filters, search: trimmedInput, page: 1 });
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const batchOptions = useMemo<FilterDropdownOption[]>(() => {
    const source = batchesQuery.data ?? [];
    const scoped = filters.program
      ? source.filter((b) => b.program === filters.program)
      : source;
    return [
      { value: "", label: "All Batches" },
      ...scoped.map((b) => ({
        value: b.id,
        label: b.code,
        hint: b.program,
      })),
    ];
  }, [batchesQuery.data, filters.program]);

  const handleSortToggle = (column: SortColumn) => {
    const nextDir = filters.sort_by === column && filters.sort_dir === "desc" ? "asc" : "desc";
    onFiltersChange({ ...filters, sort_by: column, sort_dir: nextDir, page: 1 });
  };

  const handleSortSelect = (value: string) => {
    const [sortBy, sortDir] = value.split(":") as [SortColumn, "asc" | "desc"];
    onFiltersChange({ ...filters, sort_by: sortBy, sort_dir: sortDir, page: 1 });
  };

  const handleSubTabChange = (nextTab: QueueSubTab) => {
    if (nextTab === activeSubTab) return;
    onSubTabChange(nextTab);
    const currentKey = `${filters.sort_by ?? "created_at"}:${filters.sort_dir ?? "desc"}`;
    const validKeys = (nextTab === "payments" ? PAYMENT_SORT_OPTIONS : STUDENT_SORT_OPTIONS).map(
      (opt) => opt.value,
    );
    const needsSortReset = !validKeys.includes(currentKey);
    if (needsSortReset || (filters.page ?? 1) !== 1) {
      onFiltersChange({
        ...filters,
        sort_by: needsSortReset ? "created_at" : filters.sort_by,
        sort_dir: needsSortReset ? "desc" : filters.sort_dir,
        page: 1,
      });
    }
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

  const clearAllFilters = () => {
    setSearchInput("");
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
    });
  };

  const paymentsColumns = useMemo(
    () => [
      columnHelper.accessor("full_name", {
        header: () => (
          <button
            type="button"
            onClick={() => handleSortToggle("full_name")}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
          >
            Student &amp; Ref
            <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="min-w-0 max-w-[260px]">
              <p className="truncate font-semibold text-navy-900">{row.full_name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-navy-500">
                <span className="tnum font-medium text-gold-600">{row.reference_number}</span>
                {row.receipt_duplicate_warning && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded-full bg-crimson-100 px-1.5 py-0.5 text-[11px] font-semibold text-crimson-600"
                    title="Duplicate payment proof hash detected"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    Dup
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-navy-500">
                {row.program} · {REVIEW_PHASE_LABELS[row.review_phase]}
              </p>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "method_latest_or",
        header: "Method & Latest OR",
        cell: (info) => {
          const row = info.row.original;
          if (row.latest_payment_reference) {
            const channelLabel = row.latest_payment_channel
              ? CHANNEL_SHORT_LABELS[row.latest_payment_channel]
              : PREFERRED_METHOD_LABELS[row.preferred_payment_method];
            return (
              <div className="min-w-0">
                <p className="tnum truncate text-xs font-semibold text-navy-900">
                  {row.latest_payment_reference}
                </p>
                <p className="tnum mt-0.5 text-xs text-navy-500">
                  {channelLabel}
                  {row.latest_payment_date ? ` · ${formatShortDate(row.latest_payment_date)}` : ""}
                </p>
              </div>
            );
          }
          return (
            <div>
              <p className="text-xs font-medium text-navy-900">
                Preferred: {PREFERRED_METHOD_LABELS[row.preferred_payment_method]}
              </p>
              <p className="mt-0.5 text-xs text-navy-500">No payment recorded</p>
            </div>
          );
        },
      }),
      columnHelper.accessor("payment_status", {
        header: "Payment Status",
        cell: (info) => {
          const row = info.row.original;
          const pay = PAY_STATUS_BADGE[row.payment_status] ?? PAY_STATUS_BADGE.unpaid;
          return (
            <div className="space-y-1">
              <StatusBadge tone={pay.tone} label={pay.label} />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                {row.has_pending_receipt && (
                  <span className="font-medium text-gold-600">Proof attached</span>
                )}
                {row.verified_payment_count > 0 && (
                  <span className="tnum text-navy-500">
                    {row.verified_payment_count} verified
                  </span>
                )}
                {row.latin_honors_status === "pending" && (
                  <span className="font-medium text-gold-600">Honors pending</span>
                )}
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "paid_tuition",
        header: () => <div className="text-right">Paid / Tuition</div>,
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="text-right">
              <p className="tnum font-semibold text-navy-900">
                {formatCentavosToPHP(row.total_paid_centavos)}
              </p>
              <p className="tnum text-[11px] text-navy-500">
                of {formatCentavosToPHP(row.net_tuition_centavos)}
              </p>
              {row.discount_centavos > 0 && (
                <p className="tnum text-[11px] font-medium text-gold-600">
                  -{formatCentavosToPHP(row.discount_centavos)} disc
                </p>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor("balance_centavos", {
        header: () => (
          <div className="text-right">
            <button
              type="button"
              onClick={() => handleSortToggle("balance_centavos")}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
            >
              Balance
              <ArrowUpDown className="h-3 w-3" />
            </button>
          </div>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="text-right">
              {row.balance_centavos === 0 ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Paid in full
                </span>
              ) : (
                <p className="tnum font-semibold text-navy-900">
                  {formatCentavosToPHP(row.balance_centavos)}
                </p>
              )}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "actions",
        header: "",
        cell: (info) => {
          const row = info.row.original;
          const needsPaymentAction =
            row.payment_status !== "verified" || row.balance_centavos > 0;
          return (
            <div className="text-right">
              <button
                type="button"
                onClick={() => onSelectEnrollment(row.id, "payments")}
                className={cn(
                  "inline-flex min-h-9 cursor-pointer items-center whitespace-nowrap rounded-[10px] px-3 py-1.5 text-xs font-semibold transition duration-150",
                  needsPaymentAction
                    ? "bg-navy-900 text-white hover:bg-navy-800"
                    : "border border-navy-900/15 bg-white text-navy-900 hover:border-gold-500",
                )}
              >
                {needsPaymentAction ? "Verify / Record" : "Manage"}
              </button>
            </div>
          );
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filters, onSelectEnrollment],
  );

  const studentsColumns = useMemo(
    () => [
      columnHelper.accessor("full_name", {
        header: () => (
          <button
            type="button"
            onClick={() => handleSortToggle("full_name")}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
          >
            Student &amp; Ref
            <ArrowUpDown className="h-3 w-3" />
          </button>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="min-w-0 max-w-[230px]">
              <p className="truncate font-semibold text-navy-900">{row.full_name}</p>
              <p className="tnum mt-0.5 text-xs font-medium text-gold-600">
                {row.reference_number}
              </p>
              <p className="mt-0.5 truncate text-xs text-navy-500">{row.email}</p>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "course_school",
        header: "Course & School",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="min-w-0 max-w-[220px]">
              <p className="truncate font-medium text-navy-900">{row.course_degree || "—"}</p>
              <p className="mt-0.5 truncate text-xs text-navy-500">
                {row.school_name || "—"}
                {row.graduation_year ? ` · ${row.graduation_year}` : ""}
              </p>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "program_background",
        header: "Program & Background",
        cell: (info) => {
          const row = info.row.original;
          const attemptLabel =
            row.exam_attempt_status === "first_timer" ? "First-Timer" : "Repeater";
          const mnrcLabel = row.is_first_time_mnrc ? "New MNRC" : "Returning";
          return (
            <div className="min-w-0 max-w-[210px]">
              <p className="truncate text-xs font-semibold text-navy-900">
                {row.program} · {REVIEW_PHASE_LABELS[row.review_phase]}
              </p>
              <p className="mt-0.5 text-xs text-navy-500">
                {attemptLabel} · {mnrcLabel}
              </p>
              {row.latin_honors_claim !== "none" && (
                <p className="mt-0.5 truncate text-[11px] font-medium text-gold-600">
                  {HONORS_LABELS[row.latin_honors_claim]}
                </p>
              )}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "contact_batch",
        header: "Contact & Batch",
        cell: (info) => {
          const row = info.row.original;
          return (
            <div>
              <p className="tnum text-xs font-medium text-navy-900">
                {row.mobile_number || "—"}
              </p>
              <p className="mt-0.5 text-xs text-navy-500">{row.batch_code}</p>
            </div>
          );
        },
      }),
      columnHelper.accessor("status", {
        header: "Status & Docs",
        cell: (info) => {
          const row = info.row.original;
          const app = APP_STATUS_BADGE[row.status];
          const docs = getDocSummary(row);
          return (
            <div className="space-y-1">
              <StatusBadge tone={app.tone} label={app.label} />
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                {docs.complete ? (
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                    <CheckCircle2 className="h-3 w-3" />
                    <span className="tnum">3/3 docs</span>
                  </span>
                ) : (
                  <span className="tnum font-medium text-gold-600">
                    {docs.coreCount}/3 docs
                  </span>
                )}
                {docs.hasBack && <span className="text-navy-500">· ID back</span>}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor("created_at", {
        header: () => (
          <div className="text-right">
            <button
              type="button"
              onClick={() => handleSortToggle("created_at")}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:text-navy-900"
            >
              Registered
              <ArrowUpDown className="h-3 w-3" />
            </button>
          </div>
        ),
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex flex-col items-end gap-1.5">
              <span className="tnum text-xs text-navy-500">
                {formatShortDate(row.created_at)}
              </span>
              <button
                type="button"
                onClick={() => onSelectEnrollment(row.id, "profile")}
                className="inline-flex min-h-9 cursor-pointer items-center whitespace-nowrap rounded-[10px] border border-navy-900/15 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 transition duration-150 hover:border-navy-900 hover:bg-mist-50"
              >
                View Profile
              </button>
            </div>
          );
        },
      }),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filters, onSelectEnrollment],
  );

  const activeColumns = activeSubTab === "payments" ? paymentsColumns : studentsColumns;

  const table = useReactTable({
    data: items,
    columns: activeColumns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    pageCount: meta?.total_pages ?? 1,
  });

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
    if (filters.program) {
      chips.push({
        key: "program",
        label: filters.program === "PNLE" ? "Nursing (PNLE)" : "Respiratory Therapy (RTLE)",
        onRemove: () =>
          onFiltersChange({ ...filters, program: "", batch_id: "", page: 1 }),
      });
    }
    if (filters.batch_id) {
      const matched = batchesQuery.data?.find((b) => b.id === filters.batch_id);
      chips.push({
        key: "batch_id",
        label: `Batch: ${matched?.code ?? "Selected"}`,
        onRemove: () => onFiltersChange({ ...filters, batch_id: "", page: 1 }),
      });
    }
    if (filters.payment_status) {
      chips.push({
        key: "payment_status",
        label: `Payment: ${PAYMENT_STATUS_LABELS[filters.payment_status] ?? filters.payment_status}`,
        onRemove: () => onFiltersChange({ ...filters, payment_status: "", page: 1 }),
      });
    }
    if (filters.application_status) {
      chips.push({
        key: "application_status",
        label: `Status: ${ENROLLMENT_STATUS_LABELS[filters.application_status] ?? filters.application_status}`,
        onRemove: () => onFiltersChange({ ...filters, application_status: "", page: 1 }),
      });
    }
    if (filters.latin_honors_status) {
      chips.push({
        key: "latin_honors_status",
        label: `Honors: ${HONORS_FILTER_LABELS[filters.latin_honors_status] ?? filters.latin_honors_status}`,
        onRemove: () => onFiltersChange({ ...filters, latin_honors_status: "", page: 1 }),
      });
    }
    return chips;
  }, [batchesQuery.data, filters, onFiltersChange]);

  const activeDropdownCount = activeFilterChips.length;
  const hasActiveFilters = Boolean(filters.search) || activeDropdownCount > 0;
  const currentSortKey = `${filters.sort_by ?? "created_at"}:${filters.sort_dir ?? "desc"}`;
  const sortOptions = activeSubTab === "payments" ? PAYMENT_SORT_OPTIONS : STUDENT_SORT_OPTIONS;

  return (
    <section className="surface-card rounded-[20px] p-4 sm:p-6">
      {/* Toolbar Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-navy-900/10 pb-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
            Enrollment &amp; Payment Queue
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            {activeSubTab === "payments"
              ? "Monitor OR references, verify payment proofs, track balances, and unlock Synapse access."
              : "Review pre-registered student profiles, course and school details, and submitted documents."}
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

      {/* Sub-Tab Switcher: Payments | Students */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Queue view"
          className="inline-flex w-full rounded-xl bg-mist-50 p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === "payments"}
            onClick={() => handleSubTabChange("payments")}
            className={cn(
              "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold transition duration-150 sm:flex-none sm:px-5",
              activeSubTab === "payments"
                ? "bg-navy-900 text-white"
                : "text-navy-500 hover:text-navy-900",
            )}
          >
            <CreditCard
              className={cn(
                "h-3.5 w-3.5",
                activeSubTab === "payments" ? "text-gold-400" : "text-navy-500",
              )}
            />
            Payments
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSubTab === "students"}
            onClick={() => handleSubTabChange("students")}
            className={cn(
              "inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold transition duration-150 sm:flex-none sm:px-5",
              activeSubTab === "students"
                ? "bg-navy-900 text-white"
                : "text-navy-500 hover:text-navy-900",
            )}
          >
            <Users
              className={cn(
                "h-3.5 w-3.5",
                activeSubTab === "students" ? "text-gold-400" : "text-navy-500",
              )}
            />
            Students
          </button>
        </div>

        {meta && (
          <p className="tnum text-xs text-navy-500">
            {meta.total_items} enrollment{meta.total_items === 1 ? "" : "s"}
          </p>
        )}
      </div>

      {exportError && (
        <p className="mt-4 rounded-xl bg-crimson-100 px-4 py-2.5 text-xs font-medium text-crimson-600">
          {exportError}
        </p>
      )}

      {/* Search & Filter Toolbar */}
      <div className="mt-4 space-y-2.5">
        {/* Row 1: Dedicated Full-Width Search */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                activeSubTab === "payments"
                  ? "Search student name, MNRC ref, OR / transaction ref, email, or school..."
                  : "Search student name, school, course/degree, email, or MNRC ref..."
              }
              aria-label="Search enrollments"
              className="h-11 w-full rounded-xl border border-navy-900/12 bg-white pl-10 pr-10 text-base text-navy-900 placeholder:text-navy-500/65 transition focus:border-gold-500 focus:outline-none sm:text-sm"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput("");
                  onFiltersChange({ ...filters, search: "", page: 1 });
                }}
                className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-navy-500 transition hover:bg-mist-50 hover:text-navy-900"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((open) => !open)}
            aria-expanded={mobileFiltersOpen}
            className={cn(
              "inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition duration-150 sm:hidden",
              mobileFiltersOpen || activeDropdownCount > 0
                ? "border-navy-900 bg-navy-900 text-white"
                : "border-navy-900/12 bg-white text-navy-900",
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

        {/* Row 2: Tab-Specific Filter Dropdowns */}
        <div
          className={cn(
            "grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5",
            mobileFiltersOpen ? "grid" : "hidden sm:grid",
          )}
        >
          <FilterDropdown
            label="Filter by program"
            value={filters.program ?? ""}
            options={PROGRAM_OPTIONS}
            onChange={(value) =>
              onFiltersChange({
                ...filters,
                program: value as "" | "PNLE" | "RTLE",
                batch_id: "",
                page: 1,
              })
            }
          />

          <FilterDropdown
            label="Filter by batch"
            value={filters.batch_id ?? ""}
            options={batchOptions}
            onChange={(value) =>
              onFiltersChange({ ...filters, batch_id: value, page: 1 })
            }
          />

          {activeSubTab === "payments" ? (
            <FilterDropdown
              label="Filter by payment status"
              value={filters.payment_status ?? ""}
              options={PAYMENT_STATUS_OPTIONS}
              onChange={(value) =>
                onFiltersChange({ ...filters, payment_status: value, page: 1 })
              }
            />
          ) : (
            <FilterDropdown
              label="Filter by enrollment status"
              value={filters.application_status ?? ""}
              options={ENROLLMENT_STATUS_OPTIONS}
              onChange={(value) =>
                onFiltersChange({ ...filters, application_status: value, page: 1 })
              }
            />
          )}

          <FilterDropdown
            label="Filter by honors status"
            value={filters.latin_honors_status ?? ""}
            options={HONORS_OPTIONS}
            onChange={(value) =>
              onFiltersChange({ ...filters, latin_honors_status: value, page: 1 })
            }
          />

          <FilterDropdown
            label="Sort enrollments"
            value={currentSortKey}
            allValue="created_at:desc"
            options={sortOptions}
            onChange={handleSortSelect}
            align="right"
            className="sm:col-span-2 lg:col-span-1"
          />
        </div>
      </div>

      {/* Active Filter Chips */}
      {hasActiveFilters && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-navy-500">
            <SlidersHorizontal className="h-3.5 w-3.5 text-gold-500" />
            <span className="tnum font-medium text-navy-900">
              {meta?.total_items ?? 0} matching
            </span>
          </span>

          {filters.search && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                onFiltersChange({ ...filters, search: "", page: 1 });
              }}
              className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-mist-100 px-2.5 font-medium text-navy-900 transition hover:bg-mist-200"
            >
              <span>Search: &ldquo;{filters.search}&rdquo;</span>
              <X className="h-3 w-3 text-navy-500" />
            </button>
          )}

          {activeFilterChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-gold-100 px-2.5 font-medium text-navy-900 transition hover:bg-gold-300/60"
            >
              <span>{chip.label}</span>
              <X className="h-3 w-3 text-gold-600" />
            </button>
          ))}

          <button
            type="button"
            onClick={clearAllFilters}
            className="ml-auto cursor-pointer font-semibold text-gold-600 hover:underline"
          >
            Reset all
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
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-4 inline-flex min-h-10 cursor-pointer items-center rounded-full border border-navy-900/15 bg-white px-4 text-xs font-semibold text-navy-900 transition hover:border-gold-500"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop TanStack Table */}
          <div className="mt-5 hidden overflow-x-auto lg:block">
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
                        className="whitespace-nowrap pb-3 pr-4 last:pr-0"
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
                    className="transition duration-150 hover:bg-mist-50/75"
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
            {activeSubTab === "payments"
              ? items.map((row) => {
                  const pay = PAY_STATUS_BADGE[row.payment_status] ?? PAY_STATUS_BADGE.unpaid;
                  const needsPaymentAction =
                    row.payment_status !== "verified" || row.balance_centavos > 0;
                  const channelLabel = row.latest_payment_channel
                    ? CHANNEL_SHORT_LABELS[row.latest_payment_channel]
                    : PREFERRED_METHOD_LABELS[row.preferred_payment_method];
                  return (
                    <div key={row.id} className="py-4 first:pt-1 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-navy-900">
                            {row.full_name}
                          </p>
                          <p className="tnum mt-0.5 text-xs font-medium text-gold-600">
                            {row.reference_number} · {row.program}
                          </p>
                          <p className="mt-0.5 text-xs text-navy-500">
                            {REVIEW_PHASE_LABELS[row.review_phase]}
                          </p>
                        </div>
                        <StatusBadge tone={pay.tone} label={pay.label} />
                      </div>

                      <div className="mt-2.5 space-y-1 text-xs text-navy-500">
                        {row.latest_payment_reference ? (
                          <p className="tnum">
                            <span className="font-semibold text-navy-900">
                              OR: {row.latest_payment_reference}
                            </span>{" "}
                            · {channelLabel}
                            {row.latest_payment_date
                              ? ` · ${formatShortDate(row.latest_payment_date)}`
                              : ""}
                          </p>
                        ) : (
                          <p>
                            Preferred:{" "}
                            <span className="font-medium text-navy-900">
                              {PREFERRED_METHOD_LABELS[row.preferred_payment_method]}
                            </span>{" "}
                            · No payment recorded
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="tnum">
                            Paid{" "}
                            <strong className="text-navy-900">
                              {formatCentavosToPHP(row.total_paid_centavos)}
                            </strong>{" "}
                            of {formatCentavosToPHP(row.net_tuition_centavos)}
                          </span>
                          {row.balance_centavos === 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Paid in full
                            </span>
                          ) : (
                            <span className="tnum font-semibold text-navy-900">
                              Bal: {formatCentavosToPHP(row.balance_centavos)}
                            </span>
                          )}
                        </div>

                        {(row.has_pending_receipt ||
                          row.latin_honors_status === "pending" ||
                          row.receipt_duplicate_warning) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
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
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectEnrollment(row.id, "payments")}
                        className={cn(
                          "mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl px-4 text-xs font-semibold transition duration-150",
                          needsPaymentAction
                            ? "bg-navy-900 text-white hover:bg-navy-800"
                            : "border border-navy-900/15 bg-white text-navy-900 hover:border-gold-500",
                        )}
                      >
                        {needsPaymentAction ? "Verify / Record Payment" : "Manage Payments"}
                      </button>
                    </div>
                  );
                })
              : items.map((row) => {
                  const app = APP_STATUS_BADGE[row.status];
                  const docs = getDocSummary(row);
                  const attemptLabel =
                    row.exam_attempt_status === "first_timer" ? "First-Timer" : "Repeater";
                  const mnrcLabel = row.is_first_time_mnrc ? "New MNRC" : "Returning";
                  return (
                    <div key={row.id} className="py-4 first:pt-1 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-navy-900">
                            {row.full_name}
                          </p>
                          <p className="tnum mt-0.5 text-xs font-medium text-gold-600">
                            {row.reference_number} · {row.batch_code}
                          </p>
                        </div>
                        <StatusBadge tone={app.tone} label={app.label} />
                      </div>

                      <div className="mt-2.5 space-y-1 text-xs text-navy-500">
                        <p className="font-medium text-navy-900">
                          {row.course_degree || "—"}
                        </p>
                        <p>
                          {row.school_name || "—"}
                          {row.graduation_year ? ` · ${row.graduation_year}` : ""}
                        </p>
                        <p>
                          {row.program} · {REVIEW_PHASE_LABELS[row.review_phase]}
                        </p>
                        <p>
                          {attemptLabel} · {mnrcLabel}
                          {row.latin_honors_claim !== "none" && (
                            <span className="font-medium text-gold-600">
                              {" "}
                              · {HONORS_LABELS[row.latin_honors_claim]}
                            </span>
                          )}
                        </p>
                        <p className="tnum">
                          {row.mobile_number || "—"} · {row.email}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span>
                            {docs.complete ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span className="tnum">3/3 docs</span>
                              </span>
                            ) : (
                              <span className="tnum font-medium text-gold-600">
                                {docs.coreCount}/3 docs
                              </span>
                            )}
                            {docs.hasBack && <span> · ID back</span>}
                          </span>
                          <span className="tnum">
                            Registered {formatShortDate(row.created_at)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectEnrollment(row.id, "profile")}
                        className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-navy-900/15 bg-white px-4 text-xs font-semibold text-navy-900 transition duration-150 hover:border-navy-900 hover:bg-mist-50"
                      >
                        View Student Profile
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
