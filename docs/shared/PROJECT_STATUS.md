# Project status dashboard

Purpose: concise source-grounded progress and next action. Owner: project coordinator. Updated: 2026-11-28. Source: [API registration](../../backend/src/api.py), [React routes](../../frontend/src/App.jsx), [Git baseline](../../README.md), [task register](REMAINING_TASKS.md). Related: [tasks](REMAINING_TASKS.md), [test results](TEST_RESULTS.md). Verification: source inspection only for DOC-001; runtime, installed schema and E2E state are NOT_VERIFIED.

## Repository baseline

Branch `main`; documentation baseline commit `cdf18e13f5c483c74927cab7055ab2260bca25af` (`docs: establish shared multi-agent development documentation`), following application/security checkpoint `7f6eca7fa3c9a2fbe33143b0f66181dfb188edbe`. Working tree contains pre-existing modified frontend/backend/config files and untracked tests/migrations/harnesses alongside FE-001 (`PatientDashboard.jsx`, `useDashboard.js`, `patientDashboardModel.js`, `patientDashboard.test.js`, `PatientDashboard/*`) and BE-001 (`clinical_actions.py`, `orchestration.py`, `test_appointment_scheduling.py`) changes. Do not stage or discard them as a batch. `git diff --check` is tracked per task.

Statuses: `IMPLEMENTED` means source exists; `UNIT_VERIFIED`, `INTEGRATION_VERIFIED`, `E2E_VERIFIED`, and `RELEASE_READY` require separate recorded evidence. `NOT_VERIFIED` is used when no current run evidence exists. Multiple columns describe different levels, not a single percentage.

| Module | Frontend | Backend | DB source / installed | Integration / testing | Blocker and next action | Owner / evidence |
|---|---|---|---|---|---|---|
| Auth/roles | IMPLEMENTED | IMPLEMENTED | Models / NOT_VERIFIED | NOT_VERIFIED | Negative role/ownership proof, QA-001 | Codex+Antigravity: `src/auth.py`, `App.jsx` |
| Patient identity/registry | IMPLEMENTED | IMPLEMENTED | `users`+MRN migration / NOT_VERIFIED | NOT_VERIFIED | Registration→encounter proof, INT-002 | Codex+Antigravity: `patients_router.py`, `PatientRegistry.jsx` |
| Appointments | PARTIAL | IN_PROGRESS | Slot guard source / NOT_VERIFIED | NOT_VERIFIED | Direct reschedule/cancel and conflict proof, BE-002/FE-002/INT-001 | `appointment_service.py`, `Appointments.jsx` |
| Encounters/docs | IMPLEMENTED | IMPLEMENTED | Encounter migration / NOT_VERIFIED | NOT_VERIFIED | Cross-module visit proof, INT-002 | `encounter_service.py`, `DoctorEncounterWorkspace.jsx` |
| Clinical orders/history | IMPLEMENTED | IMPLEMENTED | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Specialist handoff, INT-002 | `clinical_order_service.py`, `ClinicalOrdersPanel.jsx` |
| Lab | IMPLEMENTED | PARTIAL | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Ranges decision and rollback proof, QA-002/BE-004 | `laboratory_service.py`, `LaboratoryWorkspace.jsx` |
| Radiology | IMPLEMENTED | PARTIAL | Module foundation / NOT_VERIFIED | NOT_VERIFIED | PACS unavailable; QA-003/INT-003 | `radiology_service.py`, `RadiologyWorkspace.jsx` |
| Medication/pharmacy | IMPLEMENTED | PARTIAL | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Dispensing disabled; BE-003 | `medication_order_service.py`, `pharmacy_service.py` |
| Inpatient/beds | IMPLEMENTED | IMPLEMENTED | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Bed contention and discharge, QA-004 | `inpatient_service.py`, `InpatientWorkspace.jsx` |
| Nursing | IMPLEMENTED | IMPLEMENTED | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Admission/task linkage, QA-004 | `nursing_service.py`, `NursingWorkspace.jsx` |
| Inventory | IMPLEMENTED | IMPLEMENTED | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Stock/count proof; no dispense gateway, QA-005 | `inventory_service.py`, `InventoryWorkspace.jsx` |
| Billing | IMPLEMENTED | PARTIAL | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Manual payments; QA-007/INT-004 | `billing_service.py`, `BillingWorkspace.jsx` |
| Insurance | IMPLEMENTED | PARTIAL | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Manual eligibility/claims; QA-007/INT-005 | `insurance_service.py`, `InsuranceWorkspace.jsx` |
| Workforce | IMPLEMENTED | IMPLEMENTED | Module foundation / NOT_VERIFIED | NOT_VERIFIED | Real assignment scope, QA-006 | `workforce_service.py`, `WorkforceWorkspace.jsx` |
| Chatbot/AI | IMPLEMENTED | UNIT_VERIFIED (BE-001) | Chat migration / NOT_VERIFIED | Mock unit-verified (32/32); PostgreSQL NOT_VERIFIED | Persisted rollback/concurrency proof, QA-009 / DB-002 | `clinical_actions.py`, `orchestration.py` |
| Patient dashboard | UNIT_VERIFIED (FE-001, FE-003, FE-004 & FE-005) | IMPLEMENTED | Report tables / NOT_VERIFIED | Unit-verified (19/19) + build + lint; browser E2E NOT_VERIFIED | Live browser/API verification QA-010 | `PatientDashboard.jsx`, `Dashboard.jsx`, `AnalyticsPage.jsx`, `Profile.jsx`, `DoctorsPage.jsx`, `AIAnalysisCard.jsx`, `ReportDetailModal.jsx` |
| Reporting/admin/audit | IMPLEMENTED | UNIT_VERIFIED (PDF BE-005 only) | Models / NOT_VERIFIED | 14 synthetic PDF tests passed; live API NOT_VERIFIED | Other report accuracy/authorization, QA-008 | `pdf_generator.py`, `admin_router.py`, `analytics_router.py` |
| Deployment/operations | PARTIAL | PARTIAL | Source migrations / NOT_VERIFIED | DB-002 native guards mock-verified; PostgreSQL NOT_VERIFIED | Dedicated native cluster awaits approvals; DB-001 remains open; Docker deferred | `alembic/versions`, `db002_disposable_postgres_runbook.md` |

Active phase: Phase 0 documentation baseline (`DOC-001` implemented, `DOC-002` committed at `cdf18e1`, `DOC-003` reconciled); Phase 1 safety tasks `FE-001`, `FE-003`, `FE-004`, `FE-005`, and `BE-001` accepted at `UNIT_VERIFIED` level, with Phase 1 **not yet fully verified** pending `DB-002` (disposable PostgreSQL environment), `QA-009` (BE-001 persisted transaction verification), and `QA-010` (FE-001/FE-003/FE-004/FE-005 live browser/API verification). Immediate next tasks: Git checkpoint/backup, `DB-002`, `QA-009`, `QA-010`, `BE-002`, `FE-002`, and `INT-001`. Blocked by decision: external integrations and first-release scope ([ARCH-001](REMAINING_TASKS.md#arch-001--decide-first-release-scope)). No release readiness is claimed and **no overall completion percentage** is asserted. See [issues](KNOWN_ISSUES.md), [roadmap](DEVELOPMENT_ROADMAP.md), [test register](TEST_RESULTS.md).
