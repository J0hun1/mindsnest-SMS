from fastapi import APIRouter, HTTPException, status

from app.core.config import settings
from app.core.db import check_database_ready
from app.schemas.common import HealthResponse

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("/live", response_model=HealthResponse)
def health_live() -> HealthResponse:
    return HealthResponse(status="ok", service="mindsnest-sms-api", schema_name=settings.db_schema)


@router.get("/ready", response_model=HealthResponse)
def health_ready() -> HealthResponse:
    try:
        ready = check_database_ready()
    except Exception as exc:  # pragma: no cover - surfaced as 503
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "DATABASE_UNAVAILABLE",
                    "message": "PostgreSQL sms schema is not reachable.",
                }
            },
        ) from exc

    if not ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": {
                    "code": "SCHEMA_MISSING",
                    "message": "PostgreSQL sms schema has not been initialized.",
                }
            },
        )
    return HealthResponse(status="ok", service="mindsnest-sms-api", schema_name=settings.db_schema)
