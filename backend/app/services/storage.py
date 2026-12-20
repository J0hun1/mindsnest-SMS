import hashlib
import io
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

import boto3  # type: ignore[import-untyped]
from fastapi import status
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.datastructures import UploadFile

from app.core.config import settings
from app.core.exceptions import AppError

logger = logging.getLogger("sms.storage")

DocumentCategory = Literal["id_photos", "valid_ids", "signatures", "receipts"]

ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_EDGE_PX = 1920


@dataclass(frozen=True)
class StoredImageResult:
    storage_key: str
    mime_type: str
    size_bytes: int
    sha256: str


def _process_image_to_webp(raw_bytes: bytes, *, field_label: str) -> tuple[bytes, str]:
    """Validate image magic bytes, strip all EXIF/GPS metadata, resize, and encode to WebP."""
    if not raw_bytes:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="EMPTY_FILE",
            message=f"{field_label} cannot be empty.",
        )

    if len(raw_bytes) > settings.max_receipt_upload_bytes:
        max_mb = settings.max_receipt_upload_bytes // (1024 * 1024)
        raise AppError(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            code="FILE_TOO_LARGE",
            message=f"{field_label} exceeds the {max_mb} MB maximum file size.",
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img_format = (img.format or "").upper()
            if img_format not in ALLOWED_PIL_FORMATS:
                raise AppError(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    code="UNSUPPORTED_IMAGE_FORMAT",
                    message=f"{field_label} must be a JPG, PNG, or WebP image.",
                )
            # Apply EXIF orientation before discarding all EXIF/GPS metadata
            normalized = ImageOps.exif_transpose(img)
            if normalized.mode not in ("RGB", "RGBA"):
                normalized = normalized.convert("RGB")
            normalized.thumbnail((MAX_IMAGE_EDGE_PX, MAX_IMAGE_EDGE_PX), Image.Resampling.LANCZOS)

            output = io.BytesIO()
            normalized.save(output, format="WEBP", quality=82, method=4)
            webp_bytes = output.getvalue()
    except AppError:
        raise
    except (UnidentifiedImageError, OSError) as exc:
        raise AppError(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_IMAGE_FILE",
            message=f"{field_label} is not a valid readable image file.",
        ) from exc

    digest = hashlib.sha256(webp_bytes).hexdigest()
    return webp_bytes, digest


class StorageService:
    """Pluggable private document store (Strategy Pattern: local disk vs. Cloudflare R2)."""

    def _local_root(self) -> Path:
        root = Path(settings.local_upload_dir).resolve()
        root.mkdir(parents=True, exist_ok=True)
        return root

    def _safe_local_path(self, storage_key: str) -> Path:
        cleaned = storage_key.lstrip("/")
        if ".." in Path(cleaned).parts:
            raise AppError(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="INVALID_STORAGE_KEY",
                message="Invalid document path.",
            )
        root = self._local_root()
        target = (root / cleaned).resolve()
        if root not in target.parents:
            raise AppError(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="INVALID_STORAGE_KEY",
                message="Invalid document path.",
            )
        return target

    def _r2_client(self):  # type: ignore[no-untyped-def]
        if not settings.r2_endpoint_url or not settings.r2_access_key_id:
            raise AppError(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                code="R2_NOT_CONFIGURED",
                message="Cloudflare R2 storage is selected but not configured.",
            )
        return boto3.client(
            "s3",
            endpoint_url=settings.r2_endpoint_url,
            aws_access_key_id=settings.r2_access_key_id,
            aws_secret_access_key=settings.r2_secret_access_key,
            region_name=settings.r2_region,
        )

    def save_uploaded_image(
        self,
        upload: UploadFile,
        *,
        category: DocumentCategory,
        user_id: UUID,
        field_label: str,
    ) -> StoredImageResult:
        raw_bytes = upload.file.read(settings.max_receipt_upload_bytes + 1)
        webp_bytes, digest = _process_image_to_webp(raw_bytes, field_label=field_label)

        year = datetime.now(UTC).year
        storage_key = f"{category}/{year}/{user_id}/{uuid4()}.webp"

        if settings.storage_backend == "r2":
            client = self._r2_client()
            client.put_object(
                Bucket=settings.r2_bucket_name,
                Key=storage_key,
                Body=webp_bytes,
                ContentType="image/webp",
            )
        else:
            target = self._safe_local_path(storage_key)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(webp_bytes)

        return StoredImageResult(
            storage_key=storage_key,
            mime_type="image/webp",
            size_bytes=len(webp_bytes),
            sha256=digest,
        )

    def delete_quietly(self, storage_key: str) -> None:
        """Best-effort cleanup if a DB transaction rolls back after upload."""
        try:
            if settings.storage_backend == "r2":
                self._r2_client().delete_object(Bucket=settings.r2_bucket_name, Key=storage_key)
            else:
                path = self._safe_local_path(storage_key)
                if path.exists():
                    path.unlink()
        except Exception as exc:  # pragma: no cover - best-effort cleanup
            logger.warning("Failed to clean up uploaded file %s: %s", storage_key, exc)

    def read_local_bytes(self, storage_key: str) -> bytes:
        path = self._safe_local_path(storage_key)
        if not path.is_file():
            raise AppError(
                status_code=status.HTTP_404_NOT_FOUND,
                code="DOCUMENT_NOT_FOUND",
                message="Requested document file was not found.",
            )
        return path.read_bytes()

    def generate_r2_presigned_url(self, storage_key: str) -> str:
        client = self._r2_client()
        return str(
            client.generate_presigned_url(
                "get_object",
                Params={"Bucket": settings.r2_bucket_name, "Key": storage_key},
                ExpiresIn=settings.r2_presigned_url_ttl_seconds,
            )
        )


storage_service = StorageService()
