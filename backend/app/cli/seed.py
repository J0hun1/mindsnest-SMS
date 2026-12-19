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
from app.models.user import User

DEFAULT_BATCHES = (
    {
        "code": "PNLE-2027-MAY-B1",
        "program": "PNLE",
        "name": "PNLE May 2027 — Batch 1 (Face-to-Face)",
        "modality": "F2F",
        "capacity": 120,
        "tuition_centavos": 1800000,  # ₱18,000.00
        "min_downpayment_centavos": 500000,  # ₱5,000.00
        "cum_laude_discount_centavos": 200000,  # ₱2,000.00
        "magna_cum_laude_discount_centavos": 400000,  # ₱4,000.00
        "summa_cum_laude_discount_centavos": 600000,  # ₱6,000.00
        "start_date": date(2027, 1, 11),
        "end_date": date(2027, 5, 15),
        "access_expires_at": datetime(2027, 5, 31, 15, 59, 59, tzinfo=UTC),
        "schedule_summary": "Mon–Fri, 8:00 AM – 5:00 PM · Mind's Nest Davao Main Campus",
        "is_open_for_registration": True,
    },
    {
        "code": "RTLE-2027-FEB-B1",
        "program": "RTLE",
        "name": "RTLE February 2027 — Batch 1 (Face-to-Face)",
        "modality": "F2F",
        "capacity": 60,
        "tuition_centavos": 1600000,  # ₱16,000.00
        "min_downpayment_centavos": 500000,  # ₱5,000.00
        "cum_laude_discount_centavos": 200000,
        "magna_cum_laude_discount_centavos": 400000,
        "summa_cum_laude_discount_centavos": 600000,
        "start_date": date(2027, 1, 4),
        "end_date": date(2027, 2, 20),
        "access_expires_at": datetime(2027, 2, 28, 15, 59, 59, tzinfo=UTC),
        "schedule_summary": "Mon–Sat, 8:00 AM – 5:00 PM · Mind's Nest Davao Main Campus",
        "is_open_for_registration": True,
    },
)


def seed_admin() -> None:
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


def seed_batches() -> None:
    with SessionLocal() as db:
        for spec in DEFAULT_BATCHES:
            existing = db.scalar(select(Batch).where(Batch.code == spec["code"]))
            if existing is not None:
                print(f"[OK] Batch already exists: {existing.code}")
                continue
            batch = Batch(**spec)
            db.add(batch)
            db.commit()
            print(f"[CREATED] Batch: {batch.code} ({batch.program}, cap={batch.capacity})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed Mind's Nest SMS initial data.")
    parser.add_argument(
        "--with-batches",
        action="store_true",
        help="Seed default open F2F PNLE & RTLE batches if missing.",
    )
    parser.add_argument(
        "--with-demo-staff",
        action="store_true",
        help="Development only: seed a demo staff account.",
    )
    args = parser.parse_args()

    seed_admin()
    if args.with_batches:
        seed_batches()
    if args.with_demo_staff:
        seed_demo_staff()


if __name__ == "__main__":
    main()
