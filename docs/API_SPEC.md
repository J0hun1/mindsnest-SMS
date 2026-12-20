# API Specification — Mind's Nest SMS

**Base URL (Production):** `https://student.mnrcdavao.com/api/v1`
**Base URL (Local Dev):** `http://localhost:8001/api/v1`
**Format:** JSON (`application/json`), except receipt uploads (`multipart/form-data`) and roster exports (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` / `text/csv`).
**Money Convention:** All request and response monetary fields are integers suffixed with `_centavos` (`₱1,000.00 = 100000`).
**Timestamps:** ISO-8601 UTC (`2026-12-18T08:30:00Z`).

---

## 1. Conventions & Error Format

### Authentication Headers & Cookies
- **Access Token:** `Authorization: Bearer <15m_jwt>`
- **Refresh Cookie:** `mnrc_refresh_token` (`HttpOnly; Secure; SameSite=Lax; Domain=.mnrcdavao.com; Path=/`)

### Standard Error Envelope
```json
{
  "error": {
    "code": "BATCH_FULL",
    "message": "PNLE-2026-NOV-B1 has reached its 120-student F2F capacity.",
    "details": {
      "batch_id": "8e1c8f92-...",
      "capacity": 120,
      "confirmed_count": 120
    }
  }
}
```

### Standard Pagination Envelope
```json
{
  "items": [],
  "meta": {
    "page": 1,
    "page_size": 25,
    "total_items": 142,
    "total_pages": 6
  }
}
```

---

## 2. Health & System Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health/live` | Public | Liveness probe (process up). Returns `{"status": "ok"}`. |
| `GET` | `/health/ready` | Public | Readiness probe (`SELECT 1` on PostgreSQL `sms` schema). Returns `200` or `503`. |

---

## 3. Authentication (`/auth`)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/auth/google/start` | Public | Generates PKCE `code_verifier`, `state`, `nonce` in `sms.oauth_states` and redirects (`302`) to Google OAuth (`scopes: openid email profile`). Accepts optional `?redirect_to=/dashboard`. |
| `GET` | `/auth/google/callback` | Public | Verifies `state`, exchanges code with Google PKCE, validates ID token `nonce` & `sub`, upserts `sms.users` keyed by immutable `google_sub`, sets `mnrc_refresh_token` cookie (`Domain=.mnrcdavao.com`), redirects to frontend callback route. |
| `POST` | `/auth/login` | Public | Staff/Admin (and Synapse B2B) email + Argon2id password login. Sets refresh cookie and returns `{ access_token, expires_in, user }`. Rate-limited. |
| `POST` | `/auth/refresh` | Refresh Cookie | Rotates opaque refresh token inside `token_family_id`. On reuse of a revoked token, revokes entire family and returns `401`. Returns `{ access_token, expires_in, user }`. |
| `POST` | `/auth/logout` | Refresh Cookie / Bearer | Revokes current refresh token family and clears `mnrc_refresh_token` cookie. Returns `204`. |
| `GET` | `/auth/me` | Bearer | Returns current user profile, role, `student_profile` (if student), and active Synapse access flag. |

---

## 4. Public / Catalog Endpoints (`/batches`)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/batches` | Public | Lists open F2F batches (`?program=PNLE\|RTLE`). Includes `capacity`, `confirmed_count`, `remaining_slots`, `tuition_centavos`, `min_downpayment_centavos`, Latin Honors discount schedule, `start_date`, `end_date`, `schedule_summary`. |
| `GET` | `/batches/{batch_id}` | Public | Single open batch detail with live slot availability. |

---

## 5. Student Portal Endpoints (`/student`)

All `/student/*` endpoints require an authenticated user (`student`, `staff`, or `admin`) and strictly scope records to `current_user.id`.

### 5.1 Pre-Registration
- **`POST /student/enrollments`**
  - Creates a student pre-registration (and upserts `sms.student_profiles`).
  - Validates batch is open, `remaining_slots > 0`, and student is not already enrolled in `batch_id`.
  - Generates `MNRC-YYYY-XXXX` reference number and enqueues `email.pre_reg_pending` outbox job.
  - **Request Body:**
    ```json
    {
      "batch_id": "8e1c8f92-4f9e-4c12-9012-71c5a468d901",
      "full_name": "Maria Clara Santos",
      "mobile_number": "+639171234567",
      "school_name": "Ateneo de Davao University",
      "graduation_year": 2026,
      "exam_attempt_status": "first_timer",
      "latin_honors_claim": "cum_laude",
      "dpa_consent_accepted": true,
      "dpa_consent_version": "v1.0"
    }
    ```
  - **Response (`201 Created`):** Full enrollment object including `reference_number`, `status: "pending"`, `payment_status: "unpaid"`, `latin_honors_status: "pending"`, `base_tuition_centavos`, `discount_centavos: 0`, `balance_centavos`, and payment account instructions.

### 5.2 Student Dashboard & Enrollment Ledger
- **`GET /student/enrollments`**
  - Lists all enrollments belonging to `current_user.id` (newest first), including batch info, financial ledger summary, `synapse_url` (when `status == "active"`), and `payments[]`.
- **`GET /student/enrollments/{enrollment_id}`**
  - Detailed single enrollment + full payment history + latest flagged reasons.

### 5.3 Payment Receipt Upload, Re-upload & Installments *(Phase 1.5 — Deferred for V1 F2F Launch)*
> In V1 Launch, all payments are collected F2F at the center and recorded directly by Staff via `POST /admin/enrollments/{enrollment_id}/payments`, immediately updating the Student Dashboard. The student receipt upload endpoints below remain specified for Phase 1.5 once remote uploads + Cloudflare R2 are enabled.
- **`POST /student/enrollments/{enrollment_id}/payments`** (`multipart/form-data`)
  - Uploads a downpayment, full payment, or follow-up installment receipt screenshot (NO TOR/diploma/ID).
  - **Form Fields:**
    - `receipt_file`: binary image (JPEG/PNG/WebP, max `10 MB`) → validated & compressed to WebP via Pillow → uploaded to private Cloudflare R2.
    - `payment_type`: `downpayment | installment | full_payment`
    - `channel`: `manual_gcash | manual_bank_transfer`
    - `amount_centavos`: integer `> 0`
    - `reference_number`: string (GCash/bank reference number)
    - `paid_at`: optional ISO-8601 timestamp
    - `replaces_payment_id`: optional UUID (required when re-uploading for a previously `flagged` payment)
  - **Behavior:**
    - Sets `payment.status = "for_verification"`.
    - Sets `enrollment.payment_status = "for_verification"`.
    - Never downgrades an already-`active` student's Synapse access when submitting a subsequent installment.
    - Enqueues confirmation/pending-verification email outbox job.
  - **Response (`201 Created`):** Created payment record (without raw R2 URL).

- **`GET /student/payments/{payment_id}/receipt-url`**
  - Verifies `payment.enrollment.user_id == current_user.id`.
  - Returns `{ "url": "<5-min presigned R2 GET URL>", "expires_in_seconds": 300 }`.

### 5.4 Review Schedule & Announcements
- **`GET /student/announcements`**
  - Returns announcements matching the student's enrolled `batch_id`, `program`, or global announcements (`batch_id IS NULL AND program IS NULL`), ordered by `is_pinned DESC, published_at DESC`.

---

## 6. Admin & Staff Portal Endpoints (`/admin`)

All `/admin/*` endpoints require `role IN ('staff', 'admin')`. Admin-only destructive/configuration routes are explicitly marked `[Admin Only]`.

### 6.1 KPI Overview
- **`GET /admin/dashboard/kpis`**
  - Optional query: `?program=PNLE|RTLE&batch_id=<uuid>`
  - **Response (`200 OK`):**
    ```json
    {
      "preregistrations_today": 18,
      "pending_verifications": 11,
      "flagged_payments": 2,
      "confirmed_enrollees_total": 184,
      "by_program": [
        { "program": "PNLE", "confirmed_enrollees": 132, "total_capacity": 160, "remaining_slots": 28 },
        { "program": "RTLE", "confirmed_enrollees": 52, "total_capacity": 80, "remaining_slots": 28 }
      ],
      "batches": [
        {
          "batch_id": "...",
          "code": "PNLE-2026-NOV-B1",
          "program": "PNLE",
          "name": "PNLE Nov 2026 — Batch 1 (F2F)",
          "capacity": 120,
          "confirmed_count": 102,
          "pending_count": 9,
          "remaining_slots": 18
        }
      ]
    }
    ```

### 6.2 Enrollment & Verification Queue (TanStack Table Backend)
- **`GET /admin/enrollments`**
  - Server-side paginated, sortable, filterable queue.
  - **Query Parameters:**
    - `search`: matches student `full_name`, `email`, enrollment `reference_number` (`MNRC-...`), or payment `reference_number`
    - `program`: `PNLE | RTLE`
    - `batch_id`: UUID
    - `payment_status`: `unpaid | for_verification | verified | flagged`
    - `application_status`: `pending | approved | incomplete | suspended | revoked | completed` (`approved` maps to `status = 'active'`)
    - `latin_honors_status`: `pending | confirmed | declined | not_applicable`
    - `sort_by`: `created_at | reference_number | balance_centavos | full_name` (default `created_at`)
    - `sort_dir`: `asc | desc` (default `desc`)
    - `page` (default `1`), `page_size` (default `25`, max `100`)
  - **Response (`200 OK`):** Paginated list with student identity, batch, latest payment summary (`latest_payment_id`, `has_receipt`, `receipt_duplicate_warning`), financial totals, statuses, and timestamps.

- **`GET /admin/enrollments/{enrollment_id}`**
  - Full enrollment detail, student profile, full payment ledger, Latin Honors details, and recent `audit_logs` for the drawer/detail view.

### 6.3 Receipt Presigned Viewer
- **`GET /admin/payments/{payment_id}/receipt-url`**
  - Generates a short-lived (**300s / 5-minute**) presigned Cloudflare R2 GET URL.
  - Returns `{ "url": "https://...", "expires_in_seconds": 300, "mime_type": "image/webp", "duplicate_count": 0 }`.

### 6.4 Recording Payments, Verification, Voiding, Honors & Access Actions (All Audited)
- **`POST /admin/enrollments/{enrollment_id}/payments`** (V1 Primary — Staff/Admin Record F2F Payment)
  - Used by front-desk Staff/Admin when a student pays in person (cash, GCash, or bank transfer verified on site).
  - **Request Body:**
    ```json
    {
      "payment_type": "downpayment",
      "channel": "manual_cash",
      "amount_centavos": 500000,
      "reference_number": "OR-2026-0142",
      "note": "Paid F2F at Davao Main Desk",
      "override_capacity": false
    }
    ```
  - **Atomic Side Effects:**
    1. Inserts `sms.payments` row directly as `status = 'verified'` (`verified_by = actor.id`, `verified_at = NOW()`).
    2. Recalculates `enrollment.total_paid_centavos` and `balance_centavos` from `SUM(amount_centavos) WHERE status = 'verified'`.
    3. Locks `sms.batches` row (`FOR UPDATE`), checks capacity (unless `[Admin Only]` `override_capacity: true` with note), and immediately unlocks Synapse (`enrollment.status = 'active'`, `approved_by`, `approved_at`) if not already active.
    4. Writes `sms.audit_logs` (`action = 'payment.recorded'`, `verified_by`, `verified_at`, `before_state`, `after_state`).
    5. Enqueues `email.payment_verified` outbox job (official confirmation/receipt + Synapse link).
  - **Response (`201 Created`):** Created payment + updated enrollment ledger summary.

- **`POST /admin/payments/{payment_id}/void`** `[Admin Only]` (Anti-Falsification Non-Destructive Reversal)
  - Never deletes the payment row; marks `payment.status = 'voided'` with mandatory `void_reason`, `voided_by`, `voided_at`.
  - **Request Body:**
    ```json
    {
      "void_reason": "Duplicate entry recorded by staff; OR-2026-0142 already posted."
    }
    ```
  - **Atomic Side Effects:**
    1. Transitions payment from `'verified'` → `'voided'`.
    2. Recalculates `enrollment.total_paid_centavos` and `balance_centavos` from remaining verified payments (if `total_paid_centavos` drops to `0`, optionally reverts `payment_status` to `'unpaid'` and flags for Admin access review).
    3. Writes immutable `sms.audit_logs` (`action = 'payment.voided'`, full `before_state`/`after_state` diff).

- **`POST /admin/payments/{payment_id}/verify`** (1-Click Approve / Verify Pending Receipt — Phase 1.5 & Manual Queue)
  - **Request Body (optional):**
    ```json
    {
      "verified_amount_centavos": 500000,
      "note": "Verified against GCash statement",
      "override_capacity": false
    }
    ```
    - `verified_amount_centavos` is optional (defaults to submitted `amount_centavos`; allows staff to correct a student typo while recording both before/after in `audit_logs`).
    - `override_capacity: true` is `[Admin Only]` and requires a non-empty `note`.
  - **Atomic Side Effects:**
    1. Marks payment `verified` (`verified_by`, `verified_at`).
    2. Recalculates `enrollment.total_paid_centavos` and `balance_centavos`.
    3. Unlocks Synapse (`enrollment.status = 'active'`, `approved_by`, `approved_at`) if not already active.
    4. Writes `sms.audit_logs` (`action = 'payment.verified'`).
    5. Enqueues `email.payment_verified` outbox job (official confirmation/receipt + Synapse link).
  - **Response (`200 OK`):** Updated enrollment + payment summary.

- **`POST /admin/payments/{payment_id}/flag`** (Flag / Request Re-upload)
  - **Request Body:**
    ```json
    {
      "flag_reason": "Screenshot is cropped; please re-upload showing the full GCash reference number and date."
    }
    ```
  - **Atomic Side Effects:**
    1. Marks payment `flagged` with `flag_reason`.
    2. Sets `enrollment.payment_status = 'flagged'`. If enrollment was `'pending'`, sets `enrollment.status = 'incomplete'` (if already `'active'`, keeps Synapse unlocked).
    3. Writes `sms.audit_logs` (`action = 'payment.flagged'`).
    4. Enqueues `email.payment_flagged` outbox job.

- **`POST /admin/enrollments/{enrollment_id}/latin-honors`** (Confirm / Decline Latin Honors)
  - **Request Body:**
    ```json
    {
      "decision": "confirmed",
      "discount_centavos": 300000,
      "note": "Verified Cum Laude on AdDU 2026 Graduation Program p.42"
    }
    ```
    - `decision`: `confirmed | declined`
    - When `confirmed`, `discount_centavos` defaults to the batch's configured tier discount (overridable if needed, validated `<= base_tuition_centavos`).
    - When `declined`, `discount_centavos` is reset to `0`.
  - Writes `sms.audit_logs` (`honors.confirmed` / `honors.declined`) and enqueues `email.honors_updated`.

- **`POST /admin/enrollments/{enrollment_id}/access`** `[Admin Only]` (Suspend / Revoke / Restore Access)
  - **Request Body:**
    ```json
    {
      "status": "suspended",
      "reason": "Unresolved installment balance past deadline",
      "access_expires_at": null
    }
    ```
    - `status`: `active | suspended | revoked | completed`
  - Immediately updates `sms.v_active_enrollments` visibility, writes `sms.audit_logs`, and enqueues `email.access_changed`.

### 6.5 Roster Export (`.xlsx` / `.csv`)
- **`GET /admin/exports/roster`**
  - **Query Parameters:** `format=xlsx|csv`, plus same filters as `GET /admin/enrollments` (`program`, `batch_id`, `payment_status`, `application_status`, `search`).
  - Streams `.xlsx` (via `openpyxl`) or `.csv` with columns:
    `Reference No., Full Name, Email, Mobile, School, Grad Year, Program, Batch Code, Attempt Status, Latin Honors Claim, Honors Status, Application Status, Payment Status, Net Tuition (PHP), Total Paid (PHP), Remaining Balance (PHP), Approved At, Registered At`.
  - Records an `export.roster` audit log entry with filter parameters and row count.

### 6.6 Batch, Staff Account, Announcement & Audit Management
- **`GET /admin/batches`**, **`POST /admin/batches`** `[Admin Only]`, **`PATCH /admin/batches/{batch_id}`** `[Admin Only]` — Manage F2F batches, pricing, honors discounts, capacity, open/closed toggle, and `access_expires_at`.
- **`GET /admin/users`** `[Admin Only]`, **`POST /admin/users`** `[Admin Only]`, **`PATCH /admin/users/{user_id}`** `[Admin Only]` — Create staff/admin accounts, assign roles (`staff` | `admin`), activate/deactivate accounts, and reset staff passwords (every change logged in `sms.audit_logs`).
- **`GET /admin/announcements`**, **`POST /admin/announcements`**, **`PATCH /admin/announcements/{id}`**, **`DELETE /admin/announcements/{id}`** — Publish review schedules and batch announcements.
- **`GET /admin/audit-logs`** `[Admin Only]` — Anti-falsification Audit Log Explorer: server-paginated, filterable by `actor_user_id`, `entity_type`, `entity_id`, `action`, and date range, returning `before_state`, `after_state`, `verified_by`, `verified_at`, `note`, `ip_address`, and `user_agent`.

---

## 7. Phase 2 Webhooks (Schema-Ready Stub, Deferred Until PayMongo KYC)

- **`POST /webhooks/paymongo`**
  - Verifies `Paymongo-Signature` header (`HMAC-SHA256` with timestamp replay window `<= 5 minutes`).
  - Processes `checkout_session.payment.paid` idempotently via `sms.payments.idempotency_key = event.data.id`.
  - Credits `sms.payments` (`provider = 'paymongo'`, `status = 'verified'`), recalculates `enrollment.total_paid_centavos`, unlocks Synapse (`status = 'active'`), writes `audit_logs`, and enqueues `email.payment_verified`.
  - Returns `200 OK` immediately on duplicate `idempotency_key`.
