import type { ProgramCode } from "@/features/batches/types";

export type ExamAttemptStatus = "first_timer" | "repeater";
export type LatinHonorsClaim =
  | "none"
  | "honorable_mention"
  | "cum_laude"
  | "magna_cum_laude"
  | "summa_cum_laude";
export type LatinHonorsStatus = "not_applicable" | "pending" | "confirmed" | "declined";
export type ReviewPhase =
  | "full_review"
  | "final_coaching"
  | "bridging_only"
  | "bridging_package";
export type PreferredPaymentMethod = "cash" | "bdo" | "gcash" | "security_bank";
export type EnrollmentStatus =
  | "pending"
  | "incomplete"
  | "active"
  | "suspended"
  | "revoked"
  | "completed";
export type PaymentSummaryStatus =
  | "unpaid"
  | "for_verification"
  | "verified"
  | "flagged";
export type PaymentItemStatus =
  | "for_verification"
  | "verified"
  | "flagged"
  | "voided"
  | "rejected"
  | "expired";
export type PaymentChannel =
  | "manual_gcash"
  | "manual_bank_transfer"
  | "manual_cash"
  | "manual_bdo"
  | "manual_security_bank"
  | "paymongo_gcash"
  | "paymongo_maya"
  | "paymongo_qrph";

export interface StudentPayment {
  id: string;
  payment_type: "downpayment" | "installment" | "full_payment";
  channel: PaymentChannel;
  amount_centavos: number;
  reference_number: string;
  status: PaymentItemStatus;
  verified_at: string | null;
  flag_reason: string | null;
  void_reason: string | null;
  voided_at: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface StudentEnrollmentBatch {
  id: string;
  code: string;
  program: ProgramCode;
  name: string;
  modality: "F2F";
  start_date: string;
  end_date: string;
  schedule_summary: string | null;
  min_downpayment_centavos: number;
  access_expires_at: string;
}

export interface StudentEnrollment {
  id: string;
  reference_number: string;
  program: ProgramCode;
  exam_attempt_status: ExamAttemptStatus;
  is_first_time_mnrc: boolean;
  latin_honors_claim: LatinHonorsClaim;
  latin_honors_status: LatinHonorsStatus;
  latin_honors_note: string | null;
  referral_source: string | null;
  referral_name: string | null;
  review_phase: ReviewPhase;
  preferred_payment_method: PreferredPaymentMethod;
  status: EnrollmentStatus;
  payment_status: PaymentSummaryStatus;
  base_tuition_centavos: number;
  discount_centavos: number;
  net_tuition_centavos: number;
  total_paid_centavos: number;
  balance_centavos: number;
  access_expires_at: string;
  approved_at: string | null;
  status_reason: string | null;
  terms_accepted_at: string | null;
  has_signature: boolean;
  dpa_consent_at: string;
  dpa_consent_version: string;
  created_at: string;
  synapse_url: string | null;
  batch: StudentEnrollmentBatch;
  payments: StudentPayment[];
}

export interface PreRegistrationPayload {
  batch_id: string;
  full_name: string;
  date_of_birth: string;
  complete_address: string;
  mobile_number: string;
  course_degree: string;
  school_name: string;
  graduation_year: number;
  exam_attempt_status: ExamAttemptStatus;
  is_first_time_mnrc: boolean;
  latin_honors_claim: LatinHonorsClaim;
  referral_source: string;
  referral_name: string;
  facebook_profile: string;
  facebook_link: string;
  emergency_contact_name: string;
  emergency_contact_number: string;
  emergency_contact_relationship: string;
  review_phase: ReviewPhase;
  preferred_payment_method: PreferredPaymentMethod;
  initial_payment_amount_centavos?: number;
  initial_payment_reference?: string;
  terms_accepted: true;
  dpa_consent_accepted: true;
  dpa_consent_version: string;
}

export interface PreRegistrationSubmission {
  payload: PreRegistrationPayload;
  idPhoto: File;
  validId: File;
  validIdBack?: File | null;
  signature: File;
  paymentProof?: File | null;
}

export interface StudentAnnouncement {
  id: string;
  batch_id: string | null;
  program: ProgramCode | null;
  category: "schedule" | "announcement" | "reminder";
  title: string;
  body: string;
  is_pinned: boolean;
  published_at: string;
}
