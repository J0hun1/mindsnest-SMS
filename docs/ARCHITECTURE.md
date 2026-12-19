# System Architecture — Mind's Nest SMS

## 1. High-Level Topology

Mind's Nest SMS shares an **OVHcloud VPS-2** (`4 vCore`, `8 GB RAM`, `75 GB NVMe`) and a single Docker bridge network (`mnrc-net`) with the static Astro landing page and the Synapse Adaptive Review Platform. A single **Caddy** reverse proxy terminates TLS and routes all three subdomains.

```mermaid
flowchart LR
    Browser["Browser (Student / Staff)"] -->|HTTPS| Caddy["Caddy Reverse Proxy\n(TLS + Static Files)"]

    Caddy -->|"mindsnestdavao.com"| Landing["Static Astro Site"]
    Caddy -->|"portal.mindsnestdavao.com/*"| SMSStatic["SMS React 19 SPA\n(Static dist/ via Caddy)"]
    Caddy -->|"portal.mindsnestdavao.com/api/*"| SMSApi["sms-api\nFastAPI + Uvicorn (Python 3.12)"]
    Caddy -->|"app.mindsnestdavao.com"| Synapse["Synapse Adaptive PWA + API"]

    SMSApi -->|"SQLAlchemy 2.0 (sync)\nschema: sms (pool 5-8)"| PG[("Shared PostgreSQL 16\npublic (Synapse) | sms (SMS)")]
    SMSWorker["sms-worker\nOutbox Poller (SKIP LOCKED)"] -->|"pool 1-2"| PG
    Synapse -->|"Read-Only SELECT\nsms.v_active_enrollments"| PG

    SMSApi -->|"Pillow WebP -> boto3\nPrivate Bucket + Presigned URLs"| R2[("Cloudflare R2\n(Private Receipts)")]
    SMSApi -->|"PKCE Token Exchange"| Google["Google OAuth 2.0"]
    SMSWorker -->|"httpx REST API"| Resend["Resend Email API"]
```

### Key Architectural Principles
1. **Zero Node.js in Production:** Vite compiles the React 19 + TypeScript SPA into static assets served directly by Caddy with SPA fallback (`try_files {path} /index.html`).
2. **Schema-Isolated Shared Database:** Mind's Nest SMS owns the PostgreSQL `sms` schema exclusively and tracks migrations in `sms.alembic_version_sms`. It never alters Synapse's `public` schema.
3. **Zero Broker Overhead (No Redis / Celery):**
   - Background email delivery and future webhooks run via a PostgreSQL transactional outbox (`sms.outbox_jobs`) consumed with `SELECT ... FOR UPDATE SKIP LOCKED`.
   - OAuth PKCE state is stored in `sms.oauth_states` with short TTL (10 minutes).
4. **Strict Resource Containment:** Combined SMS backend containers stay within `1 GB` RAM, `0.75` vCPU, and `5–10` PostgreSQL connections so Synapse (~200 concurrent learners) never experiences resource starvation.

---

## 2. Technology Stack

> See [`docs/TECH_STACK.md`](TECH_STACK.md) for the complete versioned dependency matrix, Synapse parity table, and prohibited technologies list.

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, TanStack Table, React Router, React Hook Form, Zod | Identical frontend ergonomics to Synapse; strong runtime validation (Zod) and rich admin data grids (TanStack Table). |
| **Backend API** | FastAPI (Python 3.12), Pydantic v2, Sync SQLAlchemy 2.0, `psycopg` (v3), Alembic | Matches Synapse backend stack; sync SQLAlchemy with bounded pool is predictable under constrained VPS RAM and avoids async driver complexity for Pillow/openpyxl CPU work. |
| **Database** | Shared PostgreSQL 16 (`sms` schema) | ACID transactions for financial ledger + outbox + batch capacity locking (`FOR UPDATE`). |
| **Media & Storage** | `Pillow` (WebP conversion + EXIF strip) → `boto3` → Private Cloudflare R2 | Zero egress fees on R2; ~70–85% storage savings via WebP; strict privacy via short-lived presigned URLs. |
| **Email** | Resend via `httpx` (executed by outbox worker) | Decouples SMTP/API latency and transient failures from user-facing HTTP requests. |
| **Exports** | `openpyxl` (`.xlsx`) & stdlib `csv` | Direct streaming class roster generation without heavy pandas/numpy memory overhead. |
| **Auth & Crypto** | Google OAuth 2.0 (PKCE), `PyJWT` (15m access JWT), `argon2-cffi` (Argon2id staff passwords), CSPRNG SHA-256 hashed refresh tokens | Shared token contract with Synapse across `.mindsnestdavao.com`. |

---

## 3. Shared Authentication & Synapse Integration Contract

### 3.1 Single Shared Login Across `.mindsnestdavao.com`
Both `portal.mindsnestdavao.com` (SMS) and `app.mindsnestdavao.com` (Synapse) share a common authentication contract:

- **Student Login (Google OAuth 2.0 + PKCE):**
  - Scopes requested: `openid email profile` ONLY (minimal PII).
  - Keyed by Google's immutable **`sub`** claim (`sms.users.google_sub`), never relying solely on mutable email strings.
  - PKCE `S256` challenge + CSRF `state` + OIDC `nonce` persisted in `sms.oauth_states` and consumed once on callback.
- **Staff / Admin Login (Email + Password):**
  - `sms.users.password_hash` (nullable, **Argon2id**) enables staff/admin credentials and Synapse B2B compatibility.
  - Staff accounts may also be linked to Google OAuth if desired.
- **Token Format & Cookie Scoping:**
  - **Access Token:** Short-lived **15-minute JWT** (HS256 or RS256 — must match Synapse's configured `JWT_ALGORITHM` and signing key) returned in JSON response (or readable auth session bootstrap) with claims:
    ```json
    {
      "sub": "<user_uuid>",
      "email": "student@example.com",
      "role": "student",
      "iss": "mindsnest-auth",
      "aud": ["mindsnest-sms", "mindsnest-synapse"],
      "iat": 1770000000,
      "exp": 1770000900
    }
    ```
  - **Refresh Token:** Cryptographically random opaque token (256-bit) stored as **SHA-256 hash** in `sms.refresh_tokens`, delivered as cookie:
    - Name: `mnrc_refresh_token` (must match Synapse cookie name)
    - Attributes: `HttpOnly; Secure; SameSite=Lax; Domain=.mindsnestdavao.com; Path=/`
    - **Rotation & Reuse Detection:** Every `/api/v1/auth/refresh` call rotates the token inside the same `token_family_id`. If an already-rotated (revoked) token is replayed, the entire `token_family_id` is immediately revoked.

> **Canonical Auth Ownership (Confirmed):** Because Synapse does not yet have auth integrated, **Mind's Nest SMS owns the canonical user and session tables (`sms.users`, `sms.refresh_tokens`)** and defines the shared `.mindsnestdavao.com` JWT (`HS256`, 15m) + `mnrc_refresh_token` cookie contract. Synapse will verify the same JWT signing key/claims and query `sms.v_active_enrollments` by `user_id` (`sub`).

### 3.2 Entitlement Verification View (`sms.v_active_enrollments`)
Synapse verifies active review center access by querying a single read-only PostgreSQL view owned by SMS:

```sql
SELECT user_id, program, batch_id, status, access_expires_at
FROM sms.v_active_enrollments
WHERE user_id = $1;
```

- **Grant Scope:** Synapse's PostgreSQL role receives **only** `USAGE ON SCHEMA sms` and `SELECT ON sms.v_active_enrollments`.
- **Instant Effect:**
  - When SMS staff clicks **Approve / Verify Payment**, `sms.enrollments.status` commits as `'active'` → row immediately appears in `sms.v_active_enrollments`.
  - When SMS admin clicks **Suspend** or **Revoke**, `sms.enrollments.status` commits as `'suspended'` / `'revoked'` → row immediately disappears from `sms.v_active_enrollments`.
  - When `access_expires_at <= NOW()`, the row automatically drops out of the view with zero cron job required.

---

## 4. Transactional Workflows & Consistency Guarantees

### 4.1 Receipt Upload Pipeline
1. Client uploads image (`multipart/form-data`, max `10 MB`, accepted MIME/magic bytes: JPEG, PNG, WebP, HEIC/HEIF if enabled—default JPEG/PNG/WebP).
2. Backend validates magic bytes via `Pillow` (`Image.open().verify()`), converts to RGB, strips all EXIF/GPS metadata, resizes proportionally if larger than `1920px` max edge, and encodes to **WebP** (`quality=82`).
3. Computes SHA-256 digest of the processed file (detects accidental duplicate uploads).
4. Uploads object to private Cloudflare R2 at key:
   `receipts/{year}/{enrollment_id}/{payment_id}.webp`
5. Inserts `sms.payments` row (`status = 'for_verification'`), updates `sms.enrollments.payment_status = 'for_verification'`, writes `audit_logs`, and inserts `outbox_jobs` (`email.pre_reg_pending` or `email.installment_submitted`) in **one database transaction**.
6. If the DB transaction fails after R2 upload, the handler issues a best-effort `delete_object` cleanup.

### 4.2 1-Click Payment Verification & Synapse Unlock (Atomic Transaction)
Inside a single SQLAlchemy transaction:
1. Lock the `sms.payments` row (`FOR UPDATE`) and verify `payment.status == 'for_verification'`.
2. Lock the parent `sms.enrollments` row (`FOR UPDATE`).
3. If `enrollment.status != 'active'`:
   - Lock the `sms.batches` row (`FOR UPDATE`).
   - Count confirmed enrollments (`SELECT COUNT(*) FROM sms.enrollments WHERE batch_id = :id AND status = 'active'`).
   - Reject with `409 Conflict (BATCH_FULL)` if `confirmed_count >= batch.capacity` unless admin explicitly sent `override_capacity = true` with an audit note.
   - Set `enrollment.status = 'active'`, `approved_by = actor.id`, `approved_at = NOW()`.
4. Mark `payment.status = 'verified'`, `verified_by = actor.id`, `verified_at = NOW()`.
5. Recompute `enrollment.total_paid_centavos` strictly from `SUM(amount_centavos) WHERE enrollment_id = :id AND status = 'verified'` (never blind `+=` increments, preventing drift).
6. Recompute `enrollment.payment_status`:
   - `'flagged'` if any unresolved flagged payment exists without a newer replacement
   - `'for_verification'` if another payment on this enrollment is still `'for_verification'`
   - `'verified'` otherwise
7. Insert `sms.audit_logs` record with `verified_by`, `verified_at`, `before_state`, and `after_state`.
8. Insert `sms.outbox_jobs` record (`email.payment_verified`) for asynchronous Resend delivery.
9. `COMMIT` — Synapse access is live the millisecond the commit succeeds.

### 4.3 Outbox Worker (`FOR UPDATE SKIP LOCKED`)
- Runs as a lightweight companion process (`sms-worker`, `mem_limit: 256m`, DB pool `1–2`) sharing the exact same Python image as `sms-api` (`mem_limit: 768m`, DB pool `5–8`).
- Poll loop (every `2s` when idle, immediate drain when work found):
  ```sql
  WITH next_job AS (
      SELECT id
      FROM sms.outbox_jobs
      WHERE status = 'pending'
        AND run_after <= NOW()
      ORDER BY id ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 10
  )
  UPDATE sms.outbox_jobs j
  SET status = 'processing',
      locked_at = NOW(),
      locked_by = :worker_id,
      attempts = attempts + 1
  FROM next_job
  WHERE j.id = next_job.id
  RETURNING j.*;
  ```
- **Retry & Dead-Letter Policy:** Exponential backoff (`30s`, `2m`, `10m`, `30m`, `2h`). After `max_attempts = 5`, status transitions to `'dead_letter'` with `last_error` preserved for admin inspection/requeue.
- **Stale Lock Recovery:** On startup and every 5 minutes, any `'processing'` job with `locked_at < NOW() - INTERVAL '5 minutes'` is reset to `'pending'` (if `attempts < max_attempts`) or `'dead_letter'`.

---

## 5. Security Architecture

| Threat / Concern | Mitigation |
| :--- | :--- |
| **Receipt PII Exposure** | R2 bucket is strictly private (no public URLs). Staff view receipts via 5-minute presigned GET URLs generated only after RBAC verification (`staff` / `admin`) or student ownership check (`student` viewing own receipt). |
| **Malicious File Uploads** | Strict 10 MB size cap, Pillow image verification, re-encoding to WebP (eliminates polyglot/embedded payloads and strips EXIF metadata), random UUID R2 keys (no user-supplied filenames). |
| **Privilege Escalation** | Explicit FastAPI dependency guards (`require_role("staff", "admin")`, `require_role("admin")`), server-side ownership checks on all `/student/*` endpoints. |
| **CSRF / Cookie Theft** | `HttpOnly; Secure; SameSite=Lax` refresh cookie; short-lived 15m Bearer JWT for API mutations; strict CORS allowlist (`https://portal.mindsnestdavao.com`, `https://app.mindsnestdavao.com`). |
| **Financial Tampering** | Integer `*_centavos` columns, Postgres `CHECK` constraints (`>= 0`), generated columns for `net_tuition_centavos` & `balance_centavos`, immutable `audit_logs`, server-side balance recomputation from verified payments. |
| **Duplicate Webhook Credits (Phase 2)** | PayMongo HMAC-SHA256 signature verification + `UNIQUE (idempotency_key)` on `sms.payments`. |
| **Brute-Force Staff Login** | Argon2id password hashing + per-IP/account rate limiting on `/api/v1/auth/login`. |

---

## 6. Repository Layout (Target Milestone 0 Scaffold)

```text
mindsnest-SMS/
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── SCHEMA.md
│   ├── API_SPEC.md
│   └── DEPLOYMENT.md
├── backend/
│   ├── alembic/
│   │   ├── env.py                 # Scoped to schema="sms", version_table="alembic_version_sms"
│   │   └── versions/
│   ├── app/
│   │   ├── main.py                # FastAPI app factory, middleware, routers
│   │   ├── core/                  # Config (pydantic-settings), DB engine/pool, security, logging
│   │   ├── models/                # SQLAlchemy 2.0 ORM models (sms schema)
│   │   ├── schemas/               # Pydantic v2 request/response DTOs
│   │   ├── api/v1/                # auth, batches, student, admin, webhooks (Phase 2 stub)
│   │   ├── services/              # enrollment, payment, storage (R2+Pillow), export (openpyxl), email (Resend)
│   │   └── workers/               # outbox.py (FOR UPDATE SKIP LOCKED runner)
│   ├── tests/                     # pytest integration & unit tests
│   ├── alembic.ini
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/                   # Router, QueryClientProvider, AuthProvider
│   │   ├── components/            # shadcn/ui primitives + shared brand components
│   │   ├── features/
│   │   │   ├── auth/              # Google OAuth callback, Staff login
│   │   │   ├── preregistration/   # Multi-step F2F pre-reg & receipt upload
│   │   │   ├── student/           # Student dashboard, ledger, re-upload, announcements
│   │   │   └── admin/             # KPIs, TanStack Table queue, receipt drawer, batch manager
│   │   ├── lib/                   # API client (auto-refresh), centavo formatters, zod schemas
│   │   └── styles/                # Tailwind + Mind's Nest brand tokens
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── docker-compose.yml             # Local dev (Postgres 16) + production compose reference
├── .env.example
├── .gitignore
├── AGENTS.md
└── README.md
```
