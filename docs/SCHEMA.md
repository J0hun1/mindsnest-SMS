# PostgreSQL Schema Specification — `sms` Schema

**Database Engine:** PostgreSQL 16 (shared instance with Synapse)
**Owned Schema:** `sms`
**Alembic Version Table:** `sms.alembic_version_sms`
**Primary Keys:** `UUID` (`gen_random_uuid()`) for domain entities; `BIGINT GENERATED ALWAYS AS IDENTITY` for append-only high-volume tables (`audit_logs`, `outbox_jobs`).
**Money Convention:** All monetary values are stored as non-negative `INTEGER` **`*_centavos`** (`100 centavos = ₱1.00 PHP`). `NUMERIC`/`FLOAT` are never used for currency.
**Timestamps:** All timestamps are `TIMESTAMPTZ` stored in UTC.

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "has"
    USERS ||--o| STUDENT_PROFILES : "has"
    USERS ||--o{ ENROLLMENTS : "submits"
    BATCHES ||--o{ ENROLLMENTS : "contains"
    ENROLLMENTS ||--o{ PAYMENTS : "tracks"
    PAYMENTS ||--o| PAYMENTS : "replaces"
    BATCHES ||--o{ ANNOUNCEMENTS : "scopes"
    USERS ||--o{ ANNOUNCEMENTS : "publishes"
    USERS ||--o{ AUDIT_LOGS : "acts_in"

    USERS {
        uuid id PK
        text google_sub UK
        text email UK
        text full_name
        text password_hash
        text role
        boolean is_active
    }
    BATCHES {
        uuid id PK
        varchar code UK
        text program
        text modality
        int capacity
        int tuition_centavos
        int min_downpayment_centavos
        timestamptz access_expires_at
    }
    ENROLLMENTS {
        uuid id PK
        varchar reference_number UK
        uuid user_id FK
        uuid batch_id FK
        text program
        text status
        text payment_status
        text latin_honors_claim
        text latin_honors_status
        int base_tuition_centavos
        int discount_centavos
        int net_tuition_centavos
        int total_paid_centavos
        int balance_centavos
        timestamptz access_expires_at
    }
    PAYMENTS {
        uuid id PK
        uuid enrollment_id FK
        text payment_type
        text channel
        int amount_centavos
        varchar reference_number
        text status
        text receipt_r2_key
        uuid verified_by FK
        varchar idempotency_key UK
    }
```

---

## 2. Schema Bootstrap & Sequences

```sql
CREATE SCHEMA IF NOT EXISTS sms;

-- Sequence backing human-readable Pre-Registration Reference Numbers (MNRC-YYYY-XXXX)
-- Formatted in application/SQL as: 'MNRC-' || EXTRACT(YEAR FROM NOW())::INT || '-' || LPAD(nextval('sms.enrollment_ref_seq')::TEXT, 4, '0')
CREATE SEQUENCE IF NOT EXISTS sms.enrollment_ref_seq
    AS BIGINT
    START WITH 1
    INCREMENT BY 1
    NO CYCLE;
```

---

## 3. Table Definitions

### 3.1 `sms.users`
Canonical SMS user directory supporting Google OAuth 2.0 students (keyed by immutable `google_sub`) and Argon2id password-authenticated staff/admins (and Synapse B2B compatibility).

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Matches JWT `sub` claim |
| `google_sub` | `TEXT` | `UNIQUE NULL` | Immutable Google OAuth `sub` ID |
| `email` | `TEXT` | `NOT NULL` | Normalized lowercase; unique index on `LOWER(email)` |
| `full_name` | `TEXT` | `NOT NULL` | Display / official name |
| `avatar_url` | `TEXT` | `NULL` | Google profile picture URL |
| `password_hash` | `TEXT` | `NULL` | Argon2id hash (nullable for Google-only students) |
| `role` | `VARCHAR(16)` | `NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'staff', 'admin'))` | RBAC role |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft-disable flag; blocks login & Synapse view |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` | Updated on successful OAuth/password login |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Constraints & Indexes:**
- `UNIQUE INDEX uq_users_email_lower ON sms.users (LOWER(email))`
- `UNIQUE (google_sub)` (partial/nullable unique in Postgres allows multiple `NULL`s for password-only staff)
- `CHECK (google_sub IS NOT NULL OR password_hash IS NOT NULL)` — every account must have at least one valid auth factor.

---

### 3.2 `sms.refresh_tokens`
Rotated opaque refresh tokens scoped to `Domain=.mnrcdavao.com`. Raw tokens are never persisted—only SHA-256 hex digests.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL REFERENCES sms.users(id) ON DELETE CASCADE` | |
| `token_hash` | `CHAR(64)` | `NOT NULL UNIQUE` | SHA-256 hex digest of opaque token |
| `token_family_id` | `UUID` | `NOT NULL` | Shared across rotations; enables replay revocation |
| `replaced_by_token_id` | `UUID` | `NULL REFERENCES sms.refresh_tokens(id) ON DELETE SET NULL` | Points to successor token |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Default 30 days |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Non-null once rotated or logged out |
| `ip_address` | `INET` | `NULL` | Client IP on issuance |
| `user_agent` | `TEXT` | `NULL` | Browser/device string |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `INDEX idx_refresh_tokens_user_active ON sms.refresh_tokens (user_id) WHERE revoked_at IS NULL`
- `INDEX idx_refresh_tokens_family ON sms.refresh_tokens (token_family_id)`
- `INDEX idx_refresh_tokens_expires ON sms.refresh_tokens (expires_at)` (for periodic pruning)

---

### 3.3 `sms.oauth_states`
Short-lived PKCE state store for Google OAuth 2.0 (eliminates Redis dependency).

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `state` | `VARCHAR(128)` | `PRIMARY KEY` | CSPRNG OAuth `state` parameter |
| `code_verifier` | `VARCHAR(128)` | `NOT NULL` | PKCE verifier for token exchange |
| `nonce` | `VARCHAR(128)` | `NOT NULL` | OIDC ID-token nonce |
| `redirect_to` | `TEXT` | `NULL` | Validated relative path or allowed subdomain redirect |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` | `NOW() + INTERVAL '10 minutes'` |
| `consumed_at` | `TIMESTAMPTZ` | `NULL` | Single-use protection |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `INDEX idx_oauth_states_expires ON sms.oauth_states (expires_at)`

---

### 3.4 `sms.student_profiles`
Reusable student contact & graduation metadata (1:1 with student `sms.users`).

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `user_id` | `UUID` | `PRIMARY KEY REFERENCES sms.users(id) ON DELETE CASCADE` | |
| `mobile_number` | `VARCHAR(24)` | `NOT NULL` | Normalized PH mobile (e.g. `+639171234567`) |
| `school_name` | `TEXT` | `NOT NULL` | School graduated from |
| `graduation_year` | `SMALLINT` | `NOT NULL CHECK (graduation_year BETWEEN 1970 AND 2100)` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

---

### 3.5 `sms.batches`
Capacity-capped Face-to-Face (F2F) review batches for `PNLE` and `RTLE`.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `code` | `VARCHAR(32)` | `NOT NULL UNIQUE` | e.g., `PNLE-2026-NOV-B1` |
| `program` | `VARCHAR(8)` | `NOT NULL CHECK (program IN ('PNLE', 'RTLE'))` | |
| `name` | `TEXT` | `NOT NULL` | Human-friendly batch title |
| `modality` | `VARCHAR(8)` | `NOT NULL DEFAULT 'F2F' CHECK (modality = 'F2F')` | Locked F2F only |
| `capacity` | `INTEGER` | `NOT NULL CHECK (capacity > 0)` | Max confirmed seats |
| `tuition_centavos` | `INTEGER` | `NOT NULL CHECK (tuition_centavos >= 0)` | Standard full tuition |
| `min_downpayment_centavos` | `INTEGER` | `NOT NULL CHECK (min_downpayment_centavos >= 0 AND min_downpayment_centavos <= tuition_centavos)` | Minimum to unlock Synapse |
| `cum_laude_discount_centavos` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (cum_laude_discount_centavos >= 0 AND cum_laude_discount_centavos <= tuition_centavos)` | Batch-level discount |
| `magna_cum_laude_discount_centavos` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (magna_cum_laude_discount_centavos >= 0 AND magna_cum_laude_discount_centavos <= tuition_centavos)` | Batch-level discount |
| `summa_cum_laude_discount_centavos` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (summa_cum_laude_discount_centavos >= 0 AND summa_cum_laude_discount_centavos <= tuition_centavos)` | Batch-level discount |
| `start_date` | `DATE` | `NOT NULL` | Review start date |
| `end_date` | `DATE` | `NOT NULL CHECK (end_date >= start_date)` | Review end date |
| `access_expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Default Synapse expiry for enrollees |
| `schedule_summary` | `TEXT` | `NULL` | e.g. `Mon–Fri 8:00 AM–5:00 PM, Davao Campus` |
| `is_open_for_registration` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Controls public pre-reg visibility |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `INDEX idx_batches_program_open ON sms.batches (program, is_open_for_registration, start_date)`

---

### 3.6 `sms.enrollments`
Core student pre-registration, Latin Honors status, financial summary, and Synapse entitlement record.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `reference_number` | `VARCHAR(24)` | `NOT NULL UNIQUE` | `MNRC-YYYY-XXXX` |
| `user_id` | `UUID` | `NOT NULL REFERENCES sms.users(id) ON DELETE RESTRICT` | |
| `batch_id` | `UUID` | `NOT NULL REFERENCES sms.batches(id) ON DELETE RESTRICT` | |
| `program` | `VARCHAR(8)` | `NOT NULL CHECK (program IN ('PNLE', 'RTLE'))` | Must match `batches.program` |
| `exam_attempt_status` | `VARCHAR(16)` | `NOT NULL CHECK (exam_attempt_status IN ('first_timer', 'repeater'))` | Per-batch attempt status |
| `latin_honors_claim` | `VARCHAR(24)` | `NOT NULL DEFAULT 'none' CHECK (latin_honors_claim IN ('none', 'cum_laude', 'magna_cum_laude', 'summa_cum_laude'))` | Student self-reported claim |
| `latin_honors_status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'not_applicable' CHECK (latin_honors_status IN ('not_applicable', 'pending', 'confirmed', 'declined'))` | Starts `'pending'` when claim != `'none'` |
| `latin_honors_verified_by` | `UUID` | `NULL REFERENCES sms.users(id)` | Staff who confirmed/declined |
| `latin_honors_verified_at` | `TIMESTAMPTZ` | `NULL` | |
| `latin_honors_note` | `TEXT` | `NULL` | Offline verification note (e.g. school program verified) |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'incomplete', 'active', 'suspended', 'revoked', 'completed'))` | `'active'` unlocks Synapse |
| `payment_status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'for_verification', 'verified', 'flagged'))` | Queue filter status |
| `base_tuition_centavos` | `INTEGER` | `NOT NULL CHECK (base_tuition_centavos >= 0)` | Snapshotted from batch at submission |
| `discount_centavos` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (discount_centavos >= 0 AND discount_centavos <= base_tuition_centavos)` | `0` until honors confirmed |
| `net_tuition_centavos` | `INTEGER` | `GENERATED ALWAYS AS (base_tuition_centavos - discount_centavos) STORED` | Always consistent |
| `total_paid_centavos` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (total_paid_centavos >= 0)` | Sum of verified `sms.payments` |
| `balance_centavos` | `INTEGER` | `GENERATED ALWAYS AS (GREATEST((base_tuition_centavos - discount_centavos) - total_paid_centavos, 0)) STORED` | Remaining balance in centavos |
| `access_expires_at` | `TIMESTAMPTZ` | `NOT NULL` | Defaults to `batches.access_expires_at` |
| `approved_by` | `UUID` | `NULL REFERENCES sms.users(id)` | Staff who first unlocked enrollment |
| `approved_at` | `TIMESTAMPTZ` | `NULL` | |
| `status_reason` | `TEXT` | `NULL` | Suspension/revocation/incomplete reason |
| `dpa_consent_accepted` | `BOOLEAN` | `NOT NULL CHECK (dpa_consent_accepted = TRUE)` | RA 10173 mandatory consent |
| `dpa_consent_at` | `TIMESTAMPTZ` | `NOT NULL` | |
| `dpa_consent_version` | `VARCHAR(32)` | `NOT NULL DEFAULT 'v1.0'` | Privacy notice version |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Constraints & Indexes:**
- `UNIQUE (user_id, batch_id)` — prevents duplicate pre-registration in the same batch.
- `CHECK ((latin_honors_claim = 'none' AND latin_honors_status = 'not_applicable') OR (latin_honors_claim <> 'none' AND latin_honors_status IN ('pending', 'confirmed', 'declined')))`
- `INDEX idx_enrollments_active_synapse ON sms.enrollments (user_id, access_expires_at) WHERE status = 'active'` — backs `sms.v_active_enrollments` for sub-ms Synapse lookups.
- `INDEX idx_enrollments_batch_status ON sms.enrollments (batch_id, status)` — backs KPI capacity counts.
- `INDEX idx_enrollments_queue ON sms.enrollments (payment_status, status, created_at DESC)` — backs Admin Queue filtering & pagination.
- `INDEX idx_enrollments_created_at ON sms.enrollments (created_at DESC)` — backs "pre-registrations today" KPI.

> **Application Status Mapping (Admin UI):**
> `status = 'pending'` → **Pending** | `status = 'active'` → **Approved** | `status = 'incomplete'` → **Incomplete** | `status IN ('suspended', 'revoked')` → **Suspended / Revoked** | `status = 'completed'` → **Completed**.

---

### 3.7 `sms.payments`
Ledger of all downpayment, installment, and full payment submissions (manual V1 receipts + Phase 2 PayMongo webhook credits).

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `enrollment_id` | `UUID` | `NOT NULL REFERENCES sms.enrollments(id) ON DELETE RESTRICT` | |
| `payment_type` | `VARCHAR(16)` | `NOT NULL CHECK (payment_type IN ('downpayment', 'installment', 'full_payment'))` | |
| `channel` | `VARCHAR(24)` | `NOT NULL CHECK (channel IN ('manual_gcash', 'manual_bank_transfer', 'manual_cash', 'paymongo_gcash', 'paymongo_maya', 'paymongo_qrph'))` | |
| `provider` | `VARCHAR(16)` | `NOT NULL DEFAULT 'manual' CHECK (provider IN ('manual', 'paymongo'))` | Phase 2 ready |
| `amount_centavos` | `INTEGER` | `NOT NULL CHECK (amount_centavos > 0)` | Positive integer centavos |
| `reference_number` | `VARCHAR(128)` | `NOT NULL` | GCash/bank ref or PayMongo payment ref |
| `status` | `VARCHAR(24)` | `NOT NULL DEFAULT 'for_verification' CHECK (status IN ('for_verification', 'verified', 'flagged', 'voided', 'rejected', 'expired'))` | `'voided'` enables non-destructive Admin reversal |
| `receipt_r2_key` | `TEXT` | `NULL` | Private R2 key (deferred to Phase 1.5 online receipts) |
| `receipt_mime_type` | `VARCHAR(64)` | `NULL` | `'image/webp'` (Phase 1.5) |
| `receipt_size_bytes` | `INTEGER` | `NULL CHECK (receipt_size_bytes IS NULL OR receipt_size_bytes > 0)` | (Phase 1.5) |
| `receipt_sha256` | `CHAR(64)` | `NULL` | Duplicate receipt hash (Phase 1.5) |
| `verified_by` | `UUID` | `NULL REFERENCES sms.users(id)` | Staff/Admin who recorded or verified payment |
| `verified_at` | `TIMESTAMPTZ` | `NULL` | |
| `flag_reason` | `TEXT` | `NULL` | Required when `status = 'flagged'` |
| `voided_by` | `UUID` | `NULL REFERENCES sms.users(id)` | Admin who voided payment (anti-falsification) |
| `voided_at` | `TIMESTAMPTZ` | `NULL` | |
| `void_reason` | `TEXT` | `NULL` | Mandatory reason when `status = 'voided'` |
| `replaces_payment_id` | `UUID` | `NULL REFERENCES sms.payments(id) ON DELETE SET NULL` | Links re-upload to flagged payment (Phase 1.5) |
| `provider_checkout_session_id` | `VARCHAR(128)` | `NULL` | Phase 2 PayMongo Checkout Session ID |
| `provider_payment_id` | `VARCHAR(128)` | `NULL` | Phase 2 PayMongo Payment ID |
| `idempotency_key` | `VARCHAR(128)` | `NULL UNIQUE` | Prevents duplicate Phase 2 webhook credits |
| `provider_payload` | `JSONB` | `NULL` | Raw verified PayMongo event snapshot |
| `paid_at` | `TIMESTAMPTZ` | `NULL` | Reported/gateway payment time |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Constraints & Indexes:**
- `CHECK (status <> 'flagged' OR (flag_reason IS NOT NULL AND LENGTH(TRIM(flag_reason)) > 0))`
- `CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND LENGTH(TRIM(void_reason)) > 0))`
- `INDEX idx_payments_enrollment ON sms.payments (enrollment_id, created_at DESC)`
- `INDEX idx_payments_status ON sms.payments (status, created_at ASC)` — verification FIFO queue
- `INDEX idx_payments_receipt_sha256 ON sms.payments (receipt_sha256) WHERE receipt_sha256 IS NOT NULL` — duplicate receipt warning check
- `INDEX idx_payments_ref_number ON sms.payments (reference_number)` — fast admin lookup by GCash/bank ref
- `UNIQUE INDEX uq_payments_provider_payment_id ON sms.payments (provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL`

---

### 3.8 `sms.announcements`
Review schedules and center notices rendered on the Student Dashboard.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `batch_id` | `UUID` | `NULL REFERENCES sms.batches(id) ON DELETE CASCADE` | `NULL` = applies to program or all batches |
| `program` | `VARCHAR(8)` | `NULL CHECK (program IS NULL OR program IN ('PNLE', 'RTLE'))` | `NULL` = all programs |
| `category` | `VARCHAR(16)` | `NOT NULL DEFAULT 'announcement' CHECK (category IN ('schedule', 'announcement', 'reminder'))` | |
| `title` | `TEXT` | `NOT NULL` | |
| `body` | `TEXT` | `NOT NULL` | Plain text / safe Markdown |
| `is_pinned` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | |
| `published_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Supports scheduled publishing |
| `created_by` | `UUID` | `NOT NULL REFERENCES sms.users(id)` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `INDEX idx_announcements_feed ON sms.announcements (is_pinned DESC, published_at DESC)`
- `INDEX idx_announcements_batch ON sms.announcements (batch_id) WHERE batch_id IS NOT NULL`

---

### 3.9 `sms.audit_logs`
Append-only compliance and verification trail.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Monotonic audit ID |
| `actor_user_id` | `UUID` | `NULL REFERENCES sms.users(id)` | `NULL` for system/webhook events |
| `action` | `VARCHAR(64)` | `NOT NULL` | e.g. `payment.verified`, `payment.flagged`, `honors.confirmed`, `enrollment.suspended` |
| `entity_type` | `VARCHAR(32)` | `NOT NULL CHECK (entity_type IN ('enrollment', 'payment', 'batch', 'user', 'announcement', 'export'))` | |
| `entity_id` | `UUID` | `NULL` | Target entity UUID (`NULL` for bulk export) |
| `verified_by` | `UUID` | `NULL REFERENCES sms.users(id)` | Explicit verifier column for compliance reporting |
| `verified_at` | `TIMESTAMPTZ` | `NULL` | Explicit verification timestamp |
| `before_state` | `JSONB` | `NULL` | Compact pre-mutation snapshot |
| `after_state` | `JSONB` | `NULL` | Compact post-mutation snapshot |
| `note` | `TEXT` | `NULL` | Human reason / override justification |
| `ip_address` | `INET` | `NULL` | |
| `user_agent` | `TEXT` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `INDEX idx_audit_logs_entity ON sms.audit_logs (entity_type, entity_id, created_at DESC)`
- `INDEX idx_audit_logs_actor ON sms.audit_logs (actor_user_id, created_at DESC)`
- `INDEX idx_audit_logs_action_created ON sms.audit_logs (action, created_at DESC)`

---

### 3.10 `sms.outbox_jobs`
Transactional outbox processed via `SELECT ... FOR UPDATE SKIP LOCKED`.

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `job_type` | `VARCHAR(64)` | `NOT NULL` | `email.pre_reg_pending`, `email.payment_verified`, `email.payment_flagged`, `email.honors_updated`, `email.access_changed` |
| `idempotency_key` | `VARCHAR(128)` | `NULL UNIQUE` | Prevents duplicate enqueueing |
| `payload` | `JSONB` | `NOT NULL` | Email recipient, template vars, entity IDs |
| `status` | `VARCHAR(16)` | `NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'dead_letter'))` | |
| `attempts` | `SMALLINT` | `NOT NULL DEFAULT 0 CHECK (attempts >= 0)` | |
| `max_attempts` | `SMALLINT` | `NOT NULL DEFAULT 5 CHECK (max_attempts > 0)` | |
| `run_after` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Backoff schedule |
| `locked_at` | `TIMESTAMPTZ` | `NULL` | Stale-lock detection |
| `locked_by` | `VARCHAR(64)` | `NULL` | Worker hostname/PID |
| `last_error` | `TEXT` | `NULL` | |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `INDEX idx_outbox_pending_run_after ON sms.outbox_jobs (run_after ASC, id ASC) WHERE status = 'pending'`
- `INDEX idx_outbox_processing_locked ON sms.outbox_jobs (locked_at) WHERE status = 'processing'`

---

## 4. Synapse Read-Only View (`sms.v_active_enrollments`)

Exact public contract exposed to Synapse (`app.mnrcdavao.com`):

```sql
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
  AND e.access_expires_at > NOW();
```

### Required Least-Privilege Grants (Run Once on Shared PostgreSQL)
```sql
-- Dedicated SMS application role owns the sms schema
GRANT USAGE, CREATE ON SCHEMA sms TO sms_app;

-- Synapse receives read-only access strictly to the entitlement view
GRANT USAGE ON SCHEMA sms TO synapse_app;
GRANT SELECT ON sms.v_active_enrollments TO synapse_app;
```

---

## 5. Alembic Configuration Contract

To guarantee migrations never touch Synapse's `public` schema or `public.alembic_version`:
- `version_table = "alembic_version_sms"`
- `version_table_schema = "sms"`
- `include_schemas = True`
- `include_name` filter returns `True` **only** when `type_ != "schema"` or `name == "sms"`.
- SQLAlchemy `MetaData(schema="sms", naming_convention=...)` enforces deterministic constraint names (`pk_`, `uq_`, `ix_`, `ck_`, `fk_`) across all migrations.
