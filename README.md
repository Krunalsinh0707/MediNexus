# MediNexus — Hospital Management & Clinical Intelligence Platform

[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-ASGI-009688?style=flat&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat&logo=vite&logoColor=white)](https://vitejs.dev/)

**MediNexus** is an academic full-stack Hospital Management and Clinical Intelligence prototype built with **React/Vite**, **FastAPI/SQLAlchemy/Alembic**, and **PostgreSQL**. It connects patient registration, appointment scheduling, clinical encounters, specialist department workflows, clinical communication, and patient-facing reporting.

> **Academic & Safety Notice:** MediNexus is **not** production-ready or clinically certified. Key external integrations—including **pharmacy dispensing** (`UnavailableInventoryGateway`), **approved lab reference ranges** (`UnavailableReferenceRangeGateway`), **radiology PACS** (`pacs_available: False`), **external payment settlement**, and **live insurer eligibility**—remain intentionally disabled or manual. **Research ML inference is disabled/unimplemented in `backend/src`** (`/admin/models` reports `status: "Unavailable"`). See [Current Implementation & Verification Status](#-current-implementation--verification-status) and [Known Limitations & Upcoming Priorities](#-known-limitations--upcoming-priorities).

---

## Table of Contents

- [Project Overview & Objectives](#-project-overview--objectives)
- [Key Features & Hospital Modules](#-key-features--hospital-modules)
- [Technology Stack & System Architecture](#-technology-stack--system-architecture)
- [Installation, Deployment & Synthetic Demo](#-installation-deployment--synthetic-demo)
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
| **Authentication & Role Portals** | Dedicated React portals and route guards for `patient`/`user`, `doctor`, `emergency_doctor`, `department_admin`, `hospital_admin`, and `admin` (`frontend/src/App.jsx`), backed by JWT (`HS256`), bcrypt password hashing, and account-locked OTP password reset (`QA-BATCH-01A`). |
| **Patient Identity & Profile** | Patient registration, database-triggered Medical Record Number (MRN) assignment, personal profile views (`Profile.jsx`), and explicit unavailable/unassigned states instead of hardcoded defaults. |
| **Appointments & Encounters** | Hospital-local 30-minute slot booking (`HMS_HOSPITAL_TIMEZONE`), database slot-conflict constraints, direct patient cancel/reschedule (`BE-002`/`FE-002A`), check-in, encounter notes, vitals, diagnoses, allergies, and encounter-driven appointment completion (`QA-BATCH-02`). |
| **Clinical Orders & History** | Signed clinical orders, medication orders (requiring encounter allergy review), reader projections, and provenance-aware medical history. |
| **Laboratory (`LIS`)** | Specimen intake, workflow states, and result revisions. *Approved reference-range gateway is unavailable (`BE-004`).* |
| **Radiology (`RIS`)** | Imaging study tracking and report revisions. *External PACS integration is disabled (`pacs_available: False`, `INT-003`).* |
| **Pharmacy** | Signed prescription review only. **Medication dispensing is intentionally disabled** (`UnavailableInventoryGateway`) until an atomic inventory gateway is approved and verified (`BE-003`). |
| **Inpatient & Nursing** | Ward/bed management, admissions, transfers, discharges, nursing observations, care plans, and task tracking. |
| **Inventory & Workforce** | Stock items, batches, receipts, movements, counts; staff department assignments, shift schedules, and attendance tracking. |
| **Billing & Insurance** | Invoices, manual payment recording (`MANUALLY_RECORDED`), Fernet-encrypted insurance member identifiers (`HMS_INSURANCE_FIELD_KEY`), and manual claim workflows. *Automated payment settlement and live insurer eligibility are not integrated.* |
| **Emergency Triage** | Role-separated patient emergency requests (`/emergency`) and clinician queue (`/emergency/queue`) with explicit patient-reported urgency, assignment scoping, and locked forward status transitions (`QA-BATCH-02`). |
| **Clinical Chat & AI Support** | Keyed patient clinical chat writes (`BE-006`/`FE-006`) with `Idempotency-Key` HMAC verification, deterministic emergency triage routing, bounded LLM/ChromaDB fallback, CBC/PDF extraction (`pdfplumber` + `pytesseract`), and ReportLab PDF export. |
| **Admin, Audit & Research ML** | Admin dashboards, patient directory, audit logs (CSV export), and `/admin/models` returning `Unavailable` status with `null` metrics. *Research ML inference is disabled/unimplemented in backend.* |

---

## Technology Stack & System Architecture

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.11+, FastAPI, Pydantic, Uvicorn, SQLAlchemy 2.x, Alembic (`d3e4f5a6b7c8` source head), `psycopg` (v3) |
| **Auth & Security** | `python-jose` (JWT `HS256`), `passlib` / `bcrypt`, `cryptography` (Fernet), HMAC-SHA256 idempotency verification, magic-byte upload checks (`10 MB` limit), trusted-proxy CIDR rate limiting |
| **AI & Documents** | `google-generativeai` / `google-genai`, ChromaDB, ReportLab, `pdfplumber`, `pytesseract` + system `tesseract-ocr`, Pillow |
| **Frontend** | React 19, Vite 8, React Router DOM v7, Axios (`/api` dev/Nginx proxy), Tailwind CSS v4, Chart.js / Recharts, Lucide React, Framer Motion |
| **Database** | PostgreSQL 18 (104 source-defined tables, database-triggered MRN generation and medical-review revision guards) |
| **Containers** | Docker & Docker Compose (`postgres` internal-only + `backend` non-root with Tesseract + `frontend` Nginx with `VITE_API_BASE_URL=/api`) |

### Architecture Overview

```mermaid
flowchart LR
  Users[Patients / Clinicians / Staff] --> FE[React + Vite / Nginx Frontend]
  FE -->|Same-origin /api or CORS| API[FastAPI Routers - backend/src/api.py]
  API --> Services[Domain Services & Clinical Chat Orchestration]
  Services --> ORM[SQLAlchemy 2.x ORM]
  ORM --> PG[(Internal / Dedicated PostgreSQL 18)]
  Services --> AI[Bounded LLM & ChromaDB - Optional / Offline Fallback]
  Services --> Gateways[External Gateways - Disabled / Manual]
```

### Repository Structure

```text
MediNexus/
├── backend/
│   ├── alembic/                  # Alembic migrations (source head: d3e4f5a6b7c8)
│   ├── docs/                     # Database foundation, backup/restore, and Linux harness runbooks
│   ├── scripts/                  # Guarded bootstrap, verifiers, seed_synthetic_demo.py, upload guard
│   ├── src/                      # FastAPI routers, services, ORM models, security, clinical_chat
│   ├── tests/                    # Pytest unit, mock, and opt-in disposable Postgres suites
│   ├── .env.example
│   └── Dockerfile
├── frontend/
│   ├── src/                      # React portals, context, hooks, services, clinicalChat, appointments
│   ├── test_tools/               # Standalone CDP response-loss test tools (excluded from dist)
│   ├── .env.example
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── docs/shared/                  # Multi-agent status, deployment, demo, browser plan, and QA ledger
├── .env.example
├── docker-compose.yml
└── run_backend.ps1
```

---

## Installation, Deployment & Synthetic Demo

Full step-by-step instructions for **Windows local development**, **GitHub Codespaces**, **Docker Compose**, and **Academic Demonstration** live in:

- **[Deployment & Operations Guide](docs/shared/DEPLOYMENT_GUIDE.md)** — reconciled environment variable inventory (Required / Optional / Feature-dependent), secret-free verification, guarded DB initialization (`bootstrap_fresh_db.py`), OCR setup, Nginx proxy config, and troubleshooting.
- **[Synthetic Demo & Walkthrough Guide](docs/shared/DEMO_GUIDE.md)** — guarded `backend/scripts/seed_synthetic_demo.py` usage (fail-closed target checks, `@medinexus.example.invalid` synthetic accounts, zero hardcoded admin passwords) and live demonstration script.
- **[Final Browser Smoke-Test Plan](docs/shared/BROWSER_SMOKE_TEST_PLAN.md)** — Codespaces headless Chromium prerequisites and 13-area browser verification matrix (`NOT_VERIFIED` until executed in Codespaces).

### Quick Reference — Required Environment Variables

| Variable | Purpose |
|---|---|
| `HMS_DATABASE_URL` | `postgresql+psycopg://USER:URL_ENCODED_PASSWORD@HOST:5432/DATABASE` |
| `SECRET_KEY` | JWT signing key (`>= 32` chars in `ENVIRONMENT=production`) |
| `HMS_HOSPITAL_TIMEZONE` | Valid IANA timezone (e.g. `Asia/Kolkata`) |
| `HMS_CHAT_HMAC_ACTIVE_VERSION` & `HMS_CHAT_HMAC_KEYS_JSON` | Feature-required HMAC key ring for keyed clinical chat writes |
| `HMS_INSURANCE_FIELD_KEY` | Feature-required 32-byte URL-safe base64 Fernet key for insurance policies |

---

## Current Implementation & Verification Status

Verification levels follow [docs/shared/TEST_RESULTS.md](docs/shared/TEST_RESULTS.md) (`IMPLEMENTED`, `UNIT_VERIFIED`, `INTEGRATION_VERIFIED`, `E2E_VERIFIED`, `NOT_VERIFIED`). **No overall completion percentage or clinical release readiness is claimed.**

| Track / Task | Status | Verified Scope & Evidence Summary |
| :--- | :--- | :--- |
| **QA-BATCH-04A** *(Deployment & Demo Readiness)* | **PREPARATION_VERIFIED** *(offline; runtime `NOT_VERIFIED`)* | Reconciled `.env.example` templates, hardened `docker-compose.yml` / Dockerfiles / Nginx `/api/` proxy, added guarded `seed_synthetic_demo.py` (`13/13` offline unit tests), and prepared startup, demo, and browser smoke-test guides. Live Docker/Codespaces runtime and browser E2E remain `NOT_VERIFIED`. |
| **BE-006, QA-009, DB-003, CLOUD-006** *(Chat Idempotency & Fresh Bootstrap)* | **INTEGRATION_VERIFIED** *(disposable PostgreSQL scope)* | Verified on isolated PostgreSQL 18.6/18.7 disposable targets (104 tables, 1,081 columns, Alembic head `d3e4f5a6b7c8`), including 37 persisted appointment/chat cases (`CLOUD-006`). |
| **QA-BATCH-01A & QA-BATCH-02** *(Auth Reset, Emergency & Encounter Completion)* | **INTEGRATION_VERIFIED** *(scoped disposable PostgreSQL)* | Verified OTP reset locking/consumption, emergency role scoping and transitions, and encounter-driven appointment completion on disposable PostgreSQL; live browser E2E pending. |
| **FE-001–FE-006A & FE-002A** *(Clinical Data Integrity & Chat/Appointment UI)* | **UNIT_VERIFIED** *(browser E2E pending)* | Removed fabricated vitals/trends/probabilities/profile defaults; implemented keyed chat and appointment recovery UIs (`127+20` frontend unit tests, ESLint, Vite build). |
| **Live Browser E2E & Docker Runtime** | **`NOT_VERIFIED`** | Pending GitHub Codespaces execution per [BROWSER_SMOKE_TEST_PLAN.md](docs/shared/BROWSER_SMOKE_TEST_PLAN.md) and [DEPLOYMENT_GUIDE.md](docs/shared/DEPLOYMENT_GUIDE.md). |

---

## Known Limitations & Upcoming Priorities

1. **Live Runtime & Browser E2E Pending (`NOT_VERIFIED`):** Docker Compose container startup, Nginx `/api/` proxy runtime, and the 13-area browser smoke-test matrix have not yet been executed in Codespaces.
2. **Direct Appointment Idempotency (`BE-008`):** Direct `POST /appointments/{id}/cancel` and `/reschedule` do not yet carry persistent `Idempotency-Key` records; uncertain in-memory state clears on browser refresh.
3. **Disabled / Unintegrated Clinical Gateways:** Pharmacy dispensing (`UnavailableInventoryGateway`), lab reference ranges (`UnavailableReferenceRangeGateway`), radiology PACS (`pacs_available: False`), external payment settlement, live insurer eligibility, and Research ML backend inference remain disabled or manual.
4. **Open Security Remediation (`SEC-001`):** Four legacy files under `backend/uploads/` were removed from current Git tracking (`check_tracked_uploads.py` passes), while historical remote commit exposure and admin credential rotation remain open governance items.

---

## Security & Clinical Safety Considerations

- **Decision Support Disclaimer:** MediNexus is an academic informational and administrative prototype. It must not be used for clinical diagnosis, medical emergencies, or live hospital operations.
- **No Fabricated Clinical Values:** Missing vitals, lab metrics, model metrics, or clinician credentials are displayed as unavailable/unspecified.
- **Disabled Unsafe Gateways:** Pharmacy dispensing stays disabled; manual billing and insurance records do not assert external settlement or insurer verification.
- **Secret & Upload Hygiene:** Keep `.env` files, ephemeral demo credentials, and `HMS_UPLOAD_ROOT` outside Git; redact `/clinical-chat/operations/` paths in proxy access logs; run `python backend/scripts/check_tracked_uploads.py` before commits/pushes.

---

## Shared Documentation

- [Deployment & Operations Guide](docs/shared/DEPLOYMENT_GUIDE.md)
- [Synthetic Demo & Walkthrough Guide](docs/shared/DEMO_GUIDE.md)
- [Browser Smoke-Test Plan](docs/shared/BROWSER_SMOKE_TEST_PLAN.md)
- [Project Status](docs/shared/PROJECT_STATUS.md) & [Remaining Tasks](docs/shared/REMAINING_TASKS.md)
- [Test & Verification Register](docs/shared/TEST_RESULTS.md) & [Known Issues](docs/shared/KNOWN_ISSUES.md)
- [Security & Clinical Safety](docs/shared/SECURITY_AND_CLINICAL_SAFETY.md)
