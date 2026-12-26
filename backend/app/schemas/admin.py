from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.student import EnrollmentBatchSummaryOut

ProgramCode = Literal["PNLE", "RTLE"]
ExamAttemptStatus = Literal["first_timer", "repeater"]
LatinHonorsClaim = Literal[
    "none",
    "honorable_mention",
    "cum_laude",
    "magna_cum_laude",
    "summa_cum_laude",
]
LatinHonorsStatus = Literal["not_applicable", "pending", "confirmed", "declined"]
ReviewPhase = Literal["full_review", "final_coaching", "bridging_only", "bridging_package"]
PreferredPaymentMethod = Literal["cash", "bdo", "gcash", "security_bank"]
PaymentType = Literal["downpayment", "installment", "full_payment"]
PaymentChannel = Literal[
    "manual_gcash",
    "manual_bank_transfer",
    "manual_cash",
    "manual_bdo",
    "manual_security_bank",
    "paymongo_gcash",
    "paymongo_maya",
    "paymongo_qrph",
]
PaymentItemStatus = Literal[
    "for_verification", "verified", "flagged", "voided", "rejected", "expired"
]
EnrollmentStatus = Literal["pending", "incomplete", "active", "suspended", "revoked", "completed"]
PaymentSummaryStatus = Literal["unpaid", "for_verification", "verified", "flagged"]
ManualPaymentChannel = Literal[
    "manual_cash",
    "manual_gcash",
    "manual_bdo",
    "manual_security_bank",
    "manual_bank_transfer",
]
DocumentKind = Literal["id_photo", "valid_id", "valid_id_back", "signature"]
AdminRole = Literal["staff", "admin"]
AnnouncementCategory = Literal["schedule", "announcement", "reminder"]
AccessTargetStatus = Literal["active", "suspended", "revoked", "completed"]


class PaginationMeta(BaseModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


# ---------------------------------------------------------------------------
# KPIs
# ---------------------------------------------------------------------------


class ProgramKpiOut(BaseModel):
    program: ProgramCode
    confirmed_enrollees: int
    total_capacity: int
    remaining_slots: int


class BatchKpiOut(BaseModel):
    batch_id: UUID
    code: str
    program: ProgramCode
    name: str
    capacity: int
    confirmed_count: int
    pending_count: int
    remaining_slots: int
    is_open_for_registration: bool


class DashboardKpisOut(BaseModel):
    preregistrations_today: int
    pending_verifications: int
    flagged_payments: int
    confirmed_enrollees_total: int
    by_program: list[ProgramKpiOut]
    batches: list[BatchKpiOut]


# ---------------------------------------------------------------------------
# Enrollment Queue & Detail
# ---------------------------------------------------------------------------


class AdminEnrollmentQueueItemOut(BaseModel):
    id: UUID
    reference_number: str
    user_id: UUID
    full_name: str
    email: str
    mobile_number: str | None
    school_name: str | None
    course_degree: str | None
    graduation_year: int | None
    program: ProgramCode
    batch_id: UUID
    batch_code: str
    batch_name: str
    exam_attempt_status: ExamAttemptStatus
    is_first_time_mnrc: bool
    review_phase: ReviewPhase
    preferred_payment_method: PreferredPaymentMethod
    status: EnrollmentStatus
    payment_status: PaymentSummaryStatus
    latin_honors_claim: LatinHonorsClaim
    latin_honors_status: LatinHonorsStatus
    base_tuition_centavos: int
    discount_centavos: int
    net_tuition_centavos: int
    total_paid_centavos: int
    balance_centavos: int
    latest_payment_id: UUID | None
    latest_payment_status: PaymentItemStatus | None
    latest_payment_reference: str | None
    latest_payment_channel: PaymentChannel | None
    latest_payment_amount_centavos: int | None
    latest_payment_date: datetime | None
    verified_payment_count: int
    pending_payment_count: int
    has_pending_receipt: bool
    receipt_duplicate_warning: bool
    has_id_photo: bool
    has_valid_id: bool
    has_valid_id_back: bool
    has_signature: bool
    created_at: datetime
    approved_at: datetime | None


class AdminEnrollmentListOut(BaseModel):
    items: list[AdminEnrollmentQueueItemOut]
    meta: PaginationMeta


class AdminStudentProfileDetailOut(BaseModel):
    mobile_number: str
    school_name: str
    graduation_year: int
    date_of_birth: date | None
    complete_address: str | None
    course_degree: str | None
    facebook_profile: str | None
    facebook_link: str | None
    emergency_contact_name: str | None
    emergency_contact_number: str | None
    emergency_contact_relationship: str | None
    has_id_photo: bool
    has_valid_id: bool
    has_valid_id_back: bool


class AdminPaymentOut(BaseModel):
    id: UUID
    payment_type: PaymentType
    channel: PaymentChannel
    provider: Literal["manual", "paymongo"]
    amount_centavos: int
    reference_number: str
    status: PaymentItemStatus
    has_receipt: bool
    receipt_mime_type: str | None
    receipt_duplicate_count: int
    verified_by: UUID | None
    verified_by_name: str | None
    verified_at: datetime | None
    flag_reason: str | None
    voided_by: UUID | None
    voided_by_name: str | None
    voided_at: datetime | None
    void_reason: str | None
    paid_at: datetime | None
    created_at: datetime


class AdminAuditLogOut(BaseModel):
    id: int
    actor_user_id: UUID | None
    actor_name: str | None
    actor_email: str | None
    actor_role: str | None
    action: str
    entity_type: str
    entity_id: UUID | None
    verified_by: UUID | None
    verified_by_name: str | None
    verified_at: datetime | None
    before_state: dict[str, Any] | None
    after_state: dict[str, Any] | None
    note: str | None
    ip_address: str | None
    user_agent: str | None
    created_at: datetime


class AuditLogListOut(BaseModel):
    items: list[AdminAuditLogOut]
    meta: PaginationMeta


class AdminEnrollmentDetailOut(BaseModel):
    id: UUID
    reference_number: str
    user_id: UUID
    full_name: str
    email: str
    program: ProgramCode
    exam_attempt_status: ExamAttemptStatus
    is_first_time_mnrc: bool
    latin_honors_claim: LatinHonorsClaim
    latin_honors_status: LatinHonorsStatus
    latin_honors_note: str | None
    latin_honors_verified_at: datetime | None
    referral_source: str | None
    referral_name: str | None
    review_phase: ReviewPhase
    preferred_payment_method: PreferredPaymentMethod
    status: EnrollmentStatus
    payment_status: PaymentSummaryStatus
    base_tuition_centavos: int
    discount_centavos: int
    net_tuition_centavos: int
    total_paid_centavos: int
    balance_centavos: int
    access_expires_at: datetime
    approved_at: datetime | None
    status_reason: str | None
    terms_accepted_at: datetime | None
    has_signature: bool
    dpa_consent_at: datetime
    dpa_consent_version: str
    created_at: datetime
    synapse_url: str | None
    student_profile: AdminStudentProfileDetailOut | None
    batch: EnrollmentBatchSummaryOut
    payments: list[AdminPaymentOut]
    recent_audit_logs: list[AdminAuditLogOut]


class DocumentUrlOut(BaseModel):
    url: str
    expires_in_seconds: int
    mime_type: str
    duplicate_count: int = 0
    requires_auth_header: bool = False


# ---------------------------------------------------------------------------
# Financial & Access Mutation Requests
# ---------------------------------------------------------------------------


class RecordPaymentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    payment_type: PaymentType
    channel: ManualPaymentChannel
    amount_centavos: int = Field(gt=0, le=50_000_000)
    reference_number: str = Field(min_length=2, max_length=128)
    note: str | None = Field(default=None, max_length=500)
    override_capacity: bool = False

    @field_validator("reference_number")
    @classmethod
    def _clean_ref(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Reference number / Official Receipt number is required.")
        return cleaned

    @field_validator("note")
    @classmethod
    def _clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class VerifyPaymentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    verified_amount_centavos: int | None = Field(default=None, gt=0, le=50_000_000)
    note: str | None = Field(default=None, max_length=500)
    override_capacity: bool = False

    @field_validator("note")
    @classmethod
    def _clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class FlagPaymentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    flag_reason: str = Field(min_length=5, max_length=500)

    @field_validator("flag_reason")
    @classmethod
    def _clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Please provide a clear flag reason (at least 5 characters).")
        return cleaned


class VoidPaymentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    void_reason: str = Field(min_length=5, max_length=500)

    @field_validator("void_reason")
    @classmethod
    def _clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("A mandatory void reason (at least 5 characters) is required.")
        return cleaned


class LatinHonorsDecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["confirmed", "declined"]
    discount_centavos: int | None = Field(default=None, ge=0, le=50_000_000)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("note")
    @classmethod
    def _clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class EnrollmentDiscountUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    discount_centavos: int = Field(ge=0, le=50_000_000)
    note: str = Field(min_length=3, max_length=500)

    @field_validator("note")
    @classmethod
    def _clean_note(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Please describe the discount applied (at least 3 characters).")
        return cleaned


class AccessStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: AccessTargetStatus
    reason: str = Field(min_length=3, max_length=500)
    access_expires_at: datetime | None = None
    override_capacity: bool = False

    @field_validator("reason")
    @classmethod
    def _clean_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Please provide a reason for this access change.")
        return cleaned


# ---------------------------------------------------------------------------
# Batches Management
# ---------------------------------------------------------------------------


class AdminBatchOut(BaseModel):
    id: UUID
    code: str
    program: ProgramCode
    name: str
    modality: Literal["F2F"]
    capacity: int
    confirmed_count: int
    pending_count: int
    remaining_slots: int
    tuition_centavos: int
    min_downpayment_centavos: int
    cum_laude_discount_centavos: int
    magna_cum_laude_discount_centavos: int
    summa_cum_laude_discount_centavos: int
    start_date: date
    end_date: date
    access_expires_at: datetime
    schedule_summary: str | None
    is_open_for_registration: bool
    created_at: datetime


class BatchCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=3, max_length=32)
    program: ProgramCode
    name: str = Field(min_length=3, max_length=200)
    capacity: int = Field(gt=0, le=2000)
    tuition_centavos: int = Field(ge=0, le=50_000_000)
    min_downpayment_centavos: int = Field(ge=0, le=50_000_000)
    cum_laude_discount_centavos: int = Field(default=0, ge=0, le=50_000_000)
    magna_cum_laude_discount_centavos: int = Field(default=0, ge=0, le=50_000_000)
    summa_cum_laude_discount_centavos: int = Field(default=0, ge=0, le=50_000_000)
    start_date: date
    end_date: date
    access_expires_at: datetime
    schedule_summary: str | None = Field(default=None, max_length=300)
    is_open_for_registration: bool = True

    @field_validator("code")
    @classmethod
    def _clean_code(cls, value: str) -> str:
        return value.strip().upper()

    @model_validator(mode="after")
    def _validate_bounds(self) -> "BatchCreateRequest":
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after start date.")
        if self.min_downpayment_centavos > self.tuition_centavos:
            raise ValueError("Minimum downpayment cannot exceed tuition.")
        for label, amount in (
            ("Cum Laude discount", self.cum_laude_discount_centavos),
            ("Magna Cum Laude discount", self.magna_cum_laude_discount_centavos),
            ("Summa Cum Laude discount", self.summa_cum_laude_discount_centavos),
        ):
            if amount > self.tuition_centavos:
                raise ValueError(f"{label} cannot exceed tuition.")
        return self


class BatchUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=3, max_length=200)
    capacity: int | None = Field(default=None, gt=0, le=2000)
    tuition_centavos: int | None = Field(default=None, ge=0, le=50_000_000)
    min_downpayment_centavos: int | None = Field(default=None, ge=0, le=50_000_000)
    cum_laude_discount_centavos: int | None = Field(default=None, ge=0, le=50_000_000)
    magna_cum_laude_discount_centavos: int | None = Field(default=None, ge=0, le=50_000_000)
    summa_cum_laude_discount_centavos: int | None = Field(default=None, ge=0, le=50_000_000)
    start_date: date | None = None
    end_date: date | None = None
    access_expires_at: datetime | None = None
    schedule_summary: str | None = Field(default=None, max_length=300)
    is_open_for_registration: bool | None = None


# ---------------------------------------------------------------------------
# Staff & Admin User Management
# ---------------------------------------------------------------------------


class AdminUserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    role: AdminRole
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime


class AdminUserCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    role: AdminRole = "staff"

    @field_validator("full_name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        return value.strip()


class AdminUserUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    role: AdminRole | None = None
    is_active: bool | None = None
    new_password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


# ---------------------------------------------------------------------------
# Announcements Management
# ---------------------------------------------------------------------------


class AdminAnnouncementOut(BaseModel):
    id: UUID
    batch_id: UUID | None
    batch_code: str | None
    program: ProgramCode | None
    category: AnnouncementCategory
    title: str
    body: str
    is_pinned: bool
    published_at: datetime
    created_by: UUID
    created_by_name: str | None
    created_at: datetime


class AnnouncementCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    batch_id: UUID | None = None
    program: ProgramCode | None = None
    category: AnnouncementCategory = "announcement"
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=5000)
    is_pinned: bool = False

    @field_validator("title", "body")
    @classmethod
    def _clean_text(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Field must contain at least 3 characters.")
        return cleaned


class AnnouncementUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    batch_id: UUID | None = None
    program: ProgramCode | None = None
    category: AnnouncementCategory | None = None
    title: str | None = Field(default=None, min_length=3, max_length=200)
    body: str | None = Field(default=None, min_length=3, max_length=5000)
    is_pinned: bool | None = None
