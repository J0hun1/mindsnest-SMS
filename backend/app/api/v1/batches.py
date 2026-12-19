from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.exceptions import AppError
from app.models.enrollment import Batch, Enrollment
from app.schemas.batches import BatchPublicOut

router = APIRouter(prefix="/batches", tags=["Batches"])


def _to_public_batch(batch: Batch, confirmed_count: int) -> BatchPublicOut:
    return BatchPublicOut(
        id=batch.id,
        code=batch.code,
        program=batch.program,  # type: ignore[arg-type]
        name=batch.name,
        modality=batch.modality,  # type: ignore[arg-type]
        capacity=batch.capacity,
        confirmed_count=confirmed_count,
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
    )


@router.get("", response_model=list[BatchPublicOut])
def list_open_batches(
    db: Annotated[Session, Depends(get_db)],
    program: Literal["PNLE", "RTLE"] | None = Query(default=None),
) -> list[BatchPublicOut]:
    confirmed_subq = (
        select(
            Enrollment.batch_id.label("batch_id"),
            func.count(Enrollment.id).label("confirmed_count"),
        )
        .where(Enrollment.status == "active")
        .group_by(Enrollment.batch_id)
        .subquery()
    )

    stmt = (
        select(Batch, func.coalesce(confirmed_subq.c.confirmed_count, 0).label("confirmed_count"))
        .outerjoin(confirmed_subq, Batch.id == confirmed_subq.c.batch_id)
        .where(Batch.is_open_for_registration.is_(True))
        .order_by(Batch.start_date.asc(), Batch.program.asc(), Batch.code.asc())
    )
    if program is not None:
        stmt = stmt.where(Batch.program == program)

    rows = db.execute(stmt).all()
    return [_to_public_batch(batch, int(confirmed_count)) for batch, confirmed_count in rows]


@router.get("/{batch_id}", response_model=BatchPublicOut)
def get_open_batch(
    batch_id: UUID,
    db: Annotated[Session, Depends(get_db)],
) -> BatchPublicOut:
    batch = db.scalar(
        select(Batch).where(Batch.id == batch_id, Batch.is_open_for_registration.is_(True))
    )
    if batch is None:
        raise AppError(
            status_code=status.HTTP_404_NOT_FOUND,
            code="BATCH_NOT_FOUND",
            message="Requested F2F batch was not found or is closed for registration.",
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
    return _to_public_batch(batch, int(confirmed_count))
