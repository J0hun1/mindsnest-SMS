import io
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.models.enrollment import Batch, Enrollment, Payment
from app.models.operations import Announcement, AuditLog, OutboxJob
from app.models.user import StudentProfile, User


def _create_student(db: Session, *, email: str, sub: str) -> tuple[User, str]:
    user = User(
        email=email,
        full_name="Student User",
        google_sub=sub,
        role="student",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token, _ = create_access_token(user_id=user.id, email=user.email, role=user.role)
    return user, token


def _create_open_batch(
    db: Session,
    *,
    code: str = "PNLE-2027-MAY-B1",
    program: str = "PNLE",
    capacity: int = 50,
    is_open: bool = True,
) -> Batch:
    now = datetime.now(UTC)
    batch = Batch(
        code=code,
        program=program,
        name=f"{program} Review Batch ({code})",
        modality="F2F",
        capacity=capacity,
        tuition_centavos=1800000,
        min_downpayment_centavos=500000,
        cum_laude_discount_centavos=200000,
        magna_cum_laude_discount_centavos=400000,
        summa_cum_laude_discount_centavos=600000,
        start_date=date(2027, 1, 11),
        end_date=date(2027, 5, 15),
        access_expires_at=now + timedelta(days=180),
        schedule_summary="Mon–Fri 8:00 AM – 5:00 PM · Davao Main Campus",
        is_open_for_registration=is_open,
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return batch


def test_student_preregistration_creates_ref_honors_pending_audit_and_outbox(
    client: TestClient,
    db_session: Session,
) -> None:
    student, token = _create_student(db_session, email="maria@gmail.com", sub="sub-maria")
    batch = _create_open_batch(db_session)

    resp = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "batch_id": str(batch.id),
            "full_name": "Maria Clara Santos",
            "mobile_number": "0917-123-4567",
            "school_name": "Ateneo de Davao University",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "latin_honors_claim": "cum_laude",
            "dpa_consent_accepted": True,
            "dpa_consent_version": "v1.0",
        },
    )
    assert resp.status_code == 201
    data = resp.json()

    assert data["reference_number"].startswith(f"MNRC-{datetime.now(UTC).year}-")
    assert data["status"] == "pending"
    assert data["payment_status"] == "unpaid"
    # Latin Honors starts pending with 0 discount until staff verifies offline
    assert data["latin_honors_claim"] == "cum_laude"
    assert data["latin_honors_status"] == "pending"
    assert data["discount_centavos"] == 0
    assert data["base_tuition_centavos"] == 1800000
    assert data["balance_centavos"] == 1800000
    # Synapse stays locked while pending
    assert data["synapse_url"] is None

    # Profile upserted with normalized PH mobile
    profile = db_session.get(StudentProfile, student.id)
    assert profile is not None
    assert profile.mobile_number == "+639171234567"

    # Audit log & transactional outbox email written in same commit
    audit = db_session.scalar(select(AuditLog).where(AuditLog.action == "enrollment.created"))
    assert audit is not None
    assert audit.actor_user_id == student.id
    assert audit.after_state is not None
    assert audit.after_state["reference_number"] == data["reference_number"]

    job = db_session.scalar(
        select(OutboxJob).where(OutboxJob.job_type == "email.pre_reg_pending")
    )
    assert job is not None
    assert job.payload["to_email"] == "maria@gmail.com"
    assert job.payload["reference_number"] == data["reference_number"]

    # Duplicate submission in same batch rejected with 409
    dup = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "batch_id": str(batch.id),
            "full_name": "Maria Clara Santos",
            "mobile_number": "09171234567",
            "school_name": "Ateneo de Davao University",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": True,
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "ALREADY_ENROLLED"


def test_preregistration_requires_dpa_consent_and_enforces_batch_capacity(
    client: TestClient,
    db_session: Session,
) -> None:
    s1, token1 = _create_student(db_session, email="s1@gmail.com", sub="sub-s1")
    _, token2 = _create_student(db_session, email="s2@gmail.com", sub="sub-s2")
    batch = _create_open_batch(db_session, code="RTLE-CAP1", program="RTLE", capacity=1)

    # Reject missing/false RA 10173 consent
    bad_consent = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {token1}"},
        json={
            "batch_id": str(batch.id),
            "full_name": "Juan Dela Cruz",
            "mobile_number": "09181112222",
            "school_name": "San Pedro College",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": False,
        },
    )
    assert bad_consent.status_code == 422

    # Occupy the sole active seat
    now = datetime.now(UTC)
    db_session.add(
        Enrollment(
            reference_number="MNRC-2026-9001",
            user_id=s1.id,
            batch_id=batch.id,
            program="RTLE",
            exam_attempt_status="first_timer",
            latin_honors_claim="none",
            latin_honors_status="not_applicable",
            status="active",
            payment_status="verified",
            base_tuition_centavos=1800000,
            discount_centavos=0,
            total_paid_centavos=500000,
            access_expires_at=batch.access_expires_at,
            dpa_consent_accepted=True,
            dpa_consent_at=now,
        )
    )
    db_session.commit()

    # Second student blocked with 409 BATCH_FULL
    full_resp = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {token2}"},
        json={
            "batch_id": str(batch.id),
            "full_name": "Ana Reyes",
            "mobile_number": "09193334444",
            "school_name": "San Pedro College",
            "graduation_year": 2026,
            "exam_attempt_status": "repeater",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": True,
        },
    )
    assert full_resp.status_code == 409
    assert full_resp.json()["error"]["code"] == "BATCH_FULL"


def test_student_enrollment_idor_isolation_and_synapse_url_when_active(
    client: TestClient,
    db_session: Session,
) -> None:
    s1, token1 = _create_student(db_session, email="owner@gmail.com", sub="sub-owner")
    _, token2 = _create_student(db_session, email="other@gmail.com", sub="sub-other")
    batch = _create_open_batch(db_session)

    now = datetime.now(UTC)
    enrollment = Enrollment(
        reference_number="MNRC-2026-0101",
        user_id=s1.id,
        batch_id=batch.id,
        program="PNLE",
        exam_attempt_status="first_timer",
        latin_honors_claim="none",
        latin_honors_status="not_applicable",
        status="active",
        payment_status="verified",
        base_tuition_centavos=1800000,
        discount_centavos=0,
        total_paid_centavos=500000,
        access_expires_at=batch.access_expires_at,
        dpa_consent_accepted=True,
        dpa_consent_at=now,
    )
    db_session.add(enrollment)
    db_session.flush()
    db_session.add(
        Payment(
            enrollment_id=enrollment.id,
            payment_type="downpayment",
            channel="manual_cash",
            provider="manual",
            amount_centavos=500000,
            reference_number="OR-2026-0001",
            status="verified",
            verified_at=now,
        )
    )
    db_session.commit()

    # Owner sees active Synapse URL and verified payment ledger
    mine = client.get(
        f"/api/v1/student/enrollments/{enrollment.id}",
        headers={"Authorization": f"Bearer {token1}"},
    )
    assert mine.status_code == 200
    body = mine.json()
    assert body["synapse_url"] == "https://app.mnrcdavao.com"
    assert body["balance_centavos"] == 1300000
    assert len(body["payments"]) == 1
    assert body["payments"][0]["reference_number"] == "OR-2026-0001"

    # Other student cannot read Owner's enrollment (IDOR blocked -> 404)
    idor = client.get(
        f"/api/v1/student/enrollments/{enrollment.id}",
        headers={"Authorization": f"Bearer {token2}"},
    )
    assert idor.status_code == 404


def test_student_announcements_scoped_to_enrolled_program_and_batch(
    client: TestClient,
    db_session: Session,
) -> None:
    admin = User(
        email="adm-ann@mnrcdavao.com",
        full_name="Admin",
        password_hash=hash_password("Pass!2026"),
        role="admin",
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()

    student, token = _create_student(db_session, email="pnle-stu@gmail.com", sub="sub-pnle")
    pnle_batch = _create_open_batch(db_session, code="PNLE-A", program="PNLE")
    rtle_batch = _create_open_batch(db_session, code="RTLE-A", program="RTLE")

    now = datetime.now(UTC)
    db_session.add(
        Enrollment(
            reference_number="MNRC-2026-0500",
            user_id=student.id,
            batch_id=pnle_batch.id,
            program="PNLE",
            exam_attempt_status="first_timer",
            latin_honors_claim="none",
            latin_honors_status="not_applicable",
            status="pending",
            payment_status="unpaid",
            base_tuition_centavos=1800000,
            discount_centavos=0,
            total_paid_centavos=0,
            access_expires_at=pnle_batch.access_expires_at,
            dpa_consent_accepted=True,
            dpa_consent_at=now,
        )
    )
    db_session.add_all(
        [
            Announcement(
                batch_id=None,
                program=None,
                category="announcement",
                title="Global Davao Notice",
                body="Visible to everyone.",
                is_pinned=True,
                published_at=now - timedelta(hours=2),
                created_by=admin.id,
            ),
            Announcement(
                batch_id=pnle_batch.id,
                program="PNLE",
                category="schedule",
                title="PNLE Batch A Schedule",
                body="Visible to PNLE Batch A.",
                is_pinned=False,
                published_at=now - timedelta(hours=1),
                created_by=admin.id,
            ),
            Announcement(
                batch_id=rtle_batch.id,
                program="RTLE",
                category="schedule",
                title="RTLE Only Notice",
                body="Should NOT leak to PNLE student.",
                is_pinned=False,
                published_at=now - timedelta(minutes=30),
                created_by=admin.id,
            ),
        ]
    )
    db_session.commit()

    resp = client.get(
        "/api/v1/student/announcements",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    titles = [a["title"] for a in resp.json()]
    assert titles == ["Global Davao Notice", "PNLE Batch A Schedule"]


def _make_png_bytes(color: tuple[int, int, int] = (11, 31, 51)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=color).save(buf, format="PNG")
    return buf.getvalue()


def test_multipart_official_mnrc_preregistration_uploads_webp_and_creates_pending_payment(
    client: TestClient,
    db_session: Session,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "local_upload_dir", str(tmp_path / "uploads"))

    student, token = _create_student(db_session, email="juan@gmail.com", sub="sub-juan")
    batch = _create_open_batch(db_session, code="PNLE-MULTIPART")

    payload = {
        "batch_id": str(batch.id),
        "full_name": "dela cruz, juan b.",
        "date_of_birth": "2003-05-14",
        "complete_address": "Brgy. Poblacion, Davao City, Region XI",
        "mobile_number": "09171234567",
        "course_degree": "BS Nursing",
        "school_name": "San Pedro College",
        "graduation_year": 2026,
        "exam_attempt_status": "first_timer",
        "is_first_time_mnrc": True,
        "latin_honors_claim": "none",
        "referral_source": "Friend / MNRC Alumni Referral",
        "referral_name": "Maria Clara",
        "facebook_profile": "Juan Dela Cruz",
        "facebook_link": "https://facebook.com/juandelacruz",
        "emergency_contact_name": "Pedro Dela Cruz",
        "emergency_contact_number": "09181234567",
        "emergency_contact_relationship": "Father",
        "review_phase": "full_review",
        "preferred_payment_method": "bdo",
        "initial_payment_amount_centavos": 500000,
        "initial_payment_reference": "BDO-REF-998877",
        "terms_accepted": True,
        "dpa_consent_accepted": True,
        "dpa_consent_version": "v1.0",
    }

    resp = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {token}"},
        data={"payload": json.dumps(payload)},
        files={
            "id_photo": ("2x2.png", _make_png_bytes((11, 31, 51)), "image/png"),
            "valid_id": ("gov_id_front.png", _make_png_bytes((201, 161, 72)), "image/png"),
            "valid_id_back": ("gov_id_back.png", _make_png_bytes((20, 90, 160)), "image/png"),
            "signature": ("sig.png", _make_png_bytes((255, 255, 255)), "image/png"),
            "payment_proof": ("bdo_receipt.png", _make_png_bytes((21, 115, 78)), "image/png"),
        },
    )
    assert resp.status_code == 201
    body = resp.json()

    assert body["payment_status"] == "for_verification"
    assert body["review_phase"] == "full_review"
    assert body["preferred_payment_method"] == "bdo"
    assert body["has_signature"] is True
    assert len(body["payments"]) == 1
    assert body["payments"][0]["channel"] == "manual_bdo"
    assert body["payments"][0]["status"] == "for_verification"
    assert body["payments"][0]["amount_centavos"] == 500000
    assert body["payments"][0]["reference_number"] == "BDO-REF-998877"

    # Full name forced uppercase & profile documents converted to WebP on local private dir
    db_session.refresh(student)
    assert student.full_name == "DELA CRUZ, JUAN B."
    profile = db_session.get(StudentProfile, student.id)
    assert profile is not None
    assert profile.id_photo_storage_key is not None
    assert profile.id_photo_storage_key.endswith(".webp")
    assert (tmp_path / "uploads" / profile.id_photo_storage_key).is_file()
    assert profile.valid_id_storage_key is not None
    assert (tmp_path / "uploads" / profile.valid_id_storage_key).is_file()
    assert profile.valid_id_back_storage_key is not None
    assert profile.valid_id_back_storage_key.endswith(".webp")
    assert (tmp_path / "uploads" / profile.valid_id_back_storage_key).is_file()


def test_nle_bridging_phase_pricing_honorable_mention_and_rtle_guard(
    client: TestClient,
    db_session: Session,
) -> None:
    pnle_batch = _create_open_batch(db_session, code="PNLE-BRIDGE-T", program="PNLE")
    rtle_batch = _create_open_batch(db_session, code="RTLE-BRIDGE-T", program="RTLE")

    # 1. Online NLE Bridging Only -> ₱5,000 (500,000 centavos)
    #    Currently enrolled students (124) pay ₱3,000 in person without online pre-reg.
    _, tok_existing = _create_student(
        db_session, email="existing-rn@gmail.com", sub="sub-existing-rn"
    )
    resp_existing = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {tok_existing}"},
        json={
            "batch_id": str(pnle_batch.id),
            "full_name": "REYES, ANA M.",
            "mobile_number": "09171110001",
            "school_name": "San Pedro College",
            "graduation_year": 2025,
            "exam_attempt_status": "repeater",
            "is_first_time_mnrc": False,
            "review_phase": "bridging_only",
            "latin_honors_claim": "honorable_mention",
            "dpa_consent_accepted": True,
        },
    )
    assert resp_existing.status_code == 201
    existing_data = resp_existing.json()
    assert existing_data["review_phase"] == "bridging_only"
    assert existing_data["base_tuition_centavos"] == 500_000
    assert existing_data["latin_honors_claim"] == "honorable_mention"
    assert existing_data["latin_honors_status"] == "pending"
    assert existing_data["discount_centavos"] == 0

    # 2. New student choosing NLE Bridging Only -> ₱5,000 (500,000 centavos)
    _, tok_new = _create_student(db_session, email="new-rn@gmail.com", sub="sub-new-rn")
    resp_new = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {tok_new}"},
        json={
            "batch_id": str(pnle_batch.id),
            "full_name": "SANTOS, MARK C.",
            "mobile_number": "09171110002",
            "school_name": "Ateneo de Davao University",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "is_first_time_mnrc": True,
            "review_phase": "bridging_only",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": True,
        },
    )
    assert resp_new.status_code == 201
    assert resp_new.json()["base_tuition_centavos"] == 500_000

    # 3. New student choosing Bridging + Reinforcement + Final Coaching -> ₱15,000
    _, tok_pkg = _create_student(db_session, email="pkg-rn@gmail.com", sub="sub-pkg-rn")
    resp_pkg = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {tok_pkg}"},
        json={
            "batch_id": str(pnle_batch.id),
            "full_name": "CRUZ, CLAIRE D.",
            "mobile_number": "09171110003",
            "school_name": "Brokenshire College",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "is_first_time_mnrc": True,
            "review_phase": "bridging_package",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": True,
        },
    )
    assert resp_pkg.status_code == 201
    assert resp_pkg.json()["base_tuition_centavos"] == 1_500_000

    # 4. Final Coaching Only -> ₱6,000
    _, tok_fc = _create_student(db_session, email="fc-rt@gmail.com", sub="sub-fc-rt")
    resp_fc = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {tok_fc}"},
        json={
            "batch_id": str(rtle_batch.id),
            "full_name": "LIM, CARLO E.",
            "mobile_number": "09171110004",
            "school_name": "Davao Doctors College",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "is_first_time_mnrc": True,
            "review_phase": "final_coaching",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": True,
        },
    )
    assert resp_fc.status_code == 201
    assert resp_fc.json()["base_tuition_centavos"] == 600_000

    # 5. RTLE cannot select NLE Bridging phases -> 400 INVALID_REVIEW_PHASE
    _, tok_bad = _create_student(db_session, email="bad-rt@gmail.com", sub="sub-bad-rt")
    resp_bad = client.post(
        "/api/v1/student/enrollments",
        headers={"Authorization": f"Bearer {tok_bad}"},
        json={
            "batch_id": str(rtle_batch.id),
            "full_name": "TAN, PAOLO F.",
            "mobile_number": "09171110005",
            "school_name": "Davao Doctors College",
            "graduation_year": 2026,
            "exam_attempt_status": "first_timer",
            "is_first_time_mnrc": True,
            "review_phase": "bridging_only",
            "latin_honors_claim": "none",
            "dpa_consent_accepted": True,
        },
    )
    assert resp_bad.status_code == 400
    assert resp_bad.json()["error"]["code"] == "INVALID_REVIEW_PHASE"
