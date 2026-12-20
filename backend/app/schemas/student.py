import re
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

_PH_MOBILE_RE = re.compile(r"^(?:\+63|63|0)9\d{9}$")


def normalize_ph_mobile(raw: str) -> str:
    cleaned = re.sub(r"[\s\-()]", "", raw.strip())
    if not _PH_MOBILE_RE.match(cleaned):
        raise ValueError(
            "Enter a valid Philippine mobile number (e.g. 09171234567 or +639171234567)."
        )
    if cleaned.startswith("0"):
        return f"+63{cleaned[1:]}"
    if cleaned.startswith("63"):
        return f"+{cleaned}"
    return cleaned


class PreRegistrationCreate(BaseModel):
    batch_id: UUID
    full_name: str = Field(min_length=2, max_length=160)
    date_of_birth: date | None = None
    complete_address: str | None = Field(default=None, max_length=400)
    mobile_number: str = Field(min_length=10, max_length=24)
    course_degree: str | None = Field(default=None, max_length=160)
    school_name: str = Field(min_length=2, max_length=200)
    graduation_year: int = Field(ge=1970, le=2100)
    exam_attempt_status: Literal["first_timer", "repeater"]
    is_first_time_mnrc: bool = True
    latin_honors_claim: Literal[
        "none", "honorable_mention", "cum_laude", "magna_cum_laude", "summa_cum_laude"
    ] = "none"
    referral_source: str | None = Field(default=None, max_length=128)
    referral_name: str | None = Field(default=None, max_length=160)
    facebook_profile: str | None = Field(default=None, max_length=160)
    facebook_link: str | None = Field(default=None, max_length=300)
    emergency_contact_name: str | None = Field(default=None, max_length=160)
    emergency_contact_number: str | None = Field(default=None, max_length=24)
    emergency_contact_relationship: str | None = Field(default=None, max_length=64)
    review_phase: Literal[
        "full_review", "final_coaching", "bridging_only", "bridging_package"
    ] = "full_review"
    preferred_payment_method: Literal["cash", "bdo", "gcash", "security_bank"] = "cash"
    initial_payment_amount_centavos: int | None = Field(default=None, gt=0)
    initial_payment_reference: str | None = Field(default=None, max_length=128)
    terms_accepted: Literal[True] = True
    dpa_consent_accepted: Literal[True]
    dpa_consent_version: str = Field(default="v1.0", min_length=1, max_length=32)

    @field_validator("full_name")
    @classmethod
    def normalize_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Must be at least 2 characters.")
        return cleaned.upper()

    @field_validator("school_name")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Must be at least 2 characters.")
        return cleaned

    @field_validator(
        "complete_address",
        "course_degree",
        "referral_source",
        "referral_name",
        "facebook_profile",
        "facebook_link",
        "emergency_contact_name",
        "emergency_contact_relationship",
        "initial_payment_reference",
    )
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("mobile_number")
    @classmethod
    def validate_mobile(cls, value: str) -> str:
        return normalize_ph_mobile(value)

    @field_validator("emergency_contact_number")
    @classmethod
    def validate_emergency_mobile(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return normalize_ph_mobile(value)


class PaymentSummaryOut(BaseModel):
    id: UUID
    payment_type: Literal["downpayment", "installment", "full_payment"]
    channel: Literal[
        "manual_gcash",
        "manual_bank_transfer",
        "manual_cash",
        "manual_bdo",
        "manual_security_bank",
        "paymongo_gcash",
        "paymongo_maya",
        "paymongo_qrph",
    ]
    amount_centavos: int
    reference_number: str
    status: Literal[
        "for_verification", "verified", "flagged", "voided", "rejected", "expired"
    ]
    verified_at: datetime | None = None
    flag_reason: str | None = None
    void_reason: str | None = None
    voided_at: datetime | None = None
    paid_at: datetime | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class EnrollmentBatchSummaryOut(BaseModel):
    id: UUID
    code: str
    program: Literal["PNLE", "RTLE"]
    name: str
    modality: Literal["F2F"]
    start_date: date
    end_date: date
    schedule_summary: str | None = None
    min_downpayment_centavos: int
    access_expires_at: datetime

    model_config = {"from_attributes": True}


class EnrollmentOut(BaseModel):
    id: UUID
    reference_number: str
    program: Literal["PNLE", "RTLE"]
    exam_attempt_status: Literal["first_timer", "repeater"]
    is_first_time_mnrc: bool
    latin_honors_claim: Literal[
        "none", "honorable_mention", "cum_laude", "magna_cum_laude", "summa_cum_laude"
    ]
    latin_honors_status: Literal["not_applicable", "pending", "confirmed", "declined"]
    latin_honors_note: str | None = None
    referral_source: str | None = None
    referral_name: str | None = None
    review_phase: Literal[
        "full_review", "final_coaching", "bridging_only", "bridging_package"
    ]
    preferred_payment_method: Literal["cash", "bdo", "gcash", "security_bank"]
    status: Literal["pending", "incomplete", "active", "suspended", "revoked", "completed"]
    payment_status: Literal["unpaid", "for_verification", "verified", "flagged"]
    base_tuition_centavos: int
    discount_centavos: int
    net_tuition_centavos: int
    total_paid_centavos: int
    balance_centavos: int
    access_expires_at: datetime
    approved_at: datetime | None = None
    status_reason: str | None = None
    terms_accepted_at: datetime | None = None
    has_signature: bool = False
    dpa_consent_at: datetime
    dpa_consent_version: str
    created_at: datetime
    synapse_url: str | None = None
    batch: EnrollmentBatchSummaryOut
    payments: list[PaymentSummaryOut]


class AnnouncementOut(BaseModel):
    id: UUID
    batch_id: UUID | None = None
    program: Literal["PNLE", "RTLE"] | None = None
    category: Literal["schedule", "announcement", "reminder"]
    title: str
    body: str
    is_pinned: bool
    published_at: datetime

    model_config = {"from_attributes": True}
