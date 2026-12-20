import math
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.security import hash_password
from app.models.enrollment import Batch, Enrollment
from app.models.operations import Announcement, AuditLog
from app.models.user import RefreshToken, User
from app.schemas.admin import (
    AdminAnnouncementOut,
    AdminBatchOut,
    AdminUserCreateRequest,
    AdminUserOut,
    AdminUserUpdateRequest,
    AnnouncementCreateRequest,
    AnnouncementUpdateRequest,
    AuditLogListOut,
    BatchCreateRequest,
    BatchUpdateRequest,
    PaginationMeta,
)
from app.services.admin_enrollments import serialize_audit_logs
from app.services.audit import record_audit_log


def _batch_snapshot(batch: Batch) -> dict[str, Any]:
    return {
        "batch_id": str(batch.id),
        "code": batch.code,
        "program": batch.program,
        "name": batch.name,
        "modality": batch.modality,
        "capacity": batch.capacity,
        "tuition_centavos": batch.tuition_centavos,
        "min_downpayment_centavos": batch.min_downpayment_centavos,
        "cum_laude_discount_centavos": batch.cum_laude_discount_centavos,
        "magna_cum_laude_discount_centavos": batch.magna_cum_laude_discount_centavos,
        "summa_cum_laude_discount_centavos": batch.summa_cum_laude_discount_centavos,
        "start_date": batch.start_date.isoformat(),
        "end_date": batch.end_date.isoformat(),
        "access_expires_at": batch.access_expires_at.isoformat(),
        "schedule_summary": batch.schedule_summary,
        "is_open_for_registration": batch.is_open_for_registration,
    }


def _user_snapshot(user: User) -> dict[str, Any]:
    return {
        "user_id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_active": user.is_active,
    }


def _announcement_snapshot(ann: Announcement) -> dict[str, Any]:
    return {
        "announcement_id": str(ann.id),
        "batch_id": str(ann.batch_id) if ann.batch_id else None,
        "program": ann.program,
        "category": ann.category,
        "title": ann.title,
        "is_pinned": ann.is_pinned,
    }


def _serialize_batch(
    batch: Batch,
    *,
    confirmed_count: int,
    pending_count: int,
) -> AdminBatchOut:
    return AdminBatchOut(
        id=batch.id,
        code=batch.code,
        program=batch.program,  # type: ignore[arg-type]
        name=batch.name,
        modality=batch.modality,  # type: ignore[arg-type]
        capacity=batch.capacity,
        confirmed_count=confirmed_count,
        pending_count=pending_count,
        remaining_slots=max(batch.capacity - confirmed_count, 0),
        tuition_centavos=batch.tuition_centavos,
        min_downpayment_centavos=batch.min_downpayment_centavos,
        cum_laude_discount_centavos=batch.cum_laude_discount_centavos,
        magna_cum_laude_discount_centavos=batch.magna_cum_laude_discount_centavos,
        summa_cum_laude_discount_centavos=batch.summa_cum_laude_discount_centavos,
        start_date=batch.start_date,
        end_date=batch.end_date,
        access_expires_at=batch.access_expires_at,
        schedule_summary=batch.schedule_summary,
        is_open_for_registration=batch.is_open_for_registration,
        created_at=batch.created_at,
    )


# ---------------------------------------------------------------------------
# Batches Management
# ---------------------------------------------------------------------------


def list_admin_batches(db: Session) -> list[AdminBatchOut]:
    batches = list(
        db.scalars(
            select(Batch).order_by(
                Batch.is_open_for_registration.desc(),
                Batch.start_date.asc(),
                Batch.code.asc(),
            )
        ).all()
    )
    if not batches:
        return []

    batch_ids = [b.id for b in batches]
    confirmed_counts = {
        b_id: int(cnt)
        for b_id, cnt in db.execute(
            select(Enrollment.batch_id, func.count(Enrollment.id))
            .where(Enrollment.batch_id.in_(batch_ids), Enrollment.status == "active")
            .group_by(Enrollment.batch_id)
        ).all()
    }
    pending_counts = {
        b_id: int(cnt)
        for b_id, cnt in db.execute(
            select(Enrollment.batch_id, func.count(Enrollment.id))
            .where(Enrollment.batch_id.in_(batch_ids), Enrollment.status == "pending")
            .group_by(Enrollment.batch_id)
        ).all()
    }
    return [
        _serialize_batch(
            batch,
            confirmed_count=confirmed_counts.get(batch.id, 0),
            pending_count=pending_counts.get(batch.id, 0),
        )
        for batch in batches
    ]


def create_batch(
    db: Session,
    *,
    payload: BatchCreateRequest,
    actor: User,
    request: Request,
) -> AdminBatchOut:
    existing = db.scalar(select(Batch).where(func.upper(Batch.code) == payload.code.upper()))
    if existing is not None:
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="BATCH_CODE_EXISTS",
            message=f"Batch code '{payload.code}' already exists.",
        )

    batch = Batch(
        code=payload.code,
        program=payload.program,
        name=payload.name.strip(),
        modality="F2F",
        capacity=payload.capacity,
        tuition_centavos=payload.tuition_centavos,
        min_downpayment_centavos=payload.min_downpayment_centavos,
        cum_laude_discount_centavos=payload.cum_laude_discount_centavos,
        magna_cum_laude_discount_centavos=payload.magna_cum_laude_discount_centavos,
        summa_cum_laude_discount_centavos=payload.summa_cum_laude_discount_centavos,
        start_date=payload.start_date,
        end_date=payload.end_date,
        access_expires_at=payload.access_expires_at,
        schedule_summary=payload.schedule_summary.strip() if payload.schedule_summary else None,
        is_open_for_registration=payload.is_open_for_registration,
    )
    db.add(batch)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="batch.created",
        entity_type="batch",
        entity_id=batch.id,
        after_state=_batch_snapshot(batch),
        request=request,
    )
    db.commit()
    db.refresh(batch)
    return _serialize_batch(batch, confirmed_count=0, pending_count=0)


def update_batch(
    db: Session,
    *,
    batch_id: UUID,
    payload: BatchUpdateRequest,
    actor: User,
    request: Request,
) -> AdminBatchOut:
    batch = db.get(Batch, batch_id)
    if batch is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="BATCH_NOT_FOUND",
            message="Batch not found.",
        )

    before_state = _batch_snapshot(batch)
    updates = payload.model_dump(exclude_unset=True)

    next_start = updates.get("start_date", batch.start_date)
    next_end = updates.get("end_date", batch.end_date)
    next_tuition = updates.get("tuition_centavos", batch.tuition_centavos)
    next_dp = updates.get("min_downpayment_centavos", batch.min_downpayment_centavos)
    next_cum = updates.get("cum_laude_discount_centavos", batch.cum_laude_discount_centavos)
    next_magna = updates.get(
        "magna_cum_laude_discount_centavos", batch.magna_cum_laude_discount_centavos
    )
    next_summa = updates.get(
        "summa_cum_laude_discount_centavos", batch.summa_cum_laude_discount_centavos
    )

    if next_end < next_start:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_DATE_RANGE",
            message="End date must be on or after start date.",
        )
    if next_dp > next_tuition:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_DOWNPAYMENT",
            message="Registration fee / minimum downpayment cannot exceed tuition.",
        )
    if max(next_cum, next_magna, next_summa) > next_tuition:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_HONORS_DISCOUNT",
            message="Academic honors discounts cannot exceed tuition.",
        )

    for key, value in updates.items():
        if key in ("name", "schedule_summary") and isinstance(value, str):
            value = value.strip() or None if key == "schedule_summary" else value.strip()
        setattr(batch, key, value)

    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="batch.updated",
        entity_type="batch",
        entity_id=batch.id,
        before_state=before_state,
        after_state=_batch_snapshot(batch),
        request=request,
    )
    db.commit()
    db.refresh(batch)

    confirmed_count = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.batch_id == batch.id,
                Enrollment.status == "active",
            )
        )
        or 0
    )
    pending_count = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.batch_id == batch.id,
                Enrollment.status == "pending",
            )
        )
        or 0
    )
    return _serialize_batch(batch, confirmed_count=confirmed_count, pending_count=pending_count)


# ---------------------------------------------------------------------------
# Staff & Admin User Management [Admin Only]
# ---------------------------------------------------------------------------


def list_admin_users(db: Session, *, search: str | None = None) -> list[AdminUserOut]:
    predicates: list[Any] = [User.role.in_(("staff", "admin"))]
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        predicates.append(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))

    users = list(
        db.scalars(
            select(User).where(*predicates).order_by(User.role.asc(), User.created_at.asc())
        ).all()
    )
    return [
        AdminUserOut(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=u.role,  # type: ignore[arg-type]
            is_active=u.is_active,
            last_login_at=u.last_login_at,
            created_at=u.created_at,
        )
        for u in users
    ]


def create_admin_user(
    db: Session,
    *,
    payload: AdminUserCreateRequest,
    actor: User,
    request: Request,
) -> AdminUserOut:
    normalized_email = str(payload.email).strip().lower()
    existing = db.scalar(select(User).where(func.lower(User.email) == normalized_email))
    if existing is not None:
        raise AppError(
            status_code=status.HTTP_409_CONFLICT,
            code="EMAIL_ALREADY_EXISTS",
            message="An account with that email address already exists.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="user.created",
        entity_type="user",
        entity_id=user.id,
        after_state=_user_snapshot(user),
        request=request,
    )
    db.commit()
    db.refresh(user)
    return AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,  # type: ignore[arg-type]
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def update_admin_user(
    db: Session,
    *,
    user_id: UUID,
    payload: AdminUserUpdateRequest,
    actor: User,
    request: Request,
) -> AdminUserOut:
    user = db.get(User, user_id)
    if user is None or user.role not in ("staff", "admin"):
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="USER_NOT_FOUND",
            message="Staff or Admin account not found.",
        )

    if user.id == actor.id and (
        payload.is_active is False or (payload.role is not None and payload.role != "admin")
    ):
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="CANNOT_MODIFY_SELF",
            message="You cannot deactivate or demote your own Admin account.",
        )

    before_state = _user_snapshot(user)
    revoke_sessions = False
    password_reset = False

    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        if user.is_active and not payload.is_active:
            revoke_sessions = True
        user.is_active = payload.is_active
    if payload.new_password is not None:
        user.password_hash = hash_password(payload.new_password)
        revoke_sessions = True
        password_reset = True

    if revoke_sessions:
        now = datetime.now(UTC)
        active_tokens = db.scalars(
            select(RefreshToken).where(
                RefreshToken.user_id == user.id,
                RefreshToken.revoked_at.is_(None),
            )
        ).all()
        for token_row in active_tokens:
            token_row.revoked_at = now

    after_state = _user_snapshot(user)
    if password_reset:
        after_state["password_reset"] = True

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="user.updated",
        entity_type="user",
        entity_id=user.id,
        before_state=before_state,
        after_state=after_state,
        note="Password reset & sessions revoked" if password_reset else None,
        request=request,
    )
    db.commit()
    db.refresh(user)
    return AdminUserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,  # type: ignore[arg-type]
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


# ---------------------------------------------------------------------------
# Announcements Management
# ---------------------------------------------------------------------------


def _serialize_announcements(db: Session, rows: list[Announcement]) -> list[AdminAnnouncementOut]:
    batch_ids = {a.batch_id for a in rows if a.batch_id is not None}
    user_ids = {a.created_by for a in rows}
    batches = (
        {b.id: b for b in db.scalars(select(Batch).where(Batch.id.in_(batch_ids))).all()}
        if batch_ids
        else {}
    )
    users = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )
    return [
        AdminAnnouncementOut(
            id=a.id,
            batch_id=a.batch_id,
            batch_code=batches[a.batch_id].code if a.batch_id and a.batch_id in batches else None,
            program=a.program,  # type: ignore[arg-type]
            category=a.category,  # type: ignore[arg-type]
            title=a.title,
            body=a.body,
            is_pinned=a.is_pinned,
            published_at=a.published_at,
            created_by=a.created_by,
            created_by_name=users[a.created_by].full_name if a.created_by in users else None,
            created_at=a.created_at,
        )
        for a in rows
    ]


def list_admin_announcements(db: Session) -> list[AdminAnnouncementOut]:
    rows = list(
        db.scalars(
            select(Announcement).order_by(
                Announcement.is_pinned.desc(),
                Announcement.published_at.desc(),
            )
        ).all()
    )
    return _serialize_announcements(db, rows)


def create_announcement(
    db: Session,
    *,
    payload: AnnouncementCreateRequest,
    actor: User,
    request: Request,
) -> AdminAnnouncementOut:
    resolved_program = payload.program
    if payload.batch_id is not None:
        batch = db.get(Batch, payload.batch_id)
        if batch is None:
            raise AppError(
                status_code=status.HTTP_404_NOT_FOUND,
                code="BATCH_NOT_FOUND",
                message="Selected batch does not exist.",
            )
        resolved_program = batch.program  # type: ignore[assignment]

    ann = Announcement(
        batch_id=payload.batch_id,
        program=resolved_program,
        category=payload.category,
        title=payload.title,
        body=payload.body,
        is_pinned=payload.is_pinned,
        published_at=datetime.now(UTC),
        created_by=actor.id,
    )
    db.add(ann)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="announcement.created",
        entity_type="announcement",
        entity_id=ann.id,
        after_state=_announcement_snapshot(ann),
        request=request,
    )
    db.commit()
    db.refresh(ann)
    return _serialize_announcements(db, [ann])[0]


def update_announcement(
    db: Session,
    *,
    announcement_id: UUID,
    payload: AnnouncementUpdateRequest,
    actor: User,
    request: Request,
) -> AdminAnnouncementOut:
    ann = db.get(Announcement, announcement_id)
    if ann is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="ANNOUNCEMENT_NOT_FOUND",
            message="Announcement not found.",
        )

    before_state = _announcement_snapshot(ann)
    updates = payload.model_dump(exclude_unset=True)

    if "batch_id" in updates and updates["batch_id"] is not None:
        batch = db.get(Batch, updates["batch_id"])
        if batch is None:
            raise AppError(
                status_code=status.HTTP_404_NOT_FOUND,
                code="BATCH_NOT_FOUND",
                message="Selected batch does not exist.",
            )
        updates["program"] = batch.program

    for key, value in updates.items():
        setattr(ann, key, value)

    db.flush()
    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="announcement.updated",
        entity_type="announcement",
        entity_id=ann.id,
        before_state=before_state,
        after_state=_announcement_snapshot(ann),
        request=request,
    )
    db.commit()
    db.refresh(ann)
    return _serialize_announcements(db, [ann])[0]


def delete_announcement(
    db: Session,
    *,
    announcement_id: UUID,
    actor: User,
    request: Request,
) -> None:
    ann = db.get(Announcement, announcement_id)
    if ann is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="ANNOUNCEMENT_NOT_FOUND",
            message="Announcement not found.",
        )
    before_state = _announcement_snapshot(ann)
    db.delete(ann)
    record_audit_log(
        db,
        actor_user_id=actor.id,
        action="announcement.deleted",
        entity_type="announcement",
        entity_id=announcement_id,
        before_state=before_state,
        request=request,
    )
    db.commit()


# ---------------------------------------------------------------------------
# Audit Log Explorer [Admin Only]
# ---------------------------------------------------------------------------


def list_audit_logs(
    db: Session,
    *,
    action: str | None = None,
    entity_type: str | None = None,
    entity_id: UUID | None = None,
    actor_user_id: UUID | None = None,
    search: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    page: int = 1,
    page_size: int = 25,
) -> AuditLogListOut:
    predicates: list[Any] = []
    if action:
        predicates.append(AuditLog.action == action)
    if entity_type:
        predicates.append(AuditLog.entity_type == entity_type)
    if entity_id:
        predicates.append(AuditLog.entity_id == entity_id)
    if actor_user_id:
        predicates.append(AuditLog.actor_user_id == actor_user_id)
    if date_from:
        predicates.append(AuditLog.created_at >= date_from)
    if date_to:
        predicates.append(AuditLog.created_at <= date_to)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        matching_user_ids = list(
            db.scalars(
                select(User.id).where(
                    or_(User.full_name.ilike(pattern), User.email.ilike(pattern))
                )
            ).all()
        )
        search_clauses = [
            AuditLog.action.ilike(pattern),
            AuditLog.note.ilike(pattern),
        ]
        if matching_user_ids:
            search_clauses.append(AuditLog.actor_user_id.in_(matching_user_ids))
        predicates.append(or_(*search_clauses))

    total_items = int(db.scalar(select(func.count(AuditLog.id)).where(*predicates)) or 0)
    offset = (page - 1) * page_size
    logs = list(
        db.scalars(
            select(AuditLog)
            .where(*predicates)
            .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .offset(offset)
            .limit(page_size)
        ).all()
    )
    total_pages = max(1, math.ceil(total_items / page_size)) if total_items > 0 else 1
    return AuditLogListOut(
        items=serialize_audit_logs(db, logs),
        meta=PaginationMeta(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        ),
    )
