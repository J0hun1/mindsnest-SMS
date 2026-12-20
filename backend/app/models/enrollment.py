from datetime import date, datetime
from typing import TYPE_CHECKING, Any
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Sequence,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import CHAR, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.user import User

enrollment_ref_seq = Sequence(
    "enrollment_ref_seq",
    schema="sms",
    metadata=Base.metadata,
    start=1,
    increment=1,
)


class Batch(TimestampMixin, Base):
    __tablename__ = "batches"
    __table_args__ = (
        CheckConstraint("program IN ('PNLE', 'RTLE')", name="program_valid"),
        CheckConstraint("modality = 'F2F'", name="modality_f2f_only"),
        CheckConstraint("capacity > 0", name="capacity_positive"),
        CheckConstraint("tuition_centavos >= 0", name="tuition_non_negative"),
        CheckConstraint(
            "min_downpayment_centavos >= 0 AND min_downpayment_centavos <= tuition_centavos",
            name="min_downpayment_valid",
        ),
        CheckConstraint(
            "cum_laude_discount_centavos >= 0 AND cum_laude_discount_centavos <= tuition_centavos",
            name="cum_laude_discount_valid",
        ),
        CheckConstraint(
            "magna_cum_laude_discount_centavos >= 0 "
            "AND magna_cum_laude_discount_centavos <= tuition_centavos",
            name="magna_discount_valid",
        ),
        CheckConstraint(
            "summa_cum_laude_discount_centavos >= 0 "
            "AND summa_cum_laude_discount_centavos <= tuition_centavos",
            name="summa_discount_valid",
        ),
        CheckConstraint("end_date >= start_date", name="date_range_valid"),
        Index("idx_batches_program_open", "program", "is_open_for_registration", "start_date"),
        {"schema": "sms"},
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    program: Mapped[str] = mapped_column(String(8), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    modality: Mapped[str] = mapped_column(String(8), nullable=False, server_default=text("'F2F'"))
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    tuition_centavos: Mapped[int] = mapped_column(Integer, nullable=False)
    min_downpayment_centavos: Mapped[int] = mapped_column(Integer, nullable=False)
    cum_laude_discount_centavos: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    magna_cum_laude_discount_centavos: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    summa_cum_laude_discount_centavos: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    access_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    schedule_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_open_for_registration: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )

    enrollments: Mapped[list["Enrollment"]] = relationship(back_populates="batch")


class Enrollment(TimestampMixin, Base):
    __tablename__ = "enrollments"
    __table_args__ = (
        UniqueConstraint("user_id", "batch_id", name="uq_enrollments_user_batch"),
        CheckConstraint("program IN ('PNLE', 'RTLE')", name="program_valid"),
        CheckConstraint(
            "exam_attempt_status IN ('first_timer', 'repeater')",
            name="attempt_status_valid",
        ),
        CheckConstraint(
            "latin_honors_claim IN "
            "('none', 'honorable_mention', 'cum_laude', 'magna_cum_laude', 'summa_cum_laude')",
            name="honors_claim_valid",
        ),
        CheckConstraint(
            "latin_honors_status IN ('not_applicable', 'pending', 'confirmed', 'declined')",
            name="honors_status_valid",
        ),
        CheckConstraint(
            "(latin_honors_claim = 'none' AND latin_honors_status = 'not_applicable') OR "
            "(latin_honors_claim <> 'none' "
            "AND latin_honors_status IN ('pending', 'confirmed', 'declined'))",
            name="honors_claim_status_consistent",
        ),
        CheckConstraint(
            "status IN ('pending', 'incomplete', 'active', 'suspended', 'revoked', 'completed')",
            name="status_valid",
        ),
        CheckConstraint(
            "payment_status IN ('unpaid', 'for_verification', 'verified', 'flagged')",
            name="payment_status_valid",
        ),
        CheckConstraint("base_tuition_centavos >= 0", name="base_tuition_non_negative"),
        CheckConstraint(
            "discount_centavos >= 0 AND discount_centavos <= base_tuition_centavos",
            name="discount_valid",
        ),
        CheckConstraint("total_paid_centavos >= 0", name="total_paid_non_negative"),
        CheckConstraint("dpa_consent_accepted = true", name="dpa_consent_required"),
        CheckConstraint(
            "review_phase IN "
            "('full_review', 'final_coaching', 'bridging_only', 'bridging_package')",
            name="review_phase_valid",
        ),
        CheckConstraint(
            "preferred_payment_method IN ('cash', 'bdo', 'gcash', 'security_bank')",
            name="preferred_payment_method_valid",
        ),
        CheckConstraint("terms_accepted = true", name="terms_accepted_required"),
        Index(
            "idx_enrollments_active_synapse",
            "user_id",
            "access_expires_at",
            postgresql_where=text("status = 'active'"),
        ),
        Index("idx_enrollments_batch_status", "batch_id", "status"),
        Index("idx_enrollments_queue", "payment_status", "status", text("created_at DESC")),
        Index("idx_enrollments_created_at", text("created_at DESC")),
        {"schema": "sms"},
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    reference_number: Mapped[str] = mapped_column(String(24), unique=True, nullable=False)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    batch_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.batches.id", ondelete="RESTRICT"),
        nullable=False,
    )
    program: Mapped[str] = mapped_column(String(8), nullable=False)
    exam_attempt_status: Mapped[str] = mapped_column(String(16), nullable=False)
    latin_honors_claim: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default=text("'none'")
    )
    latin_honors_status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'not_applicable'")
    )
    latin_honors_verified_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    latin_honors_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    latin_honors_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'pending'")
    )
    payment_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default=text("'unpaid'")
    )

    base_tuition_centavos: Mapped[int] = mapped_column(Integer, nullable=False)
    discount_centavos: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    net_tuition_centavos: Mapped[int] = mapped_column(
        Integer,
        Computed("base_tuition_centavos - discount_centavos", persisted=True),
        nullable=False,
    )
    total_paid_centavos: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    balance_centavos: Mapped[int] = mapped_column(
        Integer,
        Computed(
            "GREATEST((base_tuition_centavos - discount_centavos) - total_paid_centavos, 0)",
            persisted=True,
        ),
        nullable=False,
    )

    access_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    approved_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    dpa_consent_accepted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    dpa_consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    dpa_consent_version: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'v1.0'")
    )
    is_first_time_mnrc: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    referral_source: Mapped[str | None] = mapped_column(String(128), nullable=True)
    referral_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_phase: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'full_review'")
    )
    preferred_payment_method: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default=text("'cash'")
    )
    terms_accepted: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    terms_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    signature_storage_key: Mapped[str | None] = mapped_column(Text, nullable=True)

    user: Mapped["User"] = relationship(
        back_populates="enrollments",
        foreign_keys=[user_id],
    )
    batch: Mapped["Batch"] = relationship(back_populates="enrollments")
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="enrollment",
        order_by="Payment.created_at.desc()",
    )


class Payment(TimestampMixin, Base):
    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint(
            "payment_type IN ('downpayment', 'installment', 'full_payment')",
            name="payment_type_valid",
        ),
        CheckConstraint(
            "channel IN ('manual_gcash', 'manual_bank_transfer', 'manual_cash', "
            "'manual_bdo', 'manual_security_bank', "
            "'paymongo_gcash', 'paymongo_maya', 'paymongo_qrph')",
            name="channel_valid",
        ),
        CheckConstraint("provider IN ('manual', 'paymongo')", name="provider_valid"),
        CheckConstraint("amount_centavos > 0", name="amount_positive"),
        CheckConstraint(
            "status IN ('for_verification', 'verified', 'flagged', 'voided', "
            "'rejected', 'expired')",
            name="status_valid",
        ),
        CheckConstraint(
            "receipt_size_bytes IS NULL OR receipt_size_bytes > 0",
            name="receipt_size_positive",
        ),
        CheckConstraint(
            "status <> 'flagged' OR (flag_reason IS NOT NULL AND LENGTH(TRIM(flag_reason)) > 0)",
            name="flag_reason_required_when_flagged",
        ),
        CheckConstraint(
            "status <> 'voided' OR (void_reason IS NOT NULL AND LENGTH(TRIM(void_reason)) > 0)",
            name="void_reason_required_when_voided",
        ),
        Index("idx_payments_enrollment", "enrollment_id", text("created_at DESC")),
        Index("idx_payments_status", "status", text("created_at ASC")),
        Index(
            "idx_payments_receipt_sha256",
            "receipt_sha256",
            postgresql_where=text("receipt_sha256 IS NOT NULL"),
        ),
        Index("idx_payments_ref_number", "reference_number"),
        Index(
            "uq_payments_provider_payment_id",
            "provider",
            "provider_payment_id",
            unique=True,
            postgresql_where=text("provider_payment_id IS NOT NULL"),
        ),
        {"schema": "sms"},
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    enrollment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.enrollments.id", ondelete="RESTRICT"),
        nullable=False,
    )
    payment_type: Mapped[str] = mapped_column(String(16), nullable=False)
    channel: Mapped[str] = mapped_column(String(24), nullable=False)
    provider: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'manual'")
    )
    amount_centavos: Mapped[int] = mapped_column(Integer, nullable=False)
    reference_number: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default=text("'for_verification'")
    )

    receipt_r2_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    receipt_mime_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    receipt_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    receipt_sha256: Mapped[str | None] = mapped_column(CHAR(64), nullable=True)

    verified_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    flag_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    voided_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    void_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    replaces_payment_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("sms.payments.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Phase 2 PayMongo columns
    provider_checkout_session_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    provider_payment_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    provider_payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)

    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    enrollment: Mapped["Enrollment"] = relationship(back_populates="payments")
