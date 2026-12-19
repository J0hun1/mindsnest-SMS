# Technology Stack & Dependency Governance — Mind's Nest SMS

This document is the single source of truth for **locked technologies, target versions, Synapse parity, and explicitly prohibited dependencies** for **Mind's Nest SMS** (`portal.mindsnestdavao.com`).

Every choice below is constrained by two hard requirements:
1. **Stack Parity with Synapse** (`app.mindsnestdavao.com`) to minimize context switching and share auth/DB patterns.
2. **OVHcloud VPS-2 Resource Discipline** (`4 vCore`, `8 GB RAM`, `75 GB NVMe` shared with Synapse's ~200 concurrent learners) — total SMS runtime must stay within **`1 GB` RAM**, **`0.75` vCPU**, and **`5–10` PostgreSQL connections**.

---

## 1. Frontend Stack (`frontend/`)

Compiles at build time to static assets (`frontend/dist/`) served directly by **Caddy** — **zero Node.js runtime in production**.

| Category | Technology | Target Version | Role in Mind's Nest SMS |
| :--- | :--- | :--- | :--- |
| **Core Framework** | React + TypeScript | React `19.x`, TS `5.x` (strict) | Student portal, pre-registration wizard, Admin verification dashboard |
| **Build Tool** | Vite | `6.x` | Fast HMR in dev; optimized static bundle for Caddy in prod |
| **Styling** | Tailwind CSS | `4.x` (or `3.4.x` matching Synapse) | Utility styling with Mind's Nest brand tokens (`#FFFFFF`, `#F6F8FB`, `#0B1F33`, `#C9A148`, `#B88E32`) |
| **Component Primitives** | shadcn/ui + Radix UI + Lucide Icons | Latest | Accessible dialogs, side-drawers (receipt viewer), badges, form controls |
| **Typography** | `Work Sans` (`@fontsource-variable/work-sans` or self-hosted WOFF2) | — | Matches `mindsnestdavao.com`; paired with `tabular-nums` for PHP centavo ledgers |
| **Server State** | TanStack Query (`@tanstack/react-query`) | `5.x` | Caching, KPI polling, mutations, short-lived presigned R2 URL fetching (never cached in `localStorage`) |
| **Data Grids** | TanStack Table (`@tanstack/react-table`) | `8.x` | Server-paginated, filterable, sortable Admin Verification Queue |
| **Routing** | React Router (`react-router`) | `7.x` | Role-guarded student & admin routes + OAuth callback handling |
| **Forms & Validation** | React Hook Form + Zod + `@hookform/resolvers` | RHF `7.x`, Zod `3.x` | Pre-registration form, RA 10173 consent validation, receipt upload & installment forms |

---

## 2. Backend Stack (`backend/`)

Runs as two lightweight containers built from a single Python image (`sms-api` `768m` + `sms-worker` `256m`).

| Category | Technology | Target Version | Role in Mind's Nest SMS |
| :--- | :--- | :--- | :--- |
| **Runtime** | Python | `3.12` (slim) | Matches Synapse runtime |
| **Web Framework** | FastAPI + Uvicorn | FastAPI `0.115+`, Uvicorn `0.34+` | Typed OpenAPI REST API (`2` Uvicorn workers in prod) |
| **Validation & Config** | Pydantic v2 + `pydantic-settings` | `2.x` | Strict DTO validation (integer `*_centavos`) and typed `.env` loading |
| **ORM & DB Driver** | Sync SQLAlchemy 2.0 + `psycopg` (v3) | SQLAlchemy `2.0.x`, `psycopg[binary]` `3.2+` | Bounded sync connection pools (`5+3` API, `1+1` worker) against `sms` schema |
| **Migrations** | Alembic | `1.14+` | Isolated to `sms.alembic_version_sms` and `schema="sms"` only |
| **Auth & Security** | `PyJWT` + `argon2-cffi` + `authlib` (or `httpx` OIDC) | Latest stable | 15m JWT access tokens, Argon2id staff/admin passwords, Google OAuth 2.0 PKCE |
| **Image Processing** | `Pillow` | `11.x` | Validate receipt magic bytes, strip EXIF/GPS, resize (`<=1920px`), compress to WebP |
| **Object Storage** | `boto3` (S3-compatible API) | `1.35+` | Upload private receipts to Cloudflare R2 & generate 5-minute presigned GET URLs |
| **Transactional Email** | `httpx` → **Resend REST API** | `httpx` `0.28+` | Executed asynchronously by the Postgres outbox worker (email-only for V1) |
| **Roster Exports** | `openpyxl` + Python stdlib `csv` | `openpyxl` `3.1+` | Low-memory `.xlsx` and `.csv` class roster generation |

---

## 3. Infrastructure, Data & Third-Party Services

| Layer | Technology | Role & Constraints |
| :--- | :--- | :--- |
| **Database** | Shared PostgreSQL `16` | Owns `sms` schema; exposes read-only `sms.v_active_enrollments` to Synapse |
| **Background Jobs** | Postgres Transactional Outbox (`sms.outbox_jobs`) | `SELECT ... FOR UPDATE SKIP LOCKED` worker — zero Redis/Celery overhead |
| **Reverse Proxy & TLS** | Shared **Caddy** | Serves `portal.mindsnestdavao.com` static SPA + proxies `/api/*` to `mnrc-sms-api:8000` |
| **Containerization** | Docker + Docker Compose on external `mnrc-net` | Strict `mem_limit`, `cpus`, and `json-file` log rotation (`10m` x `3`) |
| **Object Storage** | **Cloudflare R2** (private bucket) | Zero egress fees; private-only access via short-lived presigned URLs |
| **Identity Provider** | **Google OAuth 2.0** (PKCE) | Basic scopes `openid email profile` only, keyed by immutable `sub` |
| **Email Delivery** | **Resend** | Pending verification, official approval/receipt, flagged re-upload, honors & access notices |
| **Payments (Phase 2)** | **PayMongo** (deferred until KYC) | Checkout Sessions (GCash/Maya/QRPh) + HMAC-SHA256 idempotent webhook |

---

## 4. Quality, Testing & Developer Tooling

| Scope | Tool | Purpose |
| :--- | :--- | :--- |
| **Backend Linting & Formatting** | `ruff` | Single fast linter + formatter replacing flake8/black/isort |
| **Backend Type Checking** | `mypy` | Static type checks across services, schemas, and SQLAlchemy models |
| **Backend Testing** | `pytest` + `httpx` (`TestClient`) | Integration tests against real PostgreSQL `sms` schema + Alembic `upgrade head` check |
| **Frontend Linting & Types** | `eslint` + `tsc --noEmit` | Strict TypeScript & React hooks verification |
| **Frontend Testing** | `vitest` + Testing Library | Unit tests for centavo formatters, Zod schemas, and key form states |

---

## 5. Synapse Parity Summary

| Shared with Synapse (Keep 1:1 Aligned) | SMS-Specific Additions |
| :--- | :--- |
| Python `3.12`, FastAPI, Pydantic v2, Sync SQLAlchemy 2.0 + `psycopg` v3 | `Pillow` (WebP receipt compression & EXIF stripping) |
| Shared PostgreSQL `16` container & Caddy on `mnrc-net` | `boto3` (private Cloudflare R2 uploads & presigned URLs) |
| React `19`, Vite, TypeScript, Tailwind, shadcn/ui, TanStack Query | `openpyxl` (Excel `.xlsx` class roster export) |
| JWT 15m access token + rotated opaque refresh cookie (`Domain=.mindsnestdavao.com`) | `Resend` via `httpx` + Postgres `outbox_jobs` email worker |
| Argon2id nullable `password_hash` + Google OAuth `sub` | TanStack Table (Admin verification queue) |

---

## 6. Explicitly Prohibited Technologies (Do Not Introduce)

| Disallowed Choice | Why It Is Rejected | Approved Alternative |
| :--- | :--- | :--- |
| **Redis / Celery / RabbitMQ** | Unnecessary RAM footprint and operational failure mode on shared 8 GB VPS-2 | PostgreSQL `sms.outbox_jobs` (`FOR UPDATE SKIP LOCKED`) + `sms.oauth_states` |
| **Node.js / Next.js SSR in Production** | Wastes RAM on VPS-2; SMS is an authenticated portal with zero SSR SEO need | Static Vite SPA (`dist/`) served directly by Caddy |
| **`asyncpg` / Async SQLAlchemy** | Diverges from Synapse; sync SQLAlchemy + bounded pool is simpler and safer alongside Pillow/openpyxl | Sync SQLAlchemy 2.0 + `psycopg` v3 |
| **`pandas` / `numpy` / headless Chromium** | Heavy image bloat and memory spikes risking OOM under `768m` container cap | `openpyxl`, stdlib `csv`, and `Pillow` |
| **`float` / `Decimal` in JSON payloads** | Rounding/precision bugs in tuition & balance ledgers | Integer `*_centavos` end-to-end |
| **Public R2 / S3 Bucket URLs** | Exposes sensitive student payment screenshots publicly | Private R2 bucket + 5-minute RBAC-checked presigned URLs |

---

## 7. Dependency Governance Rule

Before adding any new Python or npm dependency:
1. Verify it does not duplicate an approved library above.
2. Confirm its runtime memory and Docker image size impact fits comfortably within the `768m` (`sms-api`) / `256m` (`sms-worker`) caps.
3. Update this document alongside `pyproject.toml` or `package.json`.
