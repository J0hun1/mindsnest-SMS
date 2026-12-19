import logging
import os
import signal
import socket
import time
from datetime import UTC, datetime, timedelta

from sqlalchemy import CursorResult, text

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.logging import configure_logging

logger = logging.getLogger("sms.worker.outbox")

BACKOFF_SECONDS = (30, 120, 600, 1800, 7200)
_running = True


def _handle_shutdown(signum: int, _frame: object) -> None:
    global _running
    logger.info("Received signal %s; shutting down outbox worker gracefully...", signum)
    _running = False


def recover_stale_locks(stale_seconds: int) -> int:
    """Requeue jobs stuck in `processing` beyond stale_seconds."""
    with SessionLocal() as db:
        result = db.execute(
            text(
                """
                UPDATE sms.outbox_jobs
                SET status = CASE
                        WHEN attempts >= max_attempts THEN 'dead_letter'
                        ELSE 'pending'
                    END,
                    locked_at = NULL,
                    locked_by = NULL,
                    last_error = COALESCE(last_error, 'Recovered from stale worker lock')
                WHERE status = 'processing'
                  AND locked_at < NOW() - MAKE_INTERVAL(secs => :stale_seconds)
                """
            ),
            {"stale_seconds": stale_seconds},
        )
        db.commit()
        return result.rowcount if isinstance(result, CursorResult) and result.rowcount else 0


def claim_next_batch(worker_id: str, batch_size: int) -> list[dict]:
    """Claim pending outbox jobs atomically using FOR UPDATE SKIP LOCKED."""
    with SessionLocal() as db:
        rows = (
            db.execute(
                text(
                    """
                    WITH next_jobs AS (
                        SELECT id
                        FROM sms.outbox_jobs
                        WHERE status = 'pending'
                          AND run_after <= NOW()
                        ORDER BY id ASC
                        FOR UPDATE SKIP LOCKED
                        LIMIT :batch_size
                    )
                    UPDATE sms.outbox_jobs j
                    SET status = 'processing',
                        locked_at = NOW(),
                        locked_by = :worker_id,
                        attempts = attempts + 1
                    FROM next_jobs
                    WHERE j.id = next_jobs.id
                    RETURNING j.id, j.job_type, j.payload, j.attempts, j.max_attempts
                    """
                ),
                {"batch_size": batch_size, "worker_id": worker_id},
            )
            .mappings()
            .all()
        )
        db.commit()
        return [dict(row) for row in rows]


def dispatch_job(job: dict) -> None:
    """Execute a single outbox job (Resend emails / future webhooks)."""
    job_type = job["job_type"]
    if settings.email_dry_run and job_type.startswith("email."):
        logger.info("[DRY-RUN] Skipping live Resend send for job %s (%s)", job["id"], job_type)
        return
    raise NotImplementedError(f"Handler for outbox job_type '{job_type}' not yet registered")


def mark_completed(job_id: int) -> None:
    with SessionLocal() as db:
        db.execute(
            text(
                """
                UPDATE sms.outbox_jobs
                SET status = 'completed',
                    completed_at = NOW(),
                    locked_at = NULL,
                    locked_by = NULL,
                    last_error = NULL
                WHERE id = :job_id
                """
            ),
            {"job_id": job_id},
        )
        db.commit()


def mark_failed(job_id: int, attempts: int, max_attempts: int, error_message: str) -> None:
    is_dead = attempts >= max_attempts
    backoff = BACKOFF_SECONDS[min(max(attempts - 1, 0), len(BACKOFF_SECONDS) - 1)]
    next_run = datetime.now(UTC) + timedelta(seconds=backoff)

    with SessionLocal() as db:
        db.execute(
            text(
                """
                UPDATE sms.outbox_jobs
                SET status = :status,
                    run_after = :run_after,
                    locked_at = NULL,
                    locked_by = NULL,
                    last_error = :last_error
                WHERE id = :job_id
                """
            ),
            {
                "job_id": job_id,
                "status": "dead_letter" if is_dead else "pending",
                "run_after": next_run,
                "last_error": error_message[:2000],
            },
        )
        db.commit()


def run_worker() -> None:
    configure_logging()
    signal.signal(signal.SIGTERM, _handle_shutdown)
    signal.signal(signal.SIGINT, _handle_shutdown)

    worker_id = f"{socket.gethostname()}:{os.getpid()}"
    logger.info("Starting Mind's Nest SMS outbox worker (%s)", worker_id)

    recovered = recover_stale_locks(settings.outbox_stale_lock_seconds)
    if recovered:
        logger.warning("Recovered %s stale outbox job(s) on startup", recovered)

    last_recovery = time.monotonic()

    while _running:
        now = time.monotonic()
        if now - last_recovery >= settings.outbox_stale_lock_seconds:
            recover_stale_locks(settings.outbox_stale_lock_seconds)
            last_recovery = now

        jobs = claim_next_batch(worker_id=worker_id, batch_size=settings.outbox_batch_size)
        if not jobs:
            time.sleep(settings.outbox_poll_interval_seconds)
            continue

        for job in jobs:
            try:
                dispatch_job(job)
                mark_completed(job["id"])
            except Exception as exc:
                logger.exception("Outbox job %s (%s) failed", job["id"], job["job_type"])
                mark_failed(
                    job_id=job["id"],
                    attempts=job["attempts"],
                    max_attempts=job["max_attempts"],
                    error_message=str(exc),
                )

    logger.info("Mind's Nest SMS outbox worker stopped.")


if __name__ == "__main__":
    run_worker()
