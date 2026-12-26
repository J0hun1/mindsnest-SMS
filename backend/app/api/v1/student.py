from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile as StarletteUploadFile

from app.api.deps import RequireAuthenticated
from app.core.db import get_db
from app.schemas.student import AnnouncementOut, EnrollmentOut, PreRegistrationCreate
from app.services.student import (
    create_student_enrollment,
    get_student_enrollment,
    list_student_announcements,
    list_student_enrollments,
)

router = APIRouter(prefix="/student", tags=["Student Portal"])


def _extract_upload(value: object) -> StarletteUploadFile | None:
    if isinstance(value, StarletteUploadFile):
        return value
    return None


@router.post(
    "/enrollments",
    response_model=EnrollmentOut,
    status_code=status.HTTP_201_CREATED,
)
async def submit_preregistration(
    request: Request,
    current_user: RequireAuthenticated,
    db: Annotated[Session, Depends(get_db)],
) -> EnrollmentOut:
    """Accept official MNRC pre-registration as either multipart/form-data or application/json."""
    content_type = request.headers.get("content-type", "").lower()
    id_photo: StarletteUploadFile | None = None
    valid_id: StarletteUploadFile | None = None
    valid_id_back: StarletteUploadFile | None = None
    signature: StarletteUploadFile | None = None
    payment_proof: StarletteUploadFile | None = None

    try:
        if content_type.startswith("multipart/form-data"):
            form = await request.form()
            raw_payload = form.get("payload")
            if not isinstance(raw_payload, str):
                raise RequestValidationError(
                    [{"loc": ("body", "payload"), "msg": "Missing JSON payload field."}]
                )
            payload = PreRegistrationCreate.model_validate_json(raw_payload)
            id_photo = _extract_upload(form.get("id_photo"))
            valid_id = _extract_upload(form.get("valid_id"))
            valid_id_back = _extract_upload(form.get("valid_id_back"))
            signature = _extract_upload(form.get("signature"))
            payment_proof = _extract_upload(form.get("payment_proof"))
        else:
            raw_body = await request.body()
            payload = PreRegistrationCreate.model_validate_json(raw_body)
    except ValidationError as exc:
        raise RequestValidationError(exc.errors()) from exc

    return await run_in_threadpool(
        create_student_enrollment,
        db,
        user=current_user,
        payload=payload,
        request=request,
        id_photo=id_photo,
        valid_id=valid_id,
        valid_id_back=valid_id_back,
        signature=signature,
        payment_proof=payment_proof,
    )


@router.get("/enrollments", response_model=list[EnrollmentOut])
def get_my_enrollments(
    current_user: RequireAuthenticated,
    db: Annotated[Session, Depends(get_db)],
) -> list[EnrollmentOut]:
    return list_student_enrollments(db, user_id=current_user.id)


@router.get("/enrollments/{enrollment_id}", response_model=EnrollmentOut)
def get_my_enrollment_detail(
    enrollment_id: UUID,
    current_user: RequireAuthenticated,
    db: Annotated[Session, Depends(get_db)],
) -> EnrollmentOut:
    return get_student_enrollment(db, user_id=current_user.id, enrollment_id=enrollment_id)


@router.get("/announcements", response_model=list[AnnouncementOut])
def get_my_announcements(
    current_user: RequireAuthenticated,
    db: Annotated[Session, Depends(get_db)],
) -> list[AnnouncementOut]:
    return list_student_announcements(db, user_id=current_user.id)
