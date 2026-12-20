from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import RequireAdmin, RequireStaffOrAdmin
from app.core.db import get_db
from app.schemas.admin import (
    AccessStatusUpdateRequest,
    AdminAnnouncementOut,
    AdminBatchOut,
    AdminEnrollmentDetailOut,
    AdminEnrollmentListOut,
    AdminUserCreateRequest,
    AdminUserOut,
    AdminUserUpdateRequest,
    AnnouncementCreateRequest,
    AnnouncementUpdateRequest,
    AuditLogListOut,
    BatchCreateRequest,
    BatchUpdateRequest,
    DashboardKpisOut,
    DocumentKind,
    DocumentUrlOut,
    EnrollmentDiscountUpdateRequest,
    FlagPaymentRequest,
    LatinHonorsDecisionRequest,
    ProgramCode,
    RecordPaymentRequest,
    VerifyPaymentRequest,
    VoidPaymentRequest,
)
from app.services import admin_enrollments, admin_operations

router = APIRouter(prefix="/admin", tags=["admin"])


# ---------------------------------------------------------------------------
# KPIs & Enrollment Queue (Staff & Admin)
# ---------------------------------------------------------------------------


@router.get("/dashboard/kpis", response_model=DashboardKpisOut)
def get_kpis(
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
    program: ProgramCode | None = Query(default=None),
    batch_id: UUID | None = Query(default=None),
) -> DashboardKpisOut:
    return admin_enrollments.get_dashboard_kpis(db, program=program, batch_id=batch_id)


@router.get("/enrollments", response_model=AdminEnrollmentListOut)
def get_enrollments(
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
    search: str | None = Query(default=None, max_length=120),
    program: ProgramCode | None = Query(default=None),
    batch_id: UUID | None = Query(default=None),
    payment_status: Literal["unpaid", "for_verification", "verified", "flagged"] | None = Query(
        default=None
    ),
    application_status: Literal[
        "pending", "approved", "incomplete", "suspended", "revoked", "completed"
    ]
    | None = Query(default=None),
    latin_honors_status: Literal["not_applicable", "pending", "confirmed", "declined"]
    | None = Query(default=None),
    sort_by: Literal["created_at", "reference_number", "balance_centavos", "full_name"] = Query(
        default="created_at"
    ),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> AdminEnrollmentListOut:
    return admin_enrollments.list_admin_enrollments(
        db,
        search=search,
        program=program,
        batch_id=batch_id,
        payment_status=payment_status,
        application_status=application_status,
        latin_honors_status=latin_honors_status,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.get("/enrollments/{enrollment_id}", response_model=AdminEnrollmentDetailOut)
def get_enrollment_detail(
    enrollment_id: UUID,
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.get_admin_enrollment_detail(db, enrollment_id)


# ---------------------------------------------------------------------------
# Private Document & Receipt Viewers (Staff & Admin, RBAC-gated)
# ---------------------------------------------------------------------------


@router.get(
    "/enrollments/{enrollment_id}/documents/{doc_kind}/url",
    response_model=DocumentUrlOut,
)
def get_enrollment_document_url(
    enrollment_id: UUID,
    doc_kind: DocumentKind,
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> DocumentUrlOut:
    return admin_enrollments.get_enrollment_document_url_info(db, enrollment_id, doc_kind)


@router.get("/enrollments/{enrollment_id}/documents/{doc_kind}")
def stream_enrollment_document(
    enrollment_id: UUID,
    doc_kind: DocumentKind,
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    content = admin_enrollments.read_enrollment_document_bytes(db, enrollment_id, doc_kind)
    return Response(
        content=content,
        media_type="image/webp",
        headers={"Cache-Control": "private, no-store"},
    )


@router.get("/payments/{payment_id}/receipt-url", response_model=DocumentUrlOut)
def get_payment_receipt_url(
    payment_id: UUID,
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> DocumentUrlOut:
    return admin_enrollments.get_payment_receipt_url_info(db, payment_id)


@router.get("/payments/{payment_id}/receipt")
def stream_payment_receipt(
    payment_id: UUID,
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    content, mime_type = admin_enrollments.read_payment_receipt_bytes(db, payment_id)
    return Response(
        content=content,
        media_type=mime_type,
        headers={"Cache-Control": "private, no-store"},
    )


# ---------------------------------------------------------------------------
# Financial, Honors & Access Actions
# ---------------------------------------------------------------------------


@router.post(
    "/enrollments/{enrollment_id}/payments",
    response_model=AdminEnrollmentDetailOut,
    status_code=status.HTTP_201_CREATED,
)
def record_payment(
    enrollment_id: UUID,
    payload: RecordPaymentRequest,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.record_f2f_payment(
        db,
        enrollment_id=enrollment_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.post("/payments/{payment_id}/verify", response_model=AdminEnrollmentDetailOut)
def verify_payment(
    payment_id: UUID,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
    payload: VerifyPaymentRequest | None = None,
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.verify_pending_payment(
        db,
        payment_id=payment_id,
        payload=payload or VerifyPaymentRequest(),
        actor=actor,
        request=request,
    )


@router.post("/payments/{payment_id}/flag", response_model=AdminEnrollmentDetailOut)
def flag_payment_route(
    payment_id: UUID,
    payload: FlagPaymentRequest,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.flag_payment(
        db,
        payment_id=payment_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.post("/payments/{payment_id}/void", response_model=AdminEnrollmentDetailOut)
def void_payment_route(
    payment_id: UUID,
    payload: VoidPaymentRequest,
    request: Request,
    actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.void_payment(
        db,
        payment_id=payment_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.post("/enrollments/{enrollment_id}/latin-honors", response_model=AdminEnrollmentDetailOut)
def decide_honors_route(
    enrollment_id: UUID,
    payload: LatinHonorsDecisionRequest,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.decide_latin_honors(
        db,
        enrollment_id=enrollment_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.post("/enrollments/{enrollment_id}/discount", response_model=AdminEnrollmentDetailOut)
def update_discount_route(
    enrollment_id: UUID,
    payload: EnrollmentDiscountUpdateRequest,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.update_enrollment_discount(
        db,
        enrollment_id=enrollment_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.post("/enrollments/{enrollment_id}/access", response_model=AdminEnrollmentDetailOut)
def update_access_route(
    enrollment_id: UUID,
    payload: AccessStatusUpdateRequest,
    request: Request,
    actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminEnrollmentDetailOut:
    return admin_enrollments.update_enrollment_access(
        db,
        enrollment_id=enrollment_id,
        payload=payload,
        actor=actor,
        request=request,
    )


# ---------------------------------------------------------------------------
# Roster Export (.xlsx / .csv)
# ---------------------------------------------------------------------------


@router.get("/exports/roster")
def export_roster_route(
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
    format: Literal["xlsx", "csv"] = Query(default="xlsx"),
    search: str | None = Query(default=None, max_length=120),
    program: ProgramCode | None = Query(default=None),
    batch_id: UUID | None = Query(default=None),
    payment_status: Literal["unpaid", "for_verification", "verified", "flagged"] | None = Query(
        default=None
    ),
    application_status: Literal[
        "pending", "approved", "incomplete", "suspended", "revoked", "completed"
    ]
    | None = Query(default=None),
    latin_honors_status: Literal["not_applicable", "pending", "confirmed", "declined"]
    | None = Query(default=None),
) -> Response:
    content, media_type, filename = admin_enrollments.export_roster(
        db,
        fmt=format,
        search=search,
        program=program,
        batch_id=batch_id,
        payment_status=payment_status,
        application_status=application_status,
        latin_honors_status=latin_honors_status,
        actor=actor,
        request=request,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


# ---------------------------------------------------------------------------
# Batches, Staff Users, Announcements & Audit Logs
# ---------------------------------------------------------------------------


@router.get("/batches", response_model=list[AdminBatchOut])
def get_batches(
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> list[AdminBatchOut]:
    return admin_operations.list_admin_batches(db)


@router.post("/batches", response_model=AdminBatchOut, status_code=status.HTTP_201_CREATED)
def create_batch_route(
    payload: BatchCreateRequest,
    request: Request,
    actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminBatchOut:
    return admin_operations.create_batch(db, payload=payload, actor=actor, request=request)


@router.patch("/batches/{batch_id}", response_model=AdminBatchOut)
def update_batch_route(
    batch_id: UUID,
    payload: BatchUpdateRequest,
    request: Request,
    actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminBatchOut:
    return admin_operations.update_batch(
        db,
        batch_id=batch_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.get("/users", response_model=list[AdminUserOut])
def get_admin_users(
    _actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
    search: str | None = Query(default=None, max_length=120),
) -> list[AdminUserOut]:
    return admin_operations.list_admin_users(db, search=search)


@router.post("/users", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
def create_admin_user_route(
    payload: AdminUserCreateRequest,
    request: Request,
    actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminUserOut:
    return admin_operations.create_admin_user(db, payload=payload, actor=actor, request=request)


@router.patch("/users/{user_id}", response_model=AdminUserOut)
def update_admin_user_route(
    user_id: UUID,
    payload: AdminUserUpdateRequest,
    request: Request,
    actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminUserOut:
    return admin_operations.update_admin_user(
        db,
        user_id=user_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.get("/announcements", response_model=list[AdminAnnouncementOut])
def get_announcements(
    _actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> list[AdminAnnouncementOut]:
    return admin_operations.list_admin_announcements(db)


@router.post(
    "/announcements",
    response_model=AdminAnnouncementOut,
    status_code=status.HTTP_201_CREATED,
)
def create_announcement_route(
    payload: AnnouncementCreateRequest,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminAnnouncementOut:
    return admin_operations.create_announcement(db, payload=payload, actor=actor, request=request)


@router.patch("/announcements/{announcement_id}", response_model=AdminAnnouncementOut)
def update_announcement_route(
    announcement_id: UUID,
    payload: AnnouncementUpdateRequest,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> AdminAnnouncementOut:
    return admin_operations.update_announcement(
        db,
        announcement_id=announcement_id,
        payload=payload,
        actor=actor,
        request=request,
    )


@router.delete("/announcements/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_announcement_route(
    announcement_id: UUID,
    request: Request,
    actor: RequireStaffOrAdmin,
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    admin_operations.delete_announcement(
        db,
        announcement_id=announcement_id,
        actor=actor,
        request=request,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/audit-logs", response_model=AuditLogListOut)
def get_audit_logs_route(
    _actor: RequireAdmin,
    db: Annotated[Session, Depends(get_db)],
    action: str | None = Query(default=None, max_length=64),
    entity_type: Literal["enrollment", "payment", "batch", "user", "announcement", "export"]
    | None = Query(default=None),
    entity_id: UUID | None = Query(default=None),
    actor_user_id: UUID | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> AuditLogListOut:
    return admin_operations.list_audit_logs(
        db,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        actor_user_id=actor_user_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )
