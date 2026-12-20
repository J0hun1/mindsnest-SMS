# Deployment & Operations Guide — Mind's Nest SMS

## 1. Production Target Environment

- **Host:** OVHcloud VPS-2 (`4 vCore`, `8 GB RAM`, `75 GB NVMe`, Ubuntu LTS)
- **Co-Located Workloads on Shared Docker Network (`mnrc-net`):**
  1. `mnrcdavao.com` — Static Astro landing page (served by Caddy)
  2. `student.mnrcdavao.com` — **Mind's Nest SMS** (React 19 static SPA served by Caddy + FastAPI `sms-api` + `sms-worker`)
  3. `app.mnrcdavao.com` — **Synapse Adaptive PWA** (~200 concurrent users) + Synapse API
  4. Shared **PostgreSQL 16** container (Synapse `public` schema + SMS `sms` schema)
  5. Single **Caddy** reverse proxy (TLS via Let's Encrypt, HTTP/3, gzip/zstd)

---

## 2. Resource Budget & Container Limits

Mind's Nest SMS is strictly bounded so Synapse retains primary CPU/RAM headroom during peak review center mock exams:

| Service | Container | Memory Limit | CPU Cap | DB Pool (`pool_size` + `max_overflow`) |
| :--- | :--- | :--- | :--- | :--- |
| **SMS API** | `mnrc-sms-api` | `768m` | `0.55` | `pool_size=5`, `max_overflow=3` (max 8) |
| **Outbox Worker** | `mnrc-sms-worker` | `256m` | `0.20` | `pool_size=1`, `max_overflow=1` (max 2) |
| **SMS Frontend** | *(Static files in Caddy)* | `0m` (no Node.js) | `0.00` | `0` |
| **Total SMS Footprint** | — | **`1024m` (`1 GB`)** | **`0.75` vCPU** | **`6–10` PostgreSQL connections** |

- **Uvicorn Concurrency:** Run `uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips="*"` (2 workers stay comfortably under 768 MB including Pillow/openpyxl spikes).
- **Docker Log Rotation:** Mandatory on every container (`json-file`, `max-size: "10m"`, `max-file: "3"`) to protect the 75 GB NVMe disk.

---

## 3. Shared PostgreSQL One-Time Bootstrap

Before running the first Alembic migration on the shared PostgreSQL 16 instance, execute as superuser (`postgres`):

```sql
-- 1. Create dedicated SMS application role (isolated from Synapse role)
CREATE ROLE sms_app WITH LOGIN PASSWORD '<STRONG_SMS_DB_PASSWORD>';

-- 2. Create the sms schema owned by sms_app
CREATE SCHEMA IF NOT EXISTS sms AUTHORIZATION sms_app;

-- 3. Ensure default search_path keeps sms isolated
ALTER ROLE sms_app SET search_path TO sms, public;

-- 4. Grant Synapse read-only entitlement access AFTER initial migration creates the view
-- (Run after `alembic upgrade head`):
GRANT USAGE ON SCHEMA sms TO synapse_app;
GRANT SELECT ON sms.v_active_enrollments TO synapse_app;
```

> **Migration Safety Guarantee:** SMS migrations live exclusively in `sms.alembic_version_sms` and only touch objects inside `schema="sms"`. Running `alembic upgrade head` in this repo will never inspect or modify Synapse's `public` tables or `public.alembic_version`.

---

## 4. Production Docker Compose Pattern

`docker-compose.prod.yml` attaches to the existing external `mnrc-net` network (where `postgres` and `caddy` already live):

```yaml
services:
  sms-api:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: mnrc-sms-api
    restart: unless-stopped
    env_file:
      - .env
    command: >
      uvicorn app.main:app
      --host 0.0.0.0
      --port 8000
      --workers 2
      --proxy-headers
      --forwarded-allow-ips=*
    mem_limit: 768m
    cpus: 0.55
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health/ready', timeout=3)"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 15s
    networks:
      - mnrc-net

  sms-worker:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: mnrc-sms-worker
    restart: unless-stopped
    env_file:
      - .env
    environment:
      DB_POOL_SIZE: "1"
      DB_MAX_OVERFLOW: "1"
    command: ["python", "-m", "app.workers.outbox"]
    mem_limit: 256m
    cpus: 0.20
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    networks:
      - mnrc-net

networks:
  mnrc-net:
    external: true
```

---

## 5. Caddy Reverse Proxy Configuration

Add the following site block to the shared VPS Caddyfile so `student.mnrcdavao.com` serves the Vite static build directly and proxies `/api/*` to `mnrc-sms-api`:

```caddyfile
student.mnrcdavao.com {
    encode zstd gzip

    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }

    # Proxy backend API requests (including 10 MB receipt uploads)
    handle /api/* {
        request_body {
            max_size 12MB
        }
        reverse_proxy mnrc-sms-api:8000
    }

    # Serve React 19 SPA static bundle (built by Vite)
    handle {
        root * /srv/sms-frontend
        @assets path /assets/*
        header @assets Cache-Control "public, max-age=31536000, immutable"
        try_files {path} /index.html
        file_server
    }
}
```

---

## 6. Cloudflare R2 & Resend Setup

### Cloudflare R2 (Private Receipt Storage)
1. Create private bucket `mnrc-sms-receipts-prod` (keep **Public Access DISABLED**).
2. Create an R2 API Token scoped strictly to `Object Read & Write` on `mnrc-sms-receipts-prod`.
3. Configure bucket CORS to allow `GET` from `https://student.mnrcdavao.com` (needed if frontend renders presigned URLs via `fetch`/image preview).
4. Optional lifecycle rule: retain verified receipts for accounting compliance (e.g., 3+ years) or transition to Infrequent Access if available.

### Resend (Transactional Email)
1. Verify domain `mnrcdavao.com` (SPF, DKIM, DMARC) in Resend.
2. Send from `Mind's Nest Review Center <registrar@mnrcdavao.com>` with `Reply-To` set to the Davao front-desk inbox.

---

## 7. Release & Deployment Workflow

1. **Frontend Build (CI or build step, never runtime Node in prod):**
   ```bash
   cd frontend
   npm ci
   VITE_API_BASE_URL=https://student.mnrcdavao.com/api/v1 npm run build
   # Sync dist/ atomically into Caddy's mounted /srv/sms-frontend directory
   ```
2. **Database Backup Before Migration:**
   ```bash
   docker exec mnrc-postgres pg_dump -U postgres -n sms --format=custom mindsnest > /backups/sms_$(date +%Y%m%d_%H%M%S).dump
   ```
3. **Run Schema Migrations:**
   ```bash
   docker compose -f docker-compose.prod.yml run --rm sms-api alembic upgrade head
   ```
4. **Roll Out Containers:**
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build sms-api sms-worker
   ```
5. **Post-Deploy Smoke Checks:**
   - `curl -fsS https://student.mnrcdavao.com/api/v1/health/ready`
   - Verify `docker stats --no-stream mnrc-sms-api mnrc-sms-worker` stays well under `1 GB` RAM.
   - Verify `sms.v_active_enrollments` query succeeds as `synapse_app`.

---

## 8. Backups & Monitoring

- **PostgreSQL Backups:** Daily automated `pg_dump` (full DB + dedicated `-n sms` dump) shipped offsite (e.g., separate R2 backup bucket) with 30-day retention.
- **Outbox Dead-Letter Alerting:** Monitor `SELECT COUNT(*) FROM sms.outbox_jobs WHERE status = 'dead_letter'` (alert if `> 0`) so failed Resend deliveries are caught and retried promptly.
- **Disk Hygiene:** Verify Docker log rotation (`max-size: 10m`, `max-file: 3`) and prune dangling images after deploys (`docker image prune -f`).

---

## 9. Multi-Project VPS-2 Guardrails (Synapse + SMS + Personal Projects)

Because this OVHcloud VPS-2 (`4 vCore`, `8 GB RAM`, `75 GB NVMe`) hosts Mind's Nest production services alongside personal projects, enforce these isolation and stability rules:

### Whole-VPS Resource Budget
| Workload | RAM Budget | CPU Budget | Notes |
| :--- | :--- | :--- | :--- |
| **OS + Caddy** | `~1.0 GB` | `0.50` | TLS termination + static serving (`mnrcdavao.com`, `student.mnrcdavao.com`) |
| **Shared PostgreSQL 16** | `~1.5–2.0 GB` | `1.00` | `max_connections=100`, isolated `sms_app` vs `synapse_app` roles |
| **Synapse (~200 users)** | `~2.5–3.0 GB` | `1.25` | Primary production workload |
| **Mind's Nest SMS** | `<= 1.0 GB` | `<= 0.75` | `sms-api` (`768m` / `0.55`) + `sms-worker` (`256m` / `0.20`) |
| **Personal Projects Pool** | `~1.0–1.5 GB` | `<= 0.50` | Strictly capped per container; non-critical |

### Non-Negotiable VPS Safety Rules
1. **Separate Docker Networks:** Keep `mnrc-net` strictly for Mind's Nest production (`caddy`, `mnrc-postgres`, `synapse`, `sms`). Put personal projects on a separate `personal-net` bridged only to Caddy—never attach personal projects to `mnrc-net`.
2. **Never Build Frontend on the Live VPS:** Build `frontend/dist/` locally or in CI, then `rsync` static files into `/srv/sms-frontend` so Node/Vite memory spikes never trigger OOM kills on Synapse.
3. **Firewall (`ufw`) & Postgres Isolation:** Only ports `22`, `80`, and `443` may be open externally. Never expose `5432` to `0.0.0.0`.
4. **2 GB Emergency Swap + Global Docker Log Rotation:**
   - Configure a `2 GB` swapfile with `vm.swappiness=10` as an OOM buffer.
   - Configure `/etc/docker/daemon.json` with default `json-file` log rotation (`max-size: 10m`, `max-file: 3`) so no personal container can fill the 75 GB NVMe.
5. **Pre-Launch External Setup Checklist (V1 F2F Launch):**
   - [ ] DNS `A` record for `student.mnrcdavao.com` pointing to VPS-2 IP
   - [ ] Google Cloud OAuth Consent Screen switched to **In Production** + callback URI `https://student.mnrcdavao.com/api/v1/auth/google/callback` added
   - [ ] Resend domain `mnrcdavao.com` verified (SPF/DKIM/DMARC)
   - [ ] `/srv/sms-frontend` bind-mounted in Caddy container + `caddy reload` tested
   - [ ] *(Deferred to Phase 1.5 — NOT required before Monday)* Cloudflare R2 private bucket + scoped Read/Write API token for remote receipt uploads

### VPS First-Boot Security Hardening Checklist
- [ ] **SSH Key-Only Access:** Set `PermitRootLogin no` and `PasswordAuthentication no` in `/etc/ssh/sshd_config` (test in a second terminal before closing your first session) + install `fail2ban`.
- [ ] **UFW + Zero Public DB/API Ports:** Allow only `22`, `80`, `443` in `ufw`. Never add `ports:` to `postgres`, `sms-api`, or `sms-worker` in production compose (Docker bypasses `ufw` when publishing host ports).
- [ ] **Automatic OS Security Patches:** Enable `unattended-upgrades`.
- [ ] **Secrets Hygiene:** Generate `JWT_SECRET_KEY` and DB passwords with `openssl rand -hex 32`; run `chmod 600 .env`.
- [ ] **Production API Surface:** Set `APP_ENV=production` (disables `/api/docs` & `/api/openapi.json` automatically) and `COOKIE_SECURE=true`, `COOKIE_DOMAIN=.mnrcdavao.com`.
