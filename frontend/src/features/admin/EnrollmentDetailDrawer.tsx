import { useEffect, useState } from "react";
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flag,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { SecureDocumentPreview } from "@/features/admin/SecureDocumentPreview";
import {
  useAdminEnrollmentDetail,
  useDecideHonors,
  useFlagPayment,
  useRecordPayment,
  useUpdateAccess,
  useUpdateDiscount,
  useVerifyPayment,
  useVoidPayment,
} from "@/features/admin/hooks";
import type { ManualPaymentChannel } from "@/features/admin/types";
import { HONORS_LABELS, REVIEW_PHASE_LABELS } from "@/features/student/mnrcPricing";
import type { EnrollmentStatus, PaymentItemStatus } from "@/features/student/types";
import { ApiError } from "@/lib/api";
import { formatLongDate } from "@/lib/dates";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const STATUS_BADGE: Record<EnrollmentStatus, { label: string; tone: BadgeTone }> = {
  active: { label: "Active (Synapse Unlocked)", tone: "emerald" },
  pending: { label: "Pending Payment", tone: "gold" },
  incomplete: { label: "Incomplete", tone: "crimson" },
  suspended: { label: "Suspended", tone: "crimson" },
  revoked: { label: "Revoked", tone: "crimson" },
  completed: { label: "Completed", tone: "navy" },
};

const PAY_BADGE: Record<PaymentItemStatus, { label: string; tone: BadgeTone }> = {
  verified: { label: "Verified", tone: "emerald" },
  for_verification: { label: "For Verification", tone: "gold" },
  flagged: { label: "Flagged", tone: "crimson" },
  voided: { label: "Voided", tone: "crimson" },
  rejected: { label: "Rejected", tone: "crimson" },
  expired: { label: "Expired", tone: "neutral" },
};

const CHANNEL_LABELS: Record<string, string> = {
  manual_cash: "Cash / Walk-In",
  manual_gcash: "GCash",
  manual_bdo: "BDO",
  manual_security_bank: "Security Bank",
  manual_bank_transfer: "Bank Transfer",
  paymongo_gcash: "PayMongo GCash",
  paymongo_maya: "PayMongo Maya",
  paymongo_qrph: "PayMongo QRPh",
};

const INPUT_CLASS =
  "mt-1 h-11 w-full rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 placeholder:text-navy-500/60 focus:border-gold-500 sm:text-sm";

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function phpToCentavos(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

interface EnrollmentDetailDrawerProps {
  enrollmentId: string;
  isAdmin: boolean;
  onClose: () => void;
}

export function EnrollmentDetailDrawer({
  enrollmentId,
  isAdmin,
  onClose,
}: EnrollmentDetailDrawerProps) {
  const detailQuery = useAdminEnrollmentDetail(enrollmentId);
  const recordPayment = useRecordPayment(enrollmentId);
  const verifyPayment = useVerifyPayment(enrollmentId);
  const flagPayment = useFlagPayment(enrollmentId);
  const voidPayment = useVoidPayment(enrollmentId);
  const decideHonors = useDecideHonors(enrollmentId);
  const updateDiscount = useUpdateDiscount(enrollmentId);
  const updateAccess = useUpdateAccess(enrollmentId);

  const [copiedRef, setCopiedRef] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Record F2F Payment state
  const [payType, setPayType] = useState<"downpayment" | "installment" | "full_payment">(
    "downpayment",
  );
  const [payChannel, setPayChannel] = useState<ManualPaymentChannel>("manual_cash");
  const [payAmountPhp, setPayAmountPhp] = useState("5000");
  const [payRef, setPayRef] = useState("");
  const [payNote, setPayNote] = useState("");
  const [overrideCapacity, setOverrideCapacity] = useState(false);

  // Pending Proof Verify / Flag inline state
  const [verifyOverridePhp, setVerifyOverridePhp] = useState<Record<string, string>>({});
  const [flaggingId, setFlaggingId] = useState<string | null>(null);
  const [flagReason, setFlagReason] = useState("");

  // Admin Void inline state
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Honors & Discount state
  const [honorsNote, setHonorsNote] = useState("");
  const [promoAmountPhp, setPromoAmountPhp] = useState("");
  const [promoNote, setPromoNote] = useState("");

  // Admin Access state
  const [accessStatus, setAccessStatus] = useState<
    "active" | "suspended" | "revoked" | "completed"
  >("suspended");
  const [accessReason, setAccessReason] = useState("");

  const enrollment = detailQuery.data;

  // Lock background page scroll and support Escape key to close drawer
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  // Keep default F2F payment amount aligned with the active enrollment balance
  useEffect(() => {
    if (!enrollment) return;
    if (enrollment.balance_centavos <= 0) {
      setPayAmountPhp("");
      return;
    }
    if (
      enrollment.total_paid_centavos === 0 ||
      enrollment.balance_centavos < enrollment.batch.min_downpayment_centavos
    ) {
      const suggested = Math.min(
        enrollment.batch.min_downpayment_centavos,
        enrollment.balance_centavos,
      );
      setPayAmountPhp(String(suggested / 100));
    } else {
      setPayAmountPhp(String(enrollment.batch.min_downpayment_centavos / 100));
    }
  }, [
    enrollment,
    enrollment?.id,
    enrollment?.balance_centavos,
    enrollment?.total_paid_centavos,
    enrollment?.batch.min_downpayment_centavos,
  ]);

  const notifyResult = (okMessage: string) => {
    setActionError(null);
    setActionSuccess(okMessage);
  };

  const notifyError = (err: unknown) => {
    setActionSuccess(null);
    if (err instanceof ApiError) {
      setActionError(err.message);
    } else {
      setActionError("Action failed. Please check your connection and try again.");
    }
  };

  const handleCopyRef = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleRecordPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const centavos = phpToCentavos(payAmountPhp);
    if (!centavos || centavos <= 0) {
      setActionError("Enter a valid PHP payment amount greater than zero.");
      return;
    }
    if (payRef.trim().length < 2) {
      setActionError("Enter the Official Receipt or transaction reference number.");
      return;
    }
    try {
      await recordPayment.mutateAsync({
        payment_type: payType,
        channel: payChannel,
        amount_centavos: centavos,
        reference_number: payRef.trim(),
        note: payNote.trim() || undefined,
        override_capacity: isAdmin ? overrideCapacity : false,
      });
      setPayRef("");
      setPayNote("");
      setOverrideCapacity(false);
      notifyResult("Payment recorded and ledger updated.");
    } catch (err) {
      notifyError(err);
    }
  };

  const handleVerifyProof = async (paymentId: string) => {
    const rawOverride = verifyOverridePhp[paymentId];
    const verifiedCentavos = rawOverride ? phpToCentavos(rawOverride) : undefined;
    if (rawOverride && (!verifiedCentavos || verifiedCentavos <= 0)) {
      setActionError("Enter a valid corrected amount in PHP, or leave blank to use submitted amount.");
      return;
    }
    try {
      await verifyPayment.mutateAsync({
        paymentId,
        verified_amount_centavos: verifiedCentavos ?? undefined,
        note: "Verified submitted proof of payment",
      });
      notifyResult("Payment verified and Synapse entitlement updated.");
    } catch (err) {
      notifyError(err);
    }
  };

  const handleFlagProof = async (paymentId: string) => {
    if (flagReason.trim().length < 5) {
      setActionError("Enter a clear reason (at least 5 characters) before flagging.");
      return;
    }
    try {
      await flagPayment.mutateAsync({ paymentId, flag_reason: flagReason.trim() });
      setFlaggingId(null);
      setFlagReason("");
      notifyResult("Payment flagged and student notified.");
    } catch (err) {
      notifyError(err);
    }
  };

  const handleVoidPayment = async (paymentId: string) => {
    if (voidReason.trim().length < 5) {
      setActionError("Enter a mandatory void reason (at least 5 characters).");
      return;
    }
    try {
      await voidPayment.mutateAsync({ paymentId, void_reason: voidReason.trim() });
      setVoidingId(null);
      setVoidReason("");
      notifyResult("Payment voided non-destructively and totals recomputed.");
    } catch (err) {
      notifyError(err);
    }
  };

  const handleHonorsDecision = async (decision: "confirmed" | "declined") => {
    try {
      await decideHonors.mutateAsync({
        decision,
        note: honorsNote.trim() || undefined,
      });
      setHonorsNote("");
      notifyResult(
        decision === "confirmed"
          ? "Academic honors discount confirmed and applied."
          : "Academic honors claim declined.",
      );
    } catch (err) {
      notifyError(err);
    }
  };

  const handleApplyPromoDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    const centavos = phpToCentavos(promoAmountPhp);
    if (centavos === null) {
      setActionError("Enter a valid discount amount in PHP (0 or more).");
      return;
    }
    if (promoNote.trim().length < 3) {
      setActionError("Enter a short note explaining the discount (e.g. Full payment promo).");
      return;
    }
    try {
      await updateDiscount.mutateAsync({
        discount_centavos: centavos,
        note: promoNote.trim(),
      });
      setPromoAmountPhp("");
      setPromoNote("");
      notifyResult("Discount updated and logged to audit trail.");
    } catch (err) {
      notifyError(err);
    }
  };

  const handleUpdateAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessReason.trim().length < 3) {
      setActionError("Enter a reason for this access status change.");
      return;
    }
    try {
      await updateAccess.mutateAsync({
        status: accessStatus,
        reason: accessReason.trim(),
      });
      setAccessReason("");
      notifyResult(`Enrollment status updated to ${accessStatus.toUpperCase()}.`);
    } catch (err) {
      notifyError(err);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-navy-950/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Enrollment inspection drawer"
    >
      <div
        className="flex h-dvh w-full max-w-2xl flex-col bg-white shadow-2xl overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-navy-900/10 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-semibold text-navy-900">
              {enrollment ? enrollment.full_name : "Loading Enrollment…"}
            </h2>
            {enrollment && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void handleCopyRef(enrollment.reference_number)}
                  className="tnum inline-flex min-h-8 cursor-pointer items-center gap-1 font-semibold text-gold-600 hover:underline"
                >
                  {enrollment.reference_number}
                  {copiedRef ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
                <span className="text-navy-500">·</span>
                <span className="text-navy-500">
                  {enrollment.program} · {REVIEW_PHASE_LABELS[enrollment.review_phase]}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-mist-100 text-navy-900 transition hover:bg-mist-200"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pinned Action Feedback Bar (always visible regardless of scroll depth) */}
        {(actionError || actionSuccess) && (
          <div
            role={actionError ? "alert" : "status"}
            className={cn(
              "flex items-start justify-between gap-3 border-b px-5 py-3 text-xs font-medium sm:px-6",
              actionError
                ? "border-crimson-600/20 bg-crimson-100 text-crimson-600"
                : "border-emerald-600/20 bg-emerald-100 text-emerald-600",
            )}
          >
            <span className="pt-0.5 leading-relaxed">{actionError ?? actionSuccess}</span>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setActionSuccess(null);
              }}
              aria-label="Dismiss notification"
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
          {detailQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-48 w-full rounded-2xl" />
              <Skeleton className="h-48 w-full rounded-2xl" />
            </div>
          ) : detailQuery.isError || !enrollment ? (
            <div className="rounded-xl bg-crimson-100 px-4 py-4 text-sm text-crimson-600">
              Could not load enrollment details.
            </div>
          ) : (
            <>

              {/* Status & Ledger Summary */}
              <div className="rounded-2xl bg-mist-50 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge
                    tone={STATUS_BADGE[enrollment.status].tone}
                    label={STATUS_BADGE[enrollment.status].label}
                  />
                  {enrollment.synapse_url && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <Sparkles className="h-3.5 w-3.5" />
                      Synapse Unlocked
                    </span>
                  )}
                </div>

                {enrollment.status_reason && (
                  <p className="mt-2.5 flex items-start gap-1.5 text-xs text-crimson-600">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{enrollment.status_reason}</span>
                  </p>
                )}

                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-navy-900/10 pt-4 sm:grid-cols-4">
                  <div>
                    <dt className="text-[11px] text-navy-500">Base Tuition</dt>
                    <dd className="tnum mt-0.5 text-sm font-semibold text-navy-900">
                      {formatCentavosToPHP(enrollment.base_tuition_centavos)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-navy-500">Discount</dt>
                    <dd className="tnum mt-0.5 text-sm font-semibold text-navy-900">
                      {enrollment.discount_centavos > 0
                        ? `-${formatCentavosToPHP(enrollment.discount_centavos)}`
                        : formatCentavosToPHP(0)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-navy-500">Verified Paid</dt>
                    <dd className="tnum mt-0.5 text-sm font-semibold text-emerald-600">
                      {formatCentavosToPHP(enrollment.total_paid_centavos)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-navy-500">Balance</dt>
                    <dd className="tnum mt-0.5 text-base font-bold text-navy-900">
                      {formatCentavosToPHP(enrollment.balance_centavos)}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Pending Payment Proofs Awaiting Verification */}
              {enrollment.payments
                .filter((p) => p.status === "for_verification")
                .map((pendingPay) => (
                  <div
                    key={pendingPay.id}
                    className="space-y-3 rounded-2xl bg-gold-100/60 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-navy-900">
                          Submitted Payment Proof ({CHANNEL_LABELS[pendingPay.channel]})
                        </p>
                        <p className="tnum text-xs text-navy-500">
                          Submitted: {formatCentavosToPHP(pendingPay.amount_centavos)} · Ref:{" "}
                          {pendingPay.reference_number}
                        </p>
                      </div>
                      <StatusBadge tone="gold" label="For Verification" />
                    </div>

                    {pendingPay.has_receipt && (
                      <SecureDocumentPreview
                        label="Proof of Payment Screenshot"
                        urlEndpoint={`/admin/payments/${pendingPay.id}/receipt-url`}
                        autoLoad
                      />
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`verify-amt-${pendingPay.id}`}
                          className="block text-xs font-semibold text-navy-900"
                        >
                          Verified Amount Override (PHP, optional)
                        </label>
                        <input
                          id={`verify-amt-${pendingPay.id}`}
                          type="text"
                          inputMode="decimal"
                          placeholder={String(pendingPay.amount_centavos / 100)}
                          value={verifyOverridePhp[pendingPay.id] ?? ""}
                          onChange={(e) =>
                            setVerifyOverridePhp((prev) => ({
                              ...prev,
                              [pendingPay.id]: e.target.value,
                            }))
                          }
                          className={cn(INPUT_CLASS, "tnum")}
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <button
                          type="button"
                          disabled={verifyPayment.isPending}
                          onClick={() => void handleVerifyProof(pendingPay.id)}
                          className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-4 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-4 w-4 text-gold-400" />
                          Verify &amp; Unlock
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFlaggingId(flaggingId === pendingPay.id ? null : pendingPay.id)
                          }
                          className="inline-flex h-11 cursor-pointer items-center justify-center gap-1 rounded-xl border border-crimson-600/30 bg-white px-3 text-xs font-semibold text-crimson-600 hover:bg-crimson-100"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Flag
                        </button>
                      </div>
                    </div>

                    {flaggingId === pendingPay.id && (
                      <div className="space-y-2 border-t border-navy-900/10 pt-3">
                        <input
                          type="text"
                          value={flagReason}
                          onChange={(e) => setFlagReason(e.target.value)}
                          placeholder="Reason for flagging (e.g. cropped ref number, mismatch)"
                          className={INPUT_CLASS}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setFlaggingId(null)}
                            className="min-h-11 cursor-pointer rounded-full px-4 text-xs font-semibold text-navy-500 hover:bg-white/60"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={flagPayment.isPending}
                            onClick={() => void handleFlagProof(pendingPay.id)}
                            className="min-h-11 cursor-pointer rounded-full bg-crimson-600 px-4 text-xs font-semibold text-white disabled:opacity-60"
                          >
                            Confirm Flag
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

              {/* Record F2F Payment Form */}
              <form
                onSubmit={handleRecordPaymentSubmit}
                className="space-y-4 rounded-2xl bg-mist-50 p-4 sm:p-5"
              >
                <h3 className="font-display text-base font-semibold text-navy-900">
                  Record Face-to-Face / Verified Payment
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rec-type" className="block text-xs font-semibold text-navy-900">
                      Payment Type
                    </label>
                    <select
                      id="rec-type"
                      value={payType}
                      onChange={(e) =>
                        setPayType(
                          e.target.value as "downpayment" | "installment" | "full_payment",
                        )
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="downpayment">Downpayment / Reg. Fee</option>
                      <option value="installment">Installment</option>
                      <option value="full_payment">Full Payment</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="rec-channel"
                      className="block text-xs font-semibold text-navy-900"
                    >
                      Channel
                    </label>
                    <select
                      id="rec-channel"
                      value={payChannel}
                      onChange={(e) => setPayChannel(e.target.value as ManualPaymentChannel)}
                      className={INPUT_CLASS}
                    >
                      <option value="manual_cash">Cash / Walk-In</option>
                      <option value="manual_bdo">BDO</option>
                      <option value="manual_gcash">GCash</option>
                      <option value="manual_security_bank">Security Bank</option>
                      <option value="manual_bank_transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="rec-amount"
                      className="block text-xs font-semibold text-navy-900"
                    >
                      Amount (PHP)
                    </label>
                    <input
                      id="rec-amount"
                      type="text"
                      inputMode="decimal"
                      value={payAmountPhp}
                      onChange={(e) => setPayAmountPhp(e.target.value)}
                      placeholder="5000"
                      className={cn(INPUT_CLASS, "tnum")}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="rec-ref" className="block text-xs font-semibold text-navy-900">
                      Official Receipt / Ref No.
                    </label>
                    <input
                      id="rec-ref"
                      type="text"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="OR-2026-0142"
                      className={cn(INPUT_CLASS, "tnum")}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="rec-note" className="block text-xs font-semibold text-navy-900">
                      Staff Note (Optional)
                    </label>
                    <input
                      id="rec-note"
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Paid at Davao Main Office + Pink Form completed"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                {isAdmin && enrollment.status !== "active" && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-navy-500">
                    <input
                      type="checkbox"
                      checked={overrideCapacity}
                      onChange={(e) => setOverrideCapacity(e.target.checked)}
                      className="h-4 w-4 accent-navy-900"
                    />
                    Override batch slot capacity if full (Admin Only — requires note)
                  </label>
                )}

                <button
                  type="submit"
                  disabled={recordPayment.isPending}
                  className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-navy-900 px-5 text-xs font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
                >
                  {recordPayment.isPending
                    ? "Recording Payment…"
                    : enrollment.status === "active"
                      ? "Record Verified Payment"
                      : "Record Payment & Unlock Synapse"}
                </button>
              </form>

              {/* Academic Honors & Promo Discounts */}
              <div className="space-y-4 rounded-2xl bg-mist-50 p-4 sm:p-5">
                <h3 className="font-display text-base font-semibold text-navy-900">
                  Honors &amp; Discounts
                </h3>

                {enrollment.latin_honors_claim !== "none" && (
                  <div className="space-y-3 border-b border-navy-900/10 pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-navy-900">
                        Claim: {HONORS_LABELS[enrollment.latin_honors_claim]}
                      </span>
                      <StatusBadge
                        tone={
                          enrollment.latin_honors_status === "confirmed"
                            ? "emerald"
                            : enrollment.latin_honors_status === "declined"
                              ? "crimson"
                              : "gold"
                        }
                        label={enrollment.latin_honors_status}
                      />
                    </div>
                    <input
                      type="text"
                      value={honorsNote}
                      onChange={(e) => setHonorsNote(e.target.value)}
                      placeholder="Verification note (e.g. Verified on Graduation Program)"
                      className={INPUT_CLASS}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={decideHonors.isPending}
                        onClick={() => void handleHonorsDecision("confirmed")}
                        className="min-h-11 flex-1 cursor-pointer rounded-xl bg-navy-900 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                      >
                        Confirm Honors
                      </button>
                      <button
                        type="button"
                        disabled={decideHonors.isPending}
                        onClick={() => void handleHonorsDecision("declined")}
                        className="min-h-11 flex-1 cursor-pointer rounded-xl border border-crimson-600/30 bg-white text-xs font-semibold text-crimson-600 hover:bg-crimson-100 disabled:opacity-60"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleApplyPromoDiscount} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-navy-900">
                      Apply Promotional / Manual Discount
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPromoAmountPhp("2000");
                          setPromoNote("Full payment upon enrollment (-₱2,000)");
                        }}
                        className="tnum min-h-11 cursor-pointer rounded-full bg-white px-3.5 text-xs font-semibold text-gold-600 hover:underline"
                      >
                        Full Pay -₱2k
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPromoAmountPhp("1000");
                          setPromoNote("Group enrollment 10+ students (-₱1,000)");
                        }}
                        className="tnum min-h-11 cursor-pointer rounded-full bg-white px-3.5 text-xs font-semibold text-gold-600 hover:underline"
                      >
                        Group -₱1k
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={promoAmountPhp}
                      onChange={(e) => setPromoAmountPhp(e.target.value)}
                      placeholder="Discount amount (PHP)"
                      className={cn(INPUT_CLASS, "mt-0 tnum")}
                    />
                    <input
                      type="text"
                      value={promoNote}
                      onChange={(e) => setPromoNote(e.target.value)}
                      placeholder="Reason / promo applied"
                      className={cn(INPUT_CLASS, "mt-0")}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={updateDiscount.isPending}
                    className="min-h-11 w-full cursor-pointer rounded-xl border border-navy-900/15 bg-white text-xs font-semibold text-navy-900 hover:border-gold-500 disabled:opacity-60"
                  >
                    Update Discount
                  </button>
                </form>
              </div>

              {/* Payment History + Admin-Only Void */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-semibold text-navy-900">
                  Payment Ledger ({enrollment.payments.length})
                </h3>
                {enrollment.payments.length === 0 ? (
                  <p className="rounded-xl bg-mist-50 px-4 py-4 text-xs text-navy-500">
                    No payments recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-navy-900/10 rounded-2xl bg-mist-50 px-4">
                    {enrollment.payments.map((pay) => {
                      const badge = PAY_BADGE[pay.status];
                      const isVoided = pay.status === "voided";
                      return (
                        <div key={pay.id} className="space-y-2 py-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p
                                className={cn(
                                  "tnum text-sm font-semibold",
                                  isVoided ? "text-navy-500 line-through" : "text-navy-900",
                                )}
                              >
                                {formatCentavosToPHP(pay.amount_centavos)} ·{" "}
                                {CHANNEL_LABELS[pay.channel] ?? pay.channel}
                              </p>
                              <p className="tnum text-xs text-navy-500">
                                Ref: {pay.reference_number} · {formatDateTime(pay.created_at)}
                              </p>
                              {pay.verified_by_name && (
                                <p className="text-[11px] text-navy-500">
                                  Verified by {pay.verified_by_name}
                                </p>
                              )}
                              {pay.void_reason && (
                                <p className="text-xs font-medium text-crimson-600">
                                  Voided by {pay.voided_by_name ?? "Admin"}: {pay.void_reason}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <StatusBadge tone={badge.tone} label={badge.label} />
                              {isAdmin && pay.status === "verified" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVoidingId(voidingId === pay.id ? null : pay.id)
                                  }
                                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-crimson-600 hover:bg-crimson-100"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Void
                                </button>
                              )}
                            </div>
                          </div>

                          {pay.has_receipt && pay.status !== "for_verification" && (
                            <SecureDocumentPreview
                              label="Attached Receipt"
                              urlEndpoint={`/admin/payments/${pay.id}/receipt-url`}
                            />
                          )}

                          {voidingId === pay.id && (
                            <div className="space-y-2 rounded-xl bg-white p-3">
                              <p className="text-xs font-semibold text-crimson-600">
                                Non-Destructive Void (Admin Only — Recomputes Balance)
                              </p>
                              <input
                                type="text"
                                value={voidReason}
                                onChange={(e) => setVoidReason(e.target.value)}
                                placeholder="Mandatory void reason (e.g. Duplicate OR entry)"
                                className={INPUT_CLASS}
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setVoidingId(null)}
                                  className="min-h-11 cursor-pointer rounded-full px-4 text-xs font-semibold text-navy-500 hover:bg-mist-50"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={voidPayment.isPending}
                                  onClick={() => void handleVoidPayment(pay.id)}
                                  className="min-h-11 cursor-pointer rounded-full bg-crimson-600 px-4 text-xs font-semibold text-white disabled:opacity-60"
                                >
                                  Confirm Void
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Student Registration Profile & Official Documents */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-semibold text-navy-900">
                  Student Profile &amp; Official Documents
                </h3>
                <dl className="grid gap-3 rounded-2xl bg-mist-50 p-4 text-xs sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-navy-500">Email</dt>
                    <dd className="mt-0.5 break-all font-medium text-navy-900">
                      <a
                        href={`mailto:${enrollment.email}`}
                        className="text-navy-900 underline decoration-navy-900/25 hover:text-gold-600"
                      >
                        {enrollment.email}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-navy-500">Mobile</dt>
                    <dd className="tnum mt-0.5 font-medium text-navy-900">
                      {enrollment.student_profile?.mobile_number ? (
                        <a
                          href={`tel:${enrollment.student_profile.mobile_number}`}
                          className="text-navy-900 underline decoration-navy-900/25 hover:text-gold-600"
                        >
                          {enrollment.student_profile.mobile_number}
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-navy-500">School &amp; Grad Year</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.student_profile
                        ? `${enrollment.student_profile.school_name} (${enrollment.student_profile.graduation_year})`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-navy-500">Course / Degree</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.student_profile?.course_degree ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-navy-500">Date of Birth</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.student_profile?.date_of_birth
                        ? formatLongDate(enrollment.student_profile.date_of_birth)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-navy-500">Exam / MNRC History</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.exam_attempt_status === "first_timer" ? "1st Timer" : "Repeater"}{" "}
                      · {enrollment.is_first_time_mnrc ? "1st Time MNRC" : "Returning MNRC"}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-navy-500">Complete Address</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.student_profile?.complete_address ?? "—"}
                    </dd>
                  </div>
                  {(enrollment.student_profile?.facebook_profile ||
                    enrollment.student_profile?.facebook_link) && (
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="text-navy-500">Facebook Profile</dt>
                      <dd className="mt-0.5 break-all font-medium text-navy-900">
                        {enrollment.student_profile.facebook_link ? (
                          <a
                            href={normalizeExternalUrl(enrollment.student_profile.facebook_link)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-gold-600 underline decoration-gold-600/40 hover:text-navy-900"
                          >
                            {enrollment.student_profile.facebook_profile ??
                              enrollment.student_profile.facebook_link}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          enrollment.student_profile.facebook_profile
                        )}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-navy-500">Emergency Contact</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.student_profile?.emergency_contact_name ? (
                        <>
                          {enrollment.student_profile.emergency_contact_name} (
                          {enrollment.student_profile.emergency_contact_relationship ?? "Guardian"})
                          {enrollment.student_profile.emergency_contact_number && (
                            <>
                              {" · "}
                              <a
                                href={`tel:${enrollment.student_profile.emergency_contact_number}`}
                                className="tnum text-navy-900 underline decoration-navy-900/25 hover:text-gold-600"
                              >
                                {enrollment.student_profile.emergency_contact_number}
                              </a>
                            </>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-navy-500">Referral</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">
                      {enrollment.referral_source
                        ? `${enrollment.referral_source} (${enrollment.referral_name ?? "N/A"})`
                        : "—"}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  {enrollment.student_profile?.has_id_photo && (
                    <SecureDocumentPreview
                      label="Formal 2×2 ID Photo"
                      urlEndpoint={`/admin/enrollments/${enrollment.id}/documents/id_photo/url`}
                    />
                  )}
                  {enrollment.student_profile?.has_valid_id && (
                    <SecureDocumentPreview
                      label="Valid Government-Issued ID"
                      urlEndpoint={`/admin/enrollments/${enrollment.id}/documents/valid_id/url`}
                    />
                  )}
                  {enrollment.has_signature && (
                    <SecureDocumentPreview
                      label="Handwritten Signature"
                      urlEndpoint={`/admin/enrollments/${enrollment.id}/documents/signature/url`}
                    />
                  )}
                </div>
              </div>

              {/* Admin-Only Access Control */}
              {isAdmin && (
                <form
                  onSubmit={handleUpdateAccess}
                  className="space-y-3 rounded-2xl bg-mist-50 p-4 sm:p-5"
                >
                  <h3 className="font-display text-base font-semibold text-navy-900">
                    Admin Access Control (Synapse Entitlement)
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      aria-label="Target enrollment status"
                      value={accessStatus}
                      onChange={(e) =>
                        setAccessStatus(
                          e.target.value as "active" | "suspended" | "revoked" | "completed",
                        )
                      }
                      className={cn(INPUT_CLASS, "mt-0")}
                    >
                      <option value="active">Restore / Activate Access</option>
                      <option value="suspended">Suspend Access</option>
                      <option value="revoked">Revoke Enrollment</option>
                      <option value="completed">Mark Batch Completed</option>
                    </select>
                    <input
                      type="text"
                      value={accessReason}
                      onChange={(e) => setAccessReason(e.target.value)}
                      placeholder="Mandatory reason for change"
                      className={cn(INPUT_CLASS, "mt-0")}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={updateAccess.isPending}
                    className="min-h-11 w-full cursor-pointer rounded-xl bg-navy-900 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                  >
                    Apply Access Status
                  </button>
                </form>
              )}

              {/* Recent Enrollment Audit Timeline */}
              {enrollment.recent_audit_logs.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-display text-base font-semibold text-navy-900">
                    Audit Timeline
                  </h3>
                  <ul className="divide-y divide-navy-900/10 rounded-2xl bg-mist-50 px-4 text-xs">
                    {enrollment.recent_audit_logs.map((log) => (
                      <li key={log.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-navy-900">{log.action}</span>
                          <span className="tnum text-navy-500">
                            {formatDateTime(log.created_at)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-navy-500">
                          By {log.actor_name ?? "System"}
                          {log.note ? ` · ${log.note}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
