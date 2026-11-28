# MediNexus agent instructions

Purpose: coordinate safe development of the hospital management application. Owner: project coordinator. Updated: 2026-11-28. Source: [README](README.md), [API entry](backend/src/api.py), [frontend routes](frontend/src/App.jsx). Related: [shared index](docs/shared/README.md), [session context](docs/shared/SESSION_CONTEXT.md). Verification: source inspection only; deployment and database state are NOT_VERIFIED.

MediNexus uses React/Vite in `frontend/`, FastAPI/SQLAlchemy/Alembic in `backend/`, and PostgreSQL. Current work is clinical safety, transaction correctness, appointment completion, and cross-module verification. Read [session context](docs/shared/SESSION_CONTEXT.md) and the [shared index](docs/shared/README.md) before work.

## Ownership and startup

- Google Antigravity owns frontend pages, components, hooks, API clients, styling, accessibility, responsiveness, and frontend tests. Read [frontend instructions](frontend/AGENTS.md).
- OpenAI Codex owns backend routes, services, models, migrations, transactions, security, and backend tests. Read [backend instructions](backend/AGENTS.md).
- ChatGPT coordinates task priority, architecture and API contracts, review, and handoffs. Shared configuration or cross-module changes require explicit allocation.
- Agents may inspect the other application tree read-only. Never edit the same application file concurrently.
- Before implementation: read this file, the relevant directory instructions, [session context](docs/shared/SESSION_CONTEXT.md), the assigned entry in [tasks](docs/shared/REMAINING_TASKS.md), relevant [handoff](docs/shared/FRONTEND_HANDOFF.md) or [backend handoff](docs/shared/BACKEND_HANDOFF.md), and the applicable [API contract](docs/shared/API_CONTRACTS.md); inspect Git status and dependencies.

## Completion and coordination

Implement only the assigned task. Run only authorized, relevant tests and record exact commands/results in [test evidence](docs/shared/TEST_RESULTS.md). Update task status, your handoff, changed contracts, significant decisions, [session context](docs/shared/SESSION_CONTEXT.md), and [changelog](docs/shared/CHANGELOG.md). Preserve other agents' entries; reconcile concurrent shared-document edits rather than replacing a whole file.

For token efficiency, start from session context and task ID, then inspect only direct source dependencies. Do not repeatedly scan the repository or repeat long reports. Report blockers and verification gaps explicitly. Historical test reports are not current proof.

## Safety

Never fabricate patient-facing clinical measurements or confidence. Protect patient privacy and resource ownership. Keep pharmacy dispensing disabled until an approved atomic inventory gateway is proven. Services must not commit or roll back a caller-owned transaction without an explicit contract. Use synthetic test records only. Do not access shared/production databases, migrate, seed, or change deployment state without task-specific authorization. Preserve uncommitted work: no reset, clean, stash, commit, or push without authorization. Do not expose secrets or claim compliance/release readiness from source or mock evidence.
