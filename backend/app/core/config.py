from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    app_env: Literal["development", "staging", "production", "test"] = "development"
    app_name: str = "Mind's Nest SMS"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"

    # URLs & CORS
    portal_base_url: str = "http://localhost:5173"
    api_base_url: str = "http://localhost:8001"
    synapse_app_url: str = "https://app.mnrcdavao.com"
    cors_allow_origins: str = (
        "http://localhost:5173,https://student.mnrcdavao.com,https://app.mnrcdavao.com"
    )

    # Shared PostgreSQL 16 (Owned `sms` Schema)
    database_url: str = "postgresql+psycopg://sms_app:sms_dev_password@localhost:5433/mindsnest"
    db_schema: str = "sms"
    db_pool_size: int = Field(default=5, ge=1, le=10)
    db_max_overflow: int = Field(default=3, ge=0, le=5)
    db_pool_timeout_seconds: int = Field(default=15, ge=1)
    db_pool_recycle_seconds: int = Field(default=1800, ge=60)

    # Shared Auth Contract (Canonical for `.mnrcdavao.com`)
    jwt_algorithm: str = "HS256"
    jwt_secret_key: str = "dev-insecure-secret-change-in-production-32bytes"
    jwt_issuer: str = "mindsnest-auth"
    jwt_audience: str = "mindsnest-sms,mindsnest-synapse"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30

    refresh_cookie_name: str = "mnrc_refresh_token"
    cookie_domain: str = ""
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"

    # Google OAuth 2.0 (PKCE, `openid email profile` only)
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8001/api/v1/auth/google/callback"

    # Private Document Storage (`local` out-of-the-box; switch to `r2` when Cloudflare R2 is ready)
    storage_backend: Literal["local", "r2"] = "local"
    local_upload_dir: str = "var/uploads"

    # Cloudflare R2 (Private Storage — used when STORAGE_BACKEND=r2)
    r2_account_id: str = ""
    r2_endpoint_url: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_name: str = "mnrc-sms-receipts-dev"
    r2_region: str = "auto"
    r2_presigned_url_ttl_seconds: int = 300
    max_receipt_upload_bytes: int = 10 * 1024 * 1024  # 10 MB

    # Resend (Transactional Email)
    resend_api_key: str = ""
    email_from: str = "Mind's Nest Review Center <registrar@mnrcdavao.com>"
    email_reply_to: str = "registrar@mnrcdavao.com"
    email_dry_run: bool = True

    # Outbox Worker
    outbox_poll_interval_seconds: float = 2.0
    outbox_batch_size: int = 10
    outbox_stale_lock_seconds: int = 300

    # Seed Admin (optional CLI helper)
    seed_admin_email: str = "admin@mnrcdavao.com"
    seed_admin_password: str = ""

    # Phase 2 PayMongo (disabled in V1)
    paymongo_enabled: bool = False
    paymongo_secret_key: str = ""
    paymongo_webhook_secret: str = ""

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_allow_origins.split(",") if origin.strip()]

    @property
    def jwt_audiences_list(self) -> list[str]:
        return [aud.strip() for aud in self.jwt_audience.split(",") if aud.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
