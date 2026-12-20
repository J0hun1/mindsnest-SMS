import base64
import hashlib
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode
from uuid import UUID, uuid4

import httpx
import jwt
from fastapi import Request, Response, status
from jwt import PyJWKClient
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    verify_password,
)
from app.models.user import OAuthState, RefreshToken, User
from app.schemas.auth import AuthTokenResponse, StudentProfileOut, UserOut
from app.services.audit import extract_client_ip, extract_user_agent

logger = logging.getLogger("sms.auth")

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = ("https://accounts.google.com", "accounts.google.com")

# Dummy hash to equalize timing on nonexistent email login attempts
_DUMMY_ARGON2_HASH = hash_password("dummy-timing-guard-not-a-real-password")

_google_jwk_client: PyJWKClient | None = None


def _get_google_jwk_client() -> PyJWKClient:
    global _google_jwk_client
    if _google_jwk_client is None:
        _google_jwk_client = PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True, lifespan=3600)
    return _google_jwk_client


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool
    full_name: str
    avatar_url: str | None


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


def sanitize_redirect_to(redirect_to: str | None) -> str:
    """Allow only safe relative paths inside portal to prevent open redirects."""
    if not redirect_to:
        return "/dashboard"
    cleaned = redirect_to.strip()
    if not cleaned.startswith("/") or cleaned.startswith("//") or "\\" in cleaned:
        return "/dashboard"
    return cleaned


def _pkce_s256_challenge(code_verifier: str) -> str:
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def has_active_synapse_access(db: Session, user_id: UUID) -> bool:
    """Query the canonical read-only Synapse entitlement view."""
    try:
        row = db.execute(
            text("SELECT 1 FROM sms.v_active_enrollments WHERE user_id = :uid LIMIT 1"),
            {"uid": str(user_id)},
        ).scalar()
        return row == 1
    except Exception:
        # In lightweight unit tests without the SQL view created, fall back safely
        return False


def build_user_out(db: Session, user: User) -> UserOut:
    profile = user.student_profile
    profile_out = (
        StudentProfileOut(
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
        )
        if profile is not None
        else None
    )
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        avatar_url=user.avatar_url,
        role=user.role,  # type: ignore[arg-type]
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        student_profile=profile_out,
        has_active_synapse_access=has_active_synapse_access(db, user.id),
    )


def set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    cookie_kwargs: dict[str, object] = {
        "key": settings.refresh_cookie_name,
        "value": raw_refresh_token,
        "httponly": True,
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
        "max_age": settings.refresh_token_expire_days * 86400,
        "path": "/",
    }
    if settings.cookie_domain:
        cookie_kwargs["domain"] = settings.cookie_domain
    response.set_cookie(**cookie_kwargs)  # type: ignore[arg-type]


def clear_refresh_cookie(response: Response) -> None:
    delete_kwargs: dict[str, object] = {
        "key": settings.refresh_cookie_name,
        "path": "/",
        "httponly": True,
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
    }
    if settings.cookie_domain:
        delete_kwargs["domain"] = settings.cookie_domain
    response.delete_cookie(**delete_kwargs)  # type: ignore[arg-type]


def issue_session_tokens(
    db: Session,
    *,
    user: User,
    request: Request,
    token_family_id: UUID | None = None,
) -> tuple[AuthTokenResponse, str, RefreshToken]:
    """Create a 15m JWT + new opaque SHA-256 hashed refresh token row."""
    raw_refresh = generate_opaque_token(32)
    refresh_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_opaque_token(raw_refresh),
        token_family_id=token_family_id or uuid4(),
        expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days),
        ip_address=extract_client_ip(request),
        user_agent=extract_user_agent(request),
    )
    db.add(refresh_row)
    db.flush()

    access_token, expires_in = create_access_token(
        user_id=user.id,
        email=user.email,
        role=user.role,
    )
    response_body = AuthTokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user=build_user_out(db, user),
    )
    return response_body, raw_refresh, refresh_row


def create_google_oauth_redirect(db: Session, *, redirect_to: str | None) -> str:
    if not settings.google_client_id or not settings.google_client_secret:
        raise AppError(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="GOOGLE_OAUTH_NOT_CONFIGURED",
            message="Google OAuth is not configured on this server.",
        )

    state = generate_opaque_token(32)
    code_verifier = generate_opaque_token(48)
    nonce = generate_opaque_token(24)
    safe_redirect = sanitize_redirect_to(redirect_to)

    oauth_state = OAuthState(
        state=state,
        code_verifier=code_verifier,
        nonce=nonce,
        redirect_to=safe_redirect,
        expires_at=datetime.now(UTC) + timedelta(minutes=10),
    )
    db.add(oauth_state)
    db.commit()

    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": _pkce_s256_challenge(code_verifier),
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def exchange_google_code_for_identity(
    *,
    code: str,
    code_verifier: str,
    expected_nonce: str,
) -> GoogleIdentity:
    """Exchange Google authorization code using PKCE and verify the RS256 OIDC ID token."""
    try:
        token_resp = httpx.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": settings.google_redirect_uri,
                "grant_type": "authorization_code",
                "code_verifier": code_verifier,
            },
            timeout=10.0,
        )
        token_resp.raise_for_status()
        token_data = token_resp.json()
    except httpx.HTTPError as exc:
        logger.warning("Google token exchange failed: %s", exc)
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="GOOGLE_TOKEN_EXCHANGE_FAILED",
            message="Unable to complete Google sign-in. Please try again.",
        ) from exc

    id_token = token_data.get("id_token")
    if not id_token:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="GOOGLE_ID_TOKEN_MISSING",
            message="Google did not return a valid identity token.",
        )

    try:
        signing_key = _get_google_jwk_client().get_signing_key_from_jwt(id_token)
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.google_client_id,
            options={"require": ["sub", "email", "exp", "iat", "iss"]},
        )
    except jwt.PyJWTError as exc:
        logger.warning("Google ID token verification failed: %s", exc)
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_GOOGLE_ID_TOKEN",
            message="Google identity verification failed.",
        ) from exc

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_GOOGLE_ISSUER",
            message="Unexpected Google token issuer.",
        )

    if claims.get("nonce") != expected_nonce:
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_OAUTH_NONCE",
            message="Google OAuth nonce verification failed.",
        )

    email = str(claims["email"]).strip().lower()
    email_verified = bool(claims.get("email_verified", False))
    if not email_verified:
        raise AppError(
            status_code=status.HTTP_403_FORBIDDEN,
            code="GOOGLE_EMAIL_UNVERIFIED",
            message="Your Google account email must be verified to sign in.",
        )

    full_name = str(claims.get("name") or email.split("@")[0]).strip()
    avatar_url = claims.get("picture")
    return GoogleIdentity(
        sub=str(claims["sub"]),
        email=email,
        email_verified=email_verified,
        full_name=full_name,
        avatar_url=str(avatar_url) if avatar_url else None,
    )


def complete_google_oauth(
    db: Session,
    *,
    state: str,
    code: str,
    request: Request,
) -> tuple[User, str, str]:
    """Consume single-use OAuth state, upsert user by immutable `google_sub`, issue refresh cookie.

    Returns (user, raw_refresh_token, safe_redirect_to).
    """
    now = datetime.now(UTC)
    oauth_state = db.scalar(
        select(OAuthState).where(OAuthState.state == state).with_for_update()
    )
    if (
        oauth_state is None
        or oauth_state.consumed_at is not None
        or _as_utc(oauth_state.expires_at) <= now
    ):
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_OAUTH_STATE",
            message="Sign-in session expired or already used. Please try again.",
        )

    oauth_state.consumed_at = now
    db.flush()

    identity = exchange_google_code_for_identity(
        code=code,
        code_verifier=oauth_state.code_verifier,
        expected_nonce=oauth_state.nonce,
    )

    # 1. Primary lookup: immutable Google `sub`
    user = db.scalar(
        select(User)
        .options(selectinload(User.student_profile))
        .where(User.google_sub == identity.sub)
    )

    # 2. Secondary lookup: existing pre-created staff/admin account by verified email
    if user is None:
        user = db.scalar(
            select(User)
            .options(selectinload(User.student_profile))
            .where(func.lower(User.email) == identity.email)
        )
        if user is not None:
            if user.google_sub is not None and user.google_sub != identity.sub:
                raise AppError(
                    status_code=status.HTTP_409_CONFLICT,
                    code="GOOGLE_ACCOUNT_MISMATCH",
                    message="This email is already linked to a different Google account.",
                )
            user.google_sub = identity.sub

    if user is None:
        user = User(
            google_sub=identity.sub,
            email=identity.email,
            full_name=identity.full_name,
            avatar_url=identity.avatar_url,
            role="student",
            is_active=True,
            last_login_at=now,
        )
        db.add(user)
        db.flush()
    else:
        if not user.is_active:
            raise AppError(
                status_code=status.HTTP_403_FORBIDDEN,
                code="ACCOUNT_INACTIVE",
                message="Your account has been deactivated. Please contact the Davao office.",
            )
        user.email = identity.email
        if identity.avatar_url:
            user.avatar_url = identity.avatar_url
        user.last_login_at = now

    _, raw_refresh, _ = issue_session_tokens(db, user=user, request=request)
    db.commit()

    return user, raw_refresh, sanitize_redirect_to(oauth_state.redirect_to)


def authenticate_password_login(
    db: Session,
    *,
    email: str,
    password: str,
    request: Request,
) -> tuple[AuthTokenResponse, str]:
    normalized_email = email.strip().lower()
    user = db.scalar(
        select(User)
        .options(selectinload(User.student_profile))
        .where(func.lower(User.email) == normalized_email)
    )

    if user is None or not user.password_hash:
        verify_password(password, _DUMMY_ARGON2_HASH)
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )

    if not verify_password(password, user.password_hash):
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
        )

    if not user.is_active:
        raise AppError(
            status_code=status.HTTP_403_FORBIDDEN,
            code="ACCOUNT_INACTIVE",
            message="Your account has been deactivated. Please contact an administrator.",
        )

    user.last_login_at = datetime.now(UTC)
    token_response, raw_refresh, _ = issue_session_tokens(db, user=user, request=request)
    db.commit()
    return token_response, raw_refresh


def rotate_refresh_session(
    db: Session,
    *,
    raw_refresh_token: str | None,
    request: Request,
) -> tuple[AuthTokenResponse, str]:
    if not raw_refresh_token:
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="REFRESH_TOKEN_MISSING",
            message="No active session cookie found.",
        )

    now = datetime.now(UTC)
    token_hash = hash_opaque_token(raw_refresh_token)
    token_row = db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == token_hash).with_for_update()
    )

    if token_row is None:
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="INVALID_REFRESH_TOKEN",
            message="Session is invalid or expired.",
        )

    # Reuse / replay detection: revoke the ENTIRE token family immediately
    if token_row.revoked_at is not None:
        logger.warning(
            "Refresh token reuse detected for user=%s family=%s; revoking entire family",
            token_row.user_id,
            token_row.token_family_id,
        )
        db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.token_family_id == token_row.token_family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        db.commit()
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="TOKEN_REUSE_DETECTED",
            message="Session security violation detected. Please sign in again.",
        )

    if _as_utc(token_row.expires_at) <= now:
        token_row.revoked_at = now
        db.commit()
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="REFRESH_TOKEN_EXPIRED",
            message="Session expired. Please sign in again.",
        )

    user = db.scalar(
        select(User)
        .options(selectinload(User.student_profile))
        .where(User.id == token_row.user_id)
    )
    if user is None or not user.is_active:
        token_row.revoked_at = now
        db.commit()
        raise AppError(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="ACCOUNT_INACTIVE",
            message="User account is inactive.",
        )

    token_response, new_raw_refresh, new_row = issue_session_tokens(
        db,
        user=user,
        request=request,
        token_family_id=token_row.token_family_id,
    )
    token_row.revoked_at = now
    token_row.replaced_by_token_id = new_row.id
    db.commit()
    return token_response, new_raw_refresh


def revoke_refresh_session(db: Session, *, raw_refresh_token: str | None) -> None:
    if not raw_refresh_token:
        return
    token_hash = hash_opaque_token(raw_refresh_token)
    token_row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if token_row is None:
        return
    db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.token_family_id == token_row.token_family_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )
    db.commit()
