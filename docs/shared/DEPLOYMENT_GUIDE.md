# Deployment and operations guide

Updated: 2026-12-10 (`QA-BATCH-04A`). Related: [Demo Guide](DEMO_GUIDE.md), [Browser Smoke-Test Plan](BROWSER_SMOKE_TEST_PLAN.md), [Database Schema](DATABASE_SCHEMA.md), [Security & Clinical Safety](SECURITY_AND_CLINICAL_SAFETY.md), [TEST_RESULTS](TEST_RESULTS.md).

> **Operational Status:** Source configuration, environment templates, Docker Compose, and Nginx proxy settings are statically validated (`QA-BATCH-04A`). Live container startup, Docker image builds, live DB initialization in Compose, and browser E2E runtime checks remain **`NOT_VERIFIED`** until executed in GitHub Codespaces. MediNexus is an academic prototype and is **not** clinically certified or production-ready.

---

## 1. Environment Variable Inventory (Reconciled with Source)

Templates: [`.env.example`](../../.env.example), [`backend/.env.example`](../../backend/.env.example), [`frontend/.env.example`](../../frontend/.env.example). Never commit real `.env` files or secrets to Git.

### A. Required Core Variables (Startup Fails Closed if Missing/Invalid)

| Variable | Source Consumer | Requirement & Notes |
|---|---|---|
| `HMS_DATABASE_URL` | `backend/src/database.py` | Must use `postgresql+psycopg://USER:URL_ENCODED_PASSWORD@HOST:5432/DATABASE`. Legacy `DATABASE_URL` and `DB_*` are ignored. |
| `SECRET_KEY` | `backend/src/auth.py` | Non-blank JWT signing secret. When `ENVIRONMENT=production`, must be `>= 32` characters and not the legacy development key. |
| `HMS_HOSPITAL_TIMEZONE` | `backend/src/config/scheduling.py` | Valid IANA timezone (e.g. `Asia/Kolkata`) used for canonical 30-minute appointment slot scheduling. |

### B. Optional Core & Authentication Variables

| Variable | Default | Source Consumer | Notes |
|---|---|---|---|
| `ENVIRONMENT` | `development` | `backend/src/auth.py`, `backend/src/api.py` | `development` or `production`. `production` enables HSTS headers and enforces `>= 32` char `SECRET_KEY` and `>= 16` char `DEFAULT_ADMIN_PASSWORD`. |
| `ALGORITHM` | `HS256` | `backend/src/auth.py` | Only `HS256` is permitted; any other value logs a warning and forces `HS256`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `1440` | `backend/src/auth.py` | JWT expiration window in minutes. |
| `CORS_ALLOW_ORIGINS` | `""` (appended to local Vite defaults) | `backend/src/api.py` | Comma-separated origins appended to `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:5174`, `http://127.0.0.1:5174`. |
| `HMS_TRUSTED_PROXY_CIDRS` | `""` | `backend/src/security/rate_limiter.py` | Comma-separated trusted proxy CIDRs. Leave empty unless behind a reviewed proxy; keep Uvicorn `--no-proxy-headers` unless explicitly configured. |

### C. Feature-Dependent Variables

| Variable | Default / Requirement | Source Consumer | Feature & Notes |
|---|---|---|---|
| `HMS_CHAT_HMAC_ACTIVE_VERSION` | Required int `>= 1` for keyed chat | `backend/src/clinical_chat/idempotency.py` | Active key version for patient clinical-chat `Idempotency-Key` digests. Fails closed (`503 IDEMPOTENCY_CONFIG_UNAVAILABLE`) if missing. |
| `HMS_CHAT_HMAC_KEYS_JSON` | Required JSON map for keyed chat | `backend/src/clinical_chat/idempotency.py` | Map of `"version":"base64_random_32plus_bytes"` (>= 16 distinct bytes, must differ from `SECRET_KEY`). Retain old versions while operation rows exist. |
| `HMS_CHAT_LLM_TIMEOUT_SECONDS` | `12` (clamped `1..15`) | `backend/src/clinical_chat/llm_service.py` | Timeout for external LLM provider calls in clinical chat. |
| `HMS_INSURANCE_FIELD_KEY` | Required 32-byte URL-safe base64 Fernet key | `backend/src/insurance_service.py` | Encrypts and HMAC-indexes insurance member identifiers. Insurance endpoints return HTTP 503 if missing/invalid. |
| `VITE_API_BASE_URL` | Dev: `/api`; Prod: `http://127.0.0.1:8000` | `frontend/src/services/api.js` | Vite build/dev variable. Docker production Nginx build sets `VITE_API_BASE_URL=/api` so requests route through Nginx `/api/`. |
| `LLM_PROVIDER` | `gemini` | `backend/src/chatbot/llm_provider.py` | `gemini`, `openai`, or `ollama`; falls back to `OfflineClinicalProvider` when key is missing/placeholder. |
| `GEMINI_API_KEY` | `""` | `llm_provider.py`, `llm_service.py` | Optional Google Gemini API key; clinical chat falls back to deterministic templates if absent/offline. |
| `GEMINI_MODEL` | `gemini-1.5-flash` / `gemini-3.8-flash` | `llm_provider.py` / `llm_service.py` | Override Gemini model name. |
| `OPENAI_API_KEY` | `""` | `llm_provider.py`, `llm_service.py` | Optional OpenAI API key (`ClinicalLLMService._call_openai` also requires optional `openai` Python package). |
| `OPENAI_MODEL` | `gpt-4o-mini` | `llm_provider.py`, `llm_service.py` | Override OpenAI model name. |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | `http://localhost:11434` / `llama3` | `backend/src/chatbot/llm_provider.py` | Optional local Ollama endpoint for legacy chatbot. |
| `SMTP_SERVER`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_PASSWORD` | `smtp.gmail.com`, `587`, `""`, `""` | `backend/src/services/email_service.py` | Password-reset OTP email dispatch (aliases `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_ADDRESS`, `EMAIL_PASSWORD`). Skips email dispatch if unset. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | `""` | `backend/src/sms_service.py` | Optional SMS gateway credentials (not configured by default). |
| `HMS_UPLOAD_ROOT` | `<repo>/backend/uploads` | `cbc_router.py`, `medical_reports_router.py`, `backup_restore.py` | Private upload storage root (kept outside Git). |
| `HMS_PHARMACY_DEPARTMENT_CODE`, `HMS_LAB_DEPARTMENT_CODE`, `HMS_RADIOLOGY_DEPARTMENT_CODE` | `PHARM`, `LAB`, `RAD` | `pharmacy_service.py`, `medication_order_service.py`, `laboratory_service.py`, `radiology_service.py` | Destination department codes for clinical orders and staff scoping. |
| `HMS_SEED_DEFAULTS` | `false` | `backend/src/api.py` | Startup default seeding (`false` recommended). If `true`, requires `DEFAULT_ADMIN_PASSWORD` (>= 16 chars in production); optional `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PHONE`. |

### D. Operational, Script & Fixed Source Boundaries (No Invented Env Vars)

- **OCR configuration:** No application environment variable configures OCR in `backend/src/`. `backend/src/pdf_service.py` requires the system `tesseract` binary on `PATH` (optional OS `TESSDATA_PREFIX` if using a non-standard language data directory) plus `pdfplumber`, `pytesseract`, and `Pillow`.
- **Upload size & format limits:** Fixed in `backend/src/security/file_security.py` (`MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024`, `.pdf`/`.png`/`.jpg`/`.jpeg` validated by MIME type and magic bytes). `frontend/nginx.conf` sets `client_max_body_size 11m;` to accommodate 10 MB uploads plus multipart overhead.
- **Vector store:** `backend/src/clinical_chat/vector_store.py` persists to relative `chroma_db` in the backend working directory and sets `ANONYMIZED_TELEMETRY=False`.
- **Research ML configuration (disabled by default):** On baseline `2c70825`, Research ML inference routes are **not implemented** in `backend/src/`, `/admin/models` reports `status: "Unavailable"` with `null` metrics (`admin_router.py`), and no ML inference env vars are active. Do not enable unvalidated clinical ML inference.
- **Removed phantom template variable:** Earlier templates listed `DEBUG=False`, which is not read anywhere in `backend/src/` and has been removed.
- **Backup/restore & guarded DB tooling:** `HMS_BACKUP_ROOT`, `HMS_BACKUP_RETENTION_COUNT`, `HMS_PG_BIN_DIR`, `HMS_BACKUP_DATABASE_URL`, `HMS_RESTORE_DATABASE_URL`, `HMS_RESTORE_UPLOAD_ROOT`, `PYTHON_DOTENV_DISABLED`, `HMS_SYNTHETIC_DEMO_SEED` (`seed_synthetic_demo.py`), plus Compose-only `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `FRONTEND_PORT`.

---

## 2. Secret-Free Configuration Verification

Verify that required variables are set and structurally valid **without printing secret values**:

```bash
# Linux / Codespaces (from backend/)
python - <<'PY'
import base64, json, os
from zoneinfo import ZoneInfo
from sqlalchemy.engine import make_url

url = make_url(os.environ["HMS_DATABASE_URL"])
assert url.drivername == "postgresql+psycopg" and url.database, "Invalid HMS_DATABASE_URL"
sk = os.environ["SECRET_KEY"]
assert sk.strip() and (os.getenv("ENVIRONMENT", "development").lower() != "production" or len(sk) >= 32)
ZoneInfo(os.environ["HMS_HOSPITAL_TIMEZONE"])
active = int(os.environ["HMS_CHAT_HMAC_ACTIVE_VERSION"])
keys = json.loads(os.environ["HMS_CHAT_HMAC_KEYS_JSON"])
assert str(active) in keys and len(base64.b64decode(keys[str(active)], validate=True)) >= 32
assert len(base64.urlsafe_b64decode(os.environ["HMS_INSURANCE_FIELD_KEY"])) == 32
print(f"OK: db={url.database} host={url.host} env={os.getenv('ENVIRONMENT', 'development')} tz={os.environ['HMS_HOSPITAL_TIMEZONE']}")
PY
```

```powershell
# Windows PowerShell (from backend\, after loading env or activating backend\.env via process)
.\venv\Scripts\python.exe -c "import base64,json,os; from zoneinfo import ZoneInfo; from sqlalchemy.engine import make_url; u=make_url(os.environ['HMS_DATABASE_URL']); assert u.drivername=='postgresql+psycopg' and u.database; assert len(os.environ['SECRET_KEY'].strip())>0; ZoneInfo(os.environ['HMS_HOSPITAL_TIMEZONE']); a=os.environ['HMS_CHAT_HMAC_ACTIVE_VERSION']; k=json.loads(os.environ['HMS_CHAT_HMAC_KEYS_JSON']); assert a in k and len(base64.b64decode(k[a],validate=True))>=32; assert len(base64.urlsafe_b64decode(os.environ['HMS_INSURANCE_FIELD_KEY']))==32; print('OK db='+u.database+' host='+str(u.host))"
```

---

## 3. Startup Procedures

### A. Windows Local Development

> **RAM Advisory:** Do not run Docker Desktop on low-RAM Windows laptops (`<= 8 GB` RAM); run native PostgreSQL + Uvicorn + Vite directly.

1. **Prerequisites:** Python 3.11+, Node.js 20+, PostgreSQL 18 (listening on `127.0.0.1:5432` or dedicated port), and Tesseract OCR (`C:\Program Files\Tesseract-OCR` added to `PATH` for image/scanned OCR).
2. **Backend dependencies:**
   ```powershell
   cd backend
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. **Frontend dependencies:**
   ```powershell
   cd ..\frontend
   npm.cmd install
   ```
4. **Environment setup:** Copy `backend\.env.example` to `backend\.env` and populate unique local non-placeholder values (`HMS_DATABASE_URL`, `SECRET_KEY`, `HMS_HOSPITAL_TIMEZONE=Asia/Kolkata`, `HMS_CHAT_HMAC_ACTIVE_VERSION`, `HMS_CHAT_HMAC_KEYS_JSON`, `HMS_INSURANCE_FIELD_KEY`, `HMS_UPLOAD_ROOT` outside the repo). Keep `HMS_SEED_DEFAULTS=false`.
5. **Database initialization (fresh empty database only):**
   ```powershell
   cd ..\backend
   $env:HMS_FRESH_DATABASE_URL = '<postgresql+psycopg://owner:pw@127.0.0.1:5432/medinexus_dev>'
   .\venv\Scripts\python.exe scripts\bootstrap_fresh_db.py --confirm-empty
   Remove-Item Env:HMS_FRESH_DATABASE_URL
   ```
   *(Never run `bootstrap_fresh_db.py` against a non-empty or production database; for existing databases, follow reviewed Alembic preflight first.)*
6. **Start backend (Console 1 from repo root):**
   `.\run_backend.ps1` (starts `uvicorn src.api:app --reload --host 0.0.0.0 --port 8000` — development only).
7. **Start frontend (Console 2 from `frontend\`):**
   `npm.cmd run dev` (serves `http://localhost:5173` and proxies `/api/*` -> `http://127.0.0.1:8000/*`).
8. **Verify health:** Request `http://127.0.0.1:8000/health` and confirm `{"status":"healthy","database":"PostgreSQL","connected":true}`.

### B. GitHub Codespaces Development

1. **System & OCR dependencies:**
   ```bash
   sudo apt-get update && sudo apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng libtesseract-dev
   tesseract --version
   ```
2. **Python & Node dependencies:**
   ```bash
   python -m venv backend/.venv
   source backend/.venv/bin/activate
   pip install -r backend/requirements.txt
   npm --prefix frontend ci
   ```
3. **Environment setup:** Export process environment variables (or create `backend/.env` outside Git) with `HMS_DATABASE_URL`, `SECRET_KEY`, `HMS_HOSPITAL_TIMEZONE=Asia/Kolkata`, `HMS_CHAT_HMAC_*`, `HMS_INSURANCE_FIELD_KEY`, and `HMS_UPLOAD_ROOT=/tmp/medinexus-uploads` (or private home path). Keep Vite `VITE_API_BASE_URL` unset in dev so requests use same-origin `/api` through Vite's proxy—this avoids Codespaces cross-origin port visibility issues!
4. **Database initialization & optional synthetic seed:** Initialize an empty PostgreSQL database with `bootstrap_fresh_db.py --confirm-empty` (or `linux_fresh_bootstrap.py` for disposable verification targets), then optionally seed synthetic demo data per [Demo Guide](DEMO_GUIDE.md).
5. **Start services (two terminals):**
   - Terminal 1 (from `backend/`): `PYTHONPATH=$(pwd) python -m uvicorn src.api:app --host 127.0.0.1 --port 8000 --no-proxy-headers`
   - Terminal 2 (from `frontend/`): `npm run dev -- --host 0.0.0.0 --port 5173 --strictPort`
6. **Codespaces port forwarding:** Keep PostgreSQL (`5432` / `15432` / `25432`) and backend (`8000`) private/unforwarded when using Vite's `/api` proxy on `5173`.

### C. Docker Compose Deployment (Run in Codespaces / Linux Host)

`docker-compose.yml` defines an internal bridge network (`medinexus_internal`) with:
- `postgres` (`postgres:18-alpine`, **internal only — zero published host ports**, persistent `medinexus_pgdata` volume, `pg_isready` healthcheck).
- `backend` (non-root `medinexus` user, Tesseract OCR installed, `--no-proxy-headers`, persistent `medinexus_uploads` & `medinexus_chroma` volumes, loopback `127.0.0.1:8000:8000`, `/health` check verifying `"connected":true`).
- `frontend` (multi-stage build with `VITE_API_BASE_URL=/api`, Nginx serving SPA on `${FRONTEND_PORT:-80}:80`, `client_max_body_size 11m;`, `/api/` proxy to `backend:8000`, access logging disabled on `/api/clinical-chat/operations/`).

**Compose Startup & Guarded DB Initialization Sequence:**
1. Create a root `.env` (outside Git, `chmod 600 .env`) with `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `HMS_DATABASE_URL=postgresql+psycopg://<POSTGRES_USER>:<URL_ENCODED_PASSWORD>@postgres:5432/<POSTGRES_DB>`, `SECRET_KEY`, `HMS_HOSPITAL_TIMEZONE`, `HMS_CHAT_HMAC_ACTIVE_VERSION`, `HMS_CHAT_HMAC_KEYS_JSON`, `HMS_INSURANCE_FIELD_KEY`, and `VITE_API_BASE_URL=/api`.
2. Validate static configuration first: `docker compose config -q`.
3. Build images and start **only PostgreSQL** first (so `backend` does not fail `require_current_schema()` before initialization):
   ```bash
   docker compose build
   docker compose up -d postgres
   ```
4. Wait for `postgres` health (`docker compose ps`), then run the guarded fresh bootstrap **once** against the empty container database using an interactive/ephemeral `docker compose run --rm`:
   ```bash
   docker compose run --rm --no-deps \
     -e HMS_FRESH_DATABASE_URL="$HMS_DATABASE_URL" \
     backend python scripts/bootstrap_fresh_db.py --confirm-empty
   ```
   *(Do not add automatic destructive DB initialization or blind historical migration replay to container entrypoints.)*
5. Start `backend` and `frontend`:
   ```bash
   docker compose up -d backend frontend
   docker compose ps
   ```
6. **Required Codespaces Runtime Checks (currently `NOT_VERIFIED`):**
   - `docker compose config -q` (static check; also validate on Windows/Linux).
   - `docker compose build` (`backend` Tesseract install + `frontend` `/api` production bundle).
   - `postgres` healthy with `ss -lntp` confirming port `5432` is NOT bound on host interfaces.
   - `bootstrap_fresh_db.py --confirm-empty` exits `0` at Alembic head `d3e4f5a6b7c8`.
   - `curl -s http://127.0.0.1:8000/health` returns `"connected":true`.
   - `curl -s http://127.0.0.1:${FRONTEND_PORT:-80}/api/health` routes through Nginx `/api/` to FastAPI cleanly.
   - Upload a `>1 MB` and `<=10 MB` synthetic PDF through Nginx `/api/medical-reports/upload` to confirm `client_max_body_size 11m` and Tesseract OCR work end-to-end.

### D. Academic Demonstration Startup

Follow Section B or C above, initialize the database, run `backend/scripts/seed_synthetic_demo.py` per [Demo Guide](DEMO_GUIDE.md), and follow the portal walkthrough and [Browser Smoke-Test Plan](BROWSER_SMOKE_TEST_PLAN.md).

---

## 4. Troubleshooting & Safe Shutdown

- **API Proxy Issues (`/api` vs `VITE_API_BASE_URL`):**
  - Symptom: Browser calls `http://127.0.0.1:8000` in Docker/Codespaces and fails with `ERR_CONNECTION_REFUSED` or CORS errors.
  - Fix: Rebuild `frontend` with `VITE_API_BASE_URL=/api` (`docker compose build frontend`). In local Vite dev, leave `VITE_API_BASE_URL` unset (uses `vite.config.js` `/api` proxy) OR ensure `CORS_ALLOW_ORIGINS` includes the exact frontend origin.
  - Symptom: Upload > 1 MB fails with `413` from Nginx. Fix: confirm `client_max_body_size 11m;` is in `frontend/nginx.conf`.
- **Login, Registration & OTP Reset Troubleshooting:**
  - `401 Could not validate credentials`: Check `SECRET_KEY` consistency across restarts and ensure the account exists with a non-null `password_hash`.
  - `429 Too many requests`: Rate limiter (`backend/src/security/rate_limiter.py`) buckets forwarded requests into `"untrusted-forwarded"` if `X-Forwarded-For` is sent without `HMS_TRUSTED_PROXY_CIDRS` configured. Set `HMS_TRUSTED_PROXY_CIDRS` explicitly to your Nginx/Codespaces proxy CIDR, or disable forwarding headers in local dev (`--no-proxy-headers`).
  - Password reset OTP email not arriving: Verify `SMTP_SERVER`, `SMTP_PORT`, `SMTP_EMAIL`, and `SMTP_PASSWORD` (Google App Password for Gmail). When SMTP is unset, `email_service.py` skips dispatch safely without returning plaintext OTPs.
- **Database Authentication & Schema Errors:**
  - `Set HMS_DATABASE_URL explicitly`: Ensure `HMS_DATABASE_URL` starts with `postgresql+psycopg://` (not `postgresql://` or `postgres://`) and special characters in passwords are percent-encoded.
  - `Database is not initialized` / `revision is not current`: Run `bootstrap_fresh_db.py --confirm-empty` on a fresh empty DB or perform an operator-reviewed Alembic upgrade before starting `backend`.
  - `fe_sendauth: no password supplied` (libpq/CLI): Ensure `PGPASSFILE` permissions (`0600` on Linux, restricted ACL on Windows) and host/port/db/user lines match.
- **OCR Failures:** Image uploads (`PNG`/`JPEG`) return `UPLOADED` without extracted parameters if `tesseract` is missing from `PATH`. Verify `tesseract --version` inside the host or `backend` container.
- **Safe Shutdown:**
  - Local dev: Stop Vite (`Ctrl+C`), stop Uvicorn (`Ctrl+C`), and stop disposable PostgreSQL cleanly (`pg_ctl -D <data_dir> -m fast stop`).
  - Docker Compose: Run `docker compose down` (preserves named volumes `medinexus_pgdata`, `medinexus_uploads`, `medinexus_chroma`). **Never** run `docker compose down -v` unless intentionally destroying local disposable test volumes.
- **Known Limitations:** Pharmacy dispensing is intentionally disabled (`UnavailableInventoryGateway`); lab reference ranges, radiology PACS, payment settlement, and live insurer eligibility are non-live/manual; Research ML inference is disabled/unimplemented in `backend/src`; direct appointment routes (`BE-008`) lack persistent idempotency keys; `SEC-001` historical Git upload exposure remediation remains open.

---

## Historical Deployment & Disposable-DB Notes (Preserved)

## BE-006B keyed chat deployment gate

The new source head `d3e4f5a6b7c8` is not installed. Do not start the API against the old schema: authorize DB-003 to verify identity, protected backup, migration from `c0d1e2f3a4b5`, operation constraints/privileges and guarded fresh bootstrap before QA-009C. Keyed chat needs `HMS_CHAT_HMAC_ACTIVE_VERSION` and `HMS_CHAT_HMAC_KEYS_JSON` containing stable, cryptographically random base64 secrets of at least 32 bytes, separate from `SECRET_KEY`. Keep historical versions in a protected backup for as long as operation rows depend on them; loss makes replay fail closed. Use `HMS_CHAT_LLM_TIMEOUT_SECONDS` (bounded to 1–15, default 12) for provider calls; installed SDK behavior needs verification. No operation-row expiry is implemented; approve production retention and any hard-delete/tombstone workflow before release. Redact `/clinical-chat/operations/{operation_type}/{key}` paths in web/proxy access logs or disable those logs for this route; the application does not itself log keys. Never publish keys, digests, response snapshots or secrets.

## Runtime upload tracking guard

Before a repository checkpoint or publication, run `python backend/scripts/check_tracked_uploads.py` from any directory. It inspects Git's tracked paths and fails if `uploads/` or `backend/uploads/` contains tracked files. Approved synthetic test fixtures belong under `backend/tests/fixtures/`; runtime uploads must stay outside Git. Existing `.gitignore` rules cover both runtime roots but cannot untrack committed files. Historical exposure and redistribution rights require a separate SEC-001 decision.

Purpose: source-backed setup inventory and pending operational checks, not a production runbook approval. Owner: operator with Codex for backend and Antigravity for frontend. Updated: 2026-11-28. Source: [backend launcher](../../run_backend.ps1), [Compose](../../docker-compose.yml), [backend Dockerfile](../../backend/Dockerfile), [frontend Dockerfile](../../frontend/Dockerfile), [Alembic environment](../../backend/alembic/env.py), [backup notes](../../backend/docs/backup_restore.md), [frontend package](../../frontend/package.json). Related: [schema](DATABASE_SCHEMA.md), [safety](SECURITY_AND_CLINICAL_SAFETY.md), [operations task](REMAINING_TASKS.md). Verification: source inspection only; no startup, migration, health request, backup or restore was executed for DOC-001.

## Prerequisites and configuration

Source requires Python backend dependencies from `backend/requirements.txt`, Node frontend dependencies from `frontend/package.json` and lockfile, an explicitly configured PostgreSQL target, and an operator-provided signing secret. `backend/src/database.py` refuses missing `HMS_DATABASE_URL`; `backend/src/auth.py` refuses missing/blank `SECRET_KEY`. `backend/src/config/scheduling.py` requires a valid IANA `HMS_HOSPITAL_TIMEZONE`; `Asia/Kolkata` is the approved initial deployment setting in the templates, but template content does not establish effective process configuration. `HMS_SEED_DEFAULTS` defaults off; enabling initial default-admin creation requires a nonblank `DEFAULT_ADMIN_PASSWORD`. Store secrets outside Git, protect permissions, and verify effective configuration without logging values.

Other template names include upload/backup roots, PostgreSQL tool directory and department codes; inspect each environment template and source consumer before deploying. Do not copy template placeholders as production secrets. Frontend `VITE_API_BASE_URL` must match the approved API origin. Installed roles, privileges, TLS, encryption and retention are NOT_VERIFIED.

## Development commands declared by source

| Purpose | Source-declared command / location | Status |
|---|---|---|
| Backend local | Run `./run_backend.ps1` from repository root; it activates `backend/venv`, changes to `backend`, launches `python -m uvicorn src.api:app --reload --host 0.0.0.0 --port 8000`. | Source-defined **development** launcher; not executed in DOC-001. Reload and broad bind are not production defaults. |
| Frontend local | `npm run dev` from `frontend`. | Script declared in `package.json`; not executed. |
| Frontend build | `npm run build` from `frontend`. | Script declared; output and deployment not verified. |
| Frontend lint | `npm run lint` from `frontend`. | Script declared; not executed. |
| Container configuration | `docker-compose.yml` defines backend/frontend builds and ports. | Updated in `QA-BATCH-04A` to add internal `postgres`, persistent volumes, healthchecks, and Nginx `/api/` build arg; runtime deployment remains `NOT_VERIFIED`. |

## Database and migration procedure

DB-002 disposable test preparation is documented in [the proposed runbook](../../backend/docs/db002_disposable_postgres_runbook.md). A separate native PostgreSQL 18.6 cluster is preferred because of limited RAM; Docker is deferred and deployment Compose is unchanged. Initialization, startup, database/role creation, bootstrap, test writes, stopping and teardown each need separate approval. No installed schema state was checked.

`backend/alembic/env.py` loads the backend `.env` with `override=False` before importing database configuration. Source migration chain and exact revision dependencies are in [schema](DATABASE_SCHEMA.md). Before any approved migration: establish approved existing target and identity, inspect live revision/data conflicts under a read-only guard, back up and verify restore capability, review locks/downtime and rollback limitations, then obtain explicit operator authorization. **No migration command is recommended for execution by this documentation task.** Source-defined `bootstrap_fresh_db.py` is for guarded fresh targets, not an automatic fallback. Never create or repurpose a database by inference.

## Initial operator setup

Confirm signing key and timezone in the running backend; keep default seeding disabled unless explicitly approved and credential supplied. Provision department and workforce assignments through approved authenticated workflows, then verify least-privilege access. Never use real patient records as test fixtures. No startup or seeding was performed here.

## Storage, observability and recovery

Plan durable private upload storage and vector-store storage with ownership, encryption, capacity and retention. Determine external PostgreSQL hosting, backups, encrypted storage, monitoring and alerting. `backend/docs/backup_restore.md` documents procedures but a restore drill is NOT_VERIFIED. Log operational events without credentials or patient data. Health endpoints may query a database; inspect before use. Plan migration rollback around data/constraint reversibility; separately back up before deployment. OPS-001 owns the runbook and restore proof.

## Release checklist (not yet satisfied)

Approved scope (ARCH-001); resolved P0 clinical display and transaction issues; verified auth and ownership; DB schema/revision preflight and authorized migration; isolated concurrency/rollback tests; department and clinical E2E tests; unavailable integration labels; pharmacy dispensing disabled; persistent storage; backups and restore drill; secret rotation; monitored deployment smoke; rollback rehearsal. Current status is **not RELEASE_READY**.

## DB-002B.2 — 2026-11-30

Initialization succeeded; startup failed with socket bind permission denied at 127.0.0.1:55432. Cluster preserved and shut down; offline system ID 7713911594975124980. No database connection or application resources created. See TEST_RESULTS for identity, configuration, resource and diagnostic evidence. DB-002 remains in progress; DB-001/QA-009 unverified. Diagnosis and targeted retry require operator approval.

DB-002B.2 recovery (2026-11-30): Windows exclusion 55376–55475 explained the failed 55432 bind. One approved retry succeeded at 127.0.0.1:15432. Connected identity matched offline system ID 7713911594975124980 and D:/MediNexus-TestDB/db002/pgdata; maintenance role only, SCRAM and requested memory/durability settings verified. 97 mock tests passed. Cluster left idle; no application resources created. See TEST_RESULTS for evidence. DB-002 in progress; DB-001/QA-009 unverified. Application database/role creation needs separate approval.
DB-002B.3 (2026-11-30): exact preflight matched cluster 7713911594975124980 at 127.0.0.1:15432, dedicated data directory, PostgreSQL 18.6 and SCRAM. Created only medinexus_db002_owner and medinexus_db002_test (LOGIN, no superuser/CREATEDB/CREATEROLE/replication/BYPASSRLS; test membership count 0) and medinexus_lab_disposable_test owned by owner. Revoked database PUBLIC access and granted test CONNECT. Schema grant/default-privilege step stopped before mutation because maintenance pgpass lacked a line for the new database. Read-only checks: owner and test connect; public schema still grants PUBLIC USAGE, test has no CREATE; zero public relations and zero owner default ACL entries. Credentials stored outside Git in restricted private files. Preserve partial state; no automatic retry/drop. DB-002 IN_PROGRESS; DB-001/QA-009 unverified. Next approval: complete scoped schema privilege/default ACL configuration after adding a private maintenance passfile entry. No bootstrap, migration, synthetic records or persisted tests.

DB-002B.3 current state (2026-11-30): Dedicated native cluster at 127.0.0.1:15432 now contains the disposable database, restricted roles, protected db002_identity helper and scoped schema/default privileges. Exact system ID and data directory were reverified. Application schema remains empty. Do not rerun provisioning gates; next gate is separately approved fresh schema bootstrap after exact-target preflight.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.

QA-010A preparation (2026-12-04): [QA-010A browser/API plan](QA010A_BROWSER_API_PLAN.md) gives a separate, disposable, low-memory **test** sequence. Its proposed loopback-only single-worker API and Vite startup are not production deployment instructions and were not executed. Actual restricted-role startup, external isolation, and browser behavior remain unverified.
