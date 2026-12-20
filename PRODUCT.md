# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary Users (Students):** Nursing (PNLE) and Respiratory Therapy (RTLE) graduates enrolling in Face-to-Face (F2F) board exam review batches at Mind's Nest Review Center Davao. Primarily accessing on smartphones (`360px–430px`) over mobile data to pre-register, retrieve their `MNRC-YYYY-XXXX` reference number, track tuition balance, read schedules, and launch Synapse.
- **Secondary Users (Staff & Admin):** Front-desk registrars/cashiers (`staff`) recording in-person F2F payments, confirming offline Latin Honors claims, and exporting class rosters; center leadership (`admin`) overseeing anti-falsification audit diffs, non-destructive payment voiding, batch capacity, and Synapse access.

## Product Purpose

Replace spreadsheet and messenger intake with a single institutional portal (`student.mnrcdavao.com`) that captures F2F pre-registrations with RA 10173 Data Privacy consent, tracks tuition/installments in an immutable centavo-accurate ledger, and unlocks the Synapse Adaptive Review Platform (`app.mnrcdavao.com`) immediately once a downpayment or full payment is verified.

## Positioning

Unified F2F licensure review enrollment and adaptive platform access for Mind's Nest Review Center Davao (Est. 2009): one Google login across `student.mnrcdavao.com` and `app.mnrcdavao.com`, zero document-upload friction (no TOR/diploma/ID uploads), and instant Synapse unlock driven by a read-only PostgreSQL entitlement view (`sms.v_active_enrollments`).

## Operating Context

- All V1 payments are collected Face-to-Face (F2F) at the Davao review center (cash, GCash, or bank transfer verified on site) and recorded directly by Staff on the dashboard, reflecting immediately on the Student Dashboard.
- Latin Honors claims start as `pending` (`discount_centavos = 0`) and are verified offline by staff against the student's university graduation program.
- Runs on a shared OVHcloud VPS-2 alongside Synapse (~200 concurrent learners) with strict static SPA delivery via Caddy.

## Capabilities and Constraints

- **F2F Only:** Only `PNLE` and `RTLE` programs with `modality = 'F2F'`.
- **No Credential Uploads:** Never ask for TOR, diploma, or School ID uploads. Student payment receipt uploads (Cloudflare R2) are deferred to Phase 1.5; PayMongo automated checkout is deferred to Phase 2.
- **Integer Centavos & Immutable Auditability:** All monetary figures use integer `*_centavos` formatted as PHP (`₱18,000.00`); payments are never deleted (Admin-only `voided` reversal with mandatory reason); every mutation logs `before_state`/`after_state` in `sms.audit_logs`.
- **3-Role RBAC:** Strict server-side separation between `student`, `staff`, and `admin`.

## Brand Commitments

- Unified editorial minimalism across `mnrcdavao.com`, `student.mnrcdavao.com`, and `app.mnrcdavao.com` defined in `docs/DESIGN.md`.
- Palette: Pure White (`#FFFFFF`), Cool Mist (`#F6F8FB`), Deep Maritime Navy (`#0B1F33`), Burnished Gold (`#B88E32` / `#C9A148`), semantic Emerald/Gold/Crimson ledger states.
- Typography: Newsreader (editorial serif) paired with Work Sans (UI body & `tabular-nums` financial metrics).

## Product Principles

1. **Calm Institutional Clarity:** Every student immediately knows their status (`MNRC-YYYY-XXXX`), remaining balance, and next step without jargon or clutter.
2. **Mobile-First for Students, Dense & Fast for Staff:** Thumb-friendly `360px` student workflows; high-speed keyboard/table front-desk tools that degrade cleanly on mobile.
3. **Verifiable Financial Integrity:** Every peso figure is centavo-exact, tabular-aligned, and backed by an immutable audit trail.

## Accessibility & Inclusion

- WCAG AA contrast (`>= 4.5:1` body text, `>= 3:1` large text), `44px` minimum mobile touch targets, `16px` mobile form inputs (preventing iOS zoom), and clear keyboard focus rings.
