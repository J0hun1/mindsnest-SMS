# AGENTS.md — Contributor & AI Agent Engineering Guide

This file defines mandatory architectural, domain, database, and UI guardrails for all contributors and AI coding agents working on **Mind's Nest SMS** (`student.mnrcdavao.com`).

Read `docs/PRD.md`, `docs/TECH_STACK.md`, `docs/ARCHITECTURE.md`, `docs/SCHEMA.md`, `docs/API_SPEC.md`, `docs/DEPLOYMENT.md`, and `docs/DECISIONS_AND_CHANGELOG.md` before modifying code or schema.

---

## 1. Non-Negotiable Architecture Constraints

1. **PostgreSQL Schema Isolation (`sms` only):**
   - All tables, sequences, views, and indexes MUST reside in the `sms` schema.
   - Alembic MUST track revisions in `sms.alembic_version_sms` (`version_table="alembic_version_sms"`, `version_table_schema="sms"`).
   - **NEVER** read, alter, or autogenerate migrations against Synapse's `public` schema or `public.alembic_version`.
2. **Sync SQLAlchemy 2.0 + `psycopg` (v3):**
   - Use synchronous SQLAlchemy 2.0 with `psycopg` v3 (`postgresql+psycopg://...`). Do NOT introduce `asyncpg`, `SQLModel`, or Django ORM.
   - Keep connection pools strictly bounded (`DB_POOL_SIZE=5`, `DB_MAX_OVERFLOW=3` for API; `1+1` for worker) so total SMS connections remain within `5–10` on the shared VPS-2 PostgreSQL instance.
3. **No Redis, No Celery, No Node.js Runtime in Production:**
   - Background work (emails, webhooks) MUST use the transactional Postgres outbox (`sms.outbox_jobs`) with `SELECT ... FOR UPDATE SKIP LOCKED`.
   - OAuth PKCE state MUST use `sms.oauth_states`.
   - Frontend compiles to static files (`dist/`) served directly by Caddy.
4. **VPS-2 Resource Discipline:**
   - Combined SMS container budget: `mem_limit <= 1g`, `cpus <= 0.75`, with Docker `json-file` log rotation (`max-size: 10m`, `max-file: 3`).
   - Avoid heavy memory dependencies (e.g., do NOT install `pandas`, `numpy`, or headless browsers in the backend image; use `openpyxl` and `Pillow` directly).

---

## 2. Locked Domain & Financial Rules

1. **Face-to-Face (F2F) Only:** Only `PNLE` and `RTLE` programs with `modality = 'F2F'`. Never add online/hybrid modality options.
2. **Strict Upload Policy (Updated 2026-12-20 per Official MNRC Enrollment Form):**
   - **NEVER** add form fields or storage support for TOR or diploma uploads.
   - Only the 4 official MNRC registration documents are accepted: **Formal 2×2 ID Photo**, **Valid Government-Issued ID**, **Handwritten Signature**, and conditional **Proof of Payment** (for BDO / GCash / Security Bank; disregarded for Cash / Walk-in).
   - Every upload MUST pass Pillow magic-byte validation, EXIF/GPS stripping, WebP re-encoding, and private storage via `StorageService` (`STORAGE_BACKEND=local|r2`).
   - Never expose public file URLs; always serve documents through RBAC/ownership-checked authenticated routes or short-lived presigned R2 URLs (5 minutes).
3. **Integer Centavos Only (`*_centavos`):**
   - Every monetary column, API field, and calculation MUST use integer centavos (`₱1,000.00 = 100000`). Never use `float` or `Decimal` in JSON payloads.
   - Recompute `enrollments.total_paid_centavos` from `SUM(payments.amount_centavos) WHERE status = 'verified'` inside the verifying transaction—never use blind `+=` increments.
4. **Synapse Unlock & Entitlement Integrity:**
   - Verifying a downpayment or full payment immediately sets `enrollment.status = 'active'` (after locking the batch row with `FOR UPDATE` to enforce capacity).
   - Submitting a follow-up installment receipt MUST NOT deactivate or revoke an already-`active` student's Synapse access.
   - Latin Honors discounts MUST start at `status = 'pending'` (`discount_centavos = 0`) and only apply once staff explicitly confirm them.
   - Preserve the exact column contract of `sms.v_active_enrollments` (`user_id`, `program`, `batch_id`, `status`, `access_expires_at`). Any breaking change requires coordinating with Synapse.
5. **Auditability & Anti-Falsification (3-Role RBAC):**
   - Strictly enforce `student`, `staff`, and `admin` separation of duties on every backend route.
   - **NEVER** `DELETE` rows from `sms.payments` or mutate/delete `sms.audit_logs`. Reversals MUST use Admin-only `status = 'voided'` with mandatory `void_reason`, `voided_by`, `voided_at`, and recompute `total_paid_centavos`.
   - Every staff/admin mutation (record/verify/flag/void payment, Latin Honors confirm/decline, access suspend/revoke, batch pricing/capacity change, staff account update, roster export) MUST write an immutable `sms.audit_logs` record (`actor_user_id`, `verified_by`, `verified_at`, `before_state`, `after_state`, `note`, `ip_address`, `user_agent`) in the **same transaction** as the mutation.
   - Whenever a milestone completes or a key architectural/scope decision changes, append an entry (and ADR if applicable) to `docs/DECISIONS_AND_CHANGELOG.md`.
6. **Auth & Shared Cookie Contract:**
   - Students authenticate via Google OAuth 2.0 PKCE (`openid email profile` only), keyed by immutable `google_sub`.
   - `users.password_hash` remains nullable (Argon2id) for Staff/Admin and Synapse B2B compatibility.
   - Refresh cookie MUST remain `HttpOnly; Secure; SameSite=Lax; Domain=.mnrcdavao.com` (with `Secure=False` and host-only cookie only in local HTTP dev via env toggle).

---

## 3. Frontend & Design System Conventions

- **Stack:** React 19, Vite, TypeScript (strict mode), Tailwind CSS, shadcn/ui, TanStack Query, TanStack Table, React Router, React Hook Form + Zod.
- **Brand Tokens (Match `mnrcdavao.com`):**
  - Pure White `#FFFFFF`, Cool Mist `#F6F8FB`, Deep Navy `#0B1F33`, Burnished Gold `#C9A148` / `#B88E32`, font `Work Sans`.
- **Money Display:** Format `*_centavos` cleanly via a single shared helper (`formatCentavosToPHP(centavos)`) using `tabular-nums` in tables and ledgers.
- **No Raw Secret/PII Leaks:** Never cache presigned R2 URLs in `localStorage`; fetch on demand via TanStack Query with short `staleTime`.

---

## 4. Code Quality & Verification Checklist

Before declaring any milestone or feature complete:
- **Backend:** Run `ruff check`, `mypy` (or type checks), and `pytest` against a real PostgreSQL `sms` schema test database (verify Alembic `upgrade head` and `v_active_enrollments` contract).
- **Frontend:** Run `npm run typecheck`, `npm run lint`, and `npm run build` (confirm clean static Vite bundle).
- **Migrations:** Inspect every generated Alembic revision manually to ensure zero operations outside `schema="sms"`.
- **Git Safety:** Never run destructive git commands or commit without explicit user instruction.
