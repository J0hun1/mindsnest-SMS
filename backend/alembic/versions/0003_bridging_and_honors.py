"""Support NLE Bridging review phases and Honorable Mention (10%) honors tier.

Revision ID: 0003_bridging_and_honors
Revises: 0002_official_mnrc_prereg_fields
Create Date: 2026-12-20 16:30:00+08:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003_bridging_and_honors"
down_revision: str | None = "0002_official_mnrc_prereg_fields"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(
        op.f("ck_enrollments_review_phase_valid"),
        "enrollments",
        schema="sms",
        type_="check",
    )
    op.create_check_constraint(
        "review_phase_valid",
        "enrollments",
        "review_phase IN ('full_review', 'final_coaching', 'bridging_only', 'bridging_package')",
        schema="sms",
    )

    op.drop_constraint(
        op.f("ck_enrollments_honors_claim_valid"),
        "enrollments",
        schema="sms",
        type_="check",
    )
    op.create_check_constraint(
        "honors_claim_valid",
        "enrollments",
        "latin_honors_claim IN "
        "('none', 'honorable_mention', 'cum_laude', 'magna_cum_laude', 'summa_cum_laude')",
        schema="sms",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_enrollments_honors_claim_valid"),
        "enrollments",
        schema="sms",
        type_="check",
    )
    op.create_check_constraint(
        "honors_claim_valid",
        "enrollments",
        "latin_honors_claim IN ('none', 'cum_laude', 'magna_cum_laude', 'summa_cum_laude')",
        schema="sms",
    )

    op.drop_constraint(
        op.f("ck_enrollments_review_phase_valid"),
        "enrollments",
        schema="sms",
        type_="check",
    )
    op.create_check_constraint(
        "review_phase_valid",
        "enrollments",
        "review_phase IN ('full_review', 'final_coaching')",
        schema="sms",
    )
