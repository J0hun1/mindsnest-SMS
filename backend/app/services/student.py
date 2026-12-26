from datetime import UTC, datetime
from uuid import UUID

from fastapi import Request, status
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.orm import Session, selectinload
from starlette.datastructures import UploadFile

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.enrollment import Batch, Enrollment, Payment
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
from app.services.storage import StoredImageResult, storage_service

_METHOD_TO_CHANNEL = {
    "cash": "manual_cash",
    "bdo": "manual_bdo",
    "gcash": "manual_gcash",
    "security_bank": "manual_security_bank",
}

FINAL_COACHING_TUITION_CENTAVOS = 600_000  # ₱6,000.00
BRIDGING_ONLINE_STUDENT_CENTAVOS = 500_000  # ₱5,000.00 (existing enrolled pay ₱3,000 in person)
BRIDGING_FULL_PACKAGE_CENTAVOS = 1_500_000  # ₱15,000.00


def _resolve_base_tuition_centavos(
    *,
    batch: Batch,
    review_phase: str,
) -> int:
    """Resolve official tuition in integer centavos for online pre-registration."""
    if review_phase == "full_review":
        return batch.tuition_centavos
    if review_phase == "final_coaching":
        return FINAL_COACHING_TUITION_CENTAVOS
    if batch.program != "PNLE":
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_REVIEW_PHASE",
            message="The NLE Bridging Program is only available under the Nursing Review Program.",
        )
    if review_phase == "bridging_only":
        return BRIDGING_ONLINE_STUDENT_CENTAVOS
    if review_phase == "bridging_package":
        return BRIDGING_FULL_PACKAGE_CENTAVOS
    return batch.tuition_centavos


def _next_reference_number(db: Session, now: datetime) -> str:
    """Generate race-free MNRC-YYYY-XXXX reference number via Postgres sequence."""
    dialect_name = db.bind.dialect.name if db.bind is not None else "postgresql"
    if dialect_name == "postgresql":
        seq_val = int(db.execute(text("SELECT nextval('sms.enrollment_ref_seq')")).scalar_one())
    else:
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
        is_first_time_mnrc=enrollment.is_first_time_mnrc,
        latin_honors_claim=enrollment.latin_honors_claim,  # type: ignore[arg-type]
        latin_honors_status=enrollment.latin_honors_status,  # type: ignore[arg-type]
        latin_honors_note=enrollment.latin_honors_note,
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
        batch=EnrollmentBatchSummaryOut.model_validate(enrollment.batch),
        payments=[PaymentSummaryOut.model_validate(p) for p in enrollment.payments],
    )


def create_student_enrollment(
    db: Session,
    *,
    user: User,
    payload: PreRegistrationCreate,
    request: Request,
    id_photo: UploadFile | None = None,
    valid_id: UploadFile | None = None,
    valid_id_back: UploadFile | None = None,
    signature: UploadFile | None = None,
    payment_proof: UploadFile | None = None,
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

    # 3. Validate & store uploaded images (Pillow WebP + EXIF strip -> private storage)
    uploaded_keys: list[str] = []
    stored_id_photo: StoredImageResult | None = None
    stored_valid_id: StoredImageResult | None = None
    stored_valid_id_back: StoredImageResult | None = None
    stored_signature: StoredImageResult | None = None
    stored_payment_proof: StoredImageResult | None = None

    try:
        if id_photo is not None and id_photo.filename:
            stored_id_photo = storage_service.save_uploaded_image(
                id_photo,
                category="id_photos",
                user_id=user.id,
                field_label="Formal 2x2 ID Photo",
            )
            uploaded_keys.append(stored_id_photo.storage_key)

        if valid_id is not None and valid_id.filename:
            stored_valid_id = storage_service.save_uploaded_image(
                valid_id,
                category="valid_ids",
                user_id=user.id,
                field_label="Valid Government-Issued ID (Front)",
            )
            uploaded_keys.append(stored_valid_id.storage_key)

        if valid_id_back is not None and valid_id_back.filename:
            stored_valid_id_back = storage_service.save_uploaded_image(
                valid_id_back,
                category="valid_ids",
                user_id=user.id,
                field_label="Valid Government-Issued ID (Back)",
            )
            uploaded_keys.append(stored_valid_id_back.storage_key)

        if signature is not None and signature.filename:
            stored_signature = storage_service.save_uploaded_image(
                signature,
                category="signatures",
                user_id=user.id,
                field_label="Handwritten Signature",
            )
            uploaded_keys.append(stored_signature.storage_key)

        if (
            payload.preferred_payment_method != "cash"
            and payment_proof is not None
            and payment_proof.filename
        ):
            stored_payment_proof = storage_service.save_uploaded_image(
                payment_proof,
                category="receipts",
                user_id=user.id,
                field_label="Proof of Payment",
            )
            uploaded_keys.append(stored_payment_proof.storage_key)

        # 4. Sync official full name & upsert reusable student profile
        user.full_name = payload.full_name
        profile = db.get(StudentProfile, user.id)
        if profile is None:
            profile = StudentProfile(
                user_id=user.id,
                mobile_number=payload.mobile_number,
                school_name=payload.school_name,
                graduation_year=payload.graduation_year,
                date_of_birth=payload.date_of_birth,
                complete_address=payload.complete_address,
                course_degree=payload.course_degree,
                facebook_profile=payload.facebook_profile,
                facebook_link=payload.facebook_link,
                emergency_contact_name=payload.emergency_contact_name,
                emergency_contact_number=payload.emergency_contact_number,
                emergency_contact_relationship=payload.emergency_contact_relationship,
                id_photo_storage_key=stored_id_photo.storage_key if stored_id_photo else None,
                valid_id_storage_key=stored_valid_id.storage_key if stored_valid_id else None,
                valid_id_back_storage_key=(
                    stored_valid_id_back.storage_key if stored_valid_id_back else None
                ),
            )
            db.add(profile)
        else:
            profile.mobile_number = payload.mobile_number
            profile.school_name = payload.school_name
            profile.graduation_year = payload.graduation_year
            if payload.date_of_birth is not None:
                profile.date_of_birth = payload.date_of_birth
            if payload.complete_address is not None:
                profile.complete_address = payload.complete_address
            if payload.course_degree is not None:
                profile.course_degree = payload.course_degree
            if payload.facebook_profile is not None:
                profile.facebook_profile = payload.facebook_profile
            if payload.facebook_link is not None:
                profile.facebook_link = payload.facebook_link
            if payload.emergency_contact_name is not None:
                profile.emergency_contact_name = payload.emergency_contact_name
            if payload.emergency_contact_number is not None:
                profile.emergency_contact_number = payload.emergency_contact_number
            if payload.emergency_contact_relationship is not None:
                profile.emergency_contact_relationship = payload.emergency_contact_relationship
            if stored_id_photo is not None:
                profile.id_photo_storage_key = stored_id_photo.storage_key
            if stored_valid_id is not None:
                profile.valid_id_storage_key = stored_valid_id.storage_key
            if stored_valid_id_back is not None:
                profile.valid_id_back_storage_key = stored_valid_id_back.storage_key

        # 5. Create enrollment (Latin Honors starts `pending` with `discount_centavos = 0`)
        base_tuition_centavos = _resolve_base_tuition_centavos(
            batch=batch,
            review_phase=payload.review_phase,
        )
        honors_status = "not_applicable" if payload.latin_honors_claim == "none" else "pending"
        reference_number = _next_reference_number(db, now)
        initial_payment_status = "for_verification" if stored_payment_proof else "unpaid"

        enrollment = Enrollment(
            reference_number=reference_number,
            user_id=user.id,
            batch_id=batch.id,
            program=batch.program,
            exam_attempt_status=payload.exam_attempt_status,
            is_first_time_mnrc=payload.is_first_time_mnrc,
            latin_honors_claim=payload.latin_honors_claim,
            latin_honors_status=honors_status,
            referral_source=payload.referral_source,
            referral_name=payload.referral_name,
            review_phase=payload.review_phase,
            preferred_payment_method=payload.preferred_payment_method,
            status="pending",
            payment_status=initial_payment_status,
            base_tuition_centavos=base_tuition_centavos,
            discount_centavos=0,
            total_paid_centavos=0,
            access_expires_at=batch.access_expires_at,
            terms_accepted=True,
            terms_accepted_at=now,
            signature_storage_key=stored_signature.storage_key if stored_signature else None,
            dpa_consent_accepted=True,
            dpa_consent_at=now,
            dpa_consent_version=payload.dpa_consent_version,
        )
        db.add(enrollment)
        db.flush()

        # 6. If student attached GCash/BDO/Security Bank proof, log pending payment for staff review
        if stored_payment_proof is not None:
            reported_amount = (
                payload.initial_payment_amount_centavos
                or min(batch.min_downpayment_centavos, base_tuition_centavos)
            )
            payment_type = (
                "full_payment" if reported_amount >= base_tuition_centavos else "downpayment"
            )
            db.add(
                Payment(
                    enrollment_id=enrollment.id,
                    payment_type=payment_type,
                    channel=_METHOD_TO_CHANNEL[payload.preferred_payment_method],
                    provider="manual",
                    amount_centavos=reported_amount,
                    reference_number=payload.initial_payment_reference or "SUBMITTED-WITH-PREREG",
                    status="for_verification",
                    receipt_r2_key=stored_payment_proof.storage_key,
                    receipt_mime_type=stored_payment_proof.mime_type,
                    receipt_size_bytes=stored_payment_proof.size_bytes,
                    receipt_sha256=stored_payment_proof.sha256,
                    paid_at=now,
                )
            )

        # 7. Immutable audit log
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
                "review_phase": enrollment.review_phase,
                "preferred_payment_method": enrollment.preferred_payment_method,
                "status": enrollment.status,
                "payment_status": enrollment.payment_status,
                "latin_honors_claim": enrollment.latin_honors_claim,
                "latin_honors_status": enrollment.latin_honors_status,
                "base_tuition_centavos": enrollment.base_tuition_centavos,
                "has_id_photo": bool(profile.id_photo_storage_key),
                "has_valid_id": bool(profile.valid_id_storage_key),
                "has_signature": bool(enrollment.signature_storage_key),
                "has_payment_proof": stored_payment_proof is not None,
                "dpa_consent_version": enrollment.dpa_consent_version,
            },
            request=request,
        )

        # 8. Transactional outbox email job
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
                    "review_phase": enrollment.review_phase,
                    "preferred_payment_method": enrollment.preferred_payment_method,
                    "base_tuition_centavos": base_tuition_centavos,
                    "min_downpayment_centavos": min(
                        batch.min_downpayment_centavos, base_tuition_centavos
                    ),
                },
            )
        )

        db.commit()
    except Exception:
        db.rollback()
        for key in uploaded_keys:
            storage_service.delete_quietly(key)
        raise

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
