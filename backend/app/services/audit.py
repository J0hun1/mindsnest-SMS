from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import Request
from sqlalchemy.orm import Session

from app.models.operations import AuditLog


def extract_client_ip(request: Request | None) -> str | None:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first_ip = forwarded.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return None


def extract_user_agent(request: Request | None) -> str | None:
    if request is None:
        return None
    ua = request.headers.get("user-agent")
    return ua[:512] if ua else None


def record_audit_log(
    db: Session,
    *,
    actor_user_id: UUID | None,
    action: str,
    entity_type: str,
    entity_id: UUID | None = None,
    verified_by: UUID | None = None,
    verified_at: datetime | None = None,
    before_state: dict[str, Any] | None = None,
    after_state: dict[str, Any] | None = None,
    note: str | None = None,
    request: Request | None = None,
) -> AuditLog:
    """Append an immutable audit log entry inside the caller's active transaction."""
    entry = AuditLog(
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        verified_by=verified_by,
        verified_at=verified_at,
        before_state=before_state,
        after_state=after_state,
        note=note,
        ip_address=extract_client_ip(request),
        user_agent=extract_user_agent(request),
    )
    db.add(entry)
    return entry
