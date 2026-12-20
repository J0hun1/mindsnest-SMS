# Architecture Decisions & Change Log — Mind's Nest SMS

This living document tracks **every major product/architecture change** and records the **deep software engineering rationale** behind each decision (using lightweight Architecture Decision Records — ADRs).

> **How to use this file:** Whenever we change scope, add a table, modify a security/financial rule, or ship a milestone, log an entry under **Change Log** and, if it involves a trade-off or architectural choice, add a new **ADR**. Understanding *why* a choice was made—and *when it stops being optimal*—is the core bridge from junior to mid-level/senior engineering.

---

## Change Log

| Date | Milestone / Area | Change Summary | Related ADR |
| :--- | :--- | :--- | :--- |
| **2026-12-20** | **Milestone 3 Complete** | Built the full Staff & Admin Operations Console (`/api/v1/admin/*` + lazy-loaded `/admin` UI): live KPIs & open batch capacity bars, server-paginated/sortable `@tanstack/react-table` enrollment queue + mobile cards, full student inspection drawer (1-click Verify/Flag submitted proof with SHA-256 duplicate detection, Record F2F Payment & atomic Synapse unlock, Admin-only non-destructive Void Payment, Academic Honors 10%/20%/30%/50% + Full-Pay/Group promo discounts, ID-scoped private 2×2/ID/Signature/Receipt previewer, Admin-only Access Controls), Admin Audit Log Explorer (`before_state` vs `after_state` JSON diff), Batch Manager, Announcements Manager, Admin-only Staff Account Manager (with session revocation on deactivate/reset), OWASP formula-safe `.xlsx`/`.csv` Roster Export, and live Resend HTML email dispatch in `app/workers/outbox.py`. | ADR-011 |
| **2026-12-20** | **Official Pricing, NLE Bridging & Payment Accounts** | Added `docs/PRICING_AND_SEASON_STRUCTURE.md` documenting the 3-phase review season (Enhancement ₱10k, Reinforcement ₱10k, Final Coaching ₱6k), Full Package ₱25,500, Reg Fee ₱5,000, NLE Bridging nested under Nursing Review Program (₱3k existing / ₱5k new / ₱15k Bridging+Reinforcement+FC), Honors percentages (10%/20%/30%/50%), Full-Payment/Group discounts, and official BDO/GCash/Security Bank accounts. Added Alembic migration `0003_bridging_phases_and_honorable_mention` (`bridging_only`, `bridging_package`, `honorable_mention`) and phase-aware tuition snapshotting. | ADR-002 |
| **2026-12-20** | **Official MNRC Form & Pluggable Storage** | Added Alembic migration `0002_official_mnrc_prereg_fields` extending `sms.student_profiles`, `sms.enrollments`, and `sms.payments` (`manual_bdo`, `manual_security_bank`). Built pluggable private `StorageService` (`STORAGE_BACKEND=local\|r2`) with Pillow magic-byte validation, EXIF/GPS stripping, and WebP compression so uploads work immediately locally and switch to Cloudflare R2 later via 1 env var. Revamped `PreRegistrationForm.tsx` to match the full official MNRC – Davao form (blurred unselected program focus, PNLE/RTLE screening questions, uppercase full name, emergency contact, editable Section III Terms & handwritten signature, Section IV payment instructions / Pink Form notice / conditional proof upload, and full RA 10173 copy). | ADR-010 |
| **2026-12-20** | **Milestone 2 Complete** | Built Student Pre-Registration API (`POST /student/enrollments` with race-free `MNRC-YYYY-XXXX` Postgres sequence, PH mobile normalization, RA 10173 consent validation, batch row-lock capacity check, Latin Honors defaulting to `pending`/`0`, atomic `audit_logs` + `outbox_jobs` email enqueue) and IDOR-scoped `GET /student/enrollments` & `GET /student/announcements`. Adopted unified `docs/DESIGN.md` editorial minimalism (`Newsreader` + `Work Sans`, Deep Maritime Navy, Cool Mist, Burnished Gold, full-pill CTAs, mobile-first `360px` ergonomics + two-column desktop Student Dashboard). Also fixed `alembic/env.py` least-privilege `CREATE SCHEMA` check & SQLAlchemy 2.0 autobegin commit. | ADR-002, ADR-003, ADR-005, ADR-006 |
| **2026-12-19** | **Milestone 1 Complete** | Implemented canonical Auth (`GET /auth/google/start`, `/auth/google/callback` PKCE RS256 ID token verification keyed by immutable `google_sub`, rate-limited `POST /auth/login` Argon2id, rotated `POST /auth/refresh` with token-family reuse revocation, `/auth/logout`, `/auth/me`), strict 3-role RBAC guards (`student`, `staff`, `admin`), immutable `record_audit_log` helper, public `/batches` catalog, idempotent Seed CLI (`app.cli.seed`), and frontend AuthContext (single-flight 401 refresh), route guards, Staff Login, OAuth Callback, and live F2F Batch Catalog. | ADR-004, ADR-007 |
| **2026-12-19** | **Domain Cutover (`mnrcdavao.com`)** | Standardized production domain across all docs, configs, CORS, Caddyfile, Resend `FROM`, and shared cookie scope to **`mnrcdavao.com`** (`mnrcdavao.com` landing page, `student.mnrcdavao.com` SMS, `app.mnrcdavao.com` Synapse, cookie `Domain=.mnrcdavao.com`). | ADR-007, ADR-009 |
| **2026-12-19** | **Scope & RBAC Update** | Deferred student receipt uploads & Cloudflare R2 integration from V1 Launch because all V1 payments are collected Face-to-Face (F2F) and recorded by Staff directly on the dashboard (immediately updating the Student's view). Elevated **Admin Audit Log Explorer** (before/after diffs) and **immutable payment voiding (`status = 'voided'`)** into V1 Launch scope to prevent staff falsification. | ADR-003, ADR-004, ADR-005 |
| **2026-12-19** | **Milestone 0 Scaffold** | Scaffolded FastAPI + SQLAlchemy 2.0 + Alembic (`0001_initial_sms_schema.py`), Postgres `FOR UPDATE SKIP LOCKED` outbox worker, React 19 + Vite + Tailwind v4 brand shell, and dev/prod Docker Compose configs. Verified `ruff`, `mypy`, `pytest`, `alembic --sql`, and `vite build`. | ADR-001, ADR-006, ADR-009 |
| **2026-12-19** | **Auth Ownership** | Confirmed Synapse does not yet have auth integrated; locked Mind's Nest SMS as the canonical owner of `sms.users`, `sms.refresh_tokens`, and the shared `.mnrcdavao.com` JWT/cookie contract. Added multi-project VPS-2 isolation guardrails to `docs/DEPLOYMENT.md`. | ADR-007, ADR-009 |
| **2026-12-18** | **Docs Baseline** | Created foundational docs (`PRD.md`, `TECH_STACK.md`, `ARCHITECTURE.md`, `SCHEMA.md`, `API_SPEC.md`, `DEPLOYMENT.md`, `AGENTS.md`, `README.md`, `.env.example`, `.gitignore`). | ADR-001 – ADR-008 |

---

## Architecture Decision Records (ADRs)

### ADR-001: Shared PostgreSQL 16 with `sms` Schema Isolation & Dedicated `sms.alembic_version_sms`
- **Status:** Accepted
- **Context:** Mind's Nest SMS and Synapse run on the same OVHcloud VPS-2 (`8 GB RAM`). Running two separate PostgreSQL containers would double shared memory buffers, WAL overhead, and backup complexity.
- **Decision:** Run one shared PostgreSQL 16 instance, isolate all SMS tables/sequences/views inside `schema="sms"` owned by a dedicated `sms_app` database role, and track SMS migrations in `sms.alembic_version_sms` with an Alembic `include_name` filter that ignores `public`.
- **Deep Engineering Rationale:**
  1. **Namespace vs. Process Isolation:** Databases are heavy in RAM (buffer pools, background writers), whereas PostgreSQL schemas + roles give strong logical isolation at nearly zero memory cost.
  2. **Migration Safety:** By default, `alembic revision --autogenerate` inspects the entire database. Without `include_name(type_=="schema" -> name=="sms")` and a separate `version_table_schema="sms"`, Alembic would see Synapse's `public` tables as "deleted models" and generate catastrophic `DROP TABLE` statements—or collide on `public.alembic_version`.
  3. **Least-Privilege Blast Radius:** Because `sms_app` owns `sms` (and has no write permissions on `public`), even a severe bug in SMS code cannot corrupt Synapse's tables.
- **Trade-offs & When to Revisit:** Both apps share CPU/IOPS and `max_connections` (hence SMS's strict `5+3` / `1+1` pool caps). Revisit splitting into separate Postgres instances only if concurrent load exceeds ~500+ users or you outgrow a single VPS.

---

### ADR-002: Integer Centavos (`*_centavos`), Stored Generated Columns, and Recomputed Totals
- **Status:** Accepted
- **Context:** Tuition, Latin Honors discounts, downpayments, installments, and remaining balances must never drift by even ₱0.01.
- **Decision:** Store all money as non-negative PostgreSQL `INTEGER` centavos (`₱15,000.00 = 1500000`), compute `net_tuition_centavos` and `balance_centavos` as `GENERATED ALWAYS AS (...) STORED` columns, and always recompute `total_paid_centavos` via `SUM(amount_centavos) WHERE status = 'verified'` inside the mutating transaction.
- **Deep Engineering Rationale:**
  1. **Binary Floating-Point Inaccuracy:** IEEE-754 `float` cannot represent base-10 decimals like `0.10` or `0.30` exactly (`0.1 + 0.2 = 0.30000000000000004`). JSON parsers in JavaScript also turn decimals into IEEE-754 floats silently. Integer centavos remain exact across PostgreSQL, Python, JSON, and TypeScript (`Number.isSafeInteger` is exact up to `₱90 trillion`).
  2. **Eliminating Illegal States (Database Invariants):** Computing `net_tuition_centavos` and `balance_centavos` inside PostgreSQL as `GENERATED` columns makes it **structurally impossible** for any API endpoint, admin script, or bug to leave `balance` out of sync with `base_tuition - discount - total_paid`.
  3. **Idempotent Recalculation vs. Blind `+=`:** Incrementing `total_paid += amount` breaks catastrophically if a retry executes twice or a payment is later voided. Recalculating from the authoritative `SUM(payments.amount_centavos) WHERE status = 'verified'` while holding a row lock (`SELECT ... FOR UPDATE` on `enrollment`) guarantees the summary column always matches the underlying ledger.
- **Trade-offs & When to Revisit:** Assumes a single currency (`PHP`) with 2 minor units. If you ever support multi-currency or fractional-centavo interest, introduce a `currency_code` column or sub-centavo minor units.

---

### ADR-003: Append-Only Financial Ledger & Transactional `audit_logs` (Anti-Falsification)
- **Status:** Accepted (Elevated to V1 Launch Core)
- **Context:** Front-desk staff record cash, GCash, and bank payments directly in the portal. Without strict audit controls, a dishonest or careless staff member could record a fake payment to unlock Synapse, lower a tuition balance, or later delete/alter a payment record to hide missing cash.
- **Decision:**
  1. **Never `DELETE` financial rows (`sms.payments`) or mutate `sms.audit_logs`.**
  2. To correct or reverse a payment, an **Admin** executes a **Void** action (`status = 'voided'`, recording `voided_by`, `voided_at`, and mandatory `void_reason`), which recalculates `total_paid_centavos` while preserving the original entry forever.
  3. Every privileged mutation (record payment, void payment, confirm/decline Latin Honors, suspend/revoke access, change batch price/capacity, create/disable staff, export roster) writes an `sms.audit_logs` row (`actor_user_id`, `action`, `entity_type`, `entity_id`, `verified_by`, `verified_at`, `before_state`, `after_state`, `note`, `ip_address`, `user_agent`) **inside the exact same database transaction** as the business mutation.
  4. Provide an **Admin-only Audit Log Explorer** UI showing exact `before_state` vs. `after_state` diffs per staff actor and per student.
- **Deep Engineering Rationale:**
  1. **Atomic Accountability (ACID):** If audit logging were done in a background job or a separate HTTP call after `COMMIT`, a crash or failure could leave a money change *unlogged*. Putting the audit insert inside the same SQL transaction guarantees: *if the state changed, the audit log exists; if the audit log failed, the state change rolled back*.
  2. **Accounting Ledger Pattern (Double-Entry Mindset):** Real financial systems (banks, ERPs, Stripe) never erase history—they append compensating transitions (`voided`) so auditors can reconstruct the exact timeline of *who* changed *what*, *when*, and *why*.
  3. **Before/After JSONB Snapshots:** Storing compact `before_state` and `after_state` JSONB objects lets the Admin UI render clear human-readable field diffs (e.g., `total_paid: ₱0.00 → ₱5,000.00`, `discount: ₱0.00 → ₱3,000.00`) without expensive temporal table joins.
- **Trade-offs & When to Revisit:** `audit_logs` grows indefinitely (`BIGINT IDENTITY`). At review-center scale (~thousands of rows/year), it is negligible (< 50 MB/decade). At millions of rows/year, partition `audit_logs` by year.

---

### ADR-004: Strict 3-Role RBAC (`student`, `staff`, `admin`) with Separation of Duties
- **Status:** Accepted
- **Context:** Different people use the portal with very different trust levels: students enroll and view their own records, front-desk staff process daily F2F payments, and center leadership (Admin) audits operations and prevents internal fraud.
- **Decision:** Enforce server-side Role-Based Access Control (`require_role(...)` FastAPI dependencies) across 3 distinct roles:
  - **`student`:** Read/create own pre-registrations, view own payment ledger/balance/announcements, launch Synapse when active. Zero write access to payment amounts, discounts, or statuses.
  - **`staff`:** View KPIs & student queue, record/verify F2F payments, confirm/decline Latin Honors, flag incomplete applications, publish announcements, export class rosters. **Cannot** void payments, **cannot** edit/delete audit logs, **cannot** alter batch tuition/capacity, **cannot** manage user roles.
  - **`admin`:** All Staff actions **plus** Audit Log Explorer (`before`/`after` diffs), **Void Payment** (reversing mistaken/falsified entries), **Suspend / Revoke / Restore** Synapse access, **Batch Management** (pricing/capacity/overrides), and **Staff Account Management**.
- **Deep Engineering Rationale:**
  1. **Principle of Least Privilege & Separation of Duties:** Never trust frontend route hiding alone—an attacker can call `/api/v1/admin/*` directly with `curl`. Every endpoint enforces role checks on the backend JWT + active user lookup.
  2. **Preventing Self-Covering Fraud:** Separating "can record a payment" (`staff`) from "can void a payment / edit tuition / review audit logs" (`admin`) ensures a front-desk clerk cannot silently delete a cash payment they collected earlier in the day.
- **Trade-offs & When to Revisit:** Flat 3-role RBAC is clean and fast to reason about. Only move to granular permission tables (RBAC/ABAC) if the center later adds distinct departments (e.g., Finance-only vs. Academic-only staff).

---

### ADR-005: Deferring Student Receipt Uploads (Cloudflare R2) for V1 F2F Launch
- **Status:** Accepted (Updated 2026-12-19)
- **Context:** All payments for the upcoming review batch are handled **Face-to-Face (F2F)** at the center, and V1 needs to launch reliably before Monday. Integrating Cloudflare R2 bucket policies, CORS, Pillow WebP compression, and presigned URL viewers adds moving parts that staff do not need on Day 1.
- **Decision:**
  - **V1 Launch:** Staff records F2F payments directly from the dashboard (`POST /api/v1/admin/enrollments/{id}/payments`), entering `amount_centavos`, `payment_type`, `channel` (`manual_cash | manual_gcash | manual_bank_transfer`), official receipt/reference number, and optional note. This atomically verifies the payment, unlocks Synapse on downpayment/full payment, updates the Student Dashboard immediately, writes `audit_logs`, and queues a confirmation email.
  - **Forward-Compatible Schema:** Keep the nullable `receipt_*` columns (`receipt_r2_key`, `receipt_mime_type`, `receipt_size_bytes`, `receipt_sha256`, `replaces_payment_id`) in `sms.payments` so online receipt uploads (Phase 1.5) and PayMongo webhooks (Phase 2) plug into the exact same ledger without breaking migrations.
- **Deep Engineering Rationale:**
  1. **YAGNI vs. Evolutionary Architecture:** Building unused infrastructure under a 48-hour launch deadline increases failure surface (R2 credentials, CORS, multipart edge cases). Keeping the *data model* clean and nullable costs zero runtime complexity while preserving a zero-downtime upgrade path.
  2. **Single Source of Truth:** Whether a payment comes from Staff F2F entry (V1), Student receipt upload (Phase 1.5), or PayMongo webhook (Phase 2), it lands in the exact same `sms.payments` ledger and triggers the exact same balance recalculation + Synapse unlock service function.
- **Trade-offs & When to Revisit:** Enable the R2 receipt upload flow when the review center opens remote/online bank-transfer pre-registration without front-desk visits.

---

### ADR-006: Transactional Postgres Outbox (`FOR UPDATE SKIP LOCKED`) Instead of Redis/Celery
- **Status:** Accepted
- **Context:** Sending confirmation emails via Resend inside an HTTP request handler makes the API slow and fragile (if Resend times out for 5 seconds, the staff's 1-click verification hangs or fails). Normally teams reach for Redis + Celery, but VPS-2 has only `8 GB RAM` shared across Synapse, SMS, and personal projects.
- **Decision:** Insert email jobs into `sms.outbox_jobs` inside the same PostgreSQL transaction as the enrollment/payment mutation, and consume them with a tiny `sms-worker` (`256m` RAM) polling `SELECT ... FOR UPDATE SKIP LOCKED`.
- **Deep Engineering Rationale:**
  1. **Eliminating the Dual-Write Problem:** If you commit to PostgreSQL and then push a job to Redis, a crash between those two lines loses the email forever (or sends an email for a rolled-back transaction). Writing to `sms.outbox_jobs` inside the *same* Postgres transaction gives **atomic guaranteed delivery** ("Transactional Outbox Pattern").
  2. **Lock-Free Concurrency with `SKIP LOCKED`:** If two workers poll simultaneously, `FOR UPDATE SKIP LOCKED` ensures each worker grabs distinct rows without blocking each other or double-sending emails.
  3. **Operational Simplicity:** Zero extra services to secure, monitor, patch, or feed RAM on a constrained VPS.
- **Trade-offs & When to Revisit:** Polling every `2s` adds up to 2 seconds of email delivery latency—completely imperceptible for emails. Revisit a dedicated queue (Redis/NATS/SQS) only if you need sub-50ms job dispatch or >500 jobs/second.

---

### ADR-007: Canonical Shared Auth (`sms.users`, Google OAuth PKCE `sub`, Rotated Refresh Token Families)
- **Status:** Accepted
- **Context:** Students should sign in once at `student.mnrcdavao.com` and click **Open Synapse** (`app.mnrcdavao.com`) without logging in twice. Synapse does not yet have auth integrated.
- **Decision:** Mind's Nest SMS owns `sms.users` (keyed by immutable Google `google_sub` + nullable Argon2id `password_hash`) and `sms.refresh_tokens`, issuing 15-minute `HS256` JWTs + rotated opaque refresh tokens in an `HttpOnly; Secure; SameSite=Lax; Domain=.mnrcdavao.com` cookie.
- **Deep Engineering Rationale:**
  1. **Keying by Immutable `google_sub` (Not Email):** Google Workspace/Gmail addresses can change or be recycled; Google's `sub` identifier never changes for an account.
  2. **Short-Lived JWT + Rotated Opaque Refresh Cookie:** Keeping JWTs short (15m) limits damage if stolen from memory while avoiding a DB lookup on every API request. Keeping the refresh token opaque, SHA-256 hashed in Postgres, and `HttpOnly` prevents XSS JavaScript from ever reading it.
  3. **Token Family Reuse Detection:** Every `/auth/refresh` rotates the refresh token inside a `token_family_id`. If a stolen (already-rotated) refresh token is replayed later, the backend detects reuse and immediately revokes the *entire* `token_family_id`, forcing both attacker and user to re-authenticate.
  4. **PKCE (`S256`) + DB-Backed `oauth_states`:** Prevents OAuth authorization-code interception and CSRF without needing Redis.
- **Trade-offs & When to Revisit:** Both apps share the `HS256` signing secret over `.env`. If you later add untrusted third-party services that only need to *verify* JWTs without being able to *mint* them, switch `JWT_ALGORITHM` to asymmetric `RS256`/`EdDSA`.

---

### ADR-008: Read-Only SQL View (`sms.v_active_enrollments`) as Synapse Entitlement Contract
- **Status:** Accepted
- **Context:** Synapse needs to verify whether a logged-in student currently has active access (downpayment verified, not suspended/revoked, not expired) without coupling Synapse's codebase to SMS's internal tables.
- **Decision:** Expose a minimal read-only PostgreSQL view `sms.v_active_enrollments(user_id, program, batch_id, status, access_expires_at)` and grant `synapse_app` `SELECT` **only** on that view.
- **Deep Engineering Rationale:**
  1. **Database-Level Encapsulation (Interface Segregation):** Synapse never queries `sms.payments`, `sms.enrollments`, or `sms.audit_logs` directly. We can refactor internal SMS columns freely as long as the 5-column view contract stays intact.
  2. **Zero-Drift Entitlements:** Because the view filters `WHERE e.status = 'active' AND u.is_active = TRUE AND e.access_expires_at > NOW()`, approving a payment unlocks Synapse instantly, suspending/revoking locks Synapse instantly, and batch expiry happens automatically without a cron job.
  3. **Partial Index Performance:** `idx_enrollments_active_synapse (user_id, access_expires_at) WHERE status = 'active'` keeps Synapse's entitlement check sub-millisecond.
- **Trade-offs & When to Revisit:** Requires both services to share the same PostgreSQL instance. If SMS and Synapse ever split onto separate databases, replace the view query with an internal HTTP call or signed entitlement claim + outbox webhook (`webhook.synapse_sync`).

---

### ADR-009: Static Vite SPA Behind Caddy + Multi-Project VPS-2 Containment
- **Status:** Accepted
- **Context:** One `4 vCore / 8 GB RAM / 75 GB NVMe` VPS hosts Synapse (~200 concurrent users), Mind's Nest SMS, the landing page, and personal projects.
- **Decision:**
  1. Compile React 19 + Vite into static files (`dist/`) served by Caddy (**zero Node.js runtime in prod**; never run `vite build` on the live VPS).
  2. Cap SMS containers (`sms-api`: `768m` / `0.55` CPU, `sms-worker`: `256m` / `0.20` CPU), bound DB pools (`5+3` API, `1+1` worker), and enforce Docker log rotation (`10m` x `3`).
  3. Keep `mnrc-net` strictly for Mind's Nest production services; isolate personal projects on `personal-net`.
- **Deep Engineering Rationale:**
  1. **Zero-Cost Static Serving:** SMS is an authenticated portal—server-side rendering (Next.js/Node) adds 150–400 MB idle RAM and another crashable runtime for zero SEO benefit. Caddy serves static files in ~20 MB RAM with automatic TLS + HTTP/3 + zstd compression.
  2. **Blast-Radius & Noisy-Neighbor Control:** Without `mem_limit` and network isolation, a memory leak or `npm run build` in a personal side-project can invoke the Linux OOM killer against PostgreSQL or Synapse during a live board-review mock exam.
- **Trade-offs & When to Revisit:** Building static assets locally or in GitHub Actions adds one `rsync`/artifact deploy step, which is a tiny price for guaranteed production RAM stability.

---

### ADR-010: Pluggable Private `StorageService` (Strategy Pattern: `local` vs. Cloudflare `r2`) & Official MNRC Document Uploads
- **Status:** Accepted (2026-12-20)
- **Context:** To launch the real official MNRC – Davao Pre-Registration Form before Monday, students must attach 4 sensitive images (Formal 2×2 ID Photo, Valid Government-Issued ID, Handwritten Signature, and conditional GCash/BDO/Security Bank Proof of Payment), while Cloudflare R2 setup is deferred until post-launch.
- **Decision:** Implement a Strategy-pattern `StorageService` (`backend/app/services/storage.py`) controlled by `STORAGE_BACKEND=local|r2`:
  - **Shared Security Pipeline:** Every uploaded file passes Pillow magic-byte verification (`JPEG`/`PNG`/`WEBP`, `<= 10 MB`), `ImageOps.exif_transpose()`, complete EXIF/GPS metadata stripping, proportional resize (`<= 1920px`), WebP re-encoding, random UUID storage keys (never trusting client filenames), and SHA-256 hashing.
  - **`local` backend (default for immediate dev & launch):** Writes to private `LOCAL_UPLOAD_DIR` (`var/uploads`, outside Caddy's static web root, protected against path traversal `..`).
  - **`r2` backend (1-env-var switch when ready):** Uploads directly to private Cloudflare R2 via `boto3` and serves 5-minute presigned GET URLs.
  - **Rollback Hygiene:** If the PostgreSQL transaction fails after files are written, `delete_quietly(...)` cleans up every uploaded file so no orphaned PII remains on disk/bucket.
- **Deep Engineering Rationale:**
  1. **Strategy Pattern / Dependency Inversion:** Business logic in `services/student.py` never imports `boto3` or touches filesystem paths directly—it calls `storage_service.save_uploaded_image(...)`. Switching from local disk to Cloudflare R2 later requires changing zero business logic.
  2. **RA 10173 PII Protection:** Re-encoding through Pillow neutralizes polyglot malware payloads and strips smartphone GPS coordinates from EXIF headers before bytes ever hit storage.
- **Trade-offs & When to Revisit:** Local VPS disk storage must be included in backup scripts and never placed inside `/srv/sms-frontend`. Switch `STORAGE_BACKEND=r2` once Cloudflare R2 credentials are configured so the 75 GB NVMe stays lean.

---

### ADR-011: ID-Scoped Private Document Access, Formula-Safe Roster Exports & Lazy-Loaded Admin Console
- **Status:** Accepted (2026-12-20)
- **Context:** Milestone 3 introduces Staff & Admin viewing of sensitive student uploads (2×2 ID photo, Valid Government-Issued ID, Handwritten Signature, Proof of Payment), `.xlsx`/`.csv` roster exports, and a rich TanStack Table operations console—all while maintaining RA 10173 privacy, anti-falsification guarantees, and fast mobile page loads for students.
- **Decision:**
  1. **Zero Client-Supplied Storage Keys (ID-Scoped Document Routes):** Staff/Admin never pass raw filesystem or R2 paths. They request `/admin/enrollments/{id}/documents/{id_photo|valid_id|signature}/url` or `/admin/payments/{id}/receipt-url`. When `STORAGE_BACKEND=local`, the frontend fetches binary `image/webp` bytes via Bearer-authenticated `apiFetchBlob` (using the same single-flight refresh lock) and revokes temporary `URL.createObjectURL` handles on unmount; when `STORAGE_BACKEND=r2`, the backend returns a 5-minute presigned URL cached only in TanStack Query memory (`staleTime: 4m`, never `localStorage`).
  2. **OWASP CSV/Excel Formula-Injection Neutralization:** Every user-supplied text cell in `.xlsx` and `.csv` roster exports is sanitized (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`) so malicious registration strings cannot execute formulas on staff machines.
  3. **Transactional Resend Outbox & Route-Level Code Splitting:** All 5 transactional email events (`pre_reg_pending`, `payment_verified`, `payment_flagged`, `honors_updated`, `access_changed`) render branded HTML + text inside `app/services/email.py` and dispatch asynchronously via `app/workers/outbox.py` (`email_dry_run=True` locally, Resend HTTP API in prod). On the frontend, `/admin` is lazy-loaded via `React.lazy` so students on mobile data never download the TanStack Table and admin drawer bundle.
- **Deep Engineering Rationale:**
  1. **Eliminating Path Traversal by Construction:** Even if an attacker tampers with request URLs, an enum (`id_photo | valid_id | signature`) resolved against a PostgreSQL row cannot traverse `../` or enumerate another student's files.
  2. **Consistent Auth Without Cookie-Only Image Leaks:** Browsers omit `Authorization: Bearer` headers on `<img src>` tags. Using `apiFetchBlob` avoids placing JWTs in query strings (which leak into Caddy access logs and browser history).
  3. **Non-Destructive Ledger Integrity:** Voiding a payment (`Admin Only`) never deletes the row; it records `voided_by`, `voided_at`, and `void_reason`, recomputes `total_paid_centavos` strictly via `SUM(verified payments)`, refreshes DB `Computed` columns (`db.flush()` + `db.refresh()`), and captures full `before_state`/`after_state` JSON diffs in `sms.audit_logs`.
- **Trade-offs & When to Revisit:** Fetching local images via `fetch()` + `Blob` requires holding the decoded WebP in browser memory while the drawer is open (negligible at ~50–150 KB per compressed WebP). Once Cloudflare R2 is enabled in production, `requires_auth_header` flips to `false` automatically and browsers load images directly from R2's edge CDN via 5-minute presigned URLs.
