# MediNexus — Hospital Management & Clinical Intelligence Platform

[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-ASGI-009688?style=flat&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat&logo=vite&logoColor=white)](https://vitejs.dev/)

**MediNexus** is a full-stack Hospital Management and Clinical Intelligence application built with **React/Vite**, **FastAPI/SQLAlchemy/Alembic**, and **PostgreSQL**. It connects patient registration, appointment scheduling, clinical encounters, specialist department workflows, clinical communication, and patient-facing reporting.

> **Status Notice:** MediNexus is under active development and verification. It is **not** production-ready or clinically certified, and key external integrations (pharmacy dispensing, approved lab reference ranges, PACS, payment settlement, and live insurer eligibility) remain disabled or unintegrated. See [Current Implementation & Verification Status](#-current-implementation--verification-status) and [Known Limitations & Upcoming Priorities](#-known-limitations--upcoming-priorities).

---

## Table of Contents

- [Project Overview & Objectives](#-project-overview--objectives)
- [Key Features & Hospital Modules](#-key-features--hospital-modules)
- [Technology Stack & System Architecture](#-technology-stack--system-architecture)
- [Installation & Configuration](#-installation--configuration)
- [Current Implementation & Verification Status](#-current-implementation--verification-status)
- [Known Limitations & Upcoming Priorities](#-known-limitations--upcoming-priorities)
- [Security & Clinical Safety Considerations](#-security--clinical-safety-considerations)
- [Shared Documentation](#-shared-documentation)

---

## Project Overview & Objectives

MediNexus aims to unify core hospital operations and patient-facing workflows behind role-scoped interfaces and transactional backend guarantees:

- **End-to-End Clinical Chain:** Support authorized workflows across patient identity/MRN registration, 30-minute slot appointment booking, check-in, clinical encounters, signed orders, specialist results, and authorized clinician/patient visibility.
- **Departmental Operations:** Coordinate inpatient admissions/beds, nursing observations and tasks, inventory tracking, workforce shifts/assignments, and manual billing/insurance records within scoped department permissions.
- **Clinical Data Integrity & Safety:** Eliminate fabricated clinical measurements, simulated trends, or default fallbacks when real data is unavailable, and enforce transactional consistency on mutating clinical workflows.

---

## Key Features & Hospital Modules

| Module | Implemented Scope & Boundaries |
| :--- | :--- |
| **Authentication & Role Portals** | Dedicated React portals and route guards for **Patients**, **Doctors / Emergency Doctors**, and **Administrators** (`frontend/src/App.jsx`), backed by JWT auth, bcrypt password hashing, and OTP password reset support. |
| **Patient Identity & Profile** | Patient registration, Medical Record Number (MRN) assignment, personal profile views (`Profile.jsx`), and explicit unavailable/unassigned states instead of hardcoded defaults. |
| **Appointments & Encounters** | Hospital-local 30-minute slot booking (`HMS_HOSPITAL_TIMEZONE`), database slot-conflict constraints, check-in, encounter notes, vitals, diagnoses, and allergies. *(Direct patient UI cancel/reschedule controls are pending `BE-002`/`FE-002`.)* |
| **Clinical Orders & History** | Signed clinical orders, medication orders, reader projections, and provenance-aware medical history. |
| **Laboratory (`LIS`)** | Specimen intake, workflow states, and result revisions. *Approved reference-range gateway is unavailable (`BE-004`).* |
| **Radiology (`RIS`)** | Imaging study tracking and report revisions. *External PACS integration is disabled (`pacs_available: False`, `INT-003`).* |
| **Pharmacy** | Signed prescription review only. **Medication dispensing is intentionally disabled** (`UnavailableInventoryGateway`) until an atomic inventory gateway is approved and verified (`BE-003`). |
| **Inpatient & Nursing** | Ward/bed management, admissions, transfers, discharges, nursing observations, care plans, and task tracking. |
| **Inventory & Workforce** | Stock items, batches, receipts, movements, counts; staff department assignments, shift schedules, and attendance tracking. |
| **Billing & Insurance** | Invoices, manual payment recording, policies, and manual claim workflows. *Automated payment settlement and live insurer eligibility are not integrated.* |
| **Clinical Chat & AI Support** | Two-way patient-doctor messaging, deterministic emergency triage rules, bounded LLM/vector fallback (Google Gemini + ChromaDB), CBC analysis, OCR/PDF extraction, and ReportLab PDF export. Includes keyed idempotency (`BE-006`/`FE-006`) for patient chat writes. |
| **Admin, Analytics & Audit** | Admin dashboards, analytics summaries, department/doctor management, and PostgreSQL-backed audit/clinical event logs. |

---

## Technology Stack & System Architecture

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.11+, FastAPI, Pydantic, Uvicorn, SQLAlchemy 2.x, Alembic (`d3e4f5a6b7c8` source head), `psycopg` (v3) |
| **Auth & Security** | `python-jose` (JWT), `passlib` / `bcrypt`, HMAC-SHA256 request verification, magic-byte upload checks, rate limiting |
| **AI & Documents** | `google-generativeai` / `google-genai`, ChromaDB, ReportLab, `pdfplumber`, `pytesseract`, Pillow |
| **Frontend** | React 19, Vite 8, React Router DOM v7, Axios, Tailwind CSS v4, Chart.js / `react-chartjs-2`, Recharts, Lucide React, Framer Motion |
| **Database** | PostgreSQL (verified on an isolated disposable PostgreSQL 18.6 target; 104 source-defined tables) |
| **Containers** | Docker & Docker Compose (`backend` + Nginx-served `frontend`; external PostgreSQL required) |

### Architecture Overview

```mermaid
flowchart LR
  Users[Patients / Clinicians / Staff] --> FE[React + Vite Frontend]
  FE -->|HTTP / Axios| API[FastAPI Routers - backend/src/api.py]
  API --> Services[Domain Services & Clinical Chat Orchestration]
  Services --> ORM[SQLAlchemy 2.x ORM]
  ORM --> PG[(External PostgreSQL)]
  Services --> AI[Gemini LLM & ChromaDB - Optional / Bounded]
  Services --> Gateways[External Gateways - Disabled / Manual]
```

### Repository Structure

```text
MediNexus/
├── backend/
│   ├── alembic/                  # Alembic migrations (source head: d3e4f5a6b7c8)
│   ├── docs/                     # Database foundation, backup/restore, and runbooks
│   ├── scripts/                  # Guarded bootstrap, verification, and tracked-upload guard
│   ├── src/
│   │   ├── api.py                # FastAPI entrypoint, CORS, and security headers
│   │   ├── auth.py               # JWT authentication and password hashing
│   │   ├── database.py           # Explicit HMS_DATABASE_URL engine & session management
│   │   ├── models.py             # Core ORM models (+ module registries)
│   │   ├── clinical_chat/        # Orchestration, clinical actions, idempotency, vector store
│   │   ├── routers/              # Domain API routers
│   │   ├── security/             # File upload validation & rate limiting
│   │   └── services/             # Email/OTP and domain service helpers
│   ├── tests/                    # Pytest unit, mock, and opt-in disposable Postgres suites
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.jsx               # Lazy routes and role-based portal guards
│   │   ├── clinicalChat/         # Idempotency keys, operation store, deduplication, storage
│   │   ├── components/           # Shared UI, modals, notifications, ChatbotDrawer
│   │   ├── context/              # AuthContext, ClinicalChatOperationContext, ReportContext
│   │   ├── hooks/                # Custom data/operation hooks
│   │   ├── pages/                # Patient, doctor, admin, and department workspaces
│   │   └── services/             # Axios API client and domain service wrappers
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── docs/shared/                  # Multi-agent coordination, status, contracts, and QA ledger
├── docker-compose.yml
├── run_backend.ps1
└── .env.example
```

---

## Installation & Configuration

### Prerequisites

- **Python** 3.11+
- **Node.js** 18+ (v20+ recommended)
- **PostgreSQL** 15+ (PostgreSQL 18 recommended)
- **Tesseract OCR** (optional, required only for scanned image/PDF OCR)

### 1. Environment Variables

Copy `.env.example` to `backend/.env` (or inject variables via your process environment) and configure non-placeholder values outside Git:

```env
# Required Backend Security & Database
SECRET_KEY=<operator-generated-random-secret-min-32-chars>
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440
HMS_DATABASE_URL=postgresql+psycopg://<user>:<url-encoded-password>@<host>:5432/<database>
HMS_HOSPITAL_TIMEZONE=Asia/Kolkata

# Required for Keyed Patient Clinical Chat Writes (separate from SECRET_KEY)
HMS_CHAT_HMAC_ACTIVE_VERSION=1
HMS_CHAT_HMAC_KEYS_JSON={"1":"<base64-encoded-random-32-plus-bytes>"}
HMS_CHAT_LLM_TIMEOUT_SECONDS=12

# Optional AI / Email / CORS
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-1.5-flash
CORS_ALLOW_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
SMTP_SERVER=smtp.gmail.com
SMTP_PORT=587
SMTP_EMAIL=<notifications-email>
SMTP_PASSWORD=<app-password>
```

For the frontend, configure `VITE_API_BASE_URL` (e.g., `http://127.0.0.1:8000`).

> **Important Configuration Notes:**
> - `backend/src/database.py` requires `HMS_DATABASE_URL` with the `postgresql+psycopg` driver; legacy `DATABASE_URL` and `DB_*` variables are not used.
> - `HMS_SEED_DEFAULTS` defaults to `false`. Enabling default admin seeding requires an explicit `DEFAULT_ADMIN_PASSWORD` (minimum 16 characters in production).
> - Never reuse `SECRET_KEY` for `HMS_CHAT_HMAC_KEYS_JSON`, and retain historical HMAC key versions while persisted operation rows reference them.

### 2. Backend Setup

```bash
cd backend
python -m venv venv

# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# Linux / macOS:
source venv/bin/activate

pip install -r requirements.txt
```

**Database Initialization:** Provision a dedicated PostgreSQL database before starting the API. Importing or starting the FastAPI app verifies schema currency (`require_current_schema()`) and does not auto-create tables. Follow the guarded initialization procedure in [backend/docs/module_database_foundation.md](backend/docs/module_database_foundation.md) and [docs/shared/DEPLOYMENT_GUIDE.md](docs/shared/DEPLOYMENT_GUIDE.md); never run `bootstrap_fresh_db.py` or unreviewed migrations against an unknown or populated database.

Start the development API server from `backend/` (or run `.\run_backend.ps1` from the repository root on Windows):

```bash
uvicorn src.api:app --reload --port 8000
```

- API base: `http://localhost:8000`
- Swagger UI: `http://localhost:8000/docs`

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

- Development UI: `http://localhost:5173`
- Production bundle check: `npm run build`
- Linter: `npm run lint`

### 4. Docker Compose (Partial / Requires External DB)

`docker-compose.yml` builds and starts the `backend` (`8000`) and Nginx `frontend` (`80`) containers when supplied with `SECRET_KEY`, `HMS_DATABASE_URL`, and `HMS_HOSPITAL_TIMEZONE`. It does **not** provision a PostgreSQL container or persistent volumes for uploads/vector storage.

---

## Current Implementation & Verification Status

Verification levels follow [docs/shared/TEST_RESULTS.md](docs/shared/TEST_RESULTS.md) (`IMPLEMENTED`, `UNIT_VERIFIED`, `INTEGRATION_VERIFIED`, `E2E_VERIFIED`, `NOT_VERIFIED`). **No overall completion percentage or release readiness is claimed.**

| Track / Task | Status | Verified Scope & Evidence Summary |
| :--- | :--- | :--- |
| **BE-006 & QA-009** *(Patient Chat Idempotency & Atomicity)* | **INTEGRATION_VERIFIED** *(tested disposable backend scope only)* | `QA-009C` (13/13 persisted cases) and `QA-009D.2` (3/3 persisted gap cases) passed on an isolated disposable PostgreSQL 18.6 cluster with synthetic records, alongside 193 isolated mock/unit tests (20 opt-in persisted cases skipped by default). Verified real commits, operation-row/precommit rollbacks & retry, same-key concurrency serialization, bounded advisory-lock waits (`GET` 202 / `POST` 409 + `Retry-After`), slot contention, equivalent request replay, simulated post-commit acknowledgment errors, and patient-safe JSONB snapshots. |
| **DB-003** *(BE-006 Schema Migration)* | **INTEGRATION_VERIFIED** *(disposable schema upgrade only)* | `DB-003A` corrected outer-transaction ownership in `backend/alembic/env.py` (15 guard tests + 198 isolated tests). `DB-003B` executed guarded owner-role upgrade `c0d1e2f3a4b5 -> d3e4f5a6b7c8` on the disposable PostgreSQL 18.6 target, verifying 104 empty tables, 1,081 columns, `clinical_chat_operations` constraints/indexes/grants, and preserved guards. |
| **FE-006** *(Patient Chat Retry & Reconciliation UI)* | **UNIT_VERIFIED** *(browser E2E pending)* | Implemented shared operation store across `PatientChatPage.jsx` and `ChatbotDrawer.jsx`, canonical lowercase UUIDv4 keys, frozen in-memory payloads for safe same-key retry, bounded `GET` reconciliation, ID deduplication, strict 6-field nonclinical `sessionStorage` metadata allowlist, and logout/account-switch isolation. Passed 32/32 Node tests (11 FE-006 + 21 frontend regression tests), Vite build (3,143 modules), targeted ESLint (0 errors/0 warnings across 17 files), and hygiene checks. |
| **FE-001, FE-003, FE-004, FE-005 & BE-005** *(Clinical Data Integrity)* | **UNIT_VERIFIED** *(browser E2E pending)* | Removed fabricated measurements, simulated trends, artificial AI probability/confidence defaults (`0.5`/`0.85`), hardcoded profile defaults, and fallback doctor credentials across dashboards, profile, clinical cards, and PDF generation (`BE-005`: 14 synthetic PDF tests passed). |
| **Other Hospital Modules** | **IMPLEMENTED / PARTIAL** | Source exists across Auth, Registry, Appointments, Encounters, Orders, Lab, Radiology, Pharmacy (dispensing disabled), Inpatient, Nursing, Inventory, Billing, Insurance, Workforce, and Admin/Reporting; cross-module integration and E2E verification remain `NOT_VERIFIED`. |

---

## Known Limitations & Upcoming Priorities

1. **Pending Backend CORS Update (Blocks Browser Integration):**
   - `backend/src/api.py` (`ALLOWED_CORS_HEADERS`) currently omits `Idempotency-Key` and does not configure `expose_headers` for `Idempotency-Replayed` and `Retry-After`. Cross-origin browser preflight and JS response-header reads from `http://localhost:5173` to `http://127.0.0.1:8000` are blocked until updated.
2. **Pending Browser/API E2E Verification (`QA-010`):**
   - Live browser integration for `FE-001`, `FE-003`, `FE-004`, `FE-005`, and `FE-006` (including CORS-enabled keyed chat writes, refresh reconciliation, and clinical display states) is `NOT_STARTED`. No DOM/browser test runner is currently installed in `frontend/package.json`.
   - Pending `FE-006` operation metadata is scoped per browser tab (`sessionStorage`); cross-tab coordination is not supported.
3. **Open Security Remediation (`SEC-001`):**
   - Four legacy files under `backend/uploads/` were removed from current Git tracking (`SEC-001B`), with restricted backup ACLs and a pre-checkpoint upload guard (`backend/scripts/check_tracked_uploads.py`). Historical Git objects and provenance/licensing review remain `IN_PROGRESS` (`SEC-001C`).
4. **Database & Deployment Gaps (`DB-001`, `OPS-001`):**
   - Live fresh bootstrap at revision `d3e4f5a6b7c8`, backup restore drills, and reconciliation of any deployed/historical database (`DB-001`) remain `NOT_VERIFIED`.
   - `docker-compose.yml` lacks a PostgreSQL service and persistent volumes for uploads/ChromaDB (`OPS-001`).
   - Committed `clinical_chat_operations` rows have `RESTRICT` foreign keys and no automated retention expiry/tombstone workflow yet.
5. **Unverified Transport Failures & Open Clinical/Feature Work:**
   - Genuine network/transport interruptions during `POST` writes (beyond deterministic post-commit exception simulation) remain `NOT_VERIFIED`.
   - Dynamic nested `action_result` / `workflow_state` dictionaries in chat responses are not governed by a universal nested-field allowlist.
   - Next feature/QA priorities include direct patient appointment cancel/reschedule contracts and UI (`BE-002`/`FE-002`/`INT-001`), missing-doctor 404 vs. 409 contract alignment, RBAC negative tests (`QA-001`), end-to-end clinical order-to-result verification (`INT-002`, `QA-002`–`QA-008`), and first-release scope decisions (`ARCH-001`).

---

## Security & Clinical Safety Considerations

- **Decision Support Disclaimer:** MediNexus is an informational and administrative software prototype under active verification. It must not be used for clinical diagnosis, medical emergencies, or production hospital operations.
- **No Fabricated Clinical Values:** Missing vitals, lab metrics, AI risk probabilities, or clinician credentials are rendered explicitly as unavailable/unspecified rather than substituted with synthetic defaults.
- **Disabled Unsafe Gateways:** Pharmacy dispensing stays strictly disabled (`UnavailableInventoryGateway`); manual billing/insurance records and unavailable PACS/reference-range gateways are treated as non-live.
- **Client & Server Boundaries:** React route guards manage navigation only; backend JWT, role, and resource ownership dependencies are authoritative. Keyed reconciliation endpoints return `Cache-Control: no-store`.
- **Client Storage Privacy:** Patient chat persistence stores only a strict 6-field nonclinical allowlist (`key`, `operationType`, `conversationId`, `accountScopeId`, `status`, `createdAt`) in `sessionStorage` and clears state on logout or account switch—zero message text, payloads, tokens, or HMAC secrets are persisted in browser storage.
- **Operational & Log Hygiene:** Redact `/clinical-chat/operations/{operation_type}/{key}` paths in reverse-proxy access logs, store all secrets outside Git, use synthetic test data exclusively, and run `python backend/scripts/check_tracked_uploads.py` before repository checkpoints.

---

## Shared Documentation

Detailed coordination records, task tracking, schemas, and verification logs live under [docs/shared/](docs/shared/README.md):

- [Project Overview](docs/shared/PROJECT_OVERVIEW.md) & [Project Status](docs/shared/PROJECT_STATUS.md)
- [System Architecture](docs/shared/SYSTEM_ARCHITECTURE.md) & [Remaining Tasks](docs/shared/REMAINING_TASKS.md)
- [Test & Verification Register](docs/shared/TEST_RESULTS.md) & [Known Issues](docs/shared/KNOWN_ISSUES.md)
- [Security & Clinical Safety](docs/shared/SECURITY_AND_CLINICAL_SAFETY.md) & [Deployment Guide](docs/shared/DEPLOYMENT_GUIDE.md)
