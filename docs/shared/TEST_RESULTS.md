# Test and verification register

Purpose: authoritative evidence ledger; prevent source presence or historical claims from being mistaken for current verification. Owner: QA coordinator, with each implementing agent entering its runs. Updated: 2026-11-28. Source: [backend tests](../../backend/tests), [frontend package scripts](../../frontend/package.json), [integration harness](../../backend/tests/integration_harness.py), [disposable lab harness](../../backend/tests/disposable_lab_harness.py). Related: [status](PROJECT_STATUS.md), [tasks](REMAINING_TASKS.md), [safety](SECURITY_AND_CLINICAL_SAFETY.md). Verification: no application tests were run for DOC-001.

## Baseline evidence

| Run ID | Date | Task | Agent | Command / environment | Scope | Passed / failed / skipped | Result | Evidence / limitation / follow-up |
|---|---|---|---|---|---|---|---|---|
| DOC-001-SOURCE | 2026-11-28 | DOC-001 | Codex | Source inspection and static documentation checks only | Repository docs/source | N/A | SOURCE_INSPECTED | No test runner, database, browser or deployment invoked; all runtime outcomes NOT_VERIFIED. |
| FE-001-UNIT | 2026-11-28 | FE-001 | Antigravity | `node --test frontend/src/pages/patient/patientDashboard.test.js` | Patient dashboard clinical-display derivation | 4 / 0 / 0 | UNIT_VERIFIED | Pure JS model tests only; live browser/API E2E pending (`QA-010`). |
| FE-001-BUILD | 2026-11-28 | FE-001 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3132 modules) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-001-LINT | 2026-11-28 | FE-001 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js ...` (8 FE-001 files) | Targeted ESLint on FE-001 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-001 files; pre-existing repo-wide files not included. |
| BE-001-UNIT | 2026-11-28 | BE-001 | Codex | `.\venv\Scripts\python.exe -m pytest -q tests/test_appointment_scheduling.py` (from `backend/`, `HMS_DATABASE_URL` cleared) | Chatbot transaction ownership and appointment scheduling mocks | 32 / 0 / 0 (1.49s) | UNIT_VERIFIED | Mock-only; no PostgreSQL or external service accessed. Persisted atomicity/rollback/concurrency pending (`QA-009`, `DB-002`). |
| FE-003-UNIT | 2026-11-29 | FE-003 | Antigravity | `node --test frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` | Sibling dashboard view models (`Dashboard.jsx`, `AnalyticsPage.jsx`), FE-001 regression, navigation routes | 10 / 0 / 0 | UNIT_VERIFIED | Pure JS model/route tests only; live browser/API E2E pending (`QA-010`). |
| FE-003-BUILD | 2026-11-29 | FE-003 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3133 modules, 5.23s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-003-LINT | 2026-11-29 | FE-003 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/src/pages/Dashboard.jsx frontend/src/pages/patient/AnalyticsPage.jsx frontend/src/components/MetricCard.jsx frontend/src/pages/clinicalDashboardViewModel.js frontend/src/pages/clinicalDashboardViewModel.test.js` | Targeted ESLint on FE-003 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-003 files; pre-existing repo-wide files not included. |
| FE-004-UNIT | 2026-11-29 | FE-004 | Antigravity | `node --test frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` | Patient profile data integrity (`Profile.jsx`, `profileModel.js`), FE-001/FE-003 regressions, navigation routes | 15 / 0 / 0 | UNIT_VERIFIED | Pure JS model/route tests only; live browser/API E2E pending (`QA-010`). |
| FE-004-BUILD | 2026-11-29 | FE-004 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3134 modules, 6.92s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-004-LINT | 2026-11-29 | FE-004 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/src/pages/Profile.jsx frontend/src/pages/profileModel.js frontend/src/pages/profileModel.test.js` | Targeted ESLint on FE-004 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-004 files; pre-existing repo-wide files not included. |
| FE-005-UNIT | 2026-11-29 | FE-005 | Antigravity | `node --test frontend/src/components/clinicalDisplayHelpers.test.js frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` | AI probability (`AIAnalysisCard.jsx`, `ReportDetailModal.jsx`), doctor credentials (`DoctorsPage.jsx`), FE-001/FE-003/FE-004 regressions, navigation routes | 19 / 0 / 0 | UNIT_VERIFIED | Pure JS model/route tests only; live browser/API E2E pending (`QA-010`). |
| FE-005-BUILD | 2026-11-29 | FE-005 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3135 modules, 5.27s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-005-LINT | 2026-11-29 | FE-005 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/src/components/AIAnalysisCard.jsx frontend/src/components/ReportDetailModal.jsx frontend/src/pages/patient/DoctorsPage.jsx frontend/src/components/clinicalDisplayHelpers.js frontend/src/components/clinicalDisplayHelpers.test.js` | Targeted ESLint on FE-005 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-005 files; pre-existing repo-wide files not included. |
| BE-005-UNIT | 2026-11-29 | BE-005 | Codex | `$env:HMS_DATABASE_URL=''; .\venv\Scripts\python.exe -m pytest -q tests/test_pdf_generator.py tests/test_appointment_scheduling.py` from `backend/` | Synthetic PDF text extraction and prior BE-001 appointment regression | 46 / 0 / 0 (14 PDF, 32 appointment; 4.56s) | UNIT_VERIFIED | No database or external service; pdfplumber text extraction is not visual review or live endpoint proof. |

Earlier conversation reports mention focused mock passes, but no dated command output was revalidated in this task. They remain historical leads, not entries proving current HEAD. Add historical records only with a traceable source/date.

## Infrastructure inventory

Backend uses `pytest` (`backend/tests/test_*.py`), with mock/service tests and separate PostgreSQL scaffolds/harnesses. Relevant groups include `test_appointment_scheduling.py`, `test_laboratory_workflow.py`, `test_integration_harness.py`, `test_disposable_lab_harness.py`, `test_laboratory_specimen_disposable_postgres.py`, and domain tests for encounter, billing, insurance, inventory, inpatient, nursing, workforce and clinical chat. This list is an inventory, not a claim all tests are safe to run. Inspect imports and fixtures for database/startup effects first.

Frontend uses Node's test runner through focused `test:*` scripts in `frontend/package.json`; adjacent `*.test.js` files cover UI helpers, orders, inpatient, billing and admin. Verified script declarations include `npm run build`, `npm run lint`, and module-specific `npm run test:<module>`; these commands were not executed in DOC-001.

## Verification strategy

| Level | Requirement | Safe evidence |
|---|---|---|
| Unit/mock | Validation, role branches, state transitions, API mapping | Explicitly socket-free mocks; assert failure paths and no accidental external calls. |
| DB integration | Migrations, constraints, revisions, row locks, rollback, sequence effects | Separately approved isolated target, exact identity guard, known synthetic fixtures, row fingerprints and independent post-rollback reads. Never use real patients. |
| API integration | Auth, ownership, status/error contracts, serialization | Approved isolated app/database or fully mocked dependency overrides; inspect startup effects first. |
| Frontend integration | Render/loading/empty/error/success states, API calls | Mock network and auth; verify 401/403/404/409/422/503. |
| End-to-end | Patient → appointment → encounter → order → result visibility and department operations | Approved synthetic environment only; no live clinical data. |
| Security/concurrency | Negative auth, races, double claims, stale versions | Mock checks first; persisted constraint/concurrency proof requires authorized DB tests. |
| Migration/deploy | Upgrade, rollback, schema parity, startup, smoke, backup/restore | Operator-approved disposable/staging infrastructure and pre/post checks. |

## New run entry template

Record **run ID, date, task ID, agent, exact command, environment/target, scope, passed, failed, skipped, result, output artifact, limitations, follow-up**. Redact credentials and patient data. Do not mark `INTEGRATION_VERIFIED` from mocks.
