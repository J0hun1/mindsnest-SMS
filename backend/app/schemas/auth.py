from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class StudentProfileOut(BaseModel):
    mobile_number: str
    school_name: str
    graduation_year: int
    date_of_birth: date | None = None
    complete_address: str | None = None
    course_degree: str | None = None
    facebook_profile: str | None = None
    facebook_link: str | None = None
    emergency_contact_name: str | None = None
    emergency_contact_number: str | None = None
    emergency_contact_relationship: str | None = None
    has_id_photo: bool = False
    has_valid_id: bool = False

    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    avatar_url: str | None = None
    role: Literal["student", "staff", "admin"]
    is_active: bool
    last_login_at: datetime | None = None
    student_profile: StudentProfileOut | None = None
    has_active_synapse_access: bool = False


class PasswordLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserOut
