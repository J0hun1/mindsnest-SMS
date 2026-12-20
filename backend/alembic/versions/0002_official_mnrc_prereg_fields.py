"""Add official MNRC pre-registration fields, document keys, and bank channels.

Revision ID: 0002_official_mnrc_prereg_fields
Revises: 0001_initial_sms_schema
Create Date: 2026-12-20 15:00:00+08:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_official_mnrc_prereg_fields"
down_revision: str | None = "0001_initial_sms_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Extend sms.student_profiles with official MNRC personal, emergency & ID keys
    op.add_column(
        "student_profiles",
        sa.Column("date_of_birth", sa.Date(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("complete_address", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("course_degree", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("facebook_profile", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("facebook_link", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("emergency_contact_name", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("emergency_contact_number", sa.String(length=24), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("emergency_contact_relationship", sa.String(length=64), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("id_photo_storage_key", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "student_profiles",
        sa.Column("valid_id_storage_key", sa.Text(), nullable=True),
        schema="sms",
    )

    # 2. Extend sms.enrollments with MNRC reviewee, referral, phase, method & signature
    op.add_column(
        "enrollments",
        sa.Column(
            "is_first_time_mnrc",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column("referral_source", sa.String(length=128), nullable=True),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column("referral_name", sa.Text(), nullable=True),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column(
            "review_phase",
            sa.String(length=32),
            server_default=sa.text("'full_review'"),
            nullable=False,
        ),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column(
            "preferred_payment_method",
            sa.String(length=24),
            server_default=sa.text("'cash'"),
            nullable=False,
        ),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column(
            "terms_accepted",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column("terms_accepted_at", sa.DateTime(timezone=True), nullable=True),
        schema="sms",
    )
    op.add_column(
        "enrollments",
        sa.Column("signature_storage_key", sa.Text(), nullable=True),
        schema="sms",
    )

    op.create_check_constraint(
        "review_phase_valid",
        "enrollments",
        "review_phase IN ('full_review', 'final_coaching')",
        schema="sms",
    )
    op.create_check_constraint(
        "preferred_payment_method_valid",
        "enrollments",
        "preferred_payment_method IN ('cash', 'bdo', 'gcash', 'security_bank')",
        schema="sms",
    )
    op.create_check_constraint(
        "terms_accepted_required",
        "enrollments",
        "terms_accepted = true",
        schema="sms",
    )

    # 3. Expand sms.payments channel CHECK to include manual_bdo and manual_security_bank
    op.drop_constraint(
        op.f("ck_payments_channel_valid"), "payments", schema="sms", type_="check"
    )
    op.create_check_constraint(
        "channel_valid",
        "payments",
        "channel IN ('manual_gcash', 'manual_bank_transfer', 'manual_cash', "
        "'manual_bdo', 'manual_security_bank', "
        "'paymongo_gcash', 'paymongo_maya', 'paymongo_qrph')",
        schema="sms",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_payments_channel_valid"), "payments", schema="sms", type_="check"
    )
    op.create_check_constraint(
        "channel_valid",
        "payments",
        "channel IN ('manual_gcash', 'manual_bank_transfer', 'manual_cash', "
        "'paymongo_gcash', 'paymongo_maya', 'paymongo_qrph')",
        schema="sms",
    )

    op.drop_constraint(
        op.f("ck_enrollments_terms_accepted_required"),
        "enrollments",
        schema="sms",
        type_="check",
    )
    op.drop_constraint(
        op.f("ck_enrollments_preferred_payment_method_valid"),
        "enrollments",
        schema="sms",
        type_="check",
    )
    op.drop_constraint(
        op.f("ck_enrollments_review_phase_valid"),
        "enrollments",
        schema="sms",
        type_="check",
    )

    for col in (
        "signature_storage_key",
        "terms_accepted_at",
        "terms_accepted",
        "preferred_payment_method",
        "review_phase",
        "referral_name",
        "referral_source",
        "is_first_time_mnrc",
    ):
        op.drop_column("enrollments", col, schema="sms")

    for col in (
        "valid_id_storage_key",
        "id_photo_storage_key",
        "emergency_contact_relationship",
        "emergency_contact_number",
        "emergency_contact_name",
        "facebook_link",
        "facebook_profile",
        "course_degree",
        "complete_address",
        "date_of_birth",
    ):
        op.drop_column("student_profiles", col, schema="sms")
