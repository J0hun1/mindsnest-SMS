import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Calendar, Check, MapPin, ShieldCheck, Users } from "lucide-react";

import { useAuth } from "@/features/auth/AuthContext";
import type { ProgramCode, PublicBatch } from "@/features/batches/types";
import { useOpenBatches } from "@/features/batches/useOpenBatches";
import { useCreateEnrollment } from "@/features/student/hooks";
import type { LatinHonorsClaim, StudentEnrollment } from "@/features/student/types";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ApiError } from "@/lib/api";
import { formatLongDate } from "@/lib/dates";
import { formatCentavosToPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

const PH_MOBILE_REGEX = /^(?:\+63|63|0)9\d{9}$/;

const preRegSchema = z.object({
  batch_id: z.string().min(1, "Select an open Face-to-Face batch."),
  full_name: z.string().trim().min(2, "Enter your official full name for PRC records."),
  mobile_number: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s\-()]/g, ""))
    .refine((v) => PH_MOBILE_REGEX.test(v), {
      message: "Use a valid Philippine mobile number (e.g. 09171234567).",
    }),
  school_name: z.string().trim().min(2, "Enter the school or university you graduated from."),
  graduation_year: z.coerce
    .number({ invalid_type_error: "Enter a 4-digit graduation year." })
    .int()
    .min(1970, "Enter a valid graduation year.")
    .max(2100, "Enter a valid graduation year."),
  exam_attempt_status: z.enum(["first_timer", "repeater"]),
  latin_honors_claim: z.enum([
    "none",
    "cum_laude",
    "magna_cum_laude",
    "summa_cum_laude",
  ]),
  dpa_consent_accepted: z.literal(true, {
    errorMap: () => ({
      message: "You must accept the Data Privacy Act (RA 10173) notice to pre-register.",
    }),
  }),
});

type PreRegFormValues = z.infer<typeof preRegSchema>;

const HONORS_OPTIONS: Array<{ value: LatinHonorsClaim; label: string }> = [
  { value: "none", label: "None" },
  { value: "cum_laude", label: "Cum Laude" },
  { value: "magna_cum_laude", label: "Magna Cum Laude" },
  { value: "summa_cum_laude", label: "Summa Cum Laude" },
];

interface PreRegistrationFormProps {
  initialBatchId?: string | null;
  enrolledBatchIds: string[];
  onSuccess: (created: StudentEnrollment) => void;
  onCancel?: () => void;
}

export function PreRegistrationForm({
  initialBatchId,
  enrolledBatchIds,
  onSuccess,
  onCancel,
}: PreRegistrationFormProps) {
  const { user } = useAuth();
  const [programFilter, setProgramFilter] = useState<ProgramCode | "ALL">("ALL");
  const [serverError, setServerError] = useState<string | null>(null);

  const batchesQuery = useOpenBatches();
  const createMutation = useCreateEnrollment();

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<PreRegFormValues>({
    resolver: zodResolver(preRegSchema),
    defaultValues: {
      batch_id: initialBatchId ?? "",
      full_name: user?.full_name ?? "",
      mobile_number: user?.student_profile?.mobile_number ?? "",
      school_name: user?.student_profile?.school_name ?? "",
      graduation_year: user?.student_profile?.graduation_year ?? new Date().getFullYear(),
      exam_attempt_status: "first_timer",
      latin_honors_claim: "none",
    },
  });

  const selectedBatchId = watch("batch_id");
  const selectedAttempt = watch("exam_attempt_status");
  const selectedHonors = watch("latin_honors_claim");

  const availableBatches: PublicBatch[] = (batchesQuery.data ?? []).filter(
    (b) => programFilter === "ALL" || b.program === programFilter,
  );

  const selectedBatch = (batchesQuery.data ?? []).find((b) => b.id === selectedBatchId);

  useEffect(() => {
    if (!selectedBatchId && initialBatchId) {
      setValue("batch_id", initialBatchId, { shouldValidate: true });
    }
  }, [initialBatchId, selectedBatchId, setValue]);

  const getHonorsDiscountPreview = (batch: PublicBatch, claim: LatinHonorsClaim): number => {
    if (claim === "cum_laude") return batch.cum_laude_discount_centavos;
    if (claim === "magna_cum_laude") return batch.magna_cum_laude_discount_centavos;
    if (claim === "summa_cum_laude") return batch.summa_cum_laude_discount_centavos;
    return 0;
  };

  const onSubmit = async (values: PreRegFormValues) => {
    setServerError(null);
    try {
      const created = await createMutation.mutateAsync({
        ...values,
        dpa_consent_accepted: true,
        dpa_consent_version: "v1.0",
      });
      onSuccess(created);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError("Unable to submit your pre-registration right now. Please try again.");
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="surface-card animate-surface rounded-[20px] p-5 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-3 border-b border-navy-900/10 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-navy-900 sm:text-[32px]">
            Face-to-Face Pre-Registration
          </h1>
          <p className="mt-1.5 max-w-2xl text-[15px] leading-[22px] text-navy-500">
            Reserve your seat at Mind&apos;s Nest Review Center Davao. No TOR, diploma, or
            School ID upload is needed.
          </p>
        </div>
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

      {serverError && (
        <div
          role="alert"
          className="mt-6 rounded-xl bg-crimson-100 px-4 py-3 text-sm font-medium text-crimson-600"
        >
          {serverError}
        </div>
      )}

      {/* Step A: Target Program & Open F2F Batch */}
      <section className="mt-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy-900">
              Select Your F2F Review Batch
            </h2>
            <p className="mt-0.5 text-[13px] text-navy-500">
              Only open Face-to-Face batches with remaining capacity are eligible.
            </p>
          </div>

          <div className="inline-flex self-start rounded-full bg-mist-100 p-1">
            {(["ALL", "PNLE", "RTLE"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setProgramFilter(code)}
                className={cn(
                  "min-h-9 cursor-pointer rounded-full px-3.5 text-xs font-semibold transition duration-150",
                  programFilter === code
                    ? "bg-navy-900 text-white"
                    : "text-navy-500 hover:text-navy-900",
                )}
              >
                {code === "ALL" ? "All Programs" : code}
              </button>
            ))}
          </div>
        </div>

        <input type="hidden" {...register("batch_id")} />

        <div className="mt-4 grid gap-3.5 md:grid-cols-2">
          {batchesQuery.isLoading && (
            <>
              <Skeleton className="h-44 w-full" />
              <Skeleton className="h-44 w-full" />
            </>
          )}

          {batchesQuery.isSuccess && availableBatches.length === 0 && (
            <div className="col-span-full rounded-2xl bg-mist-50 px-5 py-8 text-center text-sm text-navy-500">
              No open Face-to-Face batches found for this program filter.
            </div>
          )}

          {availableBatches.map((batch) => {
            const isAlreadyEnrolled = enrolledBatchIds.includes(batch.id);
            const isFull = batch.remaining_slots <= 0;
            const disabled = isAlreadyEnrolled || isFull;
            const isSelected = selectedBatchId === batch.id;

            return (
              <button
                key={batch.id}
                type="button"
                disabled={disabled}
                onClick={() => setValue("batch_id", batch.id, { shouldValidate: true })}
                className={cn(
                  "group relative flex w-full flex-col rounded-2xl border p-5 text-left transition duration-150",
                  disabled
                    ? "cursor-not-allowed border-mist-200 bg-mist-50 opacity-65"
                    : isSelected
                      ? "cursor-pointer border-gold-500 bg-gold-100/40 ring-1 ring-gold-500"
                      : "cursor-pointer border-navy-900/10 bg-white hover:border-gold-400",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge tone="navy" label={`${batch.program} · F2F`} withDot={false} />
                    <span className="tnum text-xs font-medium text-navy-500">{batch.code}</span>
                  </div>

                  {isAlreadyEnrolled ? (
                    <StatusBadge tone="emerald" label="Already Registered" />
                  ) : isFull ? (
                    <StatusBadge tone="crimson" label="Batch Full" />
                  ) : isSelected ? (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy-900 text-gold-400">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  ) : (
                    <span className="tnum inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <Users className="h-3.5 w-3.5" />
                      {batch.remaining_slots} left
                    </span>
                  )}
                </div>

                <h3 className="mt-3 font-display text-base font-semibold leading-snug text-navy-900">
                  {batch.name}
                </h3>

                <div className="mt-2.5 space-y-1 text-xs text-navy-500">
                  <p className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-gold-500" />
                    {formatLongDate(batch.start_date)} – {formatLongDate(batch.end_date)}
                  </p>
                  {batch.schedule_summary && (
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-gold-500" />
                      {batch.schedule_summary}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 border-t border-navy-900/10 pt-3">
                  <div>
                    <span className="text-[11px] font-medium text-navy-500">Tuition </span>
                    <span className="tnum text-sm font-semibold text-navy-900">
                      {formatCentavosToPHP(batch.tuition_centavos)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-medium text-navy-500">Min. DP </span>
                    <span className="tnum text-sm font-semibold text-gold-600">
                      {formatCentavosToPHP(batch.min_downpayment_centavos)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {errors.batch_id && (
          <p className="mt-2 text-xs font-medium text-crimson-600">{errors.batch_id.message}</p>
        )}
      </section>

      {/* Step B: Student Details */}
      <section className="mt-10 border-t border-navy-900/10 pt-8">
        <h2 className="font-display text-lg font-semibold text-navy-900">
          Student &amp; Academic Details
        </h2>
        <p className="mt-0.5 text-[13px] text-navy-500">
          Ensure your name matches your official school and PRC records.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="full_name" className="block text-[13px] font-semibold text-navy-900">
              Official Full Name
            </label>
            <input
              id="full_name"
              type="text"
              autoComplete="name"
              placeholder="Maria Clara Santos"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base text-navy-900 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("full_name")}
            />
            {errors.full_name && (
              <p className="mt-1 text-xs font-medium text-crimson-600">
                {errors.full_name.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="google_email" className="block text-[13px] font-semibold text-navy-900">
              Verified Email (Google)
            </label>
            <input
              id="google_email"
              type="email"
              value={user?.email ?? ""}
              readOnly
              disabled
              className="mt-1.5 min-h-11 w-full cursor-not-allowed rounded-xl border border-mist-200 bg-mist-100 px-3.5 py-2.5 text-base text-navy-500 sm:text-[15px]"
            />
          </div>

          <div>
            <label
              htmlFor="mobile_number"
              className="block text-[13px] font-semibold text-navy-900"
            >
              Mobile Number (PH)
            </label>
            <input
              id="mobile_number"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0917 123 4567"
              className="tnum mt-1.5 min-h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base text-navy-900 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("mobile_number")}
            />
            {errors.mobile_number && (
              <p className="mt-1 text-xs font-medium text-crimson-600">
                {errors.mobile_number.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="graduation_year"
              className="block text-[13px] font-semibold text-navy-900"
            >
              Graduation Year
            </label>
            <input
              id="graduation_year"
              type="number"
              inputMode="numeric"
              min={1970}
              max={2100}
              className="tnum mt-1.5 min-h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base text-navy-900 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("graduation_year")}
            />
            {errors.graduation_year && (
              <p className="mt-1 text-xs font-medium text-crimson-600">
                {errors.graduation_year.message}
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="school_name" className="block text-[13px] font-semibold text-navy-900">
              School / University Graduated From
            </label>
            <input
              id="school_name"
              type="text"
              placeholder="e.g. Ateneo de Davao University, San Pedro College, Brokenshire College"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base text-navy-900 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("school_name")}
            />
            {errors.school_name && (
              <p className="mt-1 text-xs font-medium text-crimson-600">
                {errors.school_name.message}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Step C: Exam Attempt & Optional Latin Honors Claim */}
      <section className="mt-10 border-t border-navy-900/10 pt-8">
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-navy-900">
              Licensure Exam Attempt
            </h2>
            <p className="mt-0.5 text-[13px] text-navy-500">
              Helps our review faculty tailor coaching and mock-board pacing.
            </p>
            <div className="mt-3.5 grid grid-cols-2 gap-3">
              {(
                [
                  { value: "first_timer", label: "First-Timer" },
                  { value: "repeater", label: "Repeater" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setValue("exam_attempt_status", opt.value, { shouldValidate: true })
                  }
                  className={cn(
                    "min-h-11 cursor-pointer rounded-xl border px-4 py-2.5 text-sm font-semibold transition duration-150",
                    selectedAttempt === opt.value
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-display text-lg font-semibold text-navy-900">
              Latin Honors Discount Claim (Optional)
            </h2>
            <p className="mt-0.5 text-[13px] text-navy-500">
              Starts as Pending and is verified offline against your graduation program.
            </p>
            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              {HONORS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setValue("latin_honors_claim", opt.value, { shouldValidate: true })
                  }
                  className={cn(
                    "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition duration-150 sm:text-sm",
                    selectedHonors === opt.value
                      ? "border-gold-500 bg-gold-100 text-gold-600"
                      : "border-mist-200 bg-white text-navy-900 hover:border-gold-400",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {selectedBatch && selectedHonors !== "none" && (
              <p className="tnum mt-2.5 text-xs text-gold-600">
                Eligible discount upon offline verification:{" "}
                <strong>
                  {formatCentavosToPHP(getHonorsDiscountPreview(selectedBatch, selectedHonors))}
                </strong>
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Step D: RA 10173 Data Privacy Act Consent */}
      <section className="mt-10 border-t border-navy-900/10 pt-8">
        <label className="flex cursor-pointer items-start gap-3.5 rounded-2xl bg-mist-50 p-4 sm:p-5">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-mist-200 accent-navy-900"
            {...register("dpa_consent_accepted")}
          />
          <span className="text-[13px] leading-relaxed text-navy-500">
            <strong className="font-semibold text-navy-900">
              Data Privacy Act of 2012 (RA 10173) Consent:
            </strong>{" "}
            I authorize Mind&apos;s Nest Review Center Davao to collect and process my enrollment
            information solely for Face-to-Face batch registration, tuition ledger tracking,
            review schedules, and Synapse Adaptive Review Platform access provisioning.
          </span>
        </label>
        {errors.dpa_consent_accepted && (
          <p className="mt-2 text-xs font-medium text-crimson-600">
            {errors.dpa_consent_accepted.message}
          </p>
        )}

        <div className="mt-6 flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-center">
          <p className="flex items-center gap-2 text-xs text-navy-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-gold-500" />
            Generates your official MNRC reference number immediately.
          </p>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-navy-900 px-7 py-3 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {createMutation.isPending
              ? "Generating Reference Number…"
              : "Complete Pre-Registration"}
            <ArrowRight className="h-4 w-4 text-gold-400" />
          </button>
        </div>
      </section>
    </form>
  );
}
