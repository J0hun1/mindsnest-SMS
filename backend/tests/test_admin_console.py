import io
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook  # type: ignore[import-untyped]
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models.enrollment import Batch, Payment
from app.models.operations import AuditLog, OutboxJob
from app.models.user import RefreshToken, User
from app.services.email import render_outbox_email, send_outbox_email


def _make_user(
    db: Session,
    *,
    email: str,
    full_name: str,
    role: str,
    google_sub: str | None = None,
) -> tuple[User, str]:
    user = User(
        email=email,
        full_name=full_name,
        role=role,
        google_sub=google_sub,
        password_hash=hash_password("StrongPass!2026") if google_sub is None else None,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token, _ = create_access_token(user_id=user.id, email=user.email, role=user.role)
    return user, token


def _make_batch(
    db: Session,
    *,
    code: str = "PNLE-ADM-B1",
    program: str = "PNLE",
    capacity: int = 200,
    tuition_centavos: int = 2_550_000,
) -> Batch:
    batch = Batch(
        code=code,
        program=program,
        name=f"{program} Review Program",
        modality="F2F",
        capacity=capacity,
        tuition_centavos=tuition_centavos,
        min_downpayment_centavos=500_000,
        cum_laude_discount_centavos=510_000,
        magna_cum_laude_discount_centavos=765_000,
        summa_cum_laude_discount_centavos=1_275_000,
        start_date=date(2026, 10, 1),
        end_date=date(2027, 5, 14),
        access_expires_at=datetime.now(UTC) + timedelta(days=180),
        schedule_summary="NLE Exam: May 17–18, 2027",
        is_open_for_registration=True,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return batch


def _make_png(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="PNG")
    return buf.getvalue()


def _create_student_enrollment(
    client: TestClient,
    *,
    student_token: str,
    batch_id: str,
    full_name: str = "DELA CRUZ, MARIA A.",
    honors: str = "none",
    payment_method: str = "cash",
    proof_bytes: bytes | None = None,
    payment_ref: str | None = None,
    include_id_back: bool = False,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "batch_id": batch_id,
        "full_name": full_name,
        "date_of_birth": "2003-01-15",
        "complete_address": "Davao City, Region XI",
        "mobile_number": "09171234567",
        "course_degree": "BS Nursing",
        "school_name": "San Pedro College",
        "graduation_year": 2026,
        "exam_attempt_status": "first_timer",
        "is_first_time_mnrc": True,
        "latin_honors_claim": honors,
        "referral_source": "Facebook Page (MNRC - Davao)",
        "referral_name": "N/A",
        "facebook_profile": "Maria Dela Cruz",
        "facebook_link": "https://facebook.com/mariadc",
        "emergency_contact_name": "Pedro Dela Cruz",
        "emergency_contact_number": "09181234567",
        "emergency_contact_relationship": "Father",
        "review_phase": "full_review",
        "preferred_payment_method": payment_method,
        "terms_accepted": True,
        "dpa_consent_accepted": True,
        "dpa_consent_version": "v1.0",
    }
    if payment_method != "cash":
        payload["initial_payment_amount_centavos"] = 500_000
        payload["initial_payment_reference"] = payment_ref or "BDO-REF-001"

    files = {
        "id_photo": ("id.png", _make_png((11, 31, 51)), "image/png"),
        "valid_id": ("gov.png", _make_png((201, 161, 72)), "image/png"),
        "signature": ("sig.png", _make_png((255, 255, 255)), "image/png"),
    }
    if include_id_back:
        files["valid_id_back"] = ("gov_back.png", _make_png((20, 90, 160)), "image/png")
    if proof_bytes is not None:
        files["payment_proof"] = ("proof.png", proof_bytes, "image/png")

    resp = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {student_token}"},
        data={"payload": json.dumps(payload)},
        files=files,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_admin_three_role_rbac_boundaries(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "local_upload_dir", str(tmp_path / "uploads"))

    _, student_tok = _make_user(
        db_session, email="stu-rbac@gmail.com", full_name="Student", role="student", google_sub="s1"
    )
    _, staff_tok = _make_user(
        db_session, email="staff-rbac@mnrcdavao.com", full_name="Front Desk", role="staff"
    )
    _, admin_tok = _make_user(
        db_session, email="admin-rbac@mnrcdavao.com", full_name="Center Admin", role="admin"
    )
    batch = _make_batch(db_session, code="PNLE-RBAC")
    enr = _create_student_enrollment(client, student_token=student_tok, batch_id=str(batch.id))

    # Student blocked from admin endpoints
    assert (
        client.get(
            "/api/v1/admin/dashboard/kpis",
            headers={"Authorization": f"Bearer {student_tok}"},
        ).status_code
        == 403
    )

    # Staff can view KPIs and enrollments, and record payment
    assert (
        client.get(
            "/api/v1/admin/dashboard/kpis",
            headers={"Authorization": f"Bearer {staff_tok}"},
        ).status_code
        == 200
    )
    rec = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/payments",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={
            "payment_type": "downpayment",
            "channel": "manual_cash",
            "amount_centavos": 500_000,
            "reference_number": "OR-2026-1001",
            "note": "Walk-in payment",
        },
    )
    assert rec.status_code == 201
    pay_id = rec.json()["payments"][0]["id"]

    # Staff is STRICTLY blocked from Admin-only routes
    assert (
        client.post(
            f"/api/v1/admin/payments/{pay_id}/void",
            headers={"Authorization": f"Bearer {staff_tok}"},
            json={"void_reason": "Duplicate entry"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/enrollments/{enr['id']}/access",
            headers={"Authorization": f"Bearer {staff_tok}"},
            json={"status": "suspended", "reason": "Late balance"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/v1/admin/audit-logs",
            headers={"Authorization": f"Bearer {staff_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/v1/admin/users",
            headers={"Authorization": f"Bearer {staff_tok}"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/admin/batches",
            headers={"Authorization": f"Bearer {staff_tok}"},
            json={
                "code": "PNLE-NEW",
                "program": "PNLE",
                "name": "New Batch",
                "capacity": 100,
                "tuition_centavos": 2_550_000,
                "min_downpayment_centavos": 500_000,
                "start_date": "2027-01-01",
                "end_date": "2027-05-01",
                "access_expires_at": (datetime.now(UTC) + timedelta(days=100)).isoformat(),
            },
        ).status_code
        == 403
    )

    # Admin succeeds on Admin-only endpoints
    assert (
        client.get(
            "/api/v1/admin/audit-logs",
            headers={"Authorization": f"Bearer {admin_tok}"},
        ).status_code
        == 200
    )


def test_f2f_payment_unlocks_synapse_recomputes_sum_and_admin_void_reverses_nondestructively(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "local_upload_dir", str(tmp_path / "uploads"))

    _, student_tok = _make_user(
        db_session, email="stu-pay@gmail.com", full_name="Student", role="student", google_sub="s2"
    )
    staff, staff_tok = _make_user(
        db_session, email="staff-pay@mnrcdavao.com", full_name="Staff One", role="staff"
    )
    admin, admin_tok = _make_user(
        db_session, email="admin-pay@mnrcdavao.com", full_name="Admin One", role="admin"
    )
    # Capacity 1 batch to prove follow-up installment on an ALREADY active student never fails!
    batch = _make_batch(db_session, code="PNLE-CAP1", capacity=1)
    enr = _create_student_enrollment(client, student_token=student_tok, batch_id=str(batch.id))

    # 1. Downpayment ₱5,000 unlocks Synapse
    r1 = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/payments",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={
            "payment_type": "downpayment",
            "channel": "manual_cash",
            "amount_centavos": 500_000,
            "reference_number": "OR-0001",
            "note": "Initial DP",
        },
    )
    assert r1.status_code == 201
    d1 = r1.json()
    assert d1["status"] == "active"
    assert d1["payment_status"] == "verified"
    assert d1["total_paid_centavos"] == 500_000
    assert d1["balance_centavos"] == 2_050_000
    assert d1["synapse_url"] == settings.synapse_app_url
    p1_id = d1["payments"][0]["id"]

    # Outbox job queued for payment_verified
    jobs = db_session.scalars(
        select(OutboxJob).where(OutboxJob.job_type == "email.payment_verified")
    ).all()
    assert len(jobs) == 1
    assert jobs[0].payload["synapse_unlocked"] is True

    # 2. Follow-up installment ₱5,000 succeeds even though batch capacity (1) is full
    r2 = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/payments",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={
            "payment_type": "installment",
            "channel": "manual_gcash",
            "amount_centavos": 500_000,
            "reference_number": "GCASH-0002",
        },
    )
    assert r2.status_code == 201
    d2 = r2.json()
    assert d2["status"] == "active"
    assert d2["total_paid_centavos"] == 1_000_000
    assert d2["balance_centavos"] == 1_550_000

    # 3. Admin voids first payment (NON-DESTRUCTIVE: row remains in sms.payments!)
    rv = client.post(
        f"/api/v1/admin/payments/{p1_id}/void",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"void_reason": "Duplicate entry posted in error"},
    )
    assert rv.status_code == 200
    dv = rv.json()
    assert dv["total_paid_centavos"] == 500_000
    assert dv["balance_centavos"] == 2_050_000
    assert len(dv["payments"]) == 2
    voided_row = next(p for p in dv["payments"] if p["id"] == p1_id)
    assert voided_row["status"] == "voided"
    assert voided_row["void_reason"] == "Duplicate entry posted in error"
    assert voided_row["voided_by_name"] == admin.full_name

    # Confirm row still exists in DB + immutable audit trail written
    assert db_session.get(Payment, UUID(p1_id)) is not None
    void_audit = db_session.scalar(select(AuditLog).where(AuditLog.action == "payment.voided"))
    assert void_audit is not None
    assert void_audit.actor_user_id == admin.id
    assert void_audit.before_state is not None
    assert void_audit.after_state is not None
    assert void_audit.after_state["payment"]["status"] == "voided"
    assert staff.id is not None


def test_verify_flag_proof_document_streaming_and_duplicate_sha256_detection(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "local_upload_dir", str(tmp_path / "uploads"))

    _, stu1_tok = _make_user(
        db_session, email="dup1@gmail.com", full_name="Stu 1", role="student", google_sub="d1"
    )
    _, stu2_tok = _make_user(
        db_session, email="dup2@gmail.com", full_name="Stu 2", role="student", google_sub="d2"
    )
    _, staff_tok = _make_user(
        db_session, email="staff-doc@mnrcdavao.com", full_name="Staff Doc", role="staff"
    )
    batch = _make_batch(db_session, code="PNLE-DOCS")

    same_receipt = _make_png((21, 115, 78))
    e1 = _create_student_enrollment(
        client,
        student_token=stu1_tok,
        batch_id=str(batch.id),
        payment_method="bdo",
        proof_bytes=same_receipt,
        payment_ref="BDO-111",
        include_id_back=True,
    )
    e2 = _create_student_enrollment(
        client,
        student_token=stu2_tok,
        batch_id=str(batch.id),
        payment_method="bdo",
        proof_bytes=same_receipt,
        payment_ref="BDO-222",
    )

    p1_id = e1["payments"][0]["id"]
    p2_id = e2["payments"][0]["id"]

    # Receipt URL detects duplicate SHA-256 across the two submissions
    url_resp = client.get(
        f"/api/v1/admin/payments/{p1_id}/receipt-url",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert url_resp.status_code == 200
    assert url_resp.json()["duplicate_count"] == 1
    assert url_resp.json()["requires_auth_header"] is True

    # Authenticated binary streaming for receipt & student documents works
    img_resp = client.get(
        f"/api/v1/admin/payments/{p1_id}/receipt",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"] == "image/webp"

    for doc_kind in ("id_photo", "valid_id", "valid_id_back", "signature"):
        doc_resp = client.get(
            f"/api/v1/admin/enrollments/{e1['id']}/documents/{doc_kind}",
            headers={"Authorization": f"Bearer {staff_tok}"},
        )
        assert doc_resp.status_code == 200
        assert doc_resp.headers["content-type"] == "image/webp"

    detail_e1 = client.get(
        f"/api/v1/admin/enrollments/{e1['id']}",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert detail_e1.status_code == 200
    assert detail_e1.json()["student_profile"]["has_valid_id_back"] is True

    # Passport case: e2 omitted valid_id_back -> flag is False and endpoint returns 404
    detail_e2 = client.get(
        f"/api/v1/admin/enrollments/{e2['id']}",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert detail_e2.status_code == 200
    assert detail_e2.json()["student_profile"]["has_valid_id_back"] is False
    missing_back = client.get(
        f"/api/v1/admin/enrollments/{e2['id']}/documents/valid_id_back",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert missing_back.status_code == 404

    # Flag p2 -> moves pending enrollment to incomplete
    flag_resp = client.post(
        f"/api/v1/admin/payments/{p2_id}/flag",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={"flag_reason": "Duplicate screenshot submitted; please upload original receipt."},
    )
    assert flag_resp.status_code == 200
    assert flag_resp.json()["status"] == "incomplete"
    assert flag_resp.json()["payment_status"] == "flagged"

    # Verify p1 with corrected amount -> activates enrollment
    verify_resp = client.post(
        f"/api/v1/admin/payments/{p1_id}/verify",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={"verified_amount_centavos": 550_000, "note": "Verified against BDO ledger"},
    )
    assert verify_resp.status_code == 200
    vd = verify_resp.json()
    assert vd["status"] == "active"
    assert vd["total_paid_centavos"] == 550_000
    assert vd["balance_centavos"] == 2_000_000


def test_honors_promo_discount_access_batches_users_announcements_export_and_email(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "local_upload_dir", str(tmp_path / "uploads"))

    _, student_tok = _make_user(
        db_session, email="honors@gmail.com", full_name="Honors", role="student", google_sub="h1"
    )
    _, staff_tok = _make_user(
        db_session, email="staff-ops@mnrcdavao.com", full_name="Staff Ops", role="staff"
    )
    admin, admin_tok = _make_user(
        db_session, email="admin-ops@mnrcdavao.com", full_name="Admin Ops", role="admin"
    )
    batch = _make_batch(db_session, code="PNLE-OPS")
    # Include Excel formula payload in full_name to test OWASP CSV/XLSX neutralization
    enr = _create_student_enrollment(
        client,
        student_token=student_tok,
        batch_id=str(batch.id),
        full_name="=CMD('calc') SANTOS, ANA B.",
        honors="honorable_mention",
    )

    # Confirm Honorable Mention (10% of ₱25,500 = ₱2,550 = 255,000 centavos)
    hon_ok = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/latin-honors",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={"decision": "confirmed", "note": "Confirmed on SPC Graduation Program"},
    )
    assert hon_ok.status_code == 200
    assert hon_ok.json()["latin_honors_status"] == "confirmed"
    assert hon_ok.json()["discount_centavos"] == 255_000
    assert hon_ok.json()["balance_centavos"] == 2_295_000

    # Apply Promo Discount (e.g., Full Payment -₱2,000)
    disc = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/discount",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={"discount_centavos": 200_000, "note": "Full payment upfront promo"},
    )
    assert disc.status_code == 200
    assert disc.json()["discount_centavos"] == 200_000
    assert disc.json()["balance_centavos"] == 2_350_000

    # Admin suspends then activates enrollment access
    susp = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/access",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"status": "suspended", "reason": "Overdue installment balance"},
    )
    assert susp.status_code == 200
    assert susp.json()["status"] == "suspended"
    assert susp.json()["synapse_url"] is None

    # Admin creates & updates a batch
    b_create = client.post(
        "/api/v1/admin/batches",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "code": "RTLE-2027-TEST",
            "program": "RTLE",
            "name": "Respiratory Therapy Review Program",
            "capacity": 200,
            "tuition_centavos": 2_550_000,
            "min_downpayment_centavos": 500_000,
            "cum_laude_discount_centavos": 510_000,
            "magna_cum_laude_discount_centavos": 765_000,
            "summa_cum_laude_discount_centavos": 1_275_000,
            "start_date": "2026-09-30",
            "end_date": "2027-02-01",
            "access_expires_at": (datetime.now(UTC) + timedelta(days=200)).isoformat(),
            "schedule_summary": "LERT Exam: February 4–5, 2027",
            "is_open_for_registration": True,
        },
    )
    assert b_create.status_code == 201
    new_batch_id = b_create.json()["id"]

    b_patch = client.patch(
        f"/api/v1/admin/batches/{new_batch_id}",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"capacity": 220, "is_open_for_registration": False},
    )
    assert b_patch.status_code == 200
    assert b_patch.json()["capacity"] == 220
    assert b_patch.json()["is_open_for_registration"] is False

    # Admin creates staff user, deactivates them, and cannot deactivate self
    u_create = client.post(
        "/api/v1/admin/users",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={
            "email": "newdesk@mnrcdavao.com",
            "full_name": "New Front Desk",
            "password": "DeskPassword!2026",
            "role": "staff",
        },
    )
    assert u_create.status_code == 201
    new_user_id = u_create.json()["id"]

    # Seed an active refresh token so we verify deactivation revokes sessions
    db_session.add(
        RefreshToken(
            user_id=UUID(new_user_id),
            token_hash="a" * 64,
            token_family_id=admin.id,
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
    )
    db_session.commit()

    u_deact = client.patch(
        f"/api/v1/admin/users/{new_user_id}",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"is_active": False},
    )
    assert u_deact.status_code == 200
    assert u_deact.json()["is_active"] is False
    revoked_token = db_session.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == "a" * 64)
    )
    assert revoked_token is not None and revoked_token.revoked_at is not None

    self_block = client.patch(
        f"/api/v1/admin/users/{admin.id}",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"is_active": False},
    )
    assert self_block.status_code == 400

    # Announcements CRUD
    ann_create = client.post(
        "/api/v1/admin/announcements",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={
            "program": "PNLE",
            "category": "schedule",
            "title": "Orientation Schedule",
            "body": "Orientation begins at 8:00 AM at Davao Main Campus.",
            "is_pinned": True,
        },
    )
    assert ann_create.status_code == 201
    ann_id = ann_create.json()["id"]
    assert (
        client.delete(
            f"/api/v1/admin/announcements/{ann_id}",
            headers={"Authorization": f"Bearer {staff_tok}"},
        ).status_code
        == 204
    )

    # Roster Export (.csv and .xlsx) with formula injection neutralization
    csv_resp = client.get(
        "/api/v1/admin/exports/roster?format=csv",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert csv_resp.status_code == 200
    assert "'=CMD('CALC')" in csv_resp.text

    xlsx_resp = client.get(
        "/api/v1/admin/exports/roster?format=xlsx",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert xlsx_resp.status_code == 200
    wb = load_workbook(io.BytesIO(xlsx_resp.content))
    ws = wb.active
    assert ws is not None
    assert str(ws.cell(row=2, column=2).value).startswith("'=CMD")

    # Audit Log Explorer returns filtered export logs
    logs_resp = client.get(
        "/api/v1/admin/audit-logs?entity_type=export",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert logs_resp.status_code == 200
    assert logs_resp.json()["meta"]["total_items"] == 2

    # Email rendering + live Resend dispatch (mocked httpx)
    subject, html_body, text_body = render_outbox_email(
        "email.payment_verified",
        {
            "student_name": "SANTOS, ANA B.",
            "reference_number": "MNRC-2026-0001",
            "batch_name": "Nursing Review Program",
            "payment_reference": "OR-9001",
            "payment_amount_centavos": 500_000,
            "total_paid_centavos": 500_000,
            "balance_centavos": 2_050_000,
            "synapse_unlocked": True,
        },
    )
    assert "₱5,000.00" in subject
    assert "Open Synapse Adaptive Review" in html_body
    assert "OR-9001" in text_body

    # Dry-run succeeds without API key
    monkeypatch.setattr(settings, "email_dry_run", True)
    send_outbox_email(
        "email.pre_reg_pending",
        {"to_email": "ana@gmail.com", "student_name": "ANA", "reference_number": "MNRC-2026-0001"},
    )

    # Live Resend path sends JSON payload with Bearer token
    sent_calls: list[dict[str, Any]] = []

    def _fake_post(self: httpx.Client, url: str, **kwargs: Any) -> httpx.Response:
        sent_calls.append({"url": url, **kwargs})
        return httpx.Response(200, json={"id": "re_123"}, request=httpx.Request("POST", url))

    monkeypatch.setattr(settings, "email_dry_run", False)
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(httpx.Client, "post", _fake_post)
    send_outbox_email(
        "email.pre_reg_pending",
        {"to_email": "ana@gmail.com", "student_name": "ANA", "reference_number": "MNRC-2026-0001"},
    )
    assert len(sent_calls) == 1
    assert sent_calls[0]["headers"]["Authorization"] == "Bearer re_test_key"
    assert sent_calls[0]["json"]["to"] == ["ana@gmail.com"]


def test_admin_enrollment_queue_student_and_payment_fields_and_search(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "local_upload_dir", str(tmp_path / "uploads"))

    _, student_tok = _make_user(
        db_session,
        email="queue-stu@gmail.com",
        full_name="REYES, CLARA M.",
        role="student",
        google_sub="q-stu-1",
    )
    _, staff_tok = _make_user(
        db_session, email="queue-staff@mnrcdavao.com", full_name="Queue Staff", role="staff"
    )
    batch = _make_batch(db_session, code="PNLE-QUEUE-B1")
    enr = _create_student_enrollment(
        client,
        student_token=student_tok,
        batch_id=str(batch.id),
        full_name="REYES, CLARA M.",
        include_id_back=True,
    )

    pay_resp = client.post(
        f"/api/v1/admin/enrollments/{enr['id']}/payments",
        headers={"Authorization": f"Bearer {staff_tok}"},
        json={
            "payment_type": "downpayment",
            "channel": "manual_gcash",
            "amount_centavos": 500_000,
            "reference_number": "OR-2026-8888",
            "note": "Initial downpayment via GCash",
        },
    )
    assert pay_resp.status_code == 201, pay_resp.text

    list_resp = client.get(
        "/api/v1/admin/enrollments",
        headers={"Authorization": f"Bearer {staff_tok}"},
    )
    assert list_resp.status_code == 200, list_resp.text
    items = list_resp.json()["items"]
    match = next(row for row in items if row["id"] == enr["id"])

    # Student directory fields
    assert match["course_degree"] == "BS Nursing"
    assert match["graduation_year"] == 2026
    assert match["exam_attempt_status"] == "first_timer"
    assert match["is_first_time_mnrc"] is True
    assert match["has_id_photo"] is True
    assert match["has_valid_id"] is True
    assert match["has_valid_id_back"] is True
    assert match["has_signature"] is True

    # Payment monitoring fields
    assert match["latest_payment_reference"] == "OR-2026-8888"
    assert match["latest_payment_channel"] == "manual_gcash"
    assert match["latest_payment_amount_centavos"] == 500_000
    assert match["latest_payment_date"] is not None
    assert match["verified_payment_count"] == 1
    assert match["pending_payment_count"] == 0

    # Search by school and course/degree
    for term in ("San Pedro", "BS Nursing"):
        search_resp = client.get(
            "/api/v1/admin/enrollments",
            params={"search": term},
            headers={"Authorization": f"Bearer {staff_tok}"},
        )
        assert search_resp.status_code == 200
        ids = [row["id"] for row in search_resp.json()["items"]]
        assert enr["id"] in ids
