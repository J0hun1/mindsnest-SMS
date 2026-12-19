from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session, selectinload

from app.api.deps import RequireAuthenticated
from app.core.config import settings
from app.core.db import get_db
from app.core.exceptions import AppError
from app.core.rate_limit import login_rate_limiter
from app.models.user import User
from app.schemas.auth import AuthTokenResponse, PasswordLoginRequest, UserOut
from app.services.audit import extract_client_ip
from app.services.auth import (
    authenticate_password_login,
    build_user_out,
    clear_refresh_cookie,
    complete_google_oauth,
    create_google_oauth_redirect,
    revoke_refresh_session,
    rotate_refresh_session,
    set_refresh_cookie,
)

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.get("/google/start")
def google_oauth_start(
    db: Annotated[Session, Depends(get_db)],
    redirect_to: str | None = Query(default=None),
) -> RedirectResponse:
    url = create_google_oauth_redirect(db, redirect_to=redirect_to)
    return RedirectResponse(url=url, status_code=status.HTTP_302_FOUND)


@router.get("/google/callback")
def google_oauth_callback(
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    state: str | None = Query(default=None),
    code: str | None = Query(default=None),
    error: str | None = Query(default=None),
) -> RedirectResponse:
    portal_callback = f"{settings.portal_base_url.rstrip('/')}/auth/callback"

    if error or not state or not code:
        params = urlencode({"error": error or "google_oauth_cancelled"})
        return RedirectResponse(
            url=f"{portal_callback}?{params}",
            status_code=status.HTTP_302_FOUND,
        )

    try:
        _, raw_refresh, safe_redirect = complete_google_oauth(
            db,
            state=state,
            code=code,
            request=request,
        )
    except AppError as exc:
        params = urlencode({"error": exc.code.lower()})
        return RedirectResponse(
            url=f"{portal_callback}?{params}",
            status_code=status.HTTP_302_FOUND,
        )

    params = urlencode({"redirect_to": safe_redirect})
    redirect = RedirectResponse(
        url=f"{portal_callback}?{params}",
        status_code=status.HTTP_302_FOUND,
    )
    set_refresh_cookie(redirect, raw_refresh)
    return redirect


@router.post("/login", response_model=AuthTokenResponse)
def password_login(
    payload: PasswordLoginRequest,
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> AuthTokenResponse:
    client_ip = extract_client_ip(request) or "unknown"
    rate_key = f"{client_ip}:{payload.email.strip().lower()}"
    allowed, retry_after = login_rate_limiter.check_and_record(rate_key)
    if not allowed:
        raise AppError(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="TOO_MANY_LOGIN_ATTEMPTS",
            message=f"Too many login attempts. Please retry in {retry_after} seconds.",
            details={"retry_after_seconds": retry_after},
        )

    token_response, raw_refresh = authenticate_password_login(
        db,
        email=str(payload.email),
        password=payload.password,
        request=request,
    )
    login_rate_limiter.reset(rate_key)
    set_refresh_cookie(response, raw_refresh)
    return token_response


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh_session(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> AuthTokenResponse:
    raw_cookie = request.cookies.get(settings.refresh_cookie_name)
    try:
        token_response, new_raw_refresh = rotate_refresh_session(
            db,
            raw_refresh_token=raw_cookie,
            request=request,
        )
    except AppError:
        clear_refresh_cookie(response)
        raise

    set_refresh_cookie(response, new_raw_refresh)
    return token_response


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    raw_cookie = request.cookies.get(settings.refresh_cookie_name)
    revoke_refresh_session(db, raw_refresh_token=raw_cookie)
    clear_refresh_cookie(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=UserOut)
def get_me(
    current_user: RequireAuthenticated,
    db: Annotated[Session, Depends(get_db)],
) -> UserOut:
    # Ensure student_profile is loaded for response serialization
    user_with_profile = db.get(
        User,
        current_user.id,
        options=[selectinload(User.student_profile)],
    )
    return build_user_out(db, user_with_profile or current_user)
