import csv
import io
import math
from datetime import UTC, datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import Request, status
from openpyxl import Workbook  # type: ignore[import-untyped]
from openpyxl.styles import Alignment, Font, PatternFill  # type: ignore[import-untyped]
from openpyxl.utils import get_column_letter  # type: ignore[import-untyped]
from sqlalchemy import asc, desc, exists, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.enrollment import Batch, Enrollment, Payment
from app.models.operations import AuditLog, OutboxJob
from app.models.user import StudentProfile, User
from app.schemas.admin import (
    AccessStatusUpdateRequest,
    AdminAuditLogOut,
    AdminEnrollmentDetailOut,
    AdminEnrollmentListOut,
    AdminEnrollmentQueueItemOut,
    AdminPaymentOut,
    AdminStudentProfileDetailOut,
    BatchKpiOut,
    DashboardKpisOut,
    DocumentKind,
    DocumentUrlOut,
    EnrollmentDiscountUpdateRequest,
    FlagPaymentRequest,
    LatinHonorsDecisionRequest,
    PaginationMeta,
    ProgramKpiOut,
    RecordPaymentRequest,
    VerifyPaymentRequest,
    VoidPaymentRequest,
)
from app.schemas.student import EnrollmentBatchSummaryOut
from app.services.audit import record_audit_log
from app.services.storage import storage_service

MANILA_TZ = ZoneInfo("Asia/Manila")
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _safe_spreadsheet_cell(value: str | None) -> str:
    """Neutralize OWASP CSV/Excel formula injection on user-supplied strings."""
    if not value:
        return ""
    if value[0] in FORMULA_PREFIXES:
        return f"'{value}"
    return value


def _enrollment_snapshot(enrollment: Enrollment) -> dict[str, Any]:
    return {
        "enrollment_id": str(enrollment.id),
        "reference_number": enrollment.reference_number,
        "status": enrollment.status,
        "payment_status": enrollment.payment_status,
        "latin_honors_claim": enrollment.latin_honors_claim,
        "latin_honors_status": enrollment.latin_honors_status,
        "base_tuition_centavos": enrollment.base_tuition_centavos,
        "discount_centavos": enrollment.discount_centavos,
        "net_tuition_centavos": enrollment.net_tuition_centavos,
        "total_paid_centavos": enrollment.total_paid_centavos,
        "balance_centavos": enrollment.balance_centavos,
        "access_expires_at": enrollment.access_expires_at.isoformat(),
        "status_reason": enrollment.status_reason,
    }


def _payment_snapshot(payment: Payment) -> dict[str, Any]:
    return {
        "payment_id": str(payment.id),
        "enrollment_id": str(payment.enrollment_id),
        "payment_type": payment.payment_type,
        "channel": payment.channel,
        "amount_centavos": payment.amount_centavos,
        "reference_number": payment.reference_number,
        "status": payment.status,
        "flag_reason": payment.flag_reason,
        "void_reason": payment.void_reason,
    }


def _resolve_user_lookup(db: Session, user_ids: set[UUID]) -> dict[UUID, User]:
    if not user_ids:
        return {}
    users = db.scalars(select(User).where(User.id.in_(user_ids))).all()
    return {u.id: u for u in users}


def _receipt_hash_counts(db: Session, hashes: set[str]) -> dict[str, int]:
    if not hashes:
        return {}
    rows = db.execute(
        select(Payment.receipt_sha256, func.count(Payment.id))
        .where(
            Payment.receipt_sha256.in_(hashes),
            Payment.status != "voided",
        )
        .group_by(Payment.receipt_sha256)
    ).all()
    return {str(sha): int(cnt) for sha, cnt in rows if sha is not None}


def _recompute_enrollment_ledger(db: Session, enrollment: Enrollment) -> None:
    """Recompute total_paid_centavos from SUM(verified payments) and refresh computed cols."""
    db.flush()
    verified_sum = int(
        db.scalar(
            select(func.coalesce(func.sum(Payment.amount_centavos), 0)).where(
                Payment.enrollment_id == enrollment.id,
                Payment.status == "verified",
            )
        )
        or 0
    )
    enrollment.total_paid_centavos = verified_sum

    statuses = set(
        db.scalars(
            select(Payment.status).where(
                Payment.enrollment_id == enrollment.id,
                Payment.status != "voided",
            )
        ).all()
    )
    if "for_verification" in statuses:
        enrollment.payment_status = "for_verification"
    elif verified_sum > 0:
        enrollment.payment_status = "verified"
    elif "flagged" in statuses:
        enrollment.payment_status = "flagged"
    else:
        enrollment.payment_status = "unpaid"

    db.flush()
    db.refresh(enrollment)


def _ensure_batch_capacity_for_activation(
    db: Session,
    batch_id: UUID,
    *,
    actor: User,
    override_capacity: bool,
    note: str | None,
) -> Batch:
    """Lock the batch row (`FOR UPDATE`) and enforce F2F seat capacity before unlocking Synapse."""
    batch = db.scalar(select(Batch).where(Batch.id == batch_id).with_for_update())
    if batch is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="BATCH_NOT_FOUND",
            message="Associated review batch was not found.",
        )

    confirmed_count = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.batch_id == batch.id,
                Enrollment.status == "active",
            )
        )
        or 0
    )

    if confirmed_count >= batch.capacity:
        if override_capacity:
            if actor.role != "admin":
                raise AppError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    code="FORBIDDEN_ROLE",
                    message="Only an Admin can override F2F batch slot capacity.",
                )
            if not note or len(note.strip()) < 3:
                raise AppError(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="OVERRIDE_NOTE_REQUIRED",
                    message="A note explaining the capacity override is required.",
                )
        else:
            raise AppError(
                status_code=status.HTTP_409_CONFLICT,
                code="BATCH_FULL",
                message=f"{batch.code} has reached its {batch.capacity}-student F2F capacity.",
                details={
                    "batch_id": str(batch.id),
                    "capacity": batch.capacity,
                    "confirmed_count": confirmed_count,
                },
            )
    return batch


def _load_enrollment_for_detail(db: Session, enrollment_id: UUID) -> Enrollment:
    enrollment = db.scalar(
        select(Enrollment)
        .options(
            joinedload(Enrollment.user).joinedload(User.student_profile),
            joinedload(Enrollment.batch),
            selectinload(Enrollment.payments),
        )
        .where(Enrollment.id == enrollment_id)
    )
    if enrollment is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="ENROLLMENT_NOT_FOUND",
            message="Enrollment record not found.",
        )
    return enrollment


def serialize_audit_logs(db: Session, logs: list[AuditLog]) -> list[AdminAuditLogOut]:
    user_ids: set[UUID] = set()
    for item in logs:
        if item.actor_user_id is not None:
            user_ids.add(item.actor_user_id)
        if item.verified_by is not None:
            user_ids.add(item.verified_by)
    users = _resolve_user_lookup(db, user_ids)

    output: list[AdminAuditLogOut] = []
    for item in logs:
        actor = users.get(item.actor_user_id) if item.actor_user_id else None
        verifier = users.get(item.verified_by) if item.verified_by else None
        output.append(
            AdminAuditLogOut(
                id=item.id,
                actor_user_id=item.actor_user_id,
                actor_name=actor.full_name if actor else None,
                actor_email=actor.email if actor else None,
                actor_role=actor.role if actor else None,
                action=item.action,
                entity_type=item.entity_type,
                entity_id=item.entity_id,
                verified_by=item.verified_by,
                verified_by_name=verifier.full_name if verifier else None,
                verified_at=item.verified_at,
                before_state=item.before_state,
                after_state=item.after_state,
                note=item.note,
                ip_address=str(item.ip_address) if item.ip_address is not None else None,
                user_agent=item.user_agent,
                created_at=item.created_at,
            )
        )
    return output


def serialize_admin_enrollment_detail(
    db: Session,
    enrollment: Enrollment,
) -> AdminEnrollmentDetailOut:
    user_ids: set[UUID] = set()
    hashes: set[str] = set()
    payment_ids: list[UUID] = []

    for pay in enrollment.payments:
        payment_ids.append(pay.id)
        if pay.verified_by:
            user_ids.add(pay.verified_by)
        if pay.voided_by:
            user_ids.add(pay.voided_by)
        if pay.receipt_sha256:
            hashes.add(pay.receipt_sha256)

    users = _resolve_user_lookup(db, user_ids)
    hash_counts = _receipt_hash_counts(db, hashes)

    now = datetime.now(UTC)
    expires_at = (
        enrollment.access_expires_at.replace(tzinfo=UTC)
        if enrollment.access_expires_at.tzinfo is None
        else enrollment.access_expires_at
    )
    is_synapse_unlocked = enrollment.status == "active" and expires_at > now

    audit_filters = [
        (AuditLog.entity_type == "enrollment") & (AuditLog.entity_id == enrollment.id)
    ]
    if payment_ids:
        audit_filters.append(
            (AuditLog.entity_type == "payment") & (AuditLog.entity_id.in_(payment_ids))
        )
    recent_logs = list(
        db.scalars(
            select(AuditLog)
            .where(or_(*audit_filters))
            .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .limit(30)
        ).all()
    )

    profile = enrollment.user.student_profile
    profile_out = (
        AdminStudentProfileDetailOut(
            mobile_number=profile.mobile_number,
            school_name=profile.school_name,
            graduation_year=profile.graduation_year,
            date_of_birth=profile.date_of_birth,
            complete_address=profile.complete_address,
            course_degree=profile.course_degree,
            facebook_profile=profile.facebook_profile,
            facebook_link=profile.facebook_link,
            emergency_contact_name=profile.emergency_contact_name,
            emergency_contact_number=profile.emergency_contact_number,
            emergency_contact_relationship=profile.emergency_contact_relationship,
            has_id_photo=bool(profile.id_photo_storage_key),
            has_valid_id=bool(profile.valid_id_storage_key),
            has_valid_id_back=bool(profile.valid_id_back_storage_key),
        )
        if profile is not None
        else None
    )

    payments_out = [
        AdminPaymentOut(
            id=p.id,
            payment_type=p.payment_type,  # type: ignore[arg-type]
            channel=p.channel,  # type: ignore[arg-type]
            provider=p.provider,  # type: ignore[arg-type]
            amount_centavos=p.amount_centavos,
            reference_number=p.reference_number,
            status=p.status,  # type: ignore[arg-type]
            has_receipt=bool(p.receipt_r2_key),
            receipt_mime_type=p.receipt_mime_type,
            receipt_duplicate_count=(
                max(0, hash_counts.get(p.receipt_sha256, 0) - 1) if p.receipt_sha256 else 0
            ),
            verified_by=p.verified_by,
            verified_by_name=users[p.verified_by].full_name
            if p.verified_by and p.verified_by in users
            else None,
            verified_at=p.verified_at,
            flag_reason=p.flag_reason,
            voided_by=p.voided_by,
            voided_by_name=users[p.voided_by].full_name
            if p.voided_by and p.voided_by in users
            else None,
            voided_at=p.voided_at,
            void_reason=p.void_reason,
            paid_at=p.paid_at,
            created_at=p.created_at,
        )
        for p in enrollment.payments
    ]

    return AdminEnrollmentDetailOut(
        id=enrollment.id,
        reference_number=enrollment.reference_number,
        user_id=enrollment.user_id,
        full_name=enrollment.user.full_name,
        email=enrollment.user.email,
        program=enrollment.program,  # type: ignore[arg-type]
        exam_attempt_status=enrollment.exam_attempt_status,  # type: ignore[arg-type]
        is_first_time_mnrc=enrollment.is_first_time_mnrc,
        latin_honors_claim=enrollment.latin_honors_claim,  # type: ignore[arg-type]
        latin_honors_status=enrollment.latin_honors_status,  # type: ignore[arg-type]
        latin_honors_note=enrollment.latin_honors_note,
        latin_honors_verified_at=enrollment.latin_honors_verified_at,
        referral_source=enrollment.referral_source,
        referral_name=enrollment.referral_name,
        review_phase=enrollment.review_phase,  # type: ignore[arg-type]
        preferred_payment_method=enrollment.preferred_payment_method,  # type: ignore[arg-type]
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
        terms_accepted_at=enrollment.terms_accepted_at,
        has_signature=bool(enrollment.signature_storage_key),
        dpa_consent_at=enrollment.dpa_consent_at,
        dpa_consent_version=enrollment.dpa_consent_version,
        created_at=enrollment.created_at,
        synapse_url=settings.synapse_app_url if is_synapse_unlocked else None,
        student_profile=profile_out,
        batch=EnrollmentBatchSummaryOut(
            id=enrollment.batch.id,
            code=enrollment.batch.code,
            program=enrollment.batch.program,  # type: ignore[arg-type]
            name=enrollment.batch.name,
            modality=enrollment.batch.modality,  # type: ignore[arg-type]
            start_date=enrollment.batch.start_date,
            end_date=enrollment.batch.end_date,
            schedule_summary=enrollment.batch.schedule_summary,
            min_downpayment_centavos=enrollment.batch.min_downpayment_centavos,
            access_expires_at=enrollment.batch.access_expires_at,
        ),
        payments=payments_out,
        recent_audit_logs=serialize_audit_logs(db, recent_logs),
    )


# ---------------------------------------------------------------------------
# KPIs & Enrollment Queue
# ---------------------------------------------------------------------------


def get_dashboard_kpis(
    db: Session,
    *,
    program: str | None = None,
    batch_id: UUID | None = None,
) -> DashboardKpisOut:
    now_manila = datetime.now(MANILA_TZ)
    today_start_utc = now_manila.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)

    enroll_filters = []
    batch_filters = []
    if program:
        enroll_filters.append(Enrollment.program == program)
        batch_filters.append(Batch.program == program)
    if batch_id:
        enroll_filters.append(Enrollment.batch_id == batch_id)
        batch_filters.append(Batch.id == batch_id)

    preregistrations_today = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.created_at >= today_start_utc,
                *enroll_filters,
            )
        )
        or 0
    )

    pending_verifications = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                or_(
                    Enrollment.payment_status == "for_verification",
                    Enrollment.status == "pending",
                ),
                *enroll_filters,
            )
        )
        or 0
    )

    flagged_query = select(func.count(Payment.id)).join(Enrollment).where(
        Payment.status == "flagged",
        *enroll_filters,
    )
    flagged_payments = int(db.scalar(flagged_query) or 0)

    confirmed_enrollees_total = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.status == "active",
                *enroll_filters,
            )
        )
        or 0
    )

    batches = list(
        db.scalars(
            select(Batch)
            .where(*batch_filters)
            .order_by(
                Batch.is_open_for_registration.desc(),
                Batch.start_date.asc(),
                Batch.code.asc(),
            )
        ).all()
    )

    batch_ids = [b.id for b in batches]
    confirmed_by_batch: dict[UUID, int] = {}
    pending_by_batch: dict[UUID, int] = {}
    if batch_ids:
        for b_id, cnt in db.execute(
            select(Enrollment.batch_id, func.count(Enrollment.id))
            .where(Enrollment.batch_id.in_(batch_ids), Enrollment.status == "active")
            .group_by(Enrollment.batch_id)
        ).all():
            confirmed_by_batch[b_id] = int(cnt)
        for b_id, cnt in db.execute(
            select(Enrollment.batch_id, func.count(Enrollment.id))
            .where(Enrollment.batch_id.in_(batch_ids), Enrollment.status == "pending")
            .group_by(Enrollment.batch_id)
        ).all():
            pending_by_batch[b_id] = int(cnt)

    program_agg: dict[str, dict[str, int]] = {}
    batch_kpis: list[BatchKpiOut] = []
    for batch in batches:
        conf = confirmed_by_batch.get(batch.id, 0)
        pend = pending_by_batch.get(batch.id, 0)
        rem = max(batch.capacity - conf, 0)
        batch_kpis.append(
            BatchKpiOut(
                batch_id=batch.id,
                code=batch.code,
                program=batch.program,  # type: ignore[arg-type]
                name=batch.name,
                capacity=batch.capacity,
                confirmed_count=conf,
                pending_count=pend,
                remaining_slots=rem,
                is_open_for_registration=batch.is_open_for_registration,
            )
        )
        if batch.is_open_for_registration or conf > 0:
            slot = program_agg.setdefault(
                batch.program,
                {"confirmed": 0, "capacity": 0, "remaining": 0},
            )
            slot["confirmed"] += conf
            if batch.is_open_for_registration:
                slot["capacity"] += batch.capacity
                slot["remaining"] += rem

    by_program = [
        ProgramKpiOut(
            program=prog,  # type: ignore[arg-type]
            confirmed_enrollees=vals["confirmed"],
            total_capacity=vals["capacity"],
            remaining_slots=vals["remaining"],
        )
        for prog, vals in sorted(program_agg.items())
    ]

    return DashboardKpisOut(
        preregistrations_today=preregistrations_today,
        pending_verifications=pending_verifications,
        flagged_payments=flagged_payments,
        confirmed_enrollees_total=confirmed_enrollees_total,
        by_program=by_program,
        batches=batch_kpis,
    )


def _build_enrollment_filters(
    *,
    search: str | None = None,
    program: str | None = None,
    batch_id: UUID | None = None,
    payment_status: str | None = None,
    application_status: str | None = None,
    latin_honors_status: str | None = None,
) -> list[Any]:
    predicates: list[Any] = []
    if program:
        predicates.append(Enrollment.program == program)
    if batch_id:
        predicates.append(Enrollment.batch_id == batch_id)
    if payment_status:
        predicates.append(Enrollment.payment_status == payment_status)
    if application_status:
        mapped_status = "active" if application_status == "approved" else application_status
        predicates.append(Enrollment.status == mapped_status)
    if latin_honors_status:
        predicates.append(Enrollment.latin_honors_status == latin_honors_status)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        payment_ref_match = exists(
            select(Payment.id).where(
                Payment.enrollment_id == Enrollment.id,
                Payment.reference_number.ilike(pattern),
            )
        )
        profile_match = exists(
            select(StudentProfile.user_id).where(
                StudentProfile.user_id == Enrollment.user_id,
                or_(
                    StudentProfile.school_name.ilike(pattern),
                    StudentProfile.course_degree.ilike(pattern),
                ),
            )
        )
        predicates.append(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
                Enrollment.reference_number.ilike(pattern),
                payment_ref_match,
                profile_match,
            )
        )
    return predicates


def list_admin_enrollments(
    db: Session,
    *,
    search: str | None = None,
    program: str | None = None,
    batch_id: UUID | None = None,
    payment_status: str | None = None,
    application_status: str | None = None,
    latin_honors_status: str | None = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    page: int = 1,
    page_size: int = 25,
) -> AdminEnrollmentListOut:
    predicates = _build_enrollment_filters(
        search=search,
        program=program,
        batch_id=batch_id,
        payment_status=payment_status,
        application_status=application_status,
        latin_honors_status=latin_honors_status,
    )

    total_items = int(
        db.scalar(
            select(func.count(Enrollment.id))
            .select_from(Enrollment)
            .join(User, User.id == Enrollment.user_id)
            .where(*predicates)
        )
        or 0
    )

    sort_map = {
        "created_at": Enrollment.created_at,
        "reference_number": Enrollment.reference_number,
        "balance_centavos": Enrollment.balance_centavos,
        "full_name": User.full_name,
    }
    sort_col = sort_map.get(sort_by, Enrollment.created_at)
    order_expr = asc(sort_col) if sort_dir == "asc" else desc(sort_col)

    offset = (page - 1) * page_size
    enrollments = list(
        db.scalars(
            select(Enrollment)
            .join(User, User.id == Enrollment.user_id)
            .options(
                joinedload(Enrollment.user).joinedload(User.student_profile),
                joinedload(Enrollment.batch),
                selectinload(Enrollment.payments),
            )
            .where(*predicates)
            .order_by(order_expr, Enrollment.created_at.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )

    all_hashes: set[str] = {
        p.receipt_sha256
        for e in enrollments
        for p in e.payments
        if p.receipt_sha256 and p.status != "voided"
    }
    hash_counts = _receipt_hash_counts(db, all_hashes)

    items: list[AdminEnrollmentQueueItemOut] = []
    for e in enrollments:
        latest_payment = (
            next((p for p in e.payments if p.status != "voided"), None)
            or (e.payments[0] if e.payments else None)
        )
        latest_payment_date = (
            (latest_payment.paid_at or latest_payment.verified_at or latest_payment.created_at)
            if latest_payment is not None
            else None
        )
        verified_payment_count = sum(1 for p in e.payments if p.status == "verified")
        pending_payment_count = sum(1 for p in e.payments if p.status == "for_verification")
        has_pending_receipt = any(
            p.status == "for_verification" and bool(p.receipt_r2_key) for p in e.payments
        )
        dup_warning = any(
            p.receipt_sha256 is not None
            and p.status != "voided"
            and hash_counts.get(p.receipt_sha256, 0) > 1
            for p in e.payments
        )
        profile = e.user.student_profile
        items.append(
            AdminEnrollmentQueueItemOut(
                id=e.id,
                reference_number=e.reference_number,
                user_id=e.user_id,
                full_name=e.user.full_name,
                email=e.user.email,
                mobile_number=profile.mobile_number if profile else None,
                school_name=profile.school_name if profile else None,
                course_degree=profile.course_degree if profile else None,
                graduation_year=profile.graduation_year if profile else None,
                program=e.program,  # type: ignore[arg-type]
                batch_id=e.batch_id,
                batch_code=e.batch.code,
                batch_name=e.batch.name,
                exam_attempt_status=e.exam_attempt_status,  # type: ignore[arg-type]
                is_first_time_mnrc=e.is_first_time_mnrc,
                review_phase=e.review_phase,  # type: ignore[arg-type]
                preferred_payment_method=e.preferred_payment_method,  # type: ignore[arg-type]
                status=e.status,  # type: ignore[arg-type]
                payment_status=e.payment_status,  # type: ignore[arg-type]
                latin_honors_claim=e.latin_honors_claim,  # type: ignore[arg-type]
                latin_honors_status=e.latin_honors_status,  # type: ignore[arg-type]
                base_tuition_centavos=e.base_tuition_centavos,
                discount_centavos=e.discount_centavos,
                net_tuition_centavos=e.net_tuition_centavos,
                total_paid_centavos=e.total_paid_centavos,
                balance_centavos=e.balance_centavos,
                latest_payment_id=latest_payment.id if latest_payment else None,
                latest_payment_status=(
                    latest_payment.status  # type: ignore[arg-type]
                    if latest_payment is not None
                    else None
                ),
                latest_payment_reference=(
                    latest_payment.reference_number if latest_payment is not None else None
                ),
                latest_payment_channel=(
                    latest_payment.channel  # type: ignore[arg-type]
                    if latest_payment is not None
                    else None
                ),
                latest_payment_amount_centavos=(
                    latest_payment.amount_centavos if latest_payment is not None else None
                ),
                latest_payment_date=latest_payment_date,
                verified_payment_count=verified_payment_count,
                pending_payment_count=pending_payment_count,
                has_pending_receipt=has_pending_receipt,
                receipt_duplicate_warning=dup_warning,
                has_id_photo=bool(profile and profile.id_photo_storage_key),
                has_valid_id=bool(profile and profile.valid_id_storage_key),
                has_valid_id_back=bool(profile and profile.valid_id_back_storage_key),
                has_signature=bool(e.signature_storage_key),
                created_at=e.created_at,
                approved_at=e.approved_at,
            )
        )

    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    return AdminEnrollmentListOut(
        items=items,
        meta=PaginationMeta(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        ),
    )


def get_admin_enrollment_detail(db: Session, enrollment_id: UUID) -> AdminEnrollmentDetailOut:
    enrollment = _load_enrollment_for_detail(db, enrollment_id)
    return serialize_admin_enrollment_detail(db, enrollment)


# ---------------------------------------------------------------------------
# Private Document Access (ID-scoped; zero client-supplied storage keys)
# ---------------------------------------------------------------------------


def _resolve_enrollment_document_key(
    db: Session,
    enrollment_id: UUID,
    doc_kind: DocumentKind,
) -> str:
    enrollment = _load_enrollment_for_detail(db, enrollment_id)
    key: str | None = None
    if doc_kind == "signature":
        key = enrollment.signature_storage_key
    elif doc_kind == "id_photo" and enrollment.user.student_profile:
        key = enrollment.user.student_profile.id_photo_storage_key
    elif doc_kind == "valid_id" and enrollment.user.student_profile:
        key = enrollment.user.student_profile.valid_id_storage_key
    elif doc_kind == "valid_id_back" and enrollment.user.student_profile:
        key = enrollment.user.student_profile.valid_id_back_storage_key

    if not key:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="DOCUMENT_NOT_FOUND",
            message=f"No {doc_kind.replace('_', ' ')} uploaded for this enrollment.",
        )
    return key


def get_enrollment_document_url_info(
    db: Session,
    enrollment_id: UUID,
    doc_kind: DocumentKind,
) -> DocumentUrlOut:
    key = _resolve_enrollment_document_key(db, enrollment_id, doc_kind)
    if settings.storage_backend == "r2":
        url = storage_service.generate_r2_presigned_url(key)
        return DocumentUrlOut(
            url=url,
            expires_in_seconds=settings.r2_presigned_url_ttl_seconds,
            mime_type="image/webp",
            duplicate_count=0,
            requires_auth_header=False,
        )
    return DocumentUrlOut(
        url=f"/admin/enrollments/{enrollment_id}/documents/{doc_kind}",
        expires_in_seconds=settings.r2_presigned_url_ttl_seconds,
        mime_type="image/webp",
        duplicate_count=0,
        requires_auth_header=True,
    )


def read_enrollment_document_bytes(
    db: Session,
    enrollment_id: UUID,
    doc_kind: DocumentKind,
) -> bytes:
    key = _resolve_enrollment_document_key(db, enrollment_id, doc_kind)
    return storage_service.read_local_bytes(key)


def get_payment_receipt_url_info(db: Session, payment_id: UUID) -> DocumentUrlOut:
    payment = db.get(Payment, payment_id)
    if payment is None or not payment.receipt_r2_key:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="RECEIPT_NOT_FOUND",
            message="No proof of payment image is attached to this payment.",
        )

    duplicate_count = 0
    if payment.receipt_sha256:
        counts = _receipt_hash_counts(db, {payment.receipt_sha256})
        duplicate_count = max(0, counts.get(payment.receipt_sha256, 0) - 1)

    mime = payment.receipt_mime_type or "image/webp"
    if settings.storage_backend == "r2":
        url = storage_service.generate_r2_presigned_url(payment.receipt_r2_key)
        return DocumentUrlOut(
            url=url,
            expires_in_seconds=settings.r2_presigned_url_ttl_seconds,
            mime_type=mime,
            duplicate_count=duplicate_count,
            requires_auth_header=False,
        )
    return DocumentUrlOut(
        url=f"/admin/payments/{payment.id}/receipt",
        expires_in_seconds=settings.r2_presigned_url_ttl_seconds,
        mime_type=mime,
        duplicate_count=duplicate_count,
        requires_auth_header=True,
    )


def read_payment_receipt_bytes(db: Session, payment_id: UUID) -> tuple[bytes, str]:
    payment = db.get(Payment, payment_id)
    if payment is None or not payment.receipt_r2_key:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="RECEIPT_NOT_FOUND",
            message="No proof of payment image is attached to this payment.",
        )
    return storage_service.read_local_bytes(payment.receipt_r2_key), (
        payment.receipt_mime_type or "image/webp"
    )


# ---------------------------------------------------------------------------
# Financial, Honors & Access Mutations (All Audited + Atomic)
# ---------------------------------------------------------------------------


def record_f2f_payment(
    db: Session,
    *,
    enrollment_id: UUID,
    payload: RecordPaymentRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    enrollment = _load_enrollment_for_detail(db, enrollment_id)
    now = datetime.now(UTC)
    before_enrollment = _enrollment_snapshot(enrollment)

    if payload.override_capacity and actor.role != "admin":
        raise AppError(
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN_ROLE",
            message="Only an Admin can override F2F batch slot capacity.",
        )

    payment = Payment(
        enrollment_id=enrollment.id,
        payment_type=payload.payment_type,
        channel=payload.channel,
        provider="manual",
        amount_centavos=payload.amount_centavos,
        reference_number=payload.reference_number,
        status="verified",
        verified_by=actor.id,
        verified_at=now,
        paid_at=now,
    )
    db.add(payment)

    _recompute_enrollment_ledger(db, enrollment)

    unlocked_now = False
    if enrollment.status in ("pending", "incomplete"):
        _ensure_batch_capacity_for_activation(
            db,
            enrollment.batch_id,
            actor=actor,
            override_capacity=payload.override_capacity,
            note=payload.note,
        )
        enrollment.status = "active"
        enrollment.approved_by = actor.id
        enrollment.approved_at = now
        enrollment.status_reason = None
        unlocked_now = True

    db.flush()
    db.refresh(enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="payment.recorded",
        entity_type="payment",
        entity_id=payment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state={"enrollment": before_enrollment},
        after_state={
            "payment": _payment_snapshot(payment),
            "enrollment": _enrollment_snapshot(enrollment),
            "synapse_unlocked_now": unlocked_now,
        },
        note=payload.note,
        request=request,
    )

    db.add(
        OutboxJob(
            job_type="email.payment_verified",
            idempotency_key=f"payment_verified:{payment.id}",
            payload={
                "to_email": enrollment.user.email,
                "student_name": enrollment.user.full_name,
                "reference_number": enrollment.reference_number,
                "batch_name": enrollment.batch.name,
                "program": enrollment.program,
                "payment_reference": payment.reference_number,
                "payment_amount_centavos": payment.amount_centavos,
                "total_paid_centavos": enrollment.total_paid_centavos,
                "balance_centavos": enrollment.balance_centavos,
                "synapse_unlocked": enrollment.status == "active",
                "synapse_url": settings.synapse_app_url,
            },
        )
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


def verify_pending_payment(
    db: Session,
    *,
    payment_id: UUID,
    payload: VerifyPaymentRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="PAYMENT_NOT_FOUND",
            message="Payment record not found.",
        )
    if payment.status == "verified":
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="PAYMENT_ALREADY_VERIFIED",
            message="This payment is already verified.",
        )
    if payment.status == "voided":
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="PAYMENT_VOIDED",
            message="Voided payments cannot be verified.",
        )
    if payload.override_capacity and actor.role != "admin":
        raise AppError(
            status_code=status.HTTP_403_FORBIDDEN,
            code="FORBIDDEN_ROLE",
            message="Only an Admin can override F2F batch slot capacity.",
        )

    enrollment = _load_enrollment_for_detail(db, payment.enrollment_id)
    now = datetime.now(UTC)
    before_state = {
        "payment": _payment_snapshot(payment),
        "enrollment": _enrollment_snapshot(enrollment),
    }

    if payload.verified_amount_centavos is not None:
        payment.amount_centavos = payload.verified_amount_centavos
    payment.status = "verified"
    payment.verified_by = actor.id
    payment.verified_at = now
    payment.flag_reason = None
    if payment.paid_at is None:
        payment.paid_at = now

    _recompute_enrollment_ledger(db, enrollment)

    unlocked_now = False
    if enrollment.status in ("pending", "incomplete"):
        _ensure_batch_capacity_for_activation(
            db,
            enrollment.batch_id,
            actor=actor,
            override_capacity=payload.override_capacity,
            note=payload.note,
        )
        enrollment.status = "active"
        enrollment.approved_by = actor.id
        enrollment.approved_at = now
        enrollment.status_reason = None
        unlocked_now = True

    db.flush()
    db.refresh(enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="payment.verified",
        entity_type="payment",
        entity_id=payment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state=before_state,
        after_state={
            "payment": _payment_snapshot(payment),
            "enrollment": _enrollment_snapshot(enrollment),
            "synapse_unlocked_now": unlocked_now,
        },
        note=payload.note,
        request=request,
    )

    db.add(
        OutboxJob(
            job_type="email.payment_verified",
            idempotency_key=f"payment_verified:{payment.id}",
            payload={
                "to_email": enrollment.user.email,
                "student_name": enrollment.user.full_name,
                "reference_number": enrollment.reference_number,
                "batch_name": enrollment.batch.name,
                "program": enrollment.program,
                "payment_reference": payment.reference_number,
                "payment_amount_centavos": payment.amount_centavos,
                "total_paid_centavos": enrollment.total_paid_centavos,
                "balance_centavos": enrollment.balance_centavos,
                "synapse_unlocked": enrollment.status == "active",
                "synapse_url": settings.synapse_app_url,
            },
        )
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


def flag_payment(
    db: Session,
    *,
    payment_id: UUID,
    payload: FlagPaymentRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="PAYMENT_NOT_FOUND",
            message="Payment record not found.",
        )
    if payment.status != "for_verification":
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="INVALID_PAYMENT_STATE",
            message="Only pending payments awaiting verification can be flagged.",
        )

    enrollment = _load_enrollment_for_detail(db, payment.enrollment_id)
    now = datetime.now(UTC)
    before_state = {
        "payment": _payment_snapshot(payment),
        "enrollment": _enrollment_snapshot(enrollment),
    }

    payment.status = "flagged"
    payment.flag_reason = payload.flag_reason

    _recompute_enrollment_ledger(db, enrollment)

    # Never downgrade an already-active student's Synapse access!
    if enrollment.status == "pending":
        enrollment.status = "incomplete"
        enrollment.status_reason = payload.flag_reason

    db.flush()
    db.refresh(enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="payment.flagged",
        entity_type="payment",
        entity_id=payment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state=before_state,
        after_state={
            "payment": _payment_snapshot(payment),
            "enrollment": _enrollment_snapshot(enrollment),
        },
        note=payload.flag_reason,
        request=request,
    )

    db.add(
        OutboxJob(
            job_type="email.payment_flagged",
            idempotency_key=f"payment_flagged:{payment.id}:{int(now.timestamp())}",
            payload={
                "to_email": enrollment.user.email,
                "student_name": enrollment.user.full_name,
                "reference_number": enrollment.reference_number,
                "batch_name": enrollment.batch.name,
                "payment_reference": payment.reference_number,
                "flag_reason": payload.flag_reason,
            },
        )
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


def void_payment(
    db: Session,
    *,
    payment_id: UUID,
    payload: VoidPaymentRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    """Admin-only non-destructive payment reversal. Never deletes from sms.payments."""
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="PAYMENT_NOT_FOUND",
            message="Payment record not found.",
        )
    if payment.status != "verified":
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="INVALID_PAYMENT_STATE",
            message="Only verified payments can be voided.",
        )

    enrollment = _load_enrollment_for_detail(db, payment.enrollment_id)
    now = datetime.now(UTC)
    before_state = {
        "payment": _payment_snapshot(payment),
        "enrollment": _enrollment_snapshot(enrollment),
    }

    payment.status = "voided"
    payment.voided_by = actor.id
    payment.voided_at = now
    payment.void_reason = payload.void_reason

    _recompute_enrollment_ledger(db, enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="payment.voided",
        entity_type="payment",
        entity_id=payment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state=before_state,
        after_state={
            "payment": _payment_snapshot(payment),
            "enrollment": _enrollment_snapshot(enrollment),
        },
        note=payload.void_reason,
        request=request,
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


def decide_latin_honors(
    db: Session,
    *,
    enrollment_id: UUID,
    payload: LatinHonorsDecisionRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    enrollment = _load_enrollment_for_detail(db, enrollment_id)
    if enrollment.latin_honors_claim == "none":
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="NO_HONORS_CLAIM",
            message="This enrollment has no academic honors claim to review.",
        )

    now = datetime.now(UTC)
    before_state = _enrollment_snapshot(enrollment)

    if payload.decision == "confirmed":
        if payload.discount_centavos is not None:
            resolved_discount = payload.discount_centavos
        else:
            batch = enrollment.batch
            claim = enrollment.latin_honors_claim
            if claim == "honorable_mention":
                resolved_discount = round(enrollment.base_tuition_centavos * 0.10)
            elif claim == "cum_laude":
                resolved_discount = batch.cum_laude_discount_centavos
            elif claim == "magna_cum_laude":
                resolved_discount = batch.magna_cum_laude_discount_centavos
            elif claim == "summa_cum_laude":
                resolved_discount = batch.summa_cum_laude_discount_centavos
            else:
                resolved_discount = 0
            resolved_discount = min(resolved_discount, enrollment.base_tuition_centavos)

        if resolved_discount > enrollment.base_tuition_centavos:
            raise AppError(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="DISCOUNT_EXCEEDS_TUITION",
                message="Discount cannot exceed the enrollment's base tuition.",
            )
        enrollment.discount_centavos = resolved_discount
        enrollment.latin_honors_status = "confirmed"
        action = "honors.confirmed"
    else:
        enrollment.discount_centavos = 0
        enrollment.latin_honors_status = "declined"
        action = "honors.declined"

    enrollment.latin_honors_verified_by = actor.id
    enrollment.latin_honors_verified_at = now
    enrollment.latin_honors_note = payload.note

    db.flush()
    db.refresh(enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action=action,
        entity_type="enrollment",
        entity_id=enrollment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state=before_state,
        after_state=_enrollment_snapshot(enrollment),
        note=payload.note,
        request=request,
    )

    db.add(
        OutboxJob(
            job_type="email.honors_updated",
            idempotency_key=f"honors_updated:{enrollment.id}:{int(now.timestamp())}",
            payload={
                "to_email": enrollment.user.email,
                "student_name": enrollment.user.full_name,
                "reference_number": enrollment.reference_number,
                "batch_name": enrollment.batch.name,
                "honors_claim": enrollment.latin_honors_claim,
                "decision": payload.decision,
                "discount_centavos": enrollment.discount_centavos,
                "balance_centavos": enrollment.balance_centavos,
                "note": payload.note,
            },
        )
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


def update_enrollment_discount(
    db: Session,
    *,
    enrollment_id: UUID,
    payload: EnrollmentDiscountUpdateRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    """Apply promotional / full-payment / group discounts with full before/after auditing."""
    enrollment = _load_enrollment_for_detail(db, enrollment_id)
    if payload.discount_centavos > enrollment.base_tuition_centavos:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="DISCOUNT_EXCEEDS_TUITION",
            message="Discount cannot exceed the enrollment's base tuition.",
        )

    now = datetime.now(UTC)
    before_state = _enrollment_snapshot(enrollment)
    enrollment.discount_centavos = payload.discount_centavos
    db.flush()
    db.refresh(enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="enrollment.discount_updated",
        entity_type="enrollment",
        entity_id=enrollment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state=before_state,
        after_state=_enrollment_snapshot(enrollment),
        note=payload.note,
        request=request,
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


def update_enrollment_access(
    db: Session,
    *,
    enrollment_id: UUID,
    payload: AccessStatusUpdateRequest,
    actor: User,
    request: Request,
) -> AdminEnrollmentDetailOut:
    """Admin-only enrollment status & Synapse access control."""
    enrollment = _load_enrollment_for_detail(db, enrollment_id)
    now = datetime.now(UTC)
    before_state = _enrollment_snapshot(enrollment)

    if payload.status == "active" and enrollment.status != "active":
        _ensure_batch_capacity_for_activation(
            db,
            enrollment.batch_id,
            actor=actor,
            override_capacity=payload.override_capacity,
            note=payload.reason,
        )
        enrollment.approved_by = actor.id
        enrollment.approved_at = now

    enrollment.status = payload.status
    enrollment.status_reason = payload.reason
    if payload.access_expires_at is not None:
        enrollment.access_expires_at = payload.access_expires_at

    db.flush()
    db.refresh(enrollment)

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="access.changed",
        entity_type="enrollment",
        entity_id=enrollment.id,
        verified_by=actor.id,
        verified_at=now,
        before_state=before_state,
        after_state=_enrollment_snapshot(enrollment),
        note=payload.reason,
        request=request,
    )

    db.add(
        OutboxJob(
            job_type="email.access_changed",
            idempotency_key=f"access_changed:{enrollment.id}:{int(now.timestamp())}",
            payload={
                "to_email": enrollment.user.email,
                "student_name": enrollment.user.full_name,
                "reference_number": enrollment.reference_number,
                "batch_name": enrollment.batch.name,
                "new_status": enrollment.status,
                "reason": payload.reason,
                "synapse_url": settings.synapse_app_url,
            },
        )
    )

    db.commit()
    return serialize_admin_enrollment_detail(db, _load_enrollment_for_detail(db, enrollment.id))


# ---------------------------------------------------------------------------
# Roster Export (.xlsx / .csv)
# ---------------------------------------------------------------------------


ROSTER_HEADERS = [
    "Reference No.",
    "Full Name",
    "Email",
    "Mobile",
    "School",
    "Grad Year",
    "Program",
    "Batch Code",
    "Review Phase",
    "Attempt Status",
    "Academic Honors Claim",
    "Honors Status",
    "Application Status",
    "Payment Status",
    "Net Tuition (PHP)",
    "Total Paid (PHP)",
    "Remaining Balance (PHP)",
    "Approved At",
    "Registered At",
]


def export_roster(
    db: Session,
    *,
    fmt: str,
    search: str | None,
    program: str | None,
    batch_id: UUID | None,
    payment_status: str | None,
    application_status: str | None,
    latin_honors_status: str | None,
    actor: User,
    request: Request,
) -> tuple[bytes, str, str]:
    predicates = _build_enrollment_filters(
        search=search,
        program=program,
        batch_id=batch_id,
        payment_status=payment_status,
        application_status=application_status,
        latin_honors_status=latin_honors_status,
    )
    enrollments = list(
        db.scalars(
            select(Enrollment)
            .join(User, User.id == Enrollment.user_id)
            .options(
                joinedload(Enrollment.user).joinedload(User.student_profile),
                joinedload(Enrollment.batch),
            )
            .where(*predicates)
            .order_by(Enrollment.created_at.desc())
        ).all()
    )

    rows: list[list[Any]] = []
    for e in enrollments:
        prof = e.user.student_profile
        rows.append(
            [
                _safe_spreadsheet_cell(e.reference_number),
                _safe_spreadsheet_cell(e.user.full_name),
                _safe_spreadsheet_cell(e.user.email),
                _safe_spreadsheet_cell(prof.mobile_number if prof else ""),
                _safe_spreadsheet_cell(prof.school_name if prof else ""),
                prof.graduation_year if prof else "",
                e.program,
                _safe_spreadsheet_cell(e.batch.code),
                e.review_phase,
                e.exam_attempt_status,
                e.latin_honors_claim,
                e.latin_honors_status,
                e.status,
                e.payment_status,
                round(e.net_tuition_centavos / 100, 2),
                round(e.total_paid_centavos / 100, 2),
                round(e.balance_centavos / 100, 2),
                e.approved_at.isoformat() if e.approved_at else "",
                e.created_at.isoformat(),
            ]
        )

    stamp = datetime.now(MANILA_TZ).strftime("%Y%m%d-%H%M")
    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(ROSTER_HEADERS)
        writer.writerows(rows)
        file_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
        media_type = "text/csv; charset=utf-8"
        filename = f"mnrc-roster-{stamp}.csv"
    else:
        wb = Workbook()
        ws = wb.active
        assert ws is not None
        ws.title = "MNRC Roster"

        header_fill = PatternFill(start_color="0B1F33", end_color="0B1F33", fill_type="solid")
        header_font = Font(name="Work Sans", bold=True, color="FFFFFF", size=10)
        ws.append(ROSTER_HEADERS)
        for col_idx in range(1, len(ROSTER_HEADERS) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(vertical="center")

        for row_data in rows:
            ws.append(row_data)

        money_cols = (15, 16, 17)
        for row_idx in range(2, len(rows) + 2):
            for col_idx in money_cols:
                ws.cell(row=row_idx, column=col_idx).number_format = "#,##0.00"

        for col_idx, header in enumerate(ROSTER_HEADERS, start=1):
            max_len = len(header)
            for row_data in rows[:200]:
                max_len = max(max_len, len(str(row_data[col_idx - 1])))
            ws.column_dimensions[get_column_letter(col_idx)].width = min(max_len + 4, 40)

        out = io.BytesIO()
        wb.save(out)
        file_bytes = out.getvalue()
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        filename = f"mnrc-roster-{stamp}.xlsx"

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="export.roster",
        entity_type="export",
        after_state={
            "format": fmt,
            "row_count": len(rows),
            "filters": {
                "search": search,
                "program": program,
                "batch_id": str(batch_id) if batch_id else None,
                "payment_status": payment_status,
                "application_status": application_status,
                "latin_honors_status": latin_honors_status,
            },
        },
        note=f"Exported {len(rows)} roster row(s) as {fmt.upper()}",
        request=request,
    )
    db.commit()

    return file_bytes, media_type, filename
