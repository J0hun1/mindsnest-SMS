import type { ProgramCode } from "@/features/batches/types";
import type {
  EnrollmentStatus,
  ExamAttemptStatus,
  LatinHonorsClaim,
  LatinHonorsStatus,
  PaymentChannel,
  PaymentItemStatus,
  PreferredPaymentMethod,
  ReviewPhase,
  StudentEnrollmentBatch,
} from "@/features/student/types";

export type ManualPaymentChannel =
  | "manual_cash"
  | "manual_gcash"
  | "manual_bdo"
  | "manual_security_bank"
  | "manual_bank_transfer";

export type DocumentKind = "id_photo" | "valid_id" | "valid_id_back" | "signature";

export interface PaginationMeta {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface ProgramKpi {
  program: ProgramCode;
  confirmed_enrollees: number;
  total_capacity: number;
  remaining_slots: number;
}

export interface BatchKpi {
  batch_id: string;
  code: string;
  program: ProgramCode;
  name: string;
  capacity: number;
  confirmed_count: number;
  pending_count: number;
  remaining_slots: number;
  is_open_for_registration: boolean;
}

export interface DashboardKpis {
  preregistrations_today: number;
  pending_verifications: number;
  flagged_payments: number;
  confirmed_enrollees_total: number;
  by_program: ProgramKpi[];
  batches: BatchKpi[];
}

export interface AdminEnrollmentQueueItem {
  id: string;
  reference_number: string;
  user_id: string;
  full_name: string;
  email: string;
  mobile_number: string | null;
  school_name: string | null;
  course_degree: string | null;
  graduation_year: number | null;
  program: ProgramCode;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  exam_attempt_status: ExamAttemptStatus;
  is_first_time_mnrc: boolean;
  review_phase: ReviewPhase;
  preferred_payment_method: PreferredPaymentMethod;
  status: EnrollmentStatus;
  payment_status: "unpaid" | "for_verification" | "verified" | "flagged";
  latin_honors_claim: LatinHonorsClaim;
  latin_honors_status: LatinHonorsStatus;
  base_tuition_centavos: number;
  discount_centavos: number;
  net_tuition_centavos: number;
  total_paid_centavos: number;
  balance_centavos: number;
  latest_payment_id: string | null;
  latest_payment_status: PaymentItemStatus | null;
  latest_payment_reference: string | null;
  latest_payment_channel: PaymentChannel | null;
  latest_payment_amount_centavos: number | null;
  latest_payment_date: string | null;
  verified_payment_count: number;
  pending_payment_count: number;
  has_pending_receipt: boolean;
  receipt_duplicate_warning: boolean;
  has_id_photo: boolean;
  has_valid_id: boolean;
  has_valid_id_back: boolean;
  has_signature: boolean;
  created_at: string;
  approved_at: string | null;
}

export interface AdminEnrollmentListResponse {
  items: AdminEnrollmentQueueItem[];
  meta: PaginationMeta;
}

export interface AdminEnrollmentQueryParams {
  search?: string;
  program?: ProgramCode | "";
  batch_id?: string;
  payment_status?: string;
  application_status?: string;
  latin_honors_status?: string;
  sort_by?: "created_at" | "reference_number" | "balance_centavos" | "full_name";
  sort_dir?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

export interface AdminStudentProfileDetail {
  mobile_number: string;
  school_name: string;
  graduation_year: number;
  date_of_birth: string | null;
  complete_address: string | null;
  course_degree: string | null;
  facebook_profile: string | null;
  facebook_link: string | null;
  emergency_contact_name: string | null;
  emergency_contact_number: string | null;
  emergency_contact_relationship: string | null;
  has_id_photo: boolean;
  has_valid_id: boolean;
  has_valid_id_back: boolean;
}

export interface AdminPaymentItem {
  id: string;
  payment_type: "downpayment" | "installment" | "full_payment";
  channel: PaymentChannel;
  provider: "manual" | "paymongo";
  amount_centavos: number;
  reference_number: string;
  status: PaymentItemStatus;
  has_receipt: boolean;
  receipt_mime_type: string | null;
  receipt_duplicate_count: number;
  verified_by: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  flag_reason: string | null;
  voided_by: string | null;
  voided_by_name: string | null;
  voided_at: string | null;
  void_reason: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface AdminAuditLogItem {
  id: number;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  verified_by: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  note: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface AuditLogListResponse {
  items: AdminAuditLogItem[];
  meta: PaginationMeta;
}

export interface AdminEnrollmentDetail {
  id: string;
  reference_number: string;
  user_id: string;
  full_name: string;
  email: string;
  program: ProgramCode;
  exam_attempt_status: ExamAttemptStatus;
  is_first_time_mnrc: boolean;
  latin_honors_claim: LatinHonorsClaim;
  latin_honors_status: LatinHonorsStatus;
  latin_honors_note: string | null;
  latin_honors_verified_at: string | null;
  referral_source: string | null;
  referral_name: string | null;
  review_phase: ReviewPhase;
  preferred_payment_method: PreferredPaymentMethod;
  status: EnrollmentStatus;
  payment_status: "unpaid" | "for_verification" | "verified" | "flagged";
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
  student_profile: AdminStudentProfileDetail | null;
  batch: StudentEnrollmentBatch;
  payments: AdminPaymentItem[];
  recent_audit_logs: AdminAuditLogItem[];
}

export interface DocumentUrlInfo {
  url: string;
  expires_in_seconds: number;
  mime_type: string;
  duplicate_count: number;
  requires_auth_header: boolean;
}

export interface AdminBatch {
  id: string;
  code: string;
  program: ProgramCode;
  name: string;
  modality: "F2F";
  capacity: number;
  confirmed_count: number;
  pending_count: number;
  remaining_slots: number;
  tuition_centavos: number;
  min_downpayment_centavos: number;
  cum_laude_discount_centavos: number;
  magna_cum_laude_discount_centavos: number;
  summa_cum_laude_discount_centavos: number;
  start_date: string;
  end_date: string;
  access_expires_at: string;
  schedule_summary: string | null;
  is_open_for_registration: boolean;
  created_at: string;
}

export interface AdminStaffUser {
  id: string;
  email: string;
  full_name: string;
  role: "staff" | "admin";
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface AdminAnnouncement {
  id: string;
  batch_id: string | null;
  batch_code: string | null;
  program: ProgramCode | null;
  category: "schedule" | "announcement" | "reminder";
  title: string;
  body: string;
  is_pinned: boolean;
  published_at: string;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}
