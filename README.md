# Mind's Nest SMS — Student Management System & Pre-Registration Portal

Official Student Management System and Face-to-Face (F2F) Pre-Registration Portal for **Mind's Nest Review Center Davao** (Nursing **PNLE** & Respiratory Therapy **RTLE**, Est. 2009), deployed at **`student.mnrcdavao.com`** and tightly integrated with the **Synapse Adaptive Review Platform** (`app.mnrcdavao.com`).

---

## Architecture Overview

| Component | Stack |
| :--- | :--- |
| **Frontend (`frontend/`)** | React 19 + Vite + TypeScript + Tailwind CSS + shadcn/ui + TanStack Query + TanStack Table + React Router + React Hook Form + Zod (built to static files served by **Caddy** — zero Node.js in production) |
| **Backend (`backend/`)** | FastAPI (Python 3.12) + Pydantic v2 + Sync SQLAlchemy 2.0 + `psycopg` (v3) + Alembic |
| **Database & Background Jobs** | Shared **PostgreSQL 16** container (`sms` schema, `sms.alembic_version_sms`) + Postgres `FOR UPDATE SKIP LOCKED` outbox worker (no Redis/Celery) |
| **Storage, Email & Export** | `Pillow` (WebP compression) → private **Cloudflare R2** (`boto3`, short-lived presigned URLs), **Resend** (`httpx`), `openpyxl` (`.xlsx` / `.csv` roster export) |
| **Shared Auth & SSO** | Google OAuth 2.0 (PKCE, `openid email profile`) keyed by immutable Google `sub` + Argon2id nullable `password_hash` for Staff/Admin; 15m JWT + rotated opaque refresh cookie (`Domain=.mnrcdavao.com`) |
| **Synapse Entitlement View** | Read-only PostgreSQL view `sms.v_active_enrollments` (`user_id`, `program`, `batch_id`, `status`, `access_expires_at`) |

---

## Core Business Rules

- **Face-to-Face (F2F) Only:** Supports capacity-capped `PNLE` and `RTLE` review batches.
- **No Academic Credential Uploads:** Strictly no TOR, diploma, or School ID uploads—only GCash/bank payment receipt proofs. Latin Honors are verified offline against graduation programs.
- **Centavo-Accurate Financial Ledger:** All monetary columns use integer `*_centavos` across separate `enrollments` and `payments` tables (downpayments, installments, remaining balance).
- **1-Click Synapse Unlock:** Verifying a student's downpayment or full payment atomically updates the ledger, unlocks Synapse (`enrollment.status = 'active'`), records `audit_logs`, and queues an official confirmation email via Resend.
- **Phase 2 Ready:** Schema supports future PayMongo Checkout Sessions (GCash/Maya/QRPh) and HMAC-verified idempotent webhooks once KYC clears.

---

## Documentation

| Document | Purpose |
| :--- | :--- |
| [`docs/PRD.md`](docs/PRD.md) | Product requirements, user roles, confirmed business rules, and V1/Phase 2 scope |
| [`docs/PRICING_AND_SEASON_STRUCTURE.md`](docs/PRICING_AND_SEASON_STRUCTURE.md) | Official MNRC tuition, 3-phase review season model, NLE Bridging rates, discounts & bank accounts |
| [`docs/TECH_STACK.md`](docs/TECH_STACK.md) | Locked frontend/backend/infra stack, Synapse parity, versions, and prohibited dependencies |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System topology, SSO & Synapse integration contract, transactional flows, and security model |
| [`docs/SCHEMA.md`](docs/SCHEMA.md) | Exact PostgreSQL `sms` schema (tables, constraints, indexes, `sms.v_active_enrollments` view) |
| [`docs/API_SPEC.md`](docs/API_SPEC.md) | REST API contract (`/auth`, `/batches`, `/student`, `/admin`, `/webhooks/paymongo`) |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | OVHcloud VPS-2 Docker resource caps, Caddyfile, Postgres bootstrap, multi-project safety & ops |
| [`docs/DECISIONS_AND_CHANGELOG.md`](docs/DECISIONS_AND_CHANGELOG.md) | Living change log and Architecture Decision Records (ADRs) explaining deep SWE trade-offs |
| [`AGENTS.md`](AGENTS.md) | Engineering guardrails and conventions for AI coding agents and contributors |

---

## Quick Start (Once Milestone 0 Scaffold Is Approved)

1. Copy environment template:
   ```bash
   cp .env.example .env
   ```
2. Fill in PostgreSQL, Google OAuth, Cloudflare R2, Resend, and shared Synapse JWT settings in `.env`.
3. Follow Milestone 0 bootstrap instructions in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) to initialize the `sms` schema and run backend/frontend dev servers.

---

## Brand Identity

Matches [`mnrcdavao.com`](https://mnrcdavao.com):
- **Pure White:** `#FFFFFF`
- **Cool Mist:** `#F6F8FB`
- **Deep Navy:** `#0B1F33`
- **Burnished Gold:** `#C9A148` / `#B88E32`
- **Typography:** Work Sans
