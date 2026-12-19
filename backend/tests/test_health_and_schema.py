from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.models import Base


def test_health_live(client: TestClient) -> None:
    response = client.get("/api/v1/health/live")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["schema_name"] == "sms"


def test_all_tables_isolated_to_sms_schema() -> None:
    expected_tables = {
        "sms.users",
        "sms.refresh_tokens",
        "sms.oauth_states",
        "sms.student_profiles",
        "sms.batches",
        "sms.enrollments",
        "sms.payments",
        "sms.announcements",
        "sms.audit_logs",
        "sms.outbox_jobs",
    }
    assert set(Base.metadata.tables.keys()) == expected_tables
    for table in Base.metadata.tables.values():
        assert table.schema == "sms"


def test_jwt_and_argon2_contract() -> None:
    user_id = uuid4()
    token, expires_in = create_access_token(
        user_id=user_id,
        email="student@mindsnestdavao.com",
        role="student",
    )
    assert expires_in == 900
    claims = decode_access_token(token)
    assert claims["sub"] == str(user_id)
    assert claims["role"] == "student"

    hashed = hash_password("StrongStaffPass!2026")
    assert verify_password("StrongStaffPass!2026", hashed) is True
    assert verify_password("WrongPass", hashed) is False
