from datetime import UTC, datetime
from uuid import UUID

from fastapi import Request, status
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.enrollment import Batch, Enrollment
from app.models.operations import Announcement, OutboxJob
from app.models.user import StudentProfile, User
from app.schemas.student import (
    AnnouncementOut,
    EnrollmentBatchSummaryOut,
    EnrollmentOut,
    PaymentSummaryOut,
    PreRegistrationCreate,
)
from app.services.audit import record_audit_log


def _next_reference_number(db: Session, now: datetime) -> str:
    """Generate race-free MNRC-YYYY-XXXX reference number via Postgres sequence."""
    dialect_name = db.bind.dialect.name if db.bind is not None else "postgresql"
    if dialect_name == "postgresql":
        seq_val = int(db.execute(text("SELECT nextval('sms.enrollment_ref_seq')")).scalar_one())
    else:
        # In-memory SQLite test fallback
        existing_count = db.scalar(select(func.count(Enrollment.id))) or 0
        seq_val = int(existing_count) + 1
    return f"MNRC-{now.year}-{seq_val:04d}"


def serialize_enrollment(enrollment: Enrollment) -> EnrollmentOut:
    now = datetime.now(UTC)
    expires_at = (
        enrollment.access_expires_at.replace(tzinfo=UTC)
        if enrollment.access_expires_at.tzinfo is None
        else enrollment.access_expires_at
    )
    is_synapse_unlocked = enrollment.status == "active" and expires_at > now

    return EnrollmentOut(
        id=enrollment.id,
        reference_number=enrollment.reference_number,
        program=enrollment.program,  # type: ignore[arg-type]
        exam_attempt_status=enrollment.exam_attempt_status,  # type: ignore[arg-type]
        latin_honors_claim=enrollment.latin_honors_claim,  # type: ignore[arg-type]
        latin_honors_status=enrollment.latin_honors_status,  # type: ignore[arg-type]
        latin_honors_note=enrollment.latin_honors_note,
        status=enrollment.status,  # type: ignore[arg-type]
        payment_status=enrollment.payment_status,  # type: ignore[arg-type]
        base_tuition_centavos=enrollment.base_tuition_centavos,
        discount_centavos=enrollment.discount_centavos,
        net_tuition_centavos=enrollment.net_tuition_centavos,
        total_paid_centavos=enrollment.total_paid_centavos,
        balance_centavos=enrollment.balance_centavos,
        access_expires_at=enrollment.access_expires_at,
        approved_at=enrollment.approved_at,
        status_reason=enrollment.status_reason,
        dpa_consent_at=enrollment.dpa_consent_at,
        dpa_consent_version=enrollment.dpa_consent_version,
        created_at=enrollment.created_at,
        synapse_url=settings.synapse_app_url if is_synapse_unlocked else None,
        batch=EnrollmentBatchSummaryOut.model_validate(enrollment.batch),
        payments=[PaymentSummaryOut.model_validate(p) for p in enrollment.payments],
    )


def create_student_enrollment(
    db: Session,
    *,
    user: User,
    payload: PreRegistrationCreate,
    request: Request,
) -> EnrollmentOut:
    now = datetime.now(UTC)

    # 1. Lock batch row to verify openness & capacity safely
    batch = db.scalar(select(Batch).where(Batch.id == payload.batch_id).with_for_update())
    if batch is None or not batch.is_open_for_registration:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="BATCH_UNAVAILABLE",
            message="The selected F2F batch is no longer open for pre-registration.",
        )

    confirmed_count = (
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.batch_id == batch.id,
                Enrollment.status == "active",
            )
        )
        or 0
    )
    if int(confirmed_count) >= batch.capacity:
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="BATCH_FULL",
            message=f"{batch.code} has reached its {batch.capacity}-student F2F capacity.",
            details={
                "batch_id": str(batch.id),
                "capacity": batch.capacity,
                "confirmed_count": int(confirmed_count),
            },
        )

    # 2. Prevent duplicate enrollment in the same batch
    duplicate = db.scalar(
        select(Enrollment).where(
            Enrollment.user_id == user.id,
            Enrollment.batch_id == batch.id,
        )
    )
    if duplicate is not None:
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="ALREADY_ENROLLED",
            message=f"You already have a pre-registration ({duplicate.reference_number}) "
            f"for {batch.name}.",
            details={
                "enrollment_id": str(duplicate.id),
                "reference_number": duplicate.reference_number,
            },
        )

    # 3. Sync official full name & upsert reusable student profile
    user.full_name = payload.full_name
    profile = db.get(StudentProfile, user.id)
    if profile is None:
        profile = StudentProfile(
            user_id=user.id,
            mobile_number=payload.mobile_number,
            school_name=payload.school_name,
            graduation_year=payload.graduation_year,
        )
        db.add(profile)
    else:
        profile.mobile_number = payload.mobile_number
        profile.school_name = payload.school_name
        profile.graduation_year = payload.graduation_year

    # 4. Create enrollment (Latin Honors starts `pending` with `discount_centavos = 0`)
    honors_status = "not_applicable" if payload.latin_honors_claim == "none" else "pending"
    reference_number = _next_reference_number(db, now)

    enrollment = Enrollment(
        reference_number=reference_number,
        user_id=user.id,
        batch_id=batch.id,
        program=batch.program,
        exam_attempt_status=payload.exam_attempt_status,
        latin_honors_claim=payload.latin_honors_claim,
        latin_honors_status=honors_status,
        status="pending",
        payment_status="unpaid",
        base_tuition_centavos=batch.tuition_centavos,
        discount_centavos=0,
        total_paid_centavos=0,
        access_expires_at=batch.access_expires_at,
        dpa_consent_accepted=True,
        dpa_consent_at=now,
        dpa_consent_version=payload.dpa_consent_version,
    )
    db.add(enrollment)
    db.flush()

    # 5. Record immutable audit log inside the same transaction
    record_audit_log(
        db,
        actor_user_id=user.id,
        action="enrollment.created",
        entity_type="enrollment",
        entity_id=enrollment.id,
        after_state={
            "reference_number": enrollment.reference_number,
            "batch_code": batch.code,
            "program": batch.program,
            "status": enrollment.status,
            "payment_status": enrollment.payment_status,
            "latin_honors_claim": enrollment.latin_honors_claim,
            "latin_honors_status": enrollment.latin_honors_status,
            "base_tuition_centavos": enrollment.base_tuition_centavos,
            "dpa_consent_version": enrollment.dpa_consent_version,
        },
        request=request,
    )

    # 6. Enqueue Pending Pre-Registration email in transactional outbox
    db.add(
        OutboxJob(
            job_type="email.pre_reg_pending",
            idempotency_key=f"email:pre_reg_pending:{enrollment.id}",
            payload={
                "to_email": user.email,
                "full_name": user.full_name,
                "enrollment_id": str(enrollment.id),
                "reference_number": enrollment.reference_number,
                "program": batch.program,
                "batch_name": batch.name,
                "batch_code": batch.code,
                "base_tuition_centavos": batch.tuition_centavos,
                "min_downpayment_centavos": batch.min_downpayment_centavos,
            },
        )
    )

    db.commit()

    loaded = db.scalar(
        select(Enrollment)
        .options(selectinload(Enrollment.batch), selectinload(Enrollment.payments))
        .where(Enrollment.id == enrollment.id)
    )
    assert loaded is not None
    return serialize_enrollment(loaded)


def list_student_enrollments(db: Session, *, user_id: UUID) -> list[EnrollmentOut]:
    rows = db.scalars(
        select(Enrollment)
        .options(selectinload(Enrollment.batch), selectinload(Enrollment.payments))
        .where(Enrollment.user_id == user_id)
        .order_by(Enrollment.created_at.desc())
    ).all()
    return [serialize_enrollment(row) for row in rows]


def get_student_enrollment(
    db: Session,
    *,
    user_id: UUID,
    enrollment_id: UUID,
) -> EnrollmentOut:
    enrollment = db.scalar(
        select(Enrollment)
        .options(selectinload(Enrollment.batch), selectinload(Enrollment.payments))
        .where(Enrollment.id == enrollment_id, Enrollment.user_id == user_id)
    )
    if enrollment is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="ENROLLMENT_NOT_FOUND",
            message="Enrollment record not found.",
        )
    return serialize_enrollment(enrollment)


def list_student_announcements(db: Session, *, user_id: UUID) -> list[AnnouncementOut]:
    now = datetime.now(UTC)
    student_batches = db.execute(
        select(Enrollment.batch_id, Enrollment.program).where(
            Enrollment.user_id == user_id,
            Enrollment.status.notin_(("revoked",)),
        )
    ).all()

    batch_ids = [row.batch_id for row in student_batches]
    programs = list({row.program for row in student_batches})

    visibility_clauses = [
        and_(Announcement.batch_id.is_(None), Announcement.program.is_(None)),
    ]
    if batch_ids:
        visibility_clauses.append(Announcement.batch_id.in_(batch_ids))
    if programs:
        visibility_clauses.append(
            and_(Announcement.batch_id.is_(None), Announcement.program.in_(programs))
        )

    rows = db.scalars(
        select(Announcement)
        .where(Announcement.published_at <= now, or_(*visibility_clauses))
        .order_by(Announcement.is_pinned.desc(), Announcement.published_at.desc())
        .limit(20)
    ).all()
    return [AnnouncementOut.model_validate(row) for row in rows]
