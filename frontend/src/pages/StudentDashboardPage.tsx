import { useState } from "react";
import { useSearchParams } from "react-router";
import {
  ArrowUpRight,
  Calendar,
  Check,
  Copy,
  LogOut,
  MapPin,
  Pin,
  Plus,
  Receipt,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

import { PortalHeader } from "@/components/ui/PortalHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { useAuth } from "@/features/auth/AuthContext";
import { PreRegistrationForm } from "@/features/student/PreRegistrationForm";
import { useStudentAnnouncements, useStudentEnrollments } from "@/features/student/hooks";
import {
  HONORS_LABELS,
  MNRC_PAYMENT_CHANNELS,
  MNRC_PRICING_CENTAVOS,
  REVIEW_PHASE_LABELS,
} from "@/features/student/mnrcPricing";
import type {
  EnrollmentStatus,
  LatinHonorsStatus,
  PaymentChannel,
  PaymentItemStatus,
  StudentEnrollment,
} from "@/features/student/types";
import { formatLongDate } from "@/lib/dates";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const STATUS_META: Record<
  EnrollmentStatus,
  { label: string; tone: BadgeTone; headline: string; description: string }
> = {
  active: {
    label: "Enrolled & Active",
    tone: "emerald",
    headline: "Your Face-to-Face seat and Synapse access are active.",
    description:
      "Your Davao review enrollment is verified. Launch the Synapse Adaptive Review Platform anytime using your same Google session.",
  },
  pending: {
    label: "Pending F2F Payment",
    tone: "gold",
    headline: "Your pre-registration is reserved — complete your F2F payment at the office.",
    description:
      "Present your reference number at Mind's Nest Review Center Davao to settle your downpayment or full tuition. Synapse unlocks immediately once staff records your payment.",
  },
  incomplete: {
    label: "Action Required",
    tone: "crimson",
    headline: "Your pre-registration requires follow-up with our Davao registrar.",
    description:
      "Please review the staff note below and coordinate with our front desk so we can complete your enrollment.",
  },
  suspended: {
    label: "Access Suspended",
    tone: "crimson",
    headline: "Your Synapse access is temporarily suspended.",
    description:
      "Please contact Mind's Nest Review Center Davao to resolve your account status and restore access.",
  },
  revoked: {
    label: "Enrollment Revoked",
    tone: "crimson",
    headline: "This batch enrollment has been revoked.",
    description:
      "Contact the Davao main office if you believe this was recorded in error.",
  },
  completed: {
    label: "Batch Completed",
    tone: "navy",
    headline: "You have completed this Face-to-Face review batch.",
    description:
      "Thank you for reviewing with Mind's Nest Review Center Davao. Wishing you success on your licensure exam.",
  },
};

const HONORS_STATUS_META: Record<LatinHonorsStatus, { label: string; tone: BadgeTone }> = {
  not_applicable: { label: "Not Claimed", tone: "neutral" },
  pending: { label: "Pending Offline Verification", tone: "gold" },
  confirmed: { label: "Confirmed", tone: "emerald" },
  declined: { label: "Declined", tone: "crimson" },
};

const CHANNEL_LABELS: Record<PaymentChannel, string> = {
  manual_cash: "Cash / Walk-In",
  manual_gcash: "GCash",
  manual_bdo: "BDO",
  manual_security_bank: "Security Bank",
  manual_bank_transfer: "Bank Transfer",
  paymongo_gcash: "PayMongo GCash",
  paymongo_maya: "PayMongo Maya",
  paymongo_qrph: "PayMongo QRPh",
};

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  downpayment: "Downpayment",
  installment: "Installment",
  full_payment: "Full Payment",
};

const PAYMENT_STATUS_META: Record<PaymentItemStatus, { label: string; tone: BadgeTone }> = {
  verified: { label: "Verified", tone: "emerald" },
  for_verification: { label: "For Verification", tone: "gold" },
  flagged: { label: "Flagged", tone: "crimson" },
  voided: { label: "Voided", tone: "crimson" },
  rejected: { label: "Rejected", tone: "crimson" },
  expired: { label: "Expired", tone: "neutral" },
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function StudentDashboardPage() {
  const { user, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialBatchParam = searchParams.get("batch");

  const enrollmentsQuery = useStudentEnrollments();
  const announcementsQuery = useStudentAnnouncements();

  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string | null>(null);
  const [showNewRegistration, setShowNewRegistration] = useState(Boolean(initialBatchParam));
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const enrollments = enrollmentsQuery.data ?? [];
  const enrolledBatchIds = enrollments.map((e) => e.batch.id);

  const activeEnrollment: StudentEnrollment | undefined =
    enrollments.find((e) => e.id === selectedEnrollmentId) ?? enrollments[0];

  const handleCopyRef = async (refNumber: string) => {
    try {
      await navigator.clipboard.writeText(refNumber);
      setCopiedRef(refNumber);
      window.setTimeout(() => setCopiedRef(null), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleRegistrationSuccess = (created: StudentEnrollment) => {
    setSelectedEnrollmentId(created.id);
    setShowNewRegistration(false);
    if (searchParams.has("batch")) {
      const next = new URLSearchParams(searchParams);
      next.delete("batch");
      setSearchParams(next, { replace: true });
    }
  };

  const isFormVisible =
    showNewRegistration || (enrollmentsQuery.isSuccess && enrollments.length === 0);

  return (
    <div className="min-h-screen bg-mist-50 text-navy-900">
      <PortalHeader
        subtitle={`Student Portal · ${user?.email ?? ""}`}
        rightSlot={
          <>
            {enrollments.length > 0 && !isFormVisible && (
              <button
                type="button"
                onClick={() => setShowNewRegistration(true)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-navy-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition duration-150 hover:border-gold-500 sm:px-4"
              >
                <Plus className="h-3.5 w-3.5 text-gold-500" />
                <span className="hidden sm:inline">Add Batch</span>
                <span className="sm:hidden">New</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-navy-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition duration-150 hover:border-navy-900"
            >
              <LogOut className="h-3.5 w-3.5 text-navy-500" />
              <span>Sign Out</span>
            </button>
          </>
        }
      />

      <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        {enrollmentsQuery.isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-44 w-full rounded-[20px]" />
            <div className="grid gap-6 lg:grid-cols-12">
              <Skeleton className="h-96 w-full rounded-[20px] lg:col-span-7" />
              <Skeleton className="h-96 w-full rounded-[20px] lg:col-span-5" />
            </div>
          </div>
        ) : enrollmentsQuery.isError ? (
          <div className="surface-card rounded-[20px] p-8 text-center">
            <h1 className="font-display text-xl font-semibold text-navy-900">
              Unable to load your enrollment records
            </h1>
            <p className="mt-2 text-sm text-navy-500">
              Check your internet connection and retry.
            </p>
            <button
              type="button"
              onClick={() => void enrollmentsQuery.refetch()}
              className="mt-5 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-navy-900 px-6 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800"
            >
              Try Again
            </button>
          </div>
        ) : isFormVisible ? (
          <PreRegistrationForm
            initialBatchId={initialBatchParam}
            enrolledBatchIds={enrolledBatchIds}
            onSuccess={handleRegistrationSuccess}
            onCancel={enrollments.length > 0 ? () => setShowNewRegistration(false) : undefined}
          />
        ) : activeEnrollment ? (
          <div className="animate-surface space-y-6">
            {/* Multi-batch selector strip (only when enrolled in >1 batch) */}
            {enrollments.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {enrollments.map((item) => {
                  const selected = item.id === activeEnrollment.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedEnrollmentId(item.id)}
                      className={cn(
                        "tnum min-h-10 cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition duration-150",
                        selected
                          ? "bg-navy-900 text-white"
                          : "border border-navy-900/10 bg-white text-navy-500 hover:text-navy-900",
                      )}
                    >
                      {item.batch.code} · {item.reference_number}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Status Feature Banner */}
            {(() => {
              const meta = STATUS_META[activeEnrollment.status];
              const isActive = activeEnrollment.status === "active";

              return (
                <section
                  className={cn(
                    "rounded-[20px] p-6 sm:p-8",
                    isActive
                      ? "bg-navy-900 text-white shadow-[0_14px_36px_rgba(11,31,51,0.18)]"
                      : "surface-card text-navy-900",
                  )}
                >
                  <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                    <div className="min-w-0 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StatusBadge tone={meta.tone} label={meta.label} />
                        <span
                          className={cn(
                            "tnum inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                            isActive
                              ? "bg-white/10 text-gold-300"
                              : "bg-mist-100 text-navy-900",
                          )}
                        >
                          {activeEnrollment.batch.program} · {activeEnrollment.batch.code}
                        </span>
                      </div>

                      <h1
                        className={cn(
                          "mt-4 font-display text-[26px] font-semibold leading-[32px] tracking-[-0.02em] sm:text-[32px] sm:leading-[38px]",
                          isActive ? "text-white" : "text-navy-900",
                        )}
                      >
                        {meta.headline}
                      </h1>

                      <p
                        className={cn(
                          "mt-2 text-[15px] leading-[22px]",
                          isActive ? "text-white/75" : "text-navy-500",
                        )}
                      >
                        {meta.description}
                      </p>

                      {activeEnrollment.status_reason && (
                        <div
                          className={cn(
                            "mt-4 flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm",
                            isActive
                              ? "bg-white/10 text-white"
                              : "bg-crimson-100 text-crimson-600",
                          )}
                        >
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            <strong>Registrar Note:</strong> {activeEnrollment.status_reason}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-stretch gap-3 sm:flex-row lg:flex-col lg:items-end">
                      {activeEnrollment.synapse_url ? (
                        <a
                          href={activeEnrollment.synapse_url}
                          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gold-400 px-6 py-3 text-sm font-semibold text-navy-950 transition duration-150 hover:bg-gold-300"
                        >
                          <Sparkles className="h-4 w-4" />
                          Open Synapse Adaptive Review
                          <ArrowUpRight className="h-4 w-4" />
                        </a>
                      ) : (
                        <div className="rounded-2xl bg-mist-50 px-5 py-3.5 text-left lg:text-right">
                          <p className="text-xs font-medium text-navy-500">Reference Number</p>
                          <button
                            type="button"
                            onClick={() => void handleCopyRef(activeEnrollment.reference_number)}
                            className="tnum mt-1 inline-flex cursor-pointer items-center gap-2 text-lg font-bold tracking-tight text-navy-900 transition duration-150 hover:text-gold-600"
                          >
                            {activeEnrollment.reference_number}
                            {copiedRef === activeEnrollment.reference_number ? (
                              <Check className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Copy className="h-4 w-4 text-gold-500" />
                            )}
                          </button>
                        </div>
                      )}

                      {isActive && (
                        <button
                          type="button"
                          onClick={() => void handleCopyRef(activeEnrollment.reference_number)}
                          className="tnum inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-white/20 px-4 text-xs font-semibold text-white/90 transition duration-150 hover:border-gold-400 hover:text-gold-300"
                        >
                          Ref: {activeEnrollment.reference_number}
                          {copiedRef === activeEnrollment.reference_number ? (
                            <Check className="h-3.5 w-3.5 text-emerald-100" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-gold-400" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* Main Two-Column Grid (Desktop 7 / 5 -> Mobile Single Stack) */}
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              {/* Left Column: Financial Ledger & Payment History */}
              <div className="space-y-6 lg:col-span-7">
                <section className="surface-card rounded-[20px] p-5 sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navy-900/10 pb-5">
                    <div>
                      <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
                        Tuition &amp; Payment Ledger
                      </h2>
                      <p className="mt-1 text-[13px] text-navy-500">
                        {activeEnrollment.batch.name} ·{" "}
                        {REVIEW_PHASE_LABELS[activeEnrollment.review_phase]}
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        activeEnrollment.balance_centavos === 0
                          ? "emerald"
                          : activeEnrollment.total_paid_centavos > 0
                            ? "gold"
                            : "neutral"
                      }
                      label={
                        activeEnrollment.balance_centavos === 0
                          ? "Fully Paid"
                          : activeEnrollment.total_paid_centavos > 0
                            ? "Partial / Installment"
                            : "Unpaid"
                      }
                    />
                  </div>

                  {/* Ledger Summary Grid */}
                  <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
                    <div>
                      <p className="text-xs font-medium text-navy-500">Base Tuition</p>
                      <p className="tnum mt-1 text-base font-semibold text-navy-900">
                        {formatCentavosToPHP(activeEnrollment.base_tuition_centavos)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-navy-500">Honors Discount</p>
                      <p className="tnum mt-1 text-base font-semibold text-navy-900">
                        {activeEnrollment.discount_centavos > 0
                          ? `-${formatCentavosToPHP(activeEnrollment.discount_centavos)}`
                          : formatCentavosToPHP(0)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-navy-500">Total Verified Paid</p>
                      <p className="tnum mt-1 text-base font-semibold text-emerald-600">
                        {formatCentavosToPHP(activeEnrollment.total_paid_centavos)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-navy-500">Remaining Balance</p>
                      <p className="tnum mt-0.5 text-[24px] font-semibold leading-[30px] tracking-[-0.025em] text-navy-900 sm:text-[26px]">
                        {formatCentavosToPHP(activeEnrollment.balance_centavos)}
                      </p>
                    </div>
                  </div>

                  {/* Latin Honors Verification Row */}
                  {activeEnrollment.latin_honors_claim !== "none" && (
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-mist-50 px-4 py-3 text-[13px]">
                      <div className="min-w-0">
                        <span className="font-semibold text-navy-900">
                          Latin Honors Claim:{" "}
                        </span>
                        <span className="text-navy-500">
                          {HONORS_LABELS[activeEnrollment.latin_honors_claim]}
                        </span>
                        {activeEnrollment.latin_honors_note && (
                          <p className="mt-0.5 text-xs text-navy-500">
                            Note: {activeEnrollment.latin_honors_note}
                          </p>
                        )}
                      </div>
                      <StatusBadge
                        tone={HONORS_STATUS_META[activeEnrollment.latin_honors_status].tone}
                        label={HONORS_STATUS_META[activeEnrollment.latin_honors_status].label}
                      />
                    </div>
                  )}

                  {/* Chronological Payment History */}
                  <div className="mt-7 border-t border-navy-900/10 pt-6">
                    <h3 className="font-display text-base font-semibold text-navy-900">
                      Recorded Payments
                    </h3>

                    {activeEnrollment.payments.length === 0 ? (
                      <div className="mt-3 rounded-xl bg-mist-50 px-4 py-6 text-center">
                        <Receipt className="mx-auto h-5 w-5 text-gold-500" />
                        <p className="mt-2 text-sm font-medium text-navy-900">
                          No payments recorded yet
                        </p>
                        <p className="mt-1 text-xs text-navy-500">
                          Present reference{" "}
                          <strong className="tnum text-navy-900">
                            {activeEnrollment.reference_number}
                          </strong>{" "}
                          at the Davao front desk to settle your downpayment (
                          <span className="tnum">
                            {formatCentavosToPHP(activeEnrollment.batch.min_downpayment_centavos)}
                          </span>{" "}
                          minimum).
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Desktop Table */}
                        <div className="mt-4 hidden overflow-x-auto md:block">
                          <table className="w-full text-left text-[13px]">
                            <thead>
                              <tr className="border-b border-navy-900/10 text-xs font-semibold text-navy-500">
                                <th className="pb-2.5 pr-3">Date</th>
                                <th className="pb-2.5 pr-3">Type &amp; Channel</th>
                                <th className="pb-2.5 pr-3">OR / Ref No.</th>
                                <th className="pb-2.5 pr-3 text-right">Amount</th>
                                <th className="pb-2.5 text-right">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-navy-900/10">
                              {activeEnrollment.payments.map((payment) => {
                                const badge = PAYMENT_STATUS_META[payment.status];
                                const isVoided = payment.status === "voided";
                                return (
                                  <tr key={payment.id}>
                                    <td className="tnum py-3 pr-3 text-navy-500">
                                      {formatDateTime(payment.verified_at ?? payment.created_at)}
                                    </td>
                                    <td className="py-3 pr-3">
                                      <p className="font-semibold text-navy-900">
                                        {PAYMENT_TYPE_LABELS[payment.payment_type]}
                                      </p>
                                      <p className="text-xs text-navy-500">
                                        {CHANNEL_LABELS[payment.channel]}
                                      </p>
                                    </td>
                                    <td className="tnum py-3 pr-3 font-medium text-navy-900">
                                      {payment.reference_number}
                                      {isVoided && payment.void_reason && (
                                        <p className="mt-0.5 text-xs font-normal text-crimson-600">
                                          Voided: {payment.void_reason}
                                        </p>
                                      )}
                                    </td>
                                    <td
                                      className={cn(
                                        "tnum py-3 pr-3 text-right font-semibold",
                                        isVoided
                                          ? "text-navy-500 line-through"
                                          : "text-navy-900",
                                      )}
                                    >
                                      {formatCentavosToPHP(payment.amount_centavos)}
                                    </td>
                                    <td className="py-3 text-right">
                                      <StatusBadge tone={badge.tone} label={badge.label} />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Mobile Stacked Ledger Rows */}
                        <div className="mt-3 divide-y divide-navy-900/10 md:hidden">
                          {activeEnrollment.payments.map((payment) => {
                            const badge = PAYMENT_STATUS_META[payment.status];
                            const isVoided = payment.status === "voided";
                            return (
                              <div key={payment.id} className="py-3.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <p className="text-sm font-semibold text-navy-900">
                                      {PAYMENT_TYPE_LABELS[payment.payment_type]} ·{" "}
                                      <span className="font-normal text-navy-500">
                                        {CHANNEL_LABELS[payment.channel]}
                                      </span>
                                    </p>
                                    <p className="tnum mt-0.5 text-xs text-navy-500">
                                      Ref: {payment.reference_number} ·{" "}
                                      {formatDateTime(payment.verified_at ?? payment.created_at)}
                                    </p>
                                  </div>
                                  <StatusBadge tone={badge.tone} label={badge.label} />
                                </div>
                                <p
                                  className={cn(
                                    "tnum mt-2 text-base font-semibold",
                                    isVoided ? "text-navy-500 line-through" : "text-navy-900",
                                  )}
                                >
                                  {formatCentavosToPHP(payment.amount_centavos)}
                                </p>
                                {isVoided && payment.void_reason && (
                                  <p className="mt-1 text-xs text-crimson-600">
                                    Voided: {payment.void_reason}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                </section>
              </div>

              {/* Right Column: F2F Payment Guide + Review Schedule & Announcements */}
              <div className="space-y-6 lg:col-span-5">
                {activeEnrollment.balance_centavos > 0 && (
                  <section className="surface-card rounded-[20px] p-5 sm:p-6">
                    <h2 className="font-display text-lg font-semibold text-navy-900">
                      Step 3: Secure Your Slot
                    </h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-navy-500">
                      Pay the{" "}
                      <strong className="tnum text-navy-900">
                        {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.registrationFee)}
                      </strong>{" "}
                      Registration Fee (deductible &amp; non-refundable) via our official
                      channels or at MNRC – Davao Main Office, then complete the Pink Form.
                    </p>

                    <div className="mt-4 space-y-3 rounded-xl bg-mist-50 p-4 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-navy-500">Your Reference No.</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyRef(activeEnrollment.reference_number)}
                          className="tnum inline-flex cursor-pointer items-center gap-1.5 font-semibold text-navy-900 hover:text-gold-600"
                        >
                          {activeEnrollment.reference_number}
                          {copiedRef === activeEnrollment.reference_number ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-gold-500" />
                          )}
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-navy-500">Registration Fee</span>
                        <span className="tnum font-semibold text-gold-600">
                          {formatCentavosToPHP(activeEnrollment.batch.min_downpayment_centavos)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 rounded-xl bg-mist-50 p-4 text-[13px]">
                      <p className="text-xs font-semibold text-navy-900">
                        Official Payment Channels
                      </p>
                      <div className="mt-2.5 divide-y divide-navy-900/10">
                        {MNRC_PAYMENT_CHANNELS.map((channel) => (
                          <div
                            key={channel.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-navy-900">
                                {channel.bankLabel}
                              </p>
                              <p className="text-[11px] text-navy-500">{channel.accountName}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyRef(channel.accountNumber)}
                              className="tnum inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-navy-900 transition duration-150 hover:text-gold-600"
                            >
                              {channel.accountNumber}
                              {copiedRef === channel.accountNumber ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3 text-gold-500" />
                              )}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                {/* Batch Schedule & Announcements */}
                <section className="surface-card rounded-[20px] p-5 sm:p-6">
                  <h2 className="font-display text-lg font-semibold text-navy-900">
                    Review Schedule &amp; Announcements
                  </h2>

                  <div className="mt-4 rounded-xl bg-mist-50 p-4 text-[13px]">
                    <p className="font-semibold text-navy-900">{activeEnrollment.batch.name}</p>
                    <p className="mt-1.5 flex items-center gap-2 text-navy-500">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-gold-500" />
                      {formatLongDate(activeEnrollment.batch.start_date)} –{" "}
                      {formatLongDate(activeEnrollment.batch.end_date)}
                    </p>
                    {activeEnrollment.batch.schedule_summary && (
                      <p className="mt-1 flex items-center gap-2 text-navy-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-gold-500" />
                        {activeEnrollment.batch.schedule_summary}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 divide-y divide-navy-900/10">
                    {announcementsQuery.isLoading && (
                      <div className="space-y-3 pt-2">
                        <Skeleton className="h-16 w-full" />
                        <Skeleton className="h-16 w-full" />
                      </div>
                    )}

                    {announcementsQuery.isSuccess && announcementsQuery.data.length === 0 && (
                      <p className="py-4 text-[13px] text-navy-500">
                        No center announcements posted yet. Check back before your batch
                        orientation date.
                      </p>
                    )}

                    {announcementsQuery.data?.map((item) => (
                      <article key={item.id} className="py-4 first:pt-1 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold capitalize text-gold-600">
                            {item.is_pinned && <Pin className="h-3 w-3" />}
                            {item.category}
                          </span>
                          <span className="tnum text-xs text-navy-500">
                            {formatDateTime(item.published_at)}
                          </span>
                        </div>
                        <h3 className="mt-1 font-display text-base font-semibold text-navy-900">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-[13px] leading-relaxed text-navy-500">
                          {item.body}
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
