"""Initial Mind's Nest SMS schema (tables, indexes, sequence, and v_active_enrollments view).

Revision ID: 0001_initial_sms_schema
Revises:
Create Date: 2026-12-19 21:00:00+08:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial_sms_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM information_schema.schemata WHERE schema_name = 'sms'
            ) THEN
                EXECUTE 'CREATE SCHEMA sms';
            END IF;
        END
        $$
        """
    )
    op.execute(
        """
        CREATE SEQUENCE IF NOT EXISTS sms.enrollment_ref_seq
            AS BIGINT
            START WITH 1
            INCREMENT BY 1
            NO CYCLE
        """
    )

    # 1. sms.users
    op.create_table(
        "users",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("google_sub", sa.Text(), nullable=True),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("full_name", sa.Text(), nullable=False),
        sa.Column("avatar_url", sa.Text(), nullable=True),
        sa.Column("password_hash", sa.Text(), nullable=True),
        sa.Column(
            "role", sa.String(length=16), server_default=sa.text("'student'"), nullable=False
        ),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("google_sub", name="uq_users_google_sub"),
        sa.CheckConstraint("role IN ('student', 'staff', 'admin')", name="role_valid"),
        sa.CheckConstraint(
            "google_sub IS NOT NULL OR password_hash IS NOT NULL",
            name="auth_factor_required",
        ),
        schema="sms",
    )
    op.create_index(
        "uq_users_email_lower",
        "users",
        [sa.text("LOWER(email)")],
        unique=True,
        schema="sms",
    )

    # 2. sms.refresh_tokens
    op.create_table(
        "refresh_tokens",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("token_hash", postgresql.CHAR(length=64), nullable=False),
        sa.Column("token_family_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("replaced_by_token_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_refresh_tokens"),
        sa.UniqueConstraint("token_hash", name="uq_refresh_tokens_token_hash"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["sms.users.id"],
            name="fk_refresh_tokens_user_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["replaced_by_token_id"],
            ["sms.refresh_tokens.id"],
            name="fk_refresh_tokens_replaced_by_token_id_refresh_tokens",
            ondelete="SET NULL",
        ),
        schema="sms",
    )
    op.create_index(
        "idx_refresh_tokens_user_active",
        "refresh_tokens",
        ["user_id"],
        unique=False,
        schema="sms",
        postgresql_where=sa.text("revoked_at IS NULL"),
    )
    op.create_index(
        "idx_refresh_tokens_family",
        "refresh_tokens",
        ["token_family_id"],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_refresh_tokens_expires",
        "refresh_tokens",
        ["expires_at"],
        unique=False,
        schema="sms",
    )

    # 3. sms.oauth_states
    op.create_table(
        "oauth_states",
        sa.Column("state", sa.String(length=128), nullable=False),
        sa.Column("code_verifier", sa.String(length=128), nullable=False),
        sa.Column("nonce", sa.String(length=128), nullable=False),
        sa.Column("redirect_to", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("state", name="pk_oauth_states"),
        schema="sms",
    )
    op.create_index(
        "idx_oauth_states_expires",
        "oauth_states",
        ["expires_at"],
        unique=False,
        schema="sms",
    )

    # 4. sms.student_profiles
    op.create_table(
        "student_profiles",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("mobile_number", sa.String(length=24), nullable=False),
        sa.Column("school_name", sa.Text(), nullable=False),
        sa.Column("graduation_year", sa.SmallInteger(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("user_id", name="pk_student_profiles"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["sms.users.id"],
            name="fk_student_profiles_user_id_users",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "graduation_year BETWEEN 1970 AND 2100",
            name="grad_year_range",
        ),
        schema="sms",
    )

    # 5. sms.batches
    op.create_table(
        "batches",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("program", sa.String(length=8), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column(
            "modality", sa.String(length=8), server_default=sa.text("'F2F'"), nullable=False
        ),
        sa.Column("capacity", sa.Integer(), nullable=False),
        sa.Column("tuition_centavos", sa.Integer(), nullable=False),
        sa.Column("min_downpayment_centavos", sa.Integer(), nullable=False),
        sa.Column(
            "cum_laude_discount_centavos",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "magna_cum_laude_discount_centavos",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "summa_cum_laude_discount_centavos",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("access_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("schedule_summary", sa.Text(), nullable=True),
        sa.Column(
            "is_open_for_registration",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_batches"),
        sa.UniqueConstraint("code", name="uq_batches_code"),
        sa.CheckConstraint("program IN ('PNLE', 'RTLE')", name="program_valid"),
        sa.CheckConstraint("modality = 'F2F'", name="modality_f2f_only"),
        sa.CheckConstraint("capacity > 0", name="capacity_positive"),
        sa.CheckConstraint("tuition_centavos >= 0", name="tuition_non_negative"),
        sa.CheckConstraint(
            "min_downpayment_centavos >= 0 AND min_downpayment_centavos <= tuition_centavos",
            name="min_downpayment_valid",
        ),
        sa.CheckConstraint(
            "cum_laude_discount_centavos >= 0 AND cum_laude_discount_centavos <= tuition_centavos",
            name="cum_laude_discount_valid",
        ),
        sa.CheckConstraint(
            "magna_cum_laude_discount_centavos >= 0 "
            "AND magna_cum_laude_discount_centavos <= tuition_centavos",
            name="magna_discount_valid",
        ),
        sa.CheckConstraint(
            "summa_cum_laude_discount_centavos >= 0 "
            "AND summa_cum_laude_discount_centavos <= tuition_centavos",
            name="summa_discount_valid",
        ),
        sa.CheckConstraint("end_date >= start_date", name="date_range_valid"),
        schema="sms",
    )
    op.create_index(
        "idx_batches_program_open",
        "batches",
        ["program", "is_open_for_registration", "start_date"],
        unique=False,
        schema="sms",
    )

    # 6. sms.enrollments
    op.create_table(
        "enrollments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("reference_number", sa.String(length=24), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("batch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("program", sa.String(length=8), nullable=False),
        sa.Column("exam_attempt_status", sa.String(length=16), nullable=False),
        sa.Column(
            "latin_honors_claim",
            sa.String(length=24),
            server_default=sa.text("'none'"),
            nullable=False,
        ),
        sa.Column(
            "latin_honors_status",
            sa.String(length=16),
            server_default=sa.text("'not_applicable'"),
            nullable=False,
        ),
        sa.Column("latin_honors_verified_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("latin_honors_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("latin_honors_note", sa.Text(), nullable=True),
        sa.Column(
            "status", sa.String(length=16), server_default=sa.text("'pending'"), nullable=False
        ),
        sa.Column(
            "payment_status",
            sa.String(length=24),
            server_default=sa.text("'unpaid'"),
            nullable=False,
        ),
        sa.Column("base_tuition_centavos", sa.Integer(), nullable=False),
        sa.Column(
            "discount_centavos", sa.Integer(), server_default=sa.text("0"), nullable=False
        ),
        sa.Column(
            "net_tuition_centavos",
            sa.Integer(),
            sa.Computed("base_tuition_centavos - discount_centavos", persisted=True),
            nullable=False,
        ),
        sa.Column(
            "total_paid_centavos", sa.Integer(), server_default=sa.text("0"), nullable=False
        ),
        sa.Column(
            "balance_centavos",
            sa.Integer(),
            sa.Computed(
                "GREATEST((base_tuition_centavos - discount_centavos) - total_paid_centavos, 0)",
                persisted=True,
            ),
            nullable=False,
        ),
        sa.Column("access_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("approved_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status_reason", sa.Text(), nullable=True),
        sa.Column("dpa_consent_accepted", sa.Boolean(), nullable=False),
        sa.Column("dpa_consent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "dpa_consent_version",
            sa.String(length=32),
            server_default=sa.text("'v1.0'"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_enrollments"),
        sa.UniqueConstraint("reference_number", name="uq_enrollments_reference_number"),
        sa.UniqueConstraint("user_id", "batch_id", name="uq_enrollments_user_batch"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["sms.users.id"], name="fk_enrollments_user_id_users", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["batch_id"],
            ["sms.batches.id"],
            name="fk_enrollments_batch_id_batches",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["latin_honors_verified_by"],
            ["sms.users.id"],
            name="fk_enrollments_latin_honors_verified_by_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["approved_by"],
            ["sms.users.id"],
            name="fk_enrollments_approved_by_users",
            ondelete="SET NULL",
        ),
        sa.CheckConstraint("program IN ('PNLE', 'RTLE')", name="program_valid"),
        sa.CheckConstraint(
            "exam_attempt_status IN ('first_timer', 'repeater')",
            name="attempt_status_valid",
        ),
        sa.CheckConstraint(
            "latin_honors_claim IN ('none', 'cum_laude', 'magna_cum_laude', 'summa_cum_laude')",
            name="honors_claim_valid",
        ),
        sa.CheckConstraint(
            "latin_honors_status IN ('not_applicable', 'pending', 'confirmed', 'declined')",
            name="honors_status_valid",
        ),
        sa.CheckConstraint(
            "(latin_honors_claim = 'none' AND latin_honors_status = 'not_applicable') OR "
            "(latin_honors_claim <> 'none' "
            "AND latin_honors_status IN ('pending', 'confirmed', 'declined'))",
            name="honors_claim_status_consistent",
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'incomplete', 'active', 'suspended', 'revoked', 'completed')",
            name="status_valid",
        ),
        sa.CheckConstraint(
            "payment_status IN ('unpaid', 'for_verification', 'verified', 'flagged')",
            name="payment_status_valid",
        ),
        sa.CheckConstraint(
            "base_tuition_centavos >= 0", name="base_tuition_non_negative"
        ),
        sa.CheckConstraint(
            "discount_centavos >= 0 AND discount_centavos <= base_tuition_centavos",
            name="discount_valid",
        ),
        sa.CheckConstraint(
            "total_paid_centavos >= 0", name="total_paid_non_negative"
        ),
        sa.CheckConstraint(
            "dpa_consent_accepted = true", name="dpa_consent_required"
        ),
        schema="sms",
    )
    op.create_index(
        "idx_enrollments_active_synapse",
        "enrollments",
        ["user_id", "access_expires_at"],
        unique=False,
        schema="sms",
        postgresql_where=sa.text("status = 'active'"),
    )
    op.create_index(
        "idx_enrollments_batch_status",
        "enrollments",
        ["batch_id", "status"],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_enrollments_queue",
        "enrollments",
        ["payment_status", "status", sa.text("created_at DESC")],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_enrollments_created_at",
        "enrollments",
        [sa.text("created_at DESC")],
        unique=False,
        schema="sms",
    )

    # 7. sms.payments
    op.create_table(
        "payments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("enrollment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("payment_type", sa.String(length=16), nullable=False),
        sa.Column("channel", sa.String(length=24), nullable=False),
        sa.Column(
            "provider", sa.String(length=16), server_default=sa.text("'manual'"), nullable=False
        ),
        sa.Column("amount_centavos", sa.Integer(), nullable=False),
        sa.Column("reference_number", sa.String(length=128), nullable=False),
        sa.Column(
            "status",
            sa.String(length=24),
            server_default=sa.text("'for_verification'"),
            nullable=False,
        ),
        sa.Column("receipt_r2_key", sa.Text(), nullable=True),
        sa.Column("receipt_mime_type", sa.String(length=64), nullable=True),
        sa.Column("receipt_size_bytes", sa.Integer(), nullable=True),
        sa.Column("receipt_sha256", postgresql.CHAR(length=64), nullable=True),
        sa.Column("verified_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("flag_reason", sa.Text(), nullable=True),
        sa.Column("voided_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("voided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("void_reason", sa.Text(), nullable=True),
        sa.Column("replaces_payment_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("provider_checkout_session_id", sa.String(length=128), nullable=True),
        sa.Column("provider_payment_id", sa.String(length=128), nullable=True),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("provider_payload", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_payments"),
        sa.UniqueConstraint("idempotency_key", name="uq_payments_idempotency_key"),
        sa.ForeignKeyConstraint(
            ["enrollment_id"],
            ["sms.enrollments.id"],
            name="fk_payments_enrollment_id_enrollments",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["verified_by"],
            ["sms.users.id"],
            name="fk_payments_verified_by_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["voided_by"],
            ["sms.users.id"],
            name="fk_payments_voided_by_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["replaces_payment_id"],
            ["sms.payments.id"],
            name="fk_payments_replaces_payment_id_payments",
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "payment_type IN ('downpayment', 'installment', 'full_payment')",
            name="payment_type_valid",
        ),
        sa.CheckConstraint(
            "channel IN ('manual_gcash', 'manual_bank_transfer', 'manual_cash', "
            "'paymongo_gcash', 'paymongo_maya', 'paymongo_qrph')",
            name="channel_valid",
        ),
        sa.CheckConstraint("provider IN ('manual', 'paymongo')", name="provider_valid"),
        sa.CheckConstraint("amount_centavos > 0", name="amount_positive"),
        sa.CheckConstraint(
            "status IN ('for_verification', 'verified', 'flagged', 'voided', 'rejected', "
            "'expired')",
            name="status_valid",
        ),
        sa.CheckConstraint(
            "receipt_size_bytes IS NULL OR receipt_size_bytes > 0",
            name="receipt_size_positive",
        ),
        sa.CheckConstraint(
            "status <> 'flagged' OR (flag_reason IS NOT NULL AND LENGTH(TRIM(flag_reason)) > 0)",
            name="flag_reason_required_when_flagged",
        ),
        sa.CheckConstraint(
            "status <> 'voided' OR (void_reason IS NOT NULL AND LENGTH(TRIM(void_reason)) > 0)",
            name="void_reason_required_when_voided",
        ),
        schema="sms",
    )
    op.create_index(
        "idx_payments_enrollment",
        "payments",
        ["enrollment_id", sa.text("created_at DESC")],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_payments_status",
        "payments",
        ["status", sa.text("created_at ASC")],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_payments_receipt_sha256",
        "payments",
        ["receipt_sha256"],
        unique=False,
        schema="sms",
        postgresql_where=sa.text("receipt_sha256 IS NOT NULL"),
    )
    op.create_index(
        "idx_payments_ref_number",
        "payments",
        ["reference_number"],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "uq_payments_provider_payment_id",
        "payments",
        ["provider", "provider_payment_id"],
        unique=True,
        schema="sms",
        postgresql_where=sa.text("provider_payment_id IS NOT NULL"),
    )

    # 8. sms.announcements
    op.create_table(
        "announcements",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("batch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("program", sa.String(length=8), nullable=True),
        sa.Column(
            "category",
            sa.String(length=16),
            server_default=sa.text("'announcement'"),
            nullable=False,
        ),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_pinned", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "published_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_announcements"),
        sa.ForeignKeyConstraint(
            ["batch_id"],
            ["sms.batches.id"],
            name="fk_announcements_batch_id_batches",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["sms.users.id"],
            name="fk_announcements_created_by_users",
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint(
            "program IS NULL OR program IN ('PNLE', 'RTLE')",
            name="program_valid",
        ),
        sa.CheckConstraint(
            "category IN ('schedule', 'announcement', 'reminder')",
            name="category_valid",
        ),
        schema="sms",
    )
    op.create_index(
        "idx_announcements_feed",
        "announcements",
        [sa.text("is_pinned DESC"), sa.text("published_at DESC")],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_announcements_batch",
        "announcements",
        ["batch_id"],
        unique=False,
        schema="sms",
        postgresql_where=sa.text("batch_id IS NOT NULL"),
    )

    # 9. sms.audit_logs
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("verified_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("before_state", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("after_state", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_audit_logs"),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["sms.users.id"],
            name="fk_audit_logs_actor_user_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["verified_by"],
            ["sms.users.id"],
            name="fk_audit_logs_verified_by_users",
            ondelete="SET NULL",
        ),
        sa.CheckConstraint(
            "entity_type IN ('enrollment', 'payment', 'batch', 'user', 'announcement', 'export')",
            name="entity_type_valid",
        ),
        schema="sms",
    )
    op.create_index(
        "idx_audit_logs_entity",
        "audit_logs",
        ["entity_type", "entity_id", sa.text("created_at DESC")],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_audit_logs_actor",
        "audit_logs",
        ["actor_user_id", sa.text("created_at DESC")],
        unique=False,
        schema="sms",
    )
    op.create_index(
        "idx_audit_logs_action_created",
        "audit_logs",
        ["action", sa.text("created_at DESC")],
        unique=False,
        schema="sms",
    )

    # 10. sms.outbox_jobs
    op.create_table(
        "outbox_jobs",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("job_type", sa.String(length=64), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "status", sa.String(length=16), server_default=sa.text("'pending'"), nullable=False
        ),
        sa.Column("attempts", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("max_attempts", sa.SmallInteger(), server_default=sa.text("5"), nullable=False),
        sa.Column(
            "run_after",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("locked_by", sa.String(length=64), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_outbox_jobs"),
        sa.UniqueConstraint("idempotency_key", name="uq_outbox_jobs_idempotency_key"),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'completed', 'dead_letter')",
            name="status_valid",
        ),
        sa.CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        sa.CheckConstraint("max_attempts > 0", name="max_attempts_positive"),
        schema="sms",
    )
    op.create_index(
        "idx_outbox_pending_run_after",
        "outbox_jobs",
        [sa.text("run_after ASC"), sa.text("id ASC")],
        unique=False,
        schema="sms",
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "idx_outbox_processing_locked",
        "outbox_jobs",
        ["locked_at"],
        unique=False,
        schema="sms",
        postgresql_where=sa.text("status = 'processing'"),
    )

    # 11. Synapse Read-Only Entitlement View (Exact Contract)
    op.execute(
        """
        CREATE OR REPLACE VIEW sms.v_active_enrollments AS
        SELECT
            e.user_id,
            e.program,
            e.batch_id,
            e.status,
            e.access_expires_at
        FROM sms.enrollments e
        JOIN sms.users u ON u.id = e.user_id
        WHERE e.status = 'active'
          AND u.is_active = TRUE
          AND e.access_expires_at > NOW()
        """
    )


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS sms.v_active_enrollments")
    op.drop_table("outbox_jobs", schema="sms")
    op.drop_table("audit_logs", schema="sms")
    op.drop_table("announcements", schema="sms")
    op.drop_table("payments", schema="sms")
    op.drop_table("enrollments", schema="sms")
    op.drop_table("batches", schema="sms")
    op.drop_table("student_profiles", schema="sms")
    op.drop_table("oauth_states", schema="sms")
    op.drop_table("refresh_tokens", schema="sms")
    op.drop_table("users", schema="sms")
    op.execute("DROP SEQUENCE IF EXISTS sms.enrollment_ref_seq")
