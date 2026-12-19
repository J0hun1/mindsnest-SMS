from datetime import UTC, date, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_role
from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.enrollment import Batch, Enrollment
from app.models.user import OAuthState, RefreshToken, User
from app.services import auth as auth_service
from app.services.auth import GoogleIdentity, sanitize_redirect_to


def _make_user(
    db: Session,
    *,
    email: str,
    role: str = "student",
    password: str | None = "StrongPass!2026",
    google_sub: str | None = None,
    is_active: bool = True,
) -> User:
    user = User(
        email=email,
        full_name=f"Test {role.title()}",
        role=role,
        password_hash=hash_password(password) if password else None,
        google_sub=google_sub,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_sanitize_redirect_blocks_open_redirects() -> None:
    assert sanitize_redirect_to(None) == "/dashboard"
    assert sanitize_redirect_to("/dashboard?batch=123") == "/dashboard?batch=123"
    assert sanitize_redirect_to("https://evil.com") == "/dashboard"
    assert sanitize_redirect_to("//evil.com/phish") == "/dashboard"
    assert sanitize_redirect_to("/\\evil.com") == "/dashboard"


def test_staff_password_login_and_me(client: TestClient, db_session: Session) -> None:
    staff = _make_user(db_session, email="staff@mnrcdavao.com", role="staff")

    # Wrong password rejected
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "staff@mnrcdavao.com", "password": "WrongPassword"},
    )
    assert bad.status_code == 401
    assert bad.json()["error"]["code"] == "INVALID_CREDENTIALS"

    # Valid password succeeds, sets HttpOnly refresh cookie, returns 15m JWT
    ok = client.post(
        "/api/v1/auth/login",
        json={"email": "STAFF@mnrcdavao.com", "password": "StrongPass!2026"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["expires_in"] == 900
    assert body["user"]["id"] == str(staff.id)
    assert body["user"]["role"] == "staff"
    assert settings.refresh_cookie_name in ok.cookies

    me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == "staff@mnrcdavao.com"


def test_refresh_rotation_and_reuse_detection(client: TestClient, db_session: Session) -> None:
    _make_user(db_session, email="admin@mnrcdavao.com", role="admin")

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@mnrcdavao.com", "password": "StrongPass!2026"},
    )
    assert login_resp.status_code == 200
    first_cookie = login_resp.cookies[settings.refresh_cookie_name]

    # First refresh rotates cleanly
    refresh_1 = client.post("/api/v1/auth/refresh")
    assert refresh_1.status_code == 200
    second_cookie = refresh_1.cookies[settings.refresh_cookie_name]
    assert second_cookie != first_cookie

    # Replaying the ALREADY-ROTATED first cookie triggers reuse detection & revokes family
    client.cookies.set(settings.refresh_cookie_name, first_cookie)
    replay = client.post("/api/v1/auth/refresh")
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "TOKEN_REUSE_DETECTED"

    # Even the legitimate second cookie from the same family is now revoked!
    client.cookies.set(settings.refresh_cookie_name, second_cookie)
    after_revoke = client.post("/api/v1/auth/refresh")
    assert after_revoke.status_code == 401

    active_tokens = db_session.scalars(
        select(RefreshToken).where(RefreshToken.revoked_at.is_(None))
    ).all()
    assert active_tokens == []


def test_logout_revokes_session_family(client: TestClient, db_session: Session) -> None:
    _make_user(db_session, email="desk@mnrcdavao.com", role="staff")
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "desk@mnrcdavao.com", "password": "StrongPass!2026"},
    )
    cookie_val = login_resp.cookies[settings.refresh_cookie_name]

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 204

    client.cookies.set(settings.refresh_cookie_name, cookie_val)
    refresh_resp = client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 401


def test_google_oauth_pkce_flow_and_immutable_sub(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "google_client_id", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "google_client_secret", "test-client-secret")

    # 1. Start OAuth flow -> 302 to Google with PKCE S256 & basic scopes only
    start_resp = client.get(
        "/api/v1/auth/google/start?redirect_to=/dashboard?batch=abc",
        follow_redirects=False,
    )
    assert start_resp.status_code == 302
    parsed = urlparse(start_resp.headers["location"])
    params = parse_qs(parsed.query)
    assert params["scope"] == ["openid email profile"]
    assert params["code_challenge_method"] == ["S256"]
    state_value = params["state"][0]

    stored_state = db_session.get(OAuthState, state_value)
    assert stored_state is not None
    assert stored_state.consumed_at is None

    # 2. Callback with mocked Google identity exchange
    monkeypatch.setattr(
        auth_service,
        "exchange_google_code_for_identity",
        lambda **_kwargs: GoogleIdentity(
            sub="google-sub-immutable-999",
            email="nurse.maria@gmail.com",
            email_verified=True,
            full_name="Maria Clara Santos",
            avatar_url="https://lh3.googleusercontent.com/avatar.png",
        ),
    )

    cb_resp = client.get(
        f"/api/v1/auth/google/callback?state={state_value}&code=mock-auth-code",
        follow_redirects=False,
    )
    assert cb_resp.status_code == 302
    assert "/auth/callback?redirect_to=%2Fdashboard%3Fbatch%3Dabc" in cb_resp.headers["location"]
    assert settings.refresh_cookie_name in cb_resp.cookies

    created = db_session.scalar(
        select(User).where(User.google_sub == "google-sub-immutable-999")
    )
    assert created is not None
    assert created.role == "student"
    assert created.email == "nurse.maria@gmail.com"

    # 3. Replaying same OAuth state must fail safely
    replay_cb = client.get(
        f"/api/v1/auth/google/callback?state={state_value}&code=mock-auth-code",
        follow_redirects=False,
    )
    assert replay_cb.status_code == 302
    assert "error=invalid_oauth_state" in replay_cb.headers["location"]


def test_three_role_rbac_enforcement(client: TestClient, db_session: Session) -> None:
    # Register temporary test routes exercising the exact RBAC guards
    @app.get("/api/v1/_test_staff_only")
    def _staff_only(user: User = Depends(require_role("staff", "admin"))) -> dict[str, str]:
        return {"role": user.role}

    @app.get("/api/v1/_test_admin_only")
    def _admin_only(user: User = Depends(require_role("admin"))) -> dict[str, str]:
        return {"role": user.role}

    student = _make_user(
        db_session, email="stu@mnrcdavao.com", role="student", password=None, google_sub="sub-1"
    )
    staff = _make_user(db_session, email="stf@mnrcdavao.com", role="staff")
    admin = _make_user(db_session, email="adm@mnrcdavao.com", role="admin")

    stu_token, _ = create_access_token(user_id=student.id, email=student.email, role=student.role)
    stf_token, _ = create_access_token(user_id=staff.id, email=staff.email, role=staff.role)
    adm_token, _ = create_access_token(user_id=admin.id, email=admin.email, role=admin.role)

    # Student blocked from staff & admin
    assert client.get(
        "/api/v1/_test_staff_only", headers={"Authorization": f"Bearer {stu_token}"}
    ).status_code == 403
    assert client.get(
        "/api/v1/_test_admin_only", headers={"Authorization": f"Bearer {stu_token}"}
    ).status_code == 403

    # Staff allowed on staff route, blocked on admin-only route
    assert client.get(
        "/api/v1/_test_staff_only", headers={"Authorization": f"Bearer {stf_token}"}
    ).status_code == 200
    assert client.get(
        "/api/v1/_test_admin_only", headers={"Authorization": f"Bearer {stf_token}"}
    ).status_code == 403

    # Admin allowed on both
    assert client.get(
        "/api/v1/_test_staff_only", headers={"Authorization": f"Bearer {adm_token}"}
    ).status_code == 200
    assert client.get(
        "/api/v1/_test_admin_only", headers={"Authorization": f"Bearer {adm_token}"}
    ).status_code == 200


def test_public_batches_catalog_counts_only_active_enrollees(
    client: TestClient,
    db_session: Session,
) -> None:
    now = datetime.now(UTC)
    pnle = Batch(
        code="PNLE-2027-MAY-B1",
        program="PNLE",
        name="PNLE May 2027 — Batch 1",
        modality="F2F",
        capacity=50,
        tuition_centavos=1800000,
        min_downpayment_centavos=500000,
        start_date=date(2027, 1, 11),
        end_date=date(2027, 5, 15),
        access_expires_at=now + timedelta(days=180),
        is_open_for_registration=True,
    )
    closed_rtle = Batch(
        code="RTLE-2026-CLOSED",
        program="RTLE",
        name="Closed Batch",
        modality="F2F",
        capacity=30,
        tuition_centavos=1600000,
        min_downpayment_centavos=500000,
        start_date=date(2026, 1, 10),
        end_date=date(2026, 2, 20),
        access_expires_at=now + timedelta(days=60),
        is_open_for_registration=False,
    )
    db_session.add_all([pnle, closed_rtle])
    db_session.commit()

    s1 = _make_user(
        db_session, email="active@gmail.com", role="student", password=None, google_sub="sub-a"
    )
    s2 = _make_user(
        db_session, email="pending@gmail.com", role="student", password=None, google_sub="sub-p"
    )

    db_session.add_all(
        [
            Enrollment(
                reference_number="MNRC-2026-0001",
                user_id=s1.id,
                batch_id=pnle.id,
                program="PNLE",
                exam_attempt_status="first_timer",
                latin_honors_claim="none",
                latin_honors_status="not_applicable",
                status="active",
                payment_status="verified",
                base_tuition_centavos=1800000,
                discount_centavos=0,
                total_paid_centavos=500000,
                access_expires_at=pnle.access_expires_at,
                dpa_consent_accepted=True,
                dpa_consent_at=now,
            ),
            Enrollment(
                reference_number="MNRC-2026-0002",
                user_id=s2.id,
                batch_id=pnle.id,
                program="PNLE",
                exam_attempt_status="repeater",
                latin_honors_claim="none",
                latin_honors_status="not_applicable",
                status="pending",
                payment_status="unpaid",
                base_tuition_centavos=1800000,
                discount_centavos=0,
                total_paid_centavos=0,
                access_expires_at=pnle.access_expires_at,
                dpa_consent_accepted=True,
                dpa_consent_at=now,
            ),
        ]
    )
    db_session.commit()

    resp = client.get("/api/v1/batches")
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 1
    assert items[0]["code"] == "PNLE-2027-MAY-B1"
    assert items[0]["confirmed_count"] == 1
    assert items[0]["remaining_slots"] == 49
