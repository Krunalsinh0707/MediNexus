# Coordinated development changelog

Purpose: concise chronological record of agent-coordinated changes. Owner: ChatGPT coordinator; each task owner contributes an entry. Updated: 2026-11-28. Source: [Git history](../../README.md), [shared documentation index](README.md), current DOC-001 source assessment. Related: [status](PROJECT_STATUS.md), [tasks](REMAINING_TASKS.md), [test register](TEST_RESULTS.md). Verification: no application test or database operation ran in this documentation task; Git historical changes are not reconstructed without evidence.

Entries are newest first. For each future entry record date, task ID, agent, summary, affected files, API changes, database changes, exact test run ID/result, limits, related ADR and remaining issue IDs. Do not infer deployment from a source change.

## 2026-11-29 — DB-002 native preparation

- **Change:** Switched preferred disposable target to a separate PostgreSQL 18.6 cluster for limited-RAM operation; adapted harness native port/data-directory guards and the approval-gated runbook. Docker deferred.
- **Evidence:** 97 isolated mock tests passed; proposed paths absent and no port 55432 listener reported. No cluster/database operation or persisted test.
- **Limits:** DB-002 remains IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED. Local source checkpoint does not authorize cluster operations.

## 2026-11-29 — DB-002B.1 — Disposable database safety preparation

- **Change:** Committed BE-005 locally (`1dd65aadaaa3c47deb5dae106ac51e4c5a797a56`); tightened disposable harness identity, schema, and environment guards; prepared an approval-gated provisioning runbook.
- **Evidence:** 95 mock tests passed (`DB-002B1-MOCK`). Local Docker context found, daemon unavailable. No image download, database connection, container, migration, or persisted test.
- **Limits:** DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED. New preparation changes are uncommitted.

## 2026-11-29 — BE-005 — Clinical PDF data integrity

- **Change:** Removed fabricated probability, Low risk, patient blood group, report time/ID, analysis-complete finding, and reassuring advice from the legacy PDF generator. Preserved recorded values, including zero probability, and labeled it Model Risk Probability.
- **Affected files:** `backend/src/pdf_generator.py`, `backend/tests/test_pdf_generator.py`, and BE-005 shared documentation.
- **API / database changes:** None; existing PDF endpoint and authorization query preserved.
- **Test results:** BE-005-UNIT: 14 synthetic PDF tests and 32 existing appointment tests passed; extracted PDF text checked. `git diff --check` passed.
- **Limitations:** No database, live API, or visual PDF verification. KI-016/R-12 remain partially mitigated pending E2E evidence.

## 2026-11-29 — CHECKPOINT-002 — Repository backup, BE-005 registration & Git checkpoint

- **Change:** Created verified local source/metadata backup outside repository root, registered `BE-005` (P0 Clinical PDF data integrity for `backend/src/pdf_generator.py`), corrected trailing whitespace in `HealthSummary.jsx:11`, and organized accumulated working-tree changes into dependency-ordered local Git checkpoint commits.
- **Affected files:** `docs/shared/REMAINING_TASKS.md`, `docs/shared/KNOWN_ISSUES.md`, `docs/shared/SESSION_CONTEXT.md`, `docs/shared/CHANGELOG.md`, `frontend/src/components/PatientDashboard/HealthSummary.jsx`, and checkpointed source/test/config files.
- **API / database changes:** None; no database access, migrations, or remote pushes performed.
- **Test results:** No application tests rerun during checkpoint; existing `UNIT_VERIFIED` statuses (`FE-001`, `FE-003`, `FE-004`, `FE-005`, `BE-001`) preserved. `git diff --check` passed after whitespace correction.
- **Verification limitations / decisions / issues:** Local source/metadata backup only (excludes `.env`, uploads, Chroma stores, and DB files). `BE-005`, `DB-002`, `QA-009`, `QA-010`, `BE-002`, and `FE-002` remain open.

## 2026-11-29 — FE-005 — Antigravity AI probability & doctor credential integrity

- **Change:** Removed `0.5` and `0.85` probability fallbacks in `AIAnalysisCard.jsx` and `ReportDetailModal.jsx`, preserved `0` probability, rejected malformed/out-of-range probabilities without clamping, relabeled probability accurately as `Model Risk Probability`, removed `'LOW RISK'`/`'Normal'` fallbacks on missing `risk_level`/unreferenced parameters, and removed `'MBBS, MD'` / `5 yrs` doctor credential fallbacks in `DoctorsPage.jsx` while preserving `0 yrs`.
- **Affected files:** `frontend/src/components/AIAnalysisCard.jsx`, `frontend/src/components/ReportDetailModal.jsx`, `frontend/src/pages/patient/DoctorsPage.jsx`, `frontend/src/components/clinicalDisplayHelpers.js`, `frontend/src/components/clinicalDisplayHelpers.test.js`, `docs/shared/FRONTEND_HANDOFF.md`.
- **API / database changes:** None; aligns with `AIAnalysis.probability` (`[0.0, 1.0]` nullable float) and `/doctors` response fields.
- **Test results:** `FE-005-UNIT` (19/19 passed across FE-005, FE-004, FE-003, FE-001, and navigation routes), `FE-005-BUILD` (`vite build` passed, 3135 modules, 5.27s), `FE-005-LINT` (0 errors/0 warnings on 5 FE-005 files).
- **Verification limitations / decisions / issues:** KI-016 / R-12 partially mitigated (`QA-010` browser/API E2E open); backend `pdf_generator.py:88` (`|| 0.85`) noted as out-of-scope backend finding.

## 2026-11-29 — FE-004 — Antigravity patient profile clinical data integrity

- **Change:** Removed fabricated clinical and personal fallbacks in `Profile.jsx` (`bloodGroup: 'B+'`, `NKDA` allergies, DOB `1996-05-14`, `Dr. Aarav Shah` care team fallback, `aiAssessmentsCount: 3`, `doctorsCount: 1`, `PAT-000002`, `'2026'` member-since fallback, and fake activity logs); extracted `profileModel.js`; preserved legitimate zero counts and added unavailable/unassigned/partial-error states. Audited remaining frontend components and logged `AIAnalysisCard.jsx`, `ReportDetailModal.jsx`, and `DoctorsPage.jsx` fallbacks under `FE-005`.
- **Affected files:** `frontend/src/pages/Profile.jsx`, `frontend/src/pages/profileModel.js`, `frontend/src/pages/profileModel.test.js`, `docs/shared/FRONTEND_HANDOFF.md`.
- **API / database changes:** None; consumes `/users/me`, `/medical-reports/my`, `/appointments/my`, `/analytics/patient`, and `/users/me/activity`.
- **Test results:** `FE-004-UNIT` (15/15 passed across FE-004, FE-003, FE-001, and navigation routes), `FE-004-BUILD` (`vite build` passed, 3134 modules, 6.92s), `FE-004-LINT` (0 errors/0 warnings on 3 FE-004 files).
- **Verification limitations / decisions / issues:** KI-015 / R-11 partially mitigated (`QA-010` browser/API E2E open); KI-016 / R-12 (`FE-005`) opened from focused frontend audit.

## 2026-11-29 — FE-003 — Antigravity sibling dashboard clinical display safety

- **Change:** Removed residual clinical data fabrication in `Dashboard.jsx`, `AnalyticsPage.jsx`, and `MetricCard.jsx`; extracted `clinicalDashboardViewModel.js`; eliminated `|| 100`, `null/null` BP formatting, simulated HR/score sparklines, `riskData.low || 1`, unconditional `"Nominal"` safety status, `0.15`/`0.12`/`0.20` confidence fallbacks, hardcoded `trajectoryData`, `|| 98`, and `|| 8`/`|| 1`/`|| 4` fallbacks; added explicit loading, error, partial-data, and unavailable states.
- **Affected files:** `frontend/src/pages/Dashboard.jsx`, `frontend/src/pages/patient/AnalyticsPage.jsx`, `frontend/src/components/MetricCard.jsx`, `frontend/src/pages/clinicalDashboardViewModel.js`, `frontend/src/pages/clinicalDashboardViewModel.test.js`, `docs/shared/FRONTEND_HANDOFF.md`.
- **API / database changes:** None; consumes existing `useDashboard()` and `/analytics/patient` contracts.
- **Test results:** `FE-003-UNIT` (10/10 passed across FE-003, FE-001, and navigation routes), `FE-003-BUILD` (`vite build` passed, 3133 modules), `FE-003-LINT` (0 errors/0 warnings on 5 FE-003 files).
- **Verification limitations / decisions / issues:** ADR-005; KI-001–003 / R-01–03 partially mitigated; live browser/API E2E (`QA-010`) remains open. Unrelated fallback counts in `Profile.jsx` reported for follow-up.

## 2026-11-28 — DOC-003 — Shared documentation reconciliation

- **Change:** Reconciled `FE-001` and `BE-001` as `UNIT_VERIFIED`, recorded `DOC-002` commit (`cdf18e1`), registered `FE-003` (sibling dashboards), `DB-002` (disposable PostgreSQL), `QA-009` (BE-001 persisted verification), and `QA-010` (FE-001/FE-003 live browser verification), and updated the development sequence.
- **Affected files:** `docs/shared/{PROJECT_STATUS,REMAINING_TASKS,DEVELOPMENT_ROADMAP,TEST_RESULTS,KNOWN_ISSUES,SECURITY_AND_CLINICAL_SAFETY,ARCHITECTURE_DECISIONS,INTEGRATION_TRACKER,CHANGELOG,SESSION_CONTEXT,API_CONTRACTS}.md`.
- **API / database changes:** None; documented existing contract implications and data availability limits only. No database provisioned or accessed.
- **Test results:** Documentation-only reconciliation; no application tests modified or executed.

## 2026-11-28 — BE-001 — Codex chatbot transaction ownership

- **Change:** Moved request transaction ownership to `process_patient_message()` and `create_conversation()`, removed action-level rollback and nested report-review commit, preserved expected business rejections, and propagated unexpected infrastructure faults as server errors.
- **Affected files:** `backend/src/clinical_chat/clinical_actions.py`, `backend/src/clinical_chat/orchestration.py`, `backend/tests/test_appointment_scheduling.py`, `docs/shared/BACKEND_HANDOFF.md`.
- **API / database changes:** Request/success payloads unchanged; unexpected DB/infrastructure faults on chat and standalone doctor-availability endpoints now surface as server errors. No DB migration or persisted run.
- **Test results:** `BE-001-UNIT` (`pytest -q tests/test_appointment_scheduling.py`, 32/32 passed in 1.49s, mock-only).
- **Verification limitations / decisions / issues:** ADR-004; KI-004 / R-04 partially mitigated; persisted PostgreSQL proof (`QA-009`, `DB-002`) and ambiguous commit outcome remain unverified.

## 2026-11-28 — FE-001 — Antigravity patient dashboard clinical display safety

- **Change:** Removed fabricated measurements, `0.67 * systolic` diastolic estimation, simulated trends, artificial confidence scores, and fake activity entries; extracted `patientDashboardModel.js`; added explicit unavailable, empty, error, and partial-data states preserving real values, units, timestamps, and provenance.
- **Affected files:** `frontend/src/pages/patient/PatientDashboard.jsx`, `frontend/src/pages/patient/patientDashboardModel.js`, `frontend/src/pages/patient/patientDashboard.test.js`, `frontend/src/hooks/useDashboard.js`, `frontend/src/components/PatientDashboard/{HealthSummary,HealthTrendChart,PriorityFocus,RecentActivity}.jsx`, `docs/shared/FRONTEND_HANDOFF.md`.
- **API / database changes:** None; existing dashboard endpoints do not supply BMI, separate diastolic BP (unless provided), or multi-point HR/BMI trends.
- **Test results:** `FE-001-UNIT` (4/4 passed), `FE-001-BUILD` (`vite build` passed), `FE-001-LINT` (0 errors/warnings on 8 FE-001 files).
- **Verification limitations / decisions / issues:** ADR-005; KI-001–003 / R-01–03 partially mitigated; sibling dashboards (`FE-003`) and live browser/API E2E (`QA-010`) remain open.

## 2026-11-28 — DOC-002 — Antigravity shared documentation Git checkpoint

- **Change:** Created isolated documentation-only commit `cdf18e13f5c483c74927cab7055ab2260bca25af` (`docs: establish shared multi-agent development documentation`) containing the 21 DOC-001 files without staging uncommitted application changes.

## 2026-11-28 — DOC-001 — ChatGPT/Codex documentation setup

- **Change:** Created root/frontend/backend agent instructions and `docs/shared` architecture, status, backlog, contract, schema, handoff, integration, safety, operational and resume documents.
- **Affected files:** `AGENTS.md`, `frontend/AGENTS.md`, `backend/AGENTS.md`, and 18 Markdown files under `docs/shared/`.
- **API / database changes:** None. Inventories are source-derived; installed DB state is NOT_VERIFIED.
- **Test results:** No application tests run. Static documentation validation and Git diff check are recorded in final task report; no runtime claim.
- **Verification limitations / decisions / issues:** Source inspection only; ADR-001–008 establish approved coordination versus proposed architecture. Open issues KI-001–014 remain; FE-001 and BE-001 are proposed next tasks.

The previous local checkpoint exists in Git history, but this document does not invent a detailed historical changelog from it. See [project status](PROJECT_STATUS.md) for the observed baseline commit.
