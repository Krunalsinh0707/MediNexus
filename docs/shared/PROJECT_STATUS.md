# Project status dashboard

Purpose: concise source-grounded progress and next action. Owner: project coordinator. Updated: 2026-11-28. Source: [API registration](../../backend/src/api.py), [React routes](../../frontend/src/App.jsx), [Git baseline](../../README.md), [task register](REMAINING_TASKS.md). Related: [tasks](REMAINING_TASKS.md), [test results](TEST_RESULTS.md). Verification: source inspection only for DOC-001; runtime, installed schema and E2E state are NOT_VERIFIED.

## Repository baseline

Branch `main`; latest observed commit `7f6eca7fa3c9a2fbe33143b0f66181dfb188edbe` (`chore: checkpoint MediNexus application and security updates`). Index was empty at assessment. Working tree contains modified frontend/backend/config files plus untracked appointment service, `c0d1e2f3a4b5` migration, tests and harnesses. Do not stage or discard them as a batch. `git diff --check` passed at assessment; it does not check untracked files.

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
| Chatbot/AI | IMPLEMENTED | PARTIAL | Chat migration / NOT_VERIFIED | NOT_VERIFIED | Caller-owned transaction defect, BE-001 | `clinical_actions.py`, `orchestration.py` |
| Patient dashboard | PARTIAL | IMPLEMENTED | Report tables / NOT_VERIFIED | NOT_VERIFIED | Fabricated values, FE-001 | `PatientDashboard.jsx`, `useDashboard.js` |
| Reporting/admin/audit | IMPLEMENTED | IMPLEMENTED | Models / NOT_VERIFIED | NOT_VERIFIED | Accuracy/authorization, QA-008 | `admin_router.py`, `analytics_router.py` |
| Deployment/operations | PARTIAL | PARTIAL | Source migrations / NOT_VERIFIED | NOT_VERIFIED | Storage, backup, secrets, OPS-001/DB-001 | `docker-compose.yml`, `alembic/versions` |

Active phase: Phase 0 documentation baseline DOC-001 implemented at source level; Phase 1 safety tasks proposed. Earlier application/security checkpoint is committed; Phase 2A cancellation commit removal is current uncommitted source. Appointment code/migration remain uncommitted. Pending: FE-001 and BE-001, then appointment API/UI completion. Blocked by decision: external integrations and release scope ([ARCH-001](REMAINING_TASKS.md#arch-001--decide-first-release-scope)). No denominator or weighting has been approved, so **no overall completion percentage** is asserted. See [issues](KNOWN_ISSUES.md), [roadmap](DEVELOPMENT_ROADMAP.md), [test register](TEST_RESULTS.md).
