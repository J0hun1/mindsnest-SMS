"""Idempotent bootstrap CLI for Mind's Nest SMS.

Usage:
    python -m app.cli.seed                     # Seeds initial Admin from SEED_ADMIN_* env vars
    python -m app.cli.seed --with-batches      # Also seeds initial F2F PNLE & RTLE batches
    python -m app.cli.seed --with-demo-staff   # Dev-only: also seeds a demo Staff account
"""

import argparse
import sys
from datetime import UTC, date, datetime

from sqlalchemy import func, select

from app.core.config import settings
from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models.enrollment import Batch
from app.models.operations import Announcement
from app.models.user import User

DEFAULT_BATCHES = (
    {
        "code": "PNLE-2027-MAY-B1",
        "program": "PNLE",
        "name": "Nursing Review Program",
        "modality": "F2F",
        "capacity": 200,
        "tuition_centavos": 2550000,  # ₱25,500.00 (Full Package; Final Coaching Included)
        "min_downpayment_centavos": 500000,  # ₱5,000.00 (Downpayment)
        "cum_laude_discount_centavos": 510000,  # 20% off ₱25,500
        "magna_cum_laude_discount_centavos": 765000,  # 30% off ₱25,500
        "summa_cum_laude_discount_centavos": 1275000,  # 50% off ₱25,500
        "start_date": date(2026, 10, 1),
        "end_date": date(2027, 5, 14),
        "access_expires_at": datetime(2027, 5, 20, 15, 59, 59, tzinfo=UTC),
        "schedule_summary": "NLE Exam: May 17–18, 2027",
        "is_open_for_registration": True,
    },
    {
        "code": "RTLE-2027-FEB-B1",
        "program": "RTLE",
        "name": "Respiratory Therapy Review Program",
        "modality": "F2F",
        "capacity": 200,
        "tuition_centavos": 2550000,  # ₱25,500.00 (Full Package; Final Coaching Included)
        "min_downpayment_centavos": 500000,  # ₱5,000.00 (Downpayment)
        "cum_laude_discount_centavos": 510000,  # 20% off ₱25,500
        "magna_cum_laude_discount_centavos": 765000,  # 30% off ₱25,500
        "summa_cum_laude_discount_centavos": 1275000,  # 50% off ₱25,500
        "start_date": date(2026, 9, 30),
        "end_date": date(2027, 2, 1),
        "access_expires_at": datetime(2027, 2, 7, 15, 59, 59, tzinfo=UTC),
        "schedule_summary": "LERT Exam: February 4–5, 2027",
        "is_open_for_registration": True,
    },
)

RETIRED_BATCH_CODES = ("PNLE-2027-BRIDGING",)


def seed_admin(*, reset_password: bool = False) -> None:
    if not settings.seed_admin_email or not settings.seed_admin_password:
        print(
            "Skipping admin seed: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env.",
            file=sys.stderr,
        )
        return

    email = settings.seed_admin_email.strip().lower()
    with SessionLocal() as db:
        existing = db.scalar(select(User).where(func.lower(User.email) == email))
        if existing is not None:
            if reset_password:
                if settings.app_env == "production":
                    print(
                        "[SKIP] Refusing to reset admin password in production.",
                        file=sys.stderr,
                    )
                    return
                existing.password_hash = hash_password(settings.seed_admin_password)
                existing.role = "admin"
                existing.is_active = True
                db.commit()
                print(f"[UPDATED] Admin password reset for: {existing.email}")
                return
            print(f"[OK] Admin user already exists: {existing.email} (role={existing.role})")
            return

        admin = User(
            email=email,
            full_name="Mind's Nest Administrator",
            password_hash=hash_password(settings.seed_admin_password),
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        print(f"[CREATED] Admin user: {admin.email}")


def seed_demo_staff() -> None:
    if settings.app_env == "production":
        print("[SKIP] Refusing to seed demo staff account in production.", file=sys.stderr)
        return

    email = "staff@mnrcdavao.com"
    with SessionLocal() as db:
        existing = db.scalar(select(User).where(func.lower(User.email) == email))
        if existing is not None:
            print(f"[OK] Demo staff already exists: {existing.email}")
            return

        staff = User(
            email=email,
            full_name="Davao Front Desk Staff",
            password_hash=hash_password("StaffDev!2026"),
            role="staff",
            is_active=True,
        )
        db.add(staff)
        db.commit()
        print(f"[CREATED] Demo staff user: {staff.email} (dev password: StaffDev!2026)")


def seed_batches(*, sync_existing: bool = False) -> None:
    with SessionLocal() as db:
        for spec in DEFAULT_BATCHES:
            existing = db.scalar(select(Batch).where(Batch.code == spec["code"]))
            if existing is not None:
                if sync_existing:
                    existing.name = spec["name"]  # type: ignore[assignment]
                    existing.capacity = spec["capacity"]  # type: ignore[assignment]
                    existing.tuition_centavos = spec["tuition_centavos"]  # type: ignore[assignment]
                    existing.min_downpayment_centavos = spec["min_downpayment_centavos"]  # type: ignore[assignment]
                    existing.cum_laude_discount_centavos = spec["cum_laude_discount_centavos"]  # type: ignore[assignment]
                    existing.magna_cum_laude_discount_centavos = spec[
                        "magna_cum_laude_discount_centavos"
                    ]  # type: ignore[assignment]
                    existing.summa_cum_laude_discount_centavos = spec[
                        "summa_cum_laude_discount_centavos"
                    ]  # type: ignore[assignment]
                    existing.start_date = spec["start_date"]  # type: ignore[assignment]
                    existing.end_date = spec["end_date"]  # type: ignore[assignment]
                    existing.access_expires_at = spec["access_expires_at"]  # type: ignore[assignment]
                    existing.schedule_summary = spec["schedule_summary"]  # type: ignore[assignment]
                    db.commit()
                    print(
                        f"[UPDATED] Batch: {existing.code} "
                        f"({existing.start_date} to {existing.end_date}, "
                        f"tuition={existing.tuition_centavos}, cap={existing.capacity})"
                    )
                else:
                    print(f"[OK] Batch already exists: {existing.code}")
                continue
            batch = Batch(**spec)
            db.add(batch)
            db.commit()
            print(f"[CREATED] Batch: {batch.code} ({batch.program}, cap={batch.capacity})")

        if sync_existing:
            for retired_code in RETIRED_BATCH_CODES:
                retired = db.scalar(select(Batch).where(Batch.code == retired_code))
                if retired is not None and retired.is_open_for_registration:
                    retired.is_open_for_registration = False
                    db.commit()
                    print(f"[CLOSED] Retired standalone batch: {retired.code}")


def seed_announcements() -> None:
    with SessionLocal() as db:
        author = db.scalar(select(User).where(User.role == "admin").limit(1))
        if author is None:
            return

        defaults = (
            {
                "category": "announcement",
                "title": "Davao Front-Desk Payment & Enrollment Hours",
                "body": (
                    "Present your MNRC reference number at Mind's Nest Review Center Davao "
                    "Main Campus (Mon–Sat, 8:00 AM – 5:00 PM) to settle your downpayment or "
                    "installment via Cash, GCash, or Bank Transfer. Your balance and Synapse "
                    "access update immediately once our registrar posts your Official Receipt."
                ),
                "is_pinned": True,
            },
            {
                "category": "schedule",
                "title": "Face-to-Face Orientation & Diagnostic Schedule",
                "body": (
                    "All confirmed PNLE and RTLE enrollees are advised to arrive 30 minutes "
                    "before Day 1 orientation for seat assignment, printed review binder "
                    "distribution, and Synapse onboarding."
                ),
                "is_pinned": False,
            },
        )

        for spec in defaults:
            existing = db.scalar(
                select(Announcement).where(Announcement.title == spec["title"])
            )
            if existing is not None:
                continue
            db.add(
                Announcement(
                    batch_id=None,
                    program=None,
                    category=spec["category"],
                    title=spec["title"],
                    body=spec["body"],
                    is_pinned=spec["is_pinned"],
                    created_by=author.id,
                )
            )
        db.commit()
        print("[OK] Default review center announcements ensured.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed Mind's Nest SMS initial data.")
    parser.add_argument(
        "--with-batches",
        action="store_true",
        help="Seed default open F2F PNLE & RTLE batches if missing.",
    )
    parser.add_argument(
        "--sync-batches",
        action="store_true",
        help="Update capacity and schedule on existing seeded default batches.",
    )
    parser.add_argument(
        "--with-demo-staff",
        action="store_true",
        help="Development only: seed a demo staff account.",
    )
    parser.add_argument(
        "--reset-admin-password",
        action="store_true",
        help="Development only: reset the seeded admin user's password to SEED_ADMIN_PASSWORD.",
    )
    args = parser.parse_args()

    seed_admin(reset_password=args.reset_admin_password)
    if args.with_batches or args.sync_batches:
        seed_batches(sync_existing=args.sync_batches)
        seed_announcements()
    if args.with_demo_staff:
        seed_demo_staff()


if __name__ == "__main__":
    main()
