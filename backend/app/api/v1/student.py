from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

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


@router.post(
    "/enrollments",
    response_model=EnrollmentOut,
    status_code=status.HTTP_201_CREATED,
)
def submit_preregistration(
    payload: PreRegistrationCreate,
    request: Request,
    current_user: RequireAuthenticated,
    db: Annotated[Session, Depends(get_db)],
) -> EnrollmentOut:
    return create_student_enrollment(
        db,
        user=current_user,
        payload=payload,
        request=request,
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
