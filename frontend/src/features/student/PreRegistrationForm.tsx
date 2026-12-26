import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  IdCard,
  Paperclip,
  PenLine,
  Receipt,
  ShieldCheck,
  UserSquare2,
} from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAuth } from "@/features/auth/AuthContext";
import type { PublicBatch } from "@/features/batches/types";
import { useOpenBatches } from "@/features/batches/useOpenBatches";
import { ImageUploadField } from "@/features/student/ImageUploadField";
import { useCreateEnrollment } from "@/features/student/hooks";
import {
  MNRC_HONORS_DISCOUNT_RATES,
  MNRC_PAYMENT_CHANNELS,
  MNRC_PRICING_CENTAVOS,
  MNRC_PROMO_DISCOUNTS,
  NLE_BRIDGING_META,
} from "@/features/student/mnrcPricing";
import { MNRC_PAYMENT_AGREEMENT_CLAUSES } from "@/features/student/mnrcTerms";
import type {
  LatinHonorsClaim,
  PreferredPaymentMethod,
  ReviewPhase,
  StudentEnrollment,
} from "@/features/student/types";
import { ApiError } from "@/lib/api";
import { formatLongDate } from "@/lib/dates";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const PH_MOBILE_REGEX = /^(?:\+63|63|0)9\d{9}$/;

const preRegSchema = z.object({
  batch_id: z.string().min(1, "Select your review program first."),
  exam_attempt_status: z.enum(["first_timer", "repeater"], {
    required_error: "Please select Yes or No.",
    invalid_type_error: "Please select Yes or No.",
  }),
  is_first_time_mnrc: z.boolean({
    required_error: "Please select Yes or No.",
    invalid_type_error: "Please select Yes or No.",
  }),
  full_name: z
    .string()
    .trim()
    .min(2, "Enter your full name in LAST NAME, FIRST NAME, MIDDLE INITIAL format."),
  date_of_birth: z.string().min(1, "Enter your date of birth."),
  complete_address: z
    .string()
    .trim()
    .min(5, "Enter your complete address (Barangay, City, Region)."),
  mobile_number: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s\-()]/g, ""))
    .refine((v) => PH_MOBILE_REGEX.test(v), {
      message: "Enter a valid Philippine mobile number (e.g. 09171234567).",
    }),
  course_degree: z.string().trim().min(2, "Enter your course or degree."),
  school_name: z.string().trim().min(2, "Enter the school or university you graduated from."),
  graduation_year: z.coerce
    .number({ invalid_type_error: "Enter a 4-digit graduation year." })
    .int()
    .min(1970, "Enter a valid graduation year.")
    .max(2100, "Enter a valid graduation year."),
  latin_honors_claim: z.enum([
    "none",
    "honorable_mention",
    "cum_laude",
    "magna_cum_laude",
    "summa_cum_laude",
  ]),
  referral_source: z.string().trim().min(1, "Select where you heard about us."),
  referral_name: z
    .string()
    .trim()
    .min(1, "Write the referrer's name, or write N/A if not applicable."),
  facebook_profile: z.string().trim().min(2, "Enter your Facebook profile name."),
  facebook_link: z
    .string()
    .trim()
    .min(4, "Enter your Facebook profile link (e.g. facebook.com/your.name)."),
  emergency_contact_name: z.string().trim().min(2, "Enter your parent or guardian's full name."),
  emergency_contact_number: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s\-()]/g, ""))
    .refine((v) => PH_MOBILE_REGEX.test(v), {
      message: "Enter a valid active Philippine mobile number (e.g. 09171234567).",
    }),
  emergency_contact_relationship: z
    .string()
    .trim()
    .min(2, "Specify your relationship (e.g. Mother, Father, Guardian)."),
  review_phase: z.enum([
    "full_review",
    "final_coaching",
    "bridging_only",
    "bridging_package",
  ]),
  preferred_payment_method: z.enum(["cash", "bdo", "gcash", "security_bank"]),
  initial_payment_amount_php: z.string().optional(),
  initial_payment_reference: z.string().trim().max(128).optional(),
  terms_accepted: z.literal(true, {
    errorMap: () => ({
      message: "You must certify that you have read and agreed to the Payment Agreement & Terms.",
    }),
  }),
  dpa_consent_accepted: z.literal(true, {
    errorMap: () => ({
      message: "You must accept the Data Privacy Act (RA 10173) notice to proceed.",
    }),
  }),
});

type PreRegFormValues = z.infer<typeof preRegSchema>;

const HONORS_OPTIONS: Array<{ value: LatinHonorsClaim; label: string; rateLabel: string }> = [
  { value: "none", label: "None", rateLabel: "Standard rate" },
  { value: "honorable_mention", label: "Honorable Mention", rateLabel: "10% discount" },
  { value: "cum_laude", label: "Cum Laude", rateLabel: "20% discount" },
  { value: "magna_cum_laude", label: "Magna Cum Laude", rateLabel: "30% discount" },
  { value: "summa_cum_laude", label: "Summa Cum Laude", rateLabel: "50% discount" },
];

const REFERRAL_SOURCES = [
  "Facebook Page (MNRC - Davao)",
  "Friend / MNRC Alumni Referral",
  "School Orientation / Campus Visit",
  "Walk-in / Inquiry at Main Office",
  "Google / Website",
  "Other",
];

const PAYMENT_METHODS: Array<{ value: PreferredPaymentMethod; label: string }> = [
  { value: "cash", label: "CASH / WALK-IN" },
  { value: "bdo", label: "BDO" },
  { value: "gcash", label: "GCASH" },
  { value: "security_bank", label: "SECURITY BANK" },
];

const INPUT_CLASS =
  "mt-1.5 h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 text-base text-navy-900 placeholder:text-navy-500/60 transition duration-150 focus:border-gold-500 sm:text-[15px]";

const LABEL_CLASS = "block text-[13px] font-semibold leading-[18px] text-navy-900";
const HELPER_CLASS = "mt-1.5 text-xs leading-relaxed text-navy-500";
const ERROR_CLASS = "mt-1 text-xs font-medium text-crimson-600";

function cleanBatchTitle(name: string): string {
  return name.replace(/\s*[—–-]?\s*Batch\s+\d+\s*\(Face-to-Face\)/gi, "").trim();
}

function handleUppercaseChange(
  e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
): void {
  const start = e.target.selectionStart;
  const end = e.target.selectionEnd;
  const upper = e.target.value.toUpperCase();
  if (e.target.value !== upper) {
    e.target.value = upper;
    if (start !== null && end !== null) {
      e.target.setSelectionRange(start, end);
    }
  }
}

function getExamQuestion(program: "PNLE" | "RTLE"): string {
  return program === "PNLE"
    ? "Taking the Nurse Licensure Exam (NLE) for the 1st time?"
    : "Taking the Licensure Exam for Respiratory Therapists (LERT) for the 1st time?";
}

interface PreRegistrationFormProps {
  initialBatchId?: string | null;
  enrolledBatchIds: string[];
  onSuccess: (created: StudentEnrollment) => void;
  onCancel?: () => void;
}

const DRAFT_STORAGE_PREFIX = "mnrc:prereg-draft-v2:";

function readDraft(storageKey: string | null): Partial<PreRegFormValues> | null {
  if (!storageKey) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PreRegFormValues>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeDraft(storageKey: string | null, values: Partial<PreRegFormValues>): void {
  if (!storageKey) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(values));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function clearDraft(storageKey: string | null): void {
  if (!storageKey) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage failures
  }
}

export function PreRegistrationForm({
  initialBatchId,
  enrolledBatchIds,
  onSuccess,
  onCancel,
}: PreRegistrationFormProps) {
  const { user } = useAuth();
  const draftKey = user?.id ? `${DRAFT_STORAGE_PREFIX}${user.id}` : null;
  const savedDraft = readDraft(draftKey);

  const [restoredDraft, setRestoredDraft] = useState<boolean>(
    Boolean(savedDraft && Object.keys(savedDraft).length > 0),
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState<string | null>(null);

  const [idPhotoFile, setIdPhotoFile] = useState<File | null>(null);
  const [validIdFile, setValidIdFile] = useState<File | null>(null);
  const [validIdBackFile, setValidIdBackFile] = useState<File | null>(null);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [paymentProofFile, setPaymentProofFile] = useState<File | null>(null);
  const [fileErrors, setFileErrors] = useState<{
    idPhoto?: string;
    validId?: string;
    signature?: string;
    paymentProof?: string;
  }>({});

  const batchesQuery = useOpenBatches();
  const createMutation = useCreateEnrollment();

  const baseDefaults: Partial<PreRegFormValues> = {
    batch_id: initialBatchId ?? "",
    exam_attempt_status: undefined,
    is_first_time_mnrc: undefined,
    full_name: (user?.full_name ?? "").toUpperCase(),
    date_of_birth: user?.student_profile?.date_of_birth ?? "",
    complete_address: (user?.student_profile?.complete_address ?? "").toUpperCase(),
    mobile_number: user?.student_profile?.mobile_number ?? "",
    course_degree: (user?.student_profile?.course_degree ?? "").toUpperCase(),
    school_name: (user?.student_profile?.school_name ?? "").toUpperCase(),
    graduation_year: user?.student_profile?.graduation_year ?? new Date().getFullYear(),
    latin_honors_claim: "none",
    referral_source: "",
    referral_name: "",
    facebook_profile: (user?.student_profile?.facebook_profile ?? "").toUpperCase(),
    facebook_link: user?.student_profile?.facebook_link ?? "",
    emergency_contact_name: (user?.student_profile?.emergency_contact_name ?? "").toUpperCase(),
    emergency_contact_number: user?.student_profile?.emergency_contact_number ?? "",
    emergency_contact_relationship: (
      user?.student_profile?.emergency_contact_relationship ?? ""
    ).toUpperCase(),
    review_phase: "full_review",
    preferred_payment_method: "cash",
    initial_payment_amount_php: "",
    initial_payment_reference: "",
  };

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<PreRegFormValues>({
    resolver: zodResolver(preRegSchema),
    defaultValues: {
      ...baseDefaults,
      ...(savedDraft ?? {}),
      batch_id: initialBatchId || savedDraft?.batch_id || "",
    },
  });

  // Auto-save form answers to localStorage so network drops or refreshes never lose progress
  useEffect(() => {
    const subscription = watch((currentValues) => {
      writeDraft(draftKey, currentValues as Partial<PreRegFormValues>);
    });
    return () => subscription.unsubscribe();
  }, [draftKey, watch]);

  const selectedBatchId = watch("batch_id");
  const selectedAttempt = watch("exam_attempt_status");
  const isFirstTimeMnrc = watch("is_first_time_mnrc");
  const selectedHonors = watch("latin_honors_claim");
  const selectedReviewPhase = watch("review_phase");
  const selectedPaymentMethod = watch("preferred_payment_method");

  const availableBatches: PublicBatch[] = batchesQuery.data ?? [];
  const selectedBatch = availableBatches.find((b) => b.id === selectedBatchId);

  useEffect(() => {
    if (!selectedBatchId && initialBatchId) {
      setValue("batch_id", initialBatchId, { shouldValidate: true });
    }
  }, [initialBatchId, selectedBatchId, setValue]);

  // Reset bridging phase if student switches from Nursing (PNLE) to Respiratory Therapy (RTLE)
  useEffect(() => {
    if (
      selectedBatch &&
      selectedBatch.program !== "PNLE" &&
      (selectedReviewPhase === "bridging_only" || selectedReviewPhase === "bridging_package")
    ) {
      setValue("review_phase", "full_review", { shouldValidate: true });
    }
  }, [selectedBatch, selectedReviewPhase, setValue]);

  const handleCopyAccount = async (accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopiedAccount(accountNumber);
      window.setTimeout(() => setCopiedAccount(null), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const getHonorsDiscountPreview = (batch: PublicBatch, claim: LatinHonorsClaim): number => {
    if (claim === "honorable_mention") {
      return Math.round(batch.tuition_centavos * MNRC_HONORS_DISCOUNT_RATES.honorable_mention);
    }
    if (claim === "cum_laude") return batch.cum_laude_discount_centavos;
    if (claim === "magna_cum_laude") return batch.magna_cum_laude_discount_centavos;
    if (claim === "summa_cum_laude") return batch.summa_cum_laude_discount_centavos;
    return 0;
  };

  const reviewPhaseOptions: Array<{
    value: ReviewPhase;
    label: string;
    priceCentavos: number;
    caption: string;
  }> = [
    {
      value: "full_review",
      label: "FULL REVIEW PROGRAM",
      priceCentavos: selectedBatch?.tuition_centavos ?? MNRC_PRICING_CENTAVOS.fullTuition,
      caption: "Full package; Final Coaching included",
    },
    {
      value: "final_coaching",
      label: "FINAL COACHING ONLY",
      priceCentavos: MNRC_PRICING_CENTAVOS.finalCoachingOnly,
      caption: "One-time payment; pre-board drills & final coaching",
    },
    ...(selectedBatch?.program === "PNLE"
      ? [
          {
            value: "bridging_only" as const,
            label: "NLE BRIDGING PROGRAM",
            priceCentavos: MNRC_PRICING_CENTAVOS.bridgingOnly,
            caption: NLE_BRIDGING_META.dateRange,
          },
          {
            value: "bridging_package" as const,
            label: "BRIDGING + REINFORCEMENT + FINAL COACHING",
            priceCentavos: MNRC_PRICING_CENTAVOS.bridgingPackage,
            caption: `Includes ${NLE_BRIDGING_META.title}`,
          },
        ]
      : []),
  ];

  const onSubmit = async (values: PreRegFormValues) => {
    setServerError(null);

    const nextFileErrors: typeof fileErrors = {};
    if (!idPhotoFile) {
      nextFileErrors.idPhoto = "Please upload your formal 2x2 ID photo.";
    }
    if (!validIdFile) {
      nextFileErrors.validId =
        "Please upload a clear photo of the front of your valid government-issued ID.";
    }
    if (!signatureFile) {
      nextFileErrors.signature =
        "Please upload a clear photo or scan of your handwritten signature.";
    }
    if (values.preferred_payment_method !== "cash" && !paymentProofFile) {
      nextFileErrors.paymentProof =
        "Please upload your GCash or Bank Transfer proof of payment (or switch to CASH / WALK-IN).";
    }

    if (Object.keys(nextFileErrors).length > 0) {
      setFileErrors(nextFileErrors);
      setServerError("Please attach all required image uploads before submitting.");
      return;
    }
    setFileErrors({});

    let amountCentavos: number | undefined;
    if (
      values.preferred_payment_method !== "cash" &&
      values.initial_payment_amount_php?.trim()
    ) {
      const parsedPhp = Number(values.initial_payment_amount_php.replace(/,/g, ""));
      if (Number.isFinite(parsedPhp) && parsedPhp > 0) {
        amountCentavos = Math.round(parsedPhp * 100);
      }
    }

    try {
      const created = await createMutation.mutateAsync({
        payload: {
          batch_id: values.batch_id,
          full_name: values.full_name.trim().toUpperCase(),
          date_of_birth: values.date_of_birth,
          complete_address: values.complete_address.trim().toUpperCase(),
          mobile_number: values.mobile_number,
          course_degree: values.course_degree.trim().toUpperCase(),
          school_name: values.school_name.trim().toUpperCase(),
          graduation_year: values.graduation_year,
          exam_attempt_status: values.exam_attempt_status,
          is_first_time_mnrc: values.is_first_time_mnrc,
          latin_honors_claim: values.latin_honors_claim,
          referral_source: values.referral_source,
          referral_name: values.referral_name.trim().toUpperCase(),
          facebook_profile: values.facebook_profile.trim().toUpperCase(),
          facebook_link: values.facebook_link.trim(),
          emergency_contact_name: values.emergency_contact_name.trim().toUpperCase(),
          emergency_contact_number: values.emergency_contact_number,
          emergency_contact_relationship: values.emergency_contact_relationship
            .trim()
            .toUpperCase(),
          review_phase: values.review_phase,
          preferred_payment_method: values.preferred_payment_method,
          initial_payment_amount_centavos: amountCentavos,
          initial_payment_reference:
            values.preferred_payment_method !== "cash" && values.initial_payment_reference
              ? values.initial_payment_reference.trim().toUpperCase()
              : undefined,
          terms_accepted: true,
          dpa_consent_accepted: true,
          dpa_consent_version: "v1.0",
        },
        idPhoto: idPhotoFile!,
        validId: validIdFile!,
        validIdBack: validIdBackFile,
        signature: signatureFile!,
        paymentProof: values.preferred_payment_method !== "cash" ? paymentProofFile : null,
      });
      clearDraft(draftKey);
      onSuccess(created);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError(
          "Connection interrupted. Your answers are saved — please tap Submit again once your internet returns.",
        );
      }
    }
  };

  const handleClearSavedDraft = () => {
    clearDraft(draftKey);
    setRestoredDraft(false);
    reset(baseDefaults);
    setIdPhotoFile(null);
    setValidIdFile(null);
    setValidIdBackFile(null);
    setSignatureFile(null);
    setPaymentProofFile(null);
    setFileErrors({});
    setServerError(null);
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="surface-card animate-surface mx-auto max-w-[840px] rounded-[20px] p-5 sm:p-8 lg:p-10"
    >
      {/* Form Title Bar */}
      <div className="flex flex-col justify-between gap-3 border-b border-navy-900/10 pb-6 sm:flex-row sm:items-center">
        <h1 className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-navy-900 sm:text-[32px]">
          Pre-Registration Form
        </h1>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-navy-900/15 px-5 text-sm font-medium text-navy-900 transition duration-150 hover:border-navy-900"
          >
            Back to My Enrollment
          </button>
        )}
      </div>

      {restoredDraft && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-mist-50 px-4 py-3 text-xs text-navy-500">
          <span>
            Your previous answers were automatically restored. Re-attach your image uploads
            before submitting.
          </span>
          <button
            type="button"
            onClick={handleClearSavedDraft}
            className="cursor-pointer font-semibold text-gold-600 hover:underline"
          >
            Clear saved draft
          </button>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="mt-6 rounded-xl bg-crimson-100 px-4 py-3 text-sm font-medium text-crimson-600"
        >
          {serverError}
        </div>
      )}

      {/* =====================================================================
          SECTION I — SELECT YOUR REVIEW PROGRAM
         ===================================================================== */}
      <section className="mt-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
            I. Select Your Review Program
          </h2>
          {selectedBatch && (
            <button
              type="button"
              onClick={() => setValue("batch_id", "", { shouldValidate: true })}
              className="cursor-pointer text-xs font-semibold text-gold-600 hover:underline"
            >
              Change program
            </button>
          )}
        </div>

        <input type="hidden" {...register("batch_id")} />

        <div className="grid gap-4 sm:grid-cols-2">
          {batchesQuery.isLoading && (
            <>
              <Skeleton className="h-36 w-full rounded-2xl" />
              <Skeleton className="h-36 w-full rounded-2xl" />
            </>
          )}

          {batchesQuery.isSuccess && availableBatches.length === 0 && (
            <div className="col-span-full rounded-2xl bg-mist-50 px-5 py-8 text-center text-sm text-navy-500">
              No open review programs are currently available.
            </div>
          )}

          {availableBatches.map((batch) => {
            const isAlreadyEnrolled = enrolledBatchIds.includes(batch.id);
            const isFull = batch.remaining_slots <= 0;
            const disabled = isAlreadyEnrolled || isFull;
            const isSelected = selectedBatchId === batch.id;
            const isDimmedBySelection = Boolean(selectedBatchId) && !isSelected;

            return (
              <button
                key={batch.id}
                type="button"
                disabled={disabled}
                onClick={() => setValue("batch_id", batch.id, { shouldValidate: true })}
                className={cn(
                  "flex w-full flex-col justify-between rounded-2xl border p-5 text-left transition duration-200",
                  disabled
                    ? "cursor-not-allowed border-mist-200 bg-mist-50 opacity-55"
                    : isSelected
                      ? "cursor-pointer border-gold-500 bg-gold-100/35 ring-1 ring-gold-500"
                      : isDimmedBySelection
                        ? "cursor-pointer border-navy-900/10 bg-mist-50/70 opacity-40 blur-[1.5px] hover:opacity-85 hover:blur-none"
                        : "cursor-pointer border-navy-900/10 bg-white hover:border-gold-400",
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-lg font-semibold leading-snug text-navy-900">
                      {cleanBatchTitle(batch.name)}
                    </h3>

                    {isAlreadyEnrolled ? (
                      <StatusBadge tone="navy" label="Registered" withDot={false} />
                    ) : isFull ? (
                      <StatusBadge tone="crimson" label="Full" />
                    ) : (
                      <span
                        className={cn(
                          "tnum shrink-0 text-xs font-semibold",
                          isSelected ? "text-gold-600" : "text-navy-500",
                        )}
                      >
                        {batch.remaining_slots} slots left
                      </span>
                    )}
                  </div>

                  <p className="mt-2 flex items-start gap-1.5 text-xs text-navy-500">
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
                </div>

                <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 border-t border-navy-900/10 pt-3">
                  <span className="text-xs text-navy-500">
                    Full Tuition{" "}
                    <strong className="tnum font-semibold text-navy-900">
                      {formatCentavosToPHP(batch.tuition_centavos)}
                    </strong>
                  </span>
                  <span className="text-xs text-navy-500">
                    Downpayment{" "}
                    <strong className="tnum font-semibold text-gold-600">
                      {formatCentavosToPHP(batch.min_downpayment_centavos)}
                    </strong>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {errors.batch_id && <p className={ERROR_CLASS}>{errors.batch_id.message}</p>}

        {/* Program-Specific Screening Questions */}
        {selectedBatch && (
          <div className="grid gap-5 rounded-2xl bg-mist-50 p-5 sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-3">
              <p className={LABEL_CLASS}>
                {getExamQuestion(selectedBatch.program)}
                <span className="ml-1 text-crimson-600">*</span>
              </p>
              <div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { value: "first_timer", label: "Yes" },
                      { value: "repeater", label: "No" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setValue("exam_attempt_status", opt.value, { shouldValidate: true })
                      }
                      className={cn(
                        "h-11 cursor-pointer rounded-xl border px-3 text-sm font-semibold transition duration-150",
                        selectedAttempt === opt.value
                          ? "border-navy-900 bg-navy-900 text-white"
                          : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {errors.exam_attempt_status && (
                  <p className={ERROR_CLASS}>{errors.exam_attempt_status.message}</p>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3">
              <p className={LABEL_CLASS}>
                First time MNRC Reviewee?<span className="ml-1 text-crimson-600">*</span>
              </p>
              <div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { value: true, label: "Yes" },
                      { value: false, label: "No" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() =>
                        setValue("is_first_time_mnrc", opt.value, { shouldValidate: true })
                      }
                      className={cn(
                        "h-11 cursor-pointer rounded-xl border px-3 text-sm font-semibold transition duration-150",
                        isFirstTimeMnrc === opt.value
                          ? "border-navy-900 bg-navy-900 text-white"
                          : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {errors.is_first_time_mnrc && (
                  <p className={ERROR_CLASS}>{errors.is_first_time_mnrc.message}</p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* =====================================================================
          SECTION II — PERSONAL, ACADEMIC & IDENTIFICATION
         ===================================================================== */}
      <section className="mt-10 border-t border-navy-900/10 pt-8">
        <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
          II. Student Information
        </h2>

        {/* Sub-group 1: Personal & Contact Details */}
        <div className="mt-6 grid gap-x-5 gap-y-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="full_name" className={LABEL_CLASS}>
              FULL NAME (LAST NAME, FIRST NAME, MIDDLE INITIAL)
              <span className="ml-1 text-crimson-600">*</span>
            </label>
            <input
              id="full_name"
              type="text"
              autoComplete="name"
              placeholder="DELA CRUZ, JUAN B."
              className={cn(INPUT_CLASS, "uppercase")}
              {...register("full_name", {
                onChange: handleUppercaseChange,
              })}
            />
            <p className={HELPER_CLASS}>
              Please write in CAPITAL LETTERS. Ex: (DELA CRUZ, JUAN B.)
            </p>
            {errors.full_name && <p className={ERROR_CLASS}>{errors.full_name.message}</p>}
          </div>

          <div>
            <label htmlFor="date_of_birth" className={LABEL_CLASS}>
              Date of Birth<span className="ml-1 text-crimson-600">*</span>
            </label>
            <input
              id="date_of_birth"
              type="date"
              className={cn(INPUT_CLASS, "tnum")}
              {...register("date_of_birth")}
            />
            {errors.date_of_birth && (
              <p className={ERROR_CLASS}>{errors.date_of_birth.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="mobile_number" className={LABEL_CLASS}>
              Active Mobile Number<span className="ml-1 text-crimson-600">*</span>
            </label>
            <input
              id="mobile_number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0917 123 4567"
              className={cn(INPUT_CLASS, "tnum")}
              {...register("mobile_number")}
            />
            {errors.mobile_number && (
              <p className={ERROR_CLASS}>{errors.mobile_number.message}</p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="google_email" className={LABEL_CLASS}>
              Verified Email Address (Google)
            </label>
            <input
              id="google_email"
              type="email"
              value={user?.email ?? ""}
              readOnly
              disabled
              className="mt-1.5 h-11 w-full cursor-not-allowed rounded-xl border border-mist-200 bg-mist-100 px-3.5 text-base text-navy-500 sm:text-[15px]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="complete_address" className={LABEL_CLASS}>
              Complete Address<span className="ml-1 text-crimson-600">*</span>
            </label>
            <textarea
              id="complete_address"
              rows={2}
              placeholder="House/Unit No., Street, Barangay, City/Municipality, Province, Region"
              className="mt-1.5 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base uppercase text-navy-900 placeholder:normal-case placeholder:text-navy-500/60 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("complete_address", {
                onChange: handleUppercaseChange,
              })}
            />
            <p className={HELPER_CLASS}>Include Barangay, City/Municipality, and Region.</p>
            {errors.complete_address && (
              <p className={ERROR_CLASS}>{errors.complete_address.message}</p>
            )}
          </div>
        </div>

        {/* Sub-group 2: Academic Background & Latin Honors */}
        <div className="mt-7 border-t border-navy-900/10 pt-6">
          <h3 className="font-display text-base font-semibold text-navy-900">
            Academic Background
          </h3>

          <div className="mt-4 grid gap-x-5 gap-y-5 sm:grid-cols-2">
            <div>
              <label htmlFor="course_degree" className={LABEL_CLASS}>
                Course / Degree<span className="ml-1 text-crimson-600">*</span>
              </label>
              <input
                id="course_degree"
                type="text"
                placeholder="e.g. BS Nursing / BS Respiratory Therapy"
                className={cn(INPUT_CLASS, "uppercase placeholder:normal-case")}
                {...register("course_degree", {
                  onChange: handleUppercaseChange,
                })}
              />
              {errors.course_degree && (
                <p className={ERROR_CLASS}>{errors.course_degree.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="graduation_year" className={LABEL_CLASS}>
                Graduation Year<span className="ml-1 text-crimson-600">*</span>
              </label>
              <input
                id="graduation_year"
                type="number"
                inputMode="numeric"
                min={1970}
                max={2100}
                className={cn(INPUT_CLASS, "tnum")}
                {...register("graduation_year")}
              />
              {errors.graduation_year && (
                <p className={ERROR_CLASS}>{errors.graduation_year.message}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="school_name" className={LABEL_CLASS}>
                School / University Graduated From
                <span className="ml-1 text-crimson-600">*</span>
              </label>
              <input
                id="school_name"
                type="text"
                placeholder="e.g. Ateneo de Davao University, San Pedro College"
                className={cn(INPUT_CLASS, "uppercase placeholder:normal-case")}
                {...register("school_name", {
                  onChange: handleUppercaseChange,
                })}
              />
              {errors.school_name && <p className={ERROR_CLASS}>{errors.school_name.message}</p>}
            </div>

            <div className="sm:col-span-2">
              <p className={LABEL_CLASS}>Academic Honors Discount Claim (Optional)</p>
              <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {HONORS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setValue("latin_honors_claim", opt.value, { shouldValidate: true })
                    }
                    className={cn(
                      "flex min-h-[52px] cursor-pointer flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition duration-150",
                      selectedHonors === opt.value
                        ? "border-gold-500 bg-gold-100 text-gold-600"
                        : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                    )}
                  >
                    <span className="text-xs font-semibold sm:text-[13px]">{opt.label}</span>
                    <span
                      className={cn(
                        "tnum text-[11px]",
                        selectedHonors === opt.value ? "text-gold-600/90" : "text-navy-500",
                      )}
                    >
                      {opt.rateLabel}
                    </span>
                  </button>
                ))}
              </div>
              <p className={HELPER_CLASS}>
                {selectedBatch && selectedHonors !== "none" ? (
                  <>
                    Eligible discount on Full Tuition upon offline verification:{" "}
                    <strong className="tnum text-gold-600">
                      {formatCentavosToPHP(
                        getHonorsDiscountPreview(selectedBatch, selectedHonors),
                      )}
                    </strong>
                    .
                  </>
                ) : (
                  "Starts as Pending and is verified offline against your graduation program."
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Sub-group 3: Referral & Facebook Profile */}
        <div className="mt-7 border-t border-navy-900/10 pt-6">
          <h3 className="font-display text-base font-semibold text-navy-900">
            Referral &amp; Social Profile
          </h3>

          <div className="mt-4 grid gap-x-5 gap-y-5 sm:grid-cols-2">
            <div>
              <label htmlFor="referral_source" className={LABEL_CLASS}>
                Where did you hear about us?<span className="ml-1 text-crimson-600">*</span>
              </label>
              <select
                id="referral_source"
                className={INPUT_CLASS}
                {...register("referral_source")}
              >
                <option value="">Select an option</option>
                {REFERRAL_SOURCES.map((source) => (
                  <option key={source} value={source}>
                    {source}
                  </option>
                ))}
              </select>
              {errors.referral_source && (
                <p className={ERROR_CLASS}>{errors.referral_source.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="referral_name" className={LABEL_CLASS}>
                Referred By (Friend / MNRC Alumni)
                <span className="ml-1 text-crimson-600">*</span>
              </label>
              <input
                id="referral_name"
                type="text"
                placeholder="Full Name or N/A"
                className={cn(INPUT_CLASS, "uppercase placeholder:normal-case")}
                {...register("referral_name", {
                  onChange: handleUppercaseChange,
                })}
              />
              <p className={HELPER_CLASS}>
                Write the referrer&apos;s name, or write N/A if not referred.
              </p>
              {errors.referral_name && (
                <p className={ERROR_CLASS}>{errors.referral_name.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="facebook_profile" className={LABEL_CLASS}>
                Facebook Profile Name<span className="ml-1 text-crimson-600">*</span>
              </label>
              <input
                id="facebook_profile"
                type="text"
                placeholder="Juan Dela Cruz"
                className={cn(INPUT_CLASS, "uppercase placeholder:normal-case")}
                {...register("facebook_profile", {
                  onChange: handleUppercaseChange,
                })}
              />
              {errors.facebook_profile && (
                <p className={ERROR_CLASS}>{errors.facebook_profile.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="facebook_link" className={LABEL_CLASS}>
                Facebook Profile Link<span className="ml-1 text-crimson-600">*</span>
              </label>
              <input
                id="facebook_link"
                type="url"
                inputMode="url"
                placeholder="https://facebook.com/juandelacruz"
                className={INPUT_CLASS}
                {...register("facebook_link")}
              />
              {errors.facebook_link && (
                <p className={ERROR_CLASS}>{errors.facebook_link.message}</p>
              )}
            </div>
          </div>
        </div>

        {/* Sub-group 4: Identification Uploads */}
        <div className="mt-7 border-t border-navy-900/10 pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="font-display text-base font-semibold text-navy-900">
              Identity Documents
            </h3>
            <span className="text-xs text-navy-500">JPG, PNG, or WebP · Max 10 MB each</span>
          </div>

          <div className="mt-4 divide-y divide-navy-900/10 rounded-2xl bg-mist-50">
            {/* Document 1: Formal 2×2 ID Photo */}
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0 sm:max-w-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <UserSquare2 className="h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
                  <p className="text-sm font-semibold text-navy-900">
                    Formal 2×2 ID Photo<span className="ml-1 text-crimson-600">*</span>
                  </p>
                  {idPhotoFile && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Attached
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-navy-500">
                  Attach a recent, clear formal 2×2 ID photo with a plain background.
                </p>
              </div>

              <div className="w-full shrink-0 sm:w-[296px]">
                <ImageUploadField
                  label="Formal 2×2 ID Photo"
                  hideHeader
                  previewAspect="square"
                  icon={UserSquare2}
                  actionLabel="Upload 2×2 Photo"
                  actionHint="Plain background · Square"
                  file={idPhotoFile}
                  onChange={(f) => {
                    setIdPhotoFile(f);
                    setFileErrors((prev) => ({ ...prev, idPhoto: undefined }));
                  }}
                  error={fileErrors.idPhoto}
                  required
                />
              </div>
            </div>

            {/* Document 2: Valid Government-Issued ID (Front Required + Back Optional) */}
            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IdCard className="h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
                  <p className="text-sm font-semibold text-navy-900">
                    Valid Government-Issued ID<span className="ml-1 text-crimson-600">*</span>
                  </p>
                </div>
                {validIdFile && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {validIdBackFile ? "Front & Back attached" : "Front attached"}
                  </span>
                )}
              </div>

              <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-navy-500">
                {"Please attach a clear and readable copy of any valid government-issued ID.\nThis will be used solely for registration and official record purposes."}
              </p>

              <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                <ImageUploadField
                  variant="slot"
                  label="Front Side"
                  badgeText="Required"
                  previewAspect="landscape"
                  icon={IdCard}
                  actionLabel="Upload Front"
                  actionHint="Photo & personal details"
                  file={validIdFile}
                  onChange={(f) => {
                    setValidIdFile(f);
                    setFileErrors((prev) => ({ ...prev, validId: undefined }));
                  }}
                  error={fileErrors.validId}
                  required
                />

                <ImageUploadField
                  variant="slot"
                  label="Back Side"
                  badgeText="Optional"
                  previewAspect="landscape"
                  icon={IdCard}
                  actionLabel="Upload Back"
                  actionHint="Skip if using a Passport"
                  file={validIdBackFile}
                  onChange={setValidIdBackFile}
                />
              </div>

              <p className="mt-3 text-xs leading-relaxed text-navy-500">
                Attach both front and back for two-sided IDs (National ID, Driver&apos;s License,
                UMID, PRC). Skip Back if using a Passport.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          EMERGENCY CONTACT (PARENT / GUARDIAN)
         ===================================================================== */}
      <section className="mt-10 border-t border-navy-900/10 pt-8">
        <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
          In Case of Emergency
        </h2>
        <p className="mt-1 text-[13px] text-navy-500">
          Parent&apos;s / Guardian&apos;s Contact Details
        </p>

        <div className="mt-5 grid gap-x-5 gap-y-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="emergency_contact_name" className={LABEL_CLASS}>
              Name of Parent / Guardian<span className="ml-1 text-crimson-600">*</span>
            </label>
            <input
              id="emergency_contact_name"
              type="text"
              placeholder="Full Name"
              className={cn(INPUT_CLASS, "uppercase placeholder:normal-case")}
              {...register("emergency_contact_name", {
                onChange: handleUppercaseChange,
              })}
            />
            {errors.emergency_contact_name && (
              <p className={ERROR_CLASS}>{errors.emergency_contact_name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="emergency_contact_number" className={LABEL_CLASS}>
              Active Contact Number<span className="ml-1 text-crimson-600">*</span>
            </label>
            <input
              id="emergency_contact_number"
              type="tel"
              inputMode="tel"
              placeholder="0917 123 4567"
              className={cn(INPUT_CLASS, "tnum")}
              {...register("emergency_contact_number")}
            />
            {errors.emergency_contact_number && (
              <p className={ERROR_CLASS}>{errors.emergency_contact_number.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="emergency_contact_relationship" className={LABEL_CLASS}>
              Relationship<span className="ml-1 text-crimson-600">*</span>
            </label>
            <input
              id="emergency_contact_relationship"
              type="text"
              placeholder="e.g. Mother, Father, Guardian"
              className={cn(INPUT_CLASS, "uppercase placeholder:normal-case")}
              {...register("emergency_contact_relationship", {
                onChange: handleUppercaseChange,
              })}
            />
            {errors.emergency_contact_relationship && (
              <p className={ERROR_CLASS}>{errors.emergency_contact_relationship.message}</p>
            )}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION III — PAYMENT AGREEMENT AND TERMS & CONDITIONS
         ===================================================================== */}
      <section className="mt-10 border-t border-navy-900/10 pt-8 space-y-5">
        <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
          III. Payment Agreement and Terms &amp; Conditions
        </h2>

        <div className="max-h-64 space-y-4 overflow-y-auto rounded-2xl bg-mist-50 p-5 text-[13px] leading-relaxed text-navy-500">
          {MNRC_PAYMENT_AGREEMENT_CLAUSES.map((clause) => (
            <div key={clause.heading}>
              <p className="font-semibold text-navy-900">{clause.heading}</p>
              <p className="mt-1">{clause.body}</p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-mist-50 p-4 sm:p-5">
          <ImageUploadField
            label="Handwritten Signature"
            description="Please attach a clear photo or scanned copy of your handwritten signature on a white background."
            icon={PenLine}
            previewAspect="landscape"
            actionLabel="Upload Handwritten Signature"
            actionHint="Clear photo or scan on white paper · Max 10 MB"
            file={signatureFile}
            onChange={(f) => {
              setSignatureFile(f);
              setFileErrors((prev) => ({ ...prev, signature: undefined }));
            }}
            error={fileErrors.signature}
            required
          />
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl bg-mist-50 p-4">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-mist-200 accent-navy-900"
              {...register("terms_accepted")}
            />
            <span className="text-[13px] leading-relaxed text-navy-900">
              I certify that I have read, understood, and agreed to all the terms and conditions
              stated above.
            </span>
          </label>
          {errors.terms_accepted && (
            <p className={ERROR_CLASS}>{errors.terms_accepted.message}</p>
          )}
        </div>
      </section>

      {/* =====================================================================
          SECTION IV — REVIEW PROGRAM FEE
         ===================================================================== */}
      <section className="mt-10 border-t border-navy-900/10 pt-8 space-y-6">
        <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
          IV. Review Program Fee
        </h2>

        {/* Official Fee Schedule & Discounts */}
        <div className="space-y-4 rounded-2xl bg-mist-50 p-5 text-[13px] leading-relaxed text-navy-500">
          <p className="font-semibold text-navy-900">
            To secure your slot, please pay the Downpayment of{" "}
            <span className="tnum text-gold-600">
              {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.registrationFee)}
            </span>
            .
          </p>

          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-navy-500">Downpayment</dt>
              <dd className="tnum mt-0.5 text-base font-semibold text-gold-600">
                {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.registrationFee)}
              </dd>
              <p className="text-xs text-navy-500">Deductible and Non-Refundable</p>
            </div>
            <div>
              <dt className="text-xs text-navy-500">Full Tuition Fee</dt>
              <dd className="tnum mt-0.5 text-base font-semibold text-navy-900">
                {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.fullTuition)}
              </dd>
              <p className="text-xs text-navy-500">Full Package; Final Coaching Included</p>
            </div>
            <div>
              <dt className="text-xs text-navy-500">Final Coaching Only</dt>
              <dd className="tnum mt-0.5 text-base font-semibold text-navy-900">
                {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.finalCoachingOnly)}
              </dd>
              <p className="text-xs text-navy-500">One-Time Payment</p>
            </div>
          </dl>

          {(!selectedBatch || selectedBatch.program === "PNLE") && (
            <div className="border-t border-navy-900/10 pt-3.5">
              <p className="font-semibold text-navy-900">
                {NLE_BRIDGING_META.title} ({NLE_BRIDGING_META.dateRange})
              </p>
              <ul className="tnum mt-1.5 space-y-1 text-xs">
                <li>
                  Bridging Only:{" "}
                  <strong className="text-navy-900">
                    {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.bridgingOnly)}
                  </strong>
                </li>
                <li>
                  Bridging + Reinforcement + Final Coaching:{" "}
                  <strong className="text-navy-900">
                    {formatCentavosToPHP(MNRC_PRICING_CENTAVOS.bridgingPackage)}
                  </strong>
                </li>
              </ul>
            </div>
          )}

          <div className="border-t border-navy-900/10 pt-3.5">
            <p className="font-semibold text-navy-900">Available Discounts</p>
            <ul className="mt-1.5 space-y-1 text-xs">
              {MNRC_PROMO_DISCOUNTS.map((item) => (
                <li key={item.label}>
                  <strong className="text-navy-900">{item.label}:</strong> {item.detail}
                </li>
              ))}
              <li className="tnum">
                <strong className="text-navy-900">Academic Honors:</strong> 10% Honorable
                Mention · 20% Cum Laude · 30% Magna Cum Laude · 50% Summa Cum Laude
              </li>
            </ul>
            <p className="mt-2.5 text-xs text-navy-500">
              The payment schedule will be provided during the review. No hidden and additional
              charges.
            </p>
          </div>
        </div>

        {/* Official Payment Channels */}
        <div className="rounded-2xl bg-mist-50 p-5 text-[13px]">
          <p className="font-semibold text-navy-900">Official Payment Channels</p>
          <div className="mt-3 divide-y divide-navy-900/10">
            {MNRC_PAYMENT_CHANNELS.map((channel) => (
              <div
                key={channel.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-navy-900">{channel.bankLabel}</p>
                  <p className="text-xs text-navy-500">{channel.accountName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyAccount(channel.accountNumber)}
                  className="tnum inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-navy-900 transition duration-150 hover:text-gold-600"
                >
                  {channel.accountNumber}
                  {copiedAccount === channel.accountNumber ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-gold-500" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Official Payment Instructions */}
        <div className="space-y-4 rounded-2xl bg-mist-50 p-5 text-[13px] leading-relaxed text-navy-500">
          <p className="font-semibold text-navy-900">Payment Instructions</p>

          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="font-semibold text-navy-900">For GCash / Bank Transfer Payment:</p>
              <ol className="mt-1.5 list-decimal space-y-1.5 pl-4">
                <li>
                  Complete your payment and upload a screenshot of your proof of payment in the
                  field below.
                </li>
                <li>
                  Also, send a screenshot of your proof of payment to our official Facebook Page:{" "}
                  <strong className="text-navy-900">MNRC - Davao</strong> for confirmation and
                  validation.
                </li>
                <li>
                  After completing this Pre-Registration Form, please proceed at{" "}
                  <strong className="text-navy-900">MNRC - Davao Main Office</strong> to
                  complete the Pink Form.
                </li>
              </ol>
              <p className="mt-2.5 flex items-start gap-1.5 text-xs font-medium text-gold-600">
                <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Please ensure that the screenshot is clear and includes all transaction
                  details.
                </span>
              </p>
            </div>

            <div>
              <p className="font-semibold text-navy-900">For Cash Payment:</p>
              <ol className="mt-1.5 list-decimal space-y-1.5 pl-4">
                <li>If paying in cash, no file upload is required.</li>
                <li>
                  After completing this Pre-Registration Form, please proceed at{" "}
                  <strong className="text-navy-900">MNRC - Davao Main Office</strong> to pay
                  your Downpayment and complete the Pink Form.
                </li>
              </ol>
            </div>
          </div>

          <p className="border-t border-navy-900/10 pt-3.5 text-xs font-semibold text-navy-900">
            Please NOTE that enrollment is deemed official only upon receipt of payment by MNRC
            - Davao and completion of the Pink Form.
          </p>
        </div>

        {/* Review Phase to Avail */}
        <div>
          <p className={LABEL_CLASS}>
            Review Phase to Avail<span className="ml-1 text-crimson-600">*</span>
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {reviewPhaseOptions.map((phase) => (
              <button
                key={phase.value}
                type="button"
                onClick={() => setValue("review_phase", phase.value, { shouldValidate: true })}
                className={cn(
                  "flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition duration-150",
                  selectedReviewPhase === phase.value
                    ? "border-navy-900 bg-navy-900 text-white"
                    : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold tracking-wide sm:text-[13px]">{phase.label}</p>
                  <span
                    className={cn(
                      "tnum shrink-0 text-xs font-bold",
                      selectedReviewPhase === phase.value ? "text-gold-300" : "text-gold-600",
                    )}
                  >
                    {formatCentavosToPHP(phase.priceCentavos)}
                  </span>
                </div>
                <p
                  className={cn(
                    "mt-1 text-xs",
                    selectedReviewPhase === phase.value ? "text-white/75" : "text-navy-500",
                  )}
                >
                  {phase.caption}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Payment Method */}
        <div>
          <p className={LABEL_CLASS}>
            Payment Method<span className="ml-1 text-crimson-600">*</span>
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {PAYMENT_METHODS.map((method) => (
              <button
                key={method.value}
                type="button"
                onClick={() => {
                  setValue("preferred_payment_method", method.value, { shouldValidate: true });
                  if (method.value === "cash") {
                    setFileErrors((prev) => ({ ...prev, paymentProof: undefined }));
                  }
                }}
                className={cn(
                  "h-11 cursor-pointer rounded-xl border px-3 text-xs font-bold tracking-wide transition duration-150",
                  selectedPaymentMethod === method.value
                    ? "border-gold-500 bg-gold-100 text-gold-600"
                    : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                )}
              >
                {method.label}
              </button>
            ))}
          </div>
        </div>

        {/* Conditional Proof of Payment */}
        {selectedPaymentMethod === "cash" ? (
          <div className="rounded-xl bg-mist-50 px-4 py-3.5 text-xs leading-relaxed text-navy-500">
            <strong className="text-navy-900">CASH / WALK-IN selected:</strong> If paying in
            CASH, please disregard the proof of payment upload and proceed to MNRC - Davao Main
            Office to settle your Downpayment and complete the Pink Form.
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
              <div>
                <label htmlFor="initial_payment_amount_php" className={LABEL_CLASS}>
                  Amount Paid (PHP)
                </label>
                <input
                  id="initial_payment_amount_php"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 5000"
                  className={cn(INPUT_CLASS, "tnum")}
                  {...register("initial_payment_amount_php")}
                />
              </div>

              <div>
                <label htmlFor="initial_payment_reference" className={LABEL_CLASS}>
                  Transaction Reference Number
                </label>
                <input
                  id="initial_payment_reference"
                  type="text"
                  placeholder="GCash / BDO / Security Bank Ref No."
                  className={cn(INPUT_CLASS, "tnum uppercase placeholder:normal-case")}
                  {...register("initial_payment_reference", {
                    onChange: handleUppercaseChange,
                  })}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-mist-50 p-4 sm:p-5">
              <ImageUploadField
                label="Proof of Payment"
                description={
                  "Kindly upload your GCash / Bank Transfer proof of payment below. Please also send a copy to our official Facebook Page (MNRC – Davao) for confirmation and validation.\nFile Name Format: Last Name, First Name · If paying in CASH, please disregard this step."
                }
                icon={Receipt}
                previewAspect="landscape"
                actionLabel="Upload Proof of Payment"
                actionHint="GCash, BDO, or Security Bank screenshot · Max 10 MB"
                file={paymentProofFile}
                onChange={(f) => {
                  setPaymentProofFile(f);
                  setFileErrors((prev) => ({ ...prev, paymentProof: undefined }));
                }}
                error={fileErrors.paymentProof}
                required
              />
            </div>
          </div>
        )}
      </section>

      {/* =====================================================================
          DATA PRIVACY ACT (RA 10173)
         ===================================================================== */}
      <section className="mt-10 border-t border-navy-900/10 pt-8 space-y-4">
        <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
          Data Privacy Act
        </h2>

        <div className="space-y-2.5 rounded-2xl bg-mist-50 p-5 text-[13px] leading-relaxed text-navy-500">
          <p>
            Republic Act No. 10173, otherwise known as the Data Privacy Act of 2012, is a law
            that seeks to protect all forms of information, be it private, personal, or
            sensitive. It is meant to cover both natural and juridical persons involved in the
            processing of personal information.
          </p>
          <p>
            We are committed to complying with the Data Privacy Act of 2012 by implementing
            appropriate safeguards to protect your privacy and ensure that your personal
            information is kept safe and secure.
          </p>
          <p className="font-medium text-navy-900">
            All information submitted to us will be treated with strict confidentiality.
          </p>
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl bg-mist-50 p-4">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-mist-200 accent-navy-900"
              {...register("dpa_consent_accepted")}
            />
            <span className="text-[13px] leading-relaxed text-navy-900">
              I have read the Data Privacy Act (RA 10173) notice and consent to the confidential
              processing of my registration information by Mind&apos;s Nest Review Center – Davao.
            </span>
          </label>
          {errors.dpa_consent_accepted && (
            <p className={ERROR_CLASS}>{errors.dpa_consent_accepted.message}</p>
          )}
        </div>

        <div className="flex flex-col items-stretch justify-between gap-4 pt-3 sm:flex-row sm:items-center">
          <p className="flex items-center gap-2 text-xs text-navy-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-gold-500" />
            Generates your official MNRC reference number immediately upon submission.
          </p>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-navy-900 px-7 py-3 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {createMutation.isPending
              ? "Submitting Pre-Registration…"
              : "Submit Pre-Registration"}
            <ArrowRight className="h-4 w-4 text-gold-400" />
          </button>
        </div>
      </section>
    </form>
  );
}
