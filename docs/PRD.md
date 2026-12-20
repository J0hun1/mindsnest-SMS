# Product Requirements Document (PRD) — Mind's Nest SMS

**Product:** Mind's Nest Student Management System & Pre-Registration Portal (`student.mnrcdavao.com`)
**Organization:** Mind's Nest Review Center Davao (PNLE & RTLE, Est. 2009)
**Version:** 1.0 (Milestone 0 Baseline)
**Status:** Draft for Review

---

## 1. Executive Summary & Goals

Mind's Nest Review Center Davao prepares Nursing (**PNLE**) and Respiratory Therapy (**RTLE**) graduates for their Philippine licensure board examinations through structured **Face-to-Face (F2F)** review batches.

**Mind's Nest SMS** replaces manual spreadsheet/messenger intake with a unified portal that:
1. Captures student F2F pre-registrations, Data Privacy Act (RA 10173) consent, and generates unique `MNRC-YYYY-XXXX` reference numbers.
2. Tracks tuition, Latin Honors discounts, downpayments, installments, and remaining balances in an immutable, centavo-accurate financial ledger recorded by Davao front-desk staff (with full Admin anti-falsification auditing).
3. Empowers review center staff with a high-speed enrollment desk that **unlocks the Synapse Adaptive Review Platform** (`app.mnrcdavao.com`) immediately upon recording a student's F2F downpayment or full payment.
4. Provides students with a single shared login across `student.mnrcdavao.com` and `app.mnrcdavao.com`, live staff-updated payment history & remaining balance, review schedules, and announcements.

### Non-Goals (V1 Launch)
- Online, hybrid, or self-paced review modalities (**F2F only**).
- Uploading academic credentials (**no TOR, diploma, or School ID uploads**).
- Student receipt file uploads & Cloudflare R2 storage (**deferred to Phase 1.5** — all V1 Launch payments are collected F2F and recorded directly by Staff on the dashboard; nullable `receipt_*` columns remain schema-ready).
- Automated SMS/Viber notifications (**email-only via Resend** in V1).
- Live PayMongo gateway checkout in V1 (deferred to Phase 2 pending KYC approval; schema and ledger are pre-designed for drop-in PayMongo integration).

---

## 2. User Roles & Personas

| Role | Authentication | Core Capabilities & Anti-Falsification Boundaries |
| :--- | :--- | :--- |
| **Student** (`student`) | Google OAuth 2.0 (PKCE, `openid email profile`) | Pre-register for an open F2F batch, view live enrollment status & staff-recorded payment history/remaining balance, read schedules/announcements, launch Synapse once active. Zero write access to financial records. |
| **Staff** (`staff`) | Email + Argon2id password (or Google OAuth if linked) | View KPIs & enrollment queue, **record & verify F2F payments** (cash / GCash / bank transfer paid at the center — immediately reflected on student's dashboard), confirm/decline Latin Honors claims, flag incomplete applications, publish announcements, export `.xlsx`/`.csv` class rosters. **Cannot** void/delete payments, edit `audit_logs`, modify batch pricing/capacity, or manage staff accounts. |
| **Admin** (`admin`) | Email + Argon2id password (or Google OAuth if linked) | All Staff capabilities **plus** full anti-falsification governance: **Audit Log Explorer** (inspect every staff mutation with `before_state` vs. `after_state` diffs, actor, timestamp, and IP), **Void Payment** (non-destructive reversal with mandatory reason), suspend/revoke/restore Synapse access, batch pricing/capacity management & overrides, and Staff/Admin account management. |

---

## 3. Confirmed Business Rules

1. **Modality & Programs:**
   - **Face-to-Face (F2F) only**.
   - Supported programs: **`PNLE`** (Philippine Nurse Licensure Examination) and **`RTLE`** (Respiratory Therapist Licensure Examination).
   - Enrollments belong to **capacity-capped batches** (e.g., `PNLE-2026-NOV-B1`), each with its own tuition, minimum downpayment, Latin Honors discount schedule, review dates, and Synapse `access_expires_at` date.
2. **Pre-Registration Form Fields:**
   - Target program (`PNLE` | `RTLE`) & open F2F batch
   - Full name (prefilled from Google profile, editable to match PRC/official name)
   - Email address (verified from Google OAuth)
   - Mobile number (PH mobile format)
   - School graduated from
   - Graduation year
   - Exam attempt status: `first_timer` | `repeater`
   - Optional Latin Honors claim: `none` | `cum_laude` | `magna_cum_laude` | `summa_cum_laude`
   - Mandatory **Data Privacy Act of 2012 (RA 10173)** consent checkbox (timestamp and policy version recorded)
3. **Document Upload Restrictions & V1 F2F Payment Flow:**
   - **Strictly NO TOR, diploma, or School ID uploads.**
   - **V1 Launch (F2F Staff-Recorded Payments):** Because all payments are collected Face-to-Face at the review center, student receipt file uploads (Cloudflare R2) are **deferred to Phase 1.5**. Staff records/verifies each F2F payment directly in the dashboard (amount, payment type, channel, official receipt/reference number), and it immediately reflects on the student's dashboard and ledger.
   - **Phase 1.5 (Deferred Receipt Upload Ready):** The database schema keeps nullable `receipt_*` columns so remote receipt screenshot uploads (`Pillow` EXIF-stripped WebP → private Cloudflare R2 with 5-minute presigned URLs) can be enabled later without schema changes.
   - Latin Honors claims are verified **offline** by staff against the student's university graduation program.
4. **Financial Ledger, Anti-Falsification & Synapse Unlock Rule:**
   - All monetary amounts are stored as integer **`*_centavos`** (e.g., ₱15,000.00 = `1500000`). Floating-point types are strictly prohibited.
   - Separate `enrollments` and `payments` tables track downpayments, subsequent installments, total verified paid amount, and remaining balance.
   - **Immutable Financial Trail:** Payments are **never deleted**. If a staff entry is mistaken or falsified, only an **Admin** can **Void** it (`status = 'voided'`, mandatory `void_reason`), which recalculates `total_paid_centavos` while preserving the original entry and writing `before_state`/`after_state` to `sms.audit_logs`.
   - **Recording/verifying a downpayment (or full payment) immediately unlocks Synapse** by setting `enrollment.status = 'active'` and writing the event to `audit_logs` and `outbox_jobs`.
   - Subsequent installment entries for an already-`active` student update the ledger cleanly **without revoking or interrupting their active Synapse access**.
   - Latin Honors discounts default to `pending` (`discount_centavos = 0`) upon submission and only reduce `net_tuition_centavos` / `balance_centavos` once staff explicitly **Confirm** the claim. Declining sets status to `declined` with an optional note.
5. **Pre-Registration Reference Number & Notifications:**
   - Every pre-registration immediately generates a unique, human-readable reference number formatted as **`MNRC-YYYY-XXXX`** (e.g., `MNRC-2026-0042`).
   - Submitting a pre-registration enqueues a **Pending Verification** email via the Postgres outbox (`Resend`).
   - Approving/verifying a payment enqueues an **Official Confirmation & Receipt** email with balance summary and direct link to Synapse.
   - Flagging a payment enqueues a **Re-upload Requested** email containing the staff note.
6. **Batch Capacity Enforcement:**
   - **Confirmed enrollees** = enrollments with `status = 'active'`.
   - **Remaining slots** = `MAX(batch.capacity - confirmed_count, 0)`.
   - Pre-registration is open when `batch.is_open_for_registration = TRUE` and `remaining_slots > 0`.
   - On payment approval/unlock, the backend locks the batch row (`SELECT ... FOR UPDATE`) to prevent race-condition overbooking. Admins may pass an audited `override_capacity` flag for exceptional walk-ins.

---

## 4. Core User Journeys

### 4.1 Student Pre-Registration (V1 F2F Flow)
1. Student visits `student.mnrcdavao.com` and clicks **Continue with Google**.
2. Completes Google OAuth 2.0 (PKCE). Backend issues shared 15m JWT + `HttpOnly` rotated refresh cookie on `Domain=.mnrcdavao.com`.
3. Student selects Program (`PNLE` or `RTLE`) and an open F2F Batch (seeing dates, schedule, tuition, min downpayment, and remaining slots).
4. Student fills academic/contact details, optional Latin Honors claim, and accepts the RA 10173 Data Privacy notice.
5. Student submits → system generates `MNRC-YYYY-XXXX`, sets `status = 'pending'`, `payment_status = 'unpaid'`, enqueues the Pending Pre-Registration email, and displays Davao front-desk F2F payment instructions (present `MNRC-YYYY-XXXX` when paying cash, GCash, or bank transfer at the office).
6. *(Phase 1.5 — Deferred)* Remote student receipt screenshot upload to private Cloudflare R2.

### 4.2 Staff Desk, Admin Oversight & Synapse Unlock
1. Staff/Admin signs in to `student.mnrcdavao.com/staff/login`.
2. Dashboard displays live KPIs:
   - Pre-registrations today
   - Pending / unpaid enrollments awaiting F2F payment
   - Confirmed enrollees per program & batch
   - Remaining slot capacity per open batch
3. Staff filters/searches the TanStack Table enrollment queue by Program, Batch, Payment Status (`unpaid`, `for_verification`, `verified`, `flagged`), Application Status (`pending`, `approved`, `incomplete`, `suspended`, `revoked`), or free-text search (name, email, `MNRC-YYYY-XXXX`, OR/payment ref).
4. Staff opens a student's detail drawer showing profile, batch contract, financial ledger, Latin Honors claim, and payment history.
5. Staff/Admin executes audited actions (every mutation writes `before_state` / `after_state` to `sms.audit_logs` in the same transaction):
   - **Record F2F Payment (`staff` | `admin`):** Enters payment type (`downpayment` | `installment` | `full_payment`), channel (`manual_cash` | `manual_gcash` | `manual_bank_transfer`), integer centavo amount, OR/reference number, and optional note. Atomically marks payment `verified`, recalculates `total_paid_centavos` & `balance_centavos`, **unlocks Synapse immediately** (`enrollment.status = 'active'`), reflects on the Student Dashboard, and queues official confirmation/receipt email.
   - **Confirm / Decline Latin Honors (`staff` | `admin`):** Applies batch's configured honors discount (or declines with note) after offline graduation-program verification, recalculates balance, logs audit entry.
   - **Flag Incomplete Application (`staff` | `admin`):** Marks unapproved enrollment `incomplete` with a note visible to the student.
   - **Void Payment (`admin` only):** Non-destructive reversal (`status = 'voided'`, mandatory `void_reason`, `voided_by`, `voided_at`) that recalculates `total_paid_centavos` while preserving the original entry forever to prevent staff falsification.
   - **Suspend / Revoke / Restore Access (`admin` only):** Sets `enrollment.status = 'suspended'`, `'revoked'`, or `'active'` with mandatory reason; immediately updates `sms.v_active_enrollments` so Synapse blocks/restores access on next check.
   - **Audit Log Explorer (`admin` only):** Filter immutable `sms.audit_logs` by staff actor, student/enrollment, action, and date range with side-by-side `before_state` vs. `after_state` diffs, IP address, and timestamp.
6. Staff exports filtered class rosters as **`.xlsx`** (`openpyxl`) or **`.csv`** for attendance sheets and accounting reconciliation (audited as `export.roster`).

### 4.3 Student Dashboard (Post-Submission & Ongoing)
- **Status Banner:** Clear visual status (`Pending F2F Payment`, `Action Required / Incomplete`, `Enrolled & Active`, `Suspended`).
- **Open Synapse CTA:** Direct button to `https://app.mnrcdavao.com` enabled immediately once `enrollment.status = 'active'` (seamless SSO via shared `.mnrcdavao.com` cookie).
- **Live Financial Summary & Payment History:** Base tuition, Latin Honors status & confirmed discount, net tuition, total verified paid, remaining balance, and chronological staff-recorded payment ledger (with OR/reference numbers and dates) reflecting updates in real time.
- **Davao Front-Desk Payment Instructions:** Displays `MNRC-YYYY-XXXX` reference number and F2F office payment guidance while `balance_centavos > 0`. *(Phase 1.5 adds remote receipt upload & flagged re-upload.)*
- **Review Schedule & Announcements:** Batch-specific and center-wide schedule updates and pinned notices.

---

## 5. UI & Brand Guidelines

Matches the Mind's Nest landing page (`mnrcdavao.com`) for a cohesive institutional experience:
- **Color Palette:**
  - Pure White: `#FFFFFF` (cards, primary surfaces)
  - Cool Mist: `#F6F8FB` (page background, subtle surface contrast)
  - Deep Navy: `#0B1F33` (primary typography, navigation, authoritative actions)
  - Burnished Gold: `#C9A148` (highlights, badges, active borders) / `#B88E32` (hover/accessible accent)
- **Typography:** `Work Sans` (self-hosted or preloaded; tabular numerals `tabular-nums` for all currency amounts, slot counters, and reference IDs).
- **Accessibility & Responsiveness:** Mobile-first student pre-registration & dashboard (most students register from their phones); desktop-optimized dense TanStack Table + student/payment side-drawer and Admin Audit Diff viewer for staff speed.

---

## 6. Post-Launch Roadmap (Schema-Ready, Deferred Implementation)

1. **Phase 1.5 — Remote Student Receipt Uploads (Cloudflare R2):**
   - Enable `POST /student/enrollments/{id}/payments` (`Pillow` EXIF-stripped WebP → private Cloudflare R2) + 5-minute presigned receipt viewer in the staff drawer + flagged receipt re-upload workflow (uses the already-provisioned nullable `receipt_*` columns in `sms.payments`).
2. **Phase 2 — PayMongo Automated Checkout (Pending KYC):**
   - PayMongo Checkout Sessions supporting GCash, Maya, and QRPh.
   - HMAC-SHA256 verified webhook endpoint writing directly into `sms.payments` using `idempotency_key` to prevent duplicate credits and automatically unlocking Synapse without manual review.
3. **Synapse Event Push (Optional):**
   - Outbox webhook job (`webhook.synapse_sync`) if Synapse later requires active push notifications in addition to querying `sms.v_active_enrollments`.

---

## 7. Success Metrics (V1 Launch)

- **Front-Desk Recording Speed:** Staff can locate a student by `MNRC-YYYY-XXXX` or name and record a verified F2F payment (unlocking Synapse) in `< 20 seconds`.
- **Zero Financial Discrepancies & Full Auditability:** 100% centavo-accurate balance tracking verified by database constraints, append-only `sms.payments` (no deletes), and transactional `before_state`/`after_state` `sms.audit_logs`.
- **Seamless SSO:** Students activated in SMS can click **Open Synapse** and land authenticated in `app.mnrcdavao.com` without re-entering credentials.
- **Operational Footprint:** Runs reliably alongside Synapse (~200 concurrent users) within `1 GB` RAM, `0.75` vCPU, and `5–10` PostgreSQL connections.
