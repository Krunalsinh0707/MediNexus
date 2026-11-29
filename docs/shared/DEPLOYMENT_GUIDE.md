# Deployment and operations guide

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
| Container configuration | `docker-compose.yml` defines backend/frontend builds and ports. | No bundled PostgreSQL service or application data volumes in inspected Compose; runtime deployment NOT_VERIFIED. |

## Database and migration procedure

DB-002 disposable test preparation is documented in [the proposed runbook](../../backend/docs/db002_disposable_postgres_runbook.md). A separate native PostgreSQL 18.6 cluster is preferred because of limited RAM; Docker is deferred and deployment Compose is unchanged. Initialization, startup, database/role creation, bootstrap, test writes, stopping and teardown each need separate approval. No installed schema state was checked.

`backend/alembic/env.py` loads the backend `.env` with `override=False` before importing database configuration. Source migration chain and exact revision dependencies are in [schema](DATABASE_SCHEMA.md). Before any approved migration: establish approved existing target and identity, inspect live revision/data conflicts under a read-only guard, back up and verify restore capability, review locks/downtime and rollback limitations, then obtain explicit operator authorization. **No migration command is recommended for execution by this documentation task.** Source-defined `bootstrap_fresh_db.py` is for guarded fresh targets, not an automatic fallback. Never create or repurpose a database by inference.

## Initial operator setup

Confirm signing key and timezone in the running backend; keep default seeding disabled unless explicitly approved and credential supplied. Provision department and workforce assignments through approved authenticated workflows, then verify least-privilege access. Never use real patient records as test fixtures. No startup or seeding was performed here.

## Storage, observability and recovery

Plan durable private upload storage and vector-store storage with ownership, encryption, capacity and retention. Compose lacks declared volumes for these in the inspected file. Determine external PostgreSQL hosting, backups, encrypted storage, monitoring and alerting. `backend/docs/backup_restore.md` documents procedures but a restore drill is NOT_VERIFIED. Log operational events without credentials or patient data. Health endpoints may query a database; inspect before use. Plan migration rollback around data/constraint reversibility; separately back up before deployment. OPS-001 owns the runbook and restore proof.

## Release checklist (not yet satisfied)

Approved scope (ARCH-001); resolved P0 clinical display and transaction issues; verified auth and ownership; DB schema/revision preflight and authorized migration; isolated concurrency/rollback tests; department and clinical E2E tests; unavailable integration labels; pharmacy dispensing disabled; persistent storage; backups and restore drill; secret rotation; monitored deployment smoke; rollback rehearsal. Current status is **not RELEASE_READY**.
