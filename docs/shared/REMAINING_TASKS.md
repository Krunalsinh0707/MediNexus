# Remaining tasks

Purpose: actionable cross-agent backlog with stable IDs. Owner: ChatGPT/project coordinator; task owner updates only assigned entries. Updated: 2026-11-28. Source: [current status](PROJECT_STATUS.md), [API entry](../../backend/src/api.py), [frontend routes](../../frontend/src/App.jsx), referenced files below. Verification: baseline is source inspection; no tests or database operations for DOC-001. Related: [roadmap](DEVELOPMENT_ROADMAP.md), [issues](KNOWN_ISSUES.md), [test register](TEST_RESULTS.md).

Priorities: P0 clinical safety/release blocker; P1 essential correctness; P2 departmental/operational verification; P3 approved scope-dependent integration. Status vocabulary follows [README](README.md). `NOT_VERIFIED` means evidence is absent, not failure. Relative file paths in entries are rooted at repository root. No task is automatically authorized for database writes or external calls.

## DOC-001 — Establish shared documentation

- **Priority / owner / status:** P0 / ChatGPT / IMPLEMENTED (documentation validation recorded in DOC-001 final report; no application tests).
- **Problem / source evidence:** Agents lack a persistent coordinated source of truth. Evidence: `README.md; backend/src/api.py; frontend/src/App.jsx`.
- **Files / dependencies:** `AGENTS.md; frontend/AGENTS.md; backend/AGENTS.md; docs/shared/*`. Depends on: none.
- **Implementation / out of scope:** Create source-grounded linked instructions, status, contracts, schema, tasks, handoffs. Exclude: No application edits, tests, DB access.
- **Acceptance / required tests:** All 21 specified files exist, link and ID checks pass. Tests: Static documentation validation only.
- **Verification level / handoff:** SOURCE_INSPECTED; update All agents read docs/shared/README.md.
- **Blockers / completion evidence:** None. Close only with 21 files and validation commands recorded.

## FE-001 — Remove fabricated clinical dashboard data

- **Priority / owner / status:** P0 / Antigravity / NOT_STARTED.
- **Problem / source evidence:** Missing data can appear as measurements, trends and confidence. Evidence: `frontend/src/pages/patient/PatientDashboard.jsx:89; frontend/src/hooks/useDashboard.js:125`.
- **Files / dependencies:** `frontend/src/pages/patient/PatientDashboard.jsx; frontend/src/hooks/useDashboard.js; related components`. Depends on: DOC-001.
- **Implementation / out of scope:** Replace fixed values with unavailable states; preserve source/time/units. Exclude: No backend API invention or unrelated redesign.
- **Acceptance / required tests:** No fabricated readings, predictions or advice when data absent. Tests: Focused Node/frontend tests for empty, partial, real data.
- **Verification level / handoff:** UNIT_VERIFIED target; E2E pending; update FRONTEND_HANDOFF and clinical safety.
- **Blockers / completion evidence:** Backend provenance contract may need clarification. Close only with Diff, tests, screenshots/behavior evidence.

## BE-001 — Correct chatbot transaction ownership

- **Priority / owner / status:** P1 / Codex / NOT_STARTED.
- **Problem / source evidence:** Action-level rollback can erase earlier caller writes then return a failure. Evidence: `backend/src/clinical_chat/clinical_actions.py:429; orchestration.py:94,264,278`.
- **Files / dependencies:** `backend/src/clinical_chat/clinical_actions.py; backend/src/clinical_chat/orchestration.py; backend/tests/test_appointment_scheduling.py`. Depends on: DOC-001.
- **Implementation / out of scope:** Make request owner handle rollback; preserve safe failure messages, booking conflict mapping. Exclude: No unrelated chat or schema refactor.
- **Acceptance / required tests:** No nested action commits/rollbacks of caller work; failure leaves atomic request. Tests: Mock failure-path tests; approved persisted rollback proof later.
- **Verification level / handoff:** UNIT_VERIFIED then INTEGRATION_VERIFIED; update BACKEND_HANDOFF; API_CONTRACTS if errors change.
- **Blockers / completion evidence:** Caller/session contract review. Close only with Exact failure sequence and test evidence.

## BE-002 — Complete patient appointment API contract

- **Priority / owner / status:** P1 / Codex / NOT_STARTED.
- **Problem / source evidence:** Direct patient reschedule path is absent; cancel and chat paths need unified contract. Evidence: `backend/src/routers/appointments_router.py; backend/src/appointment_service.py`.
- **Files / dependencies:** `backend/src/routers/appointments_router.py; backend/src/appointment_service.py; backend/src/schemas or route model`. Depends on: BE-001; DB-001 review.
- **Implementation / out of scope:** Document and implement ownership, lock, slot, status, linked-encounter, 409 behavior. Exclude: No DB migration without separate approval.
- **Acceptance / required tests:** Published request/response/error contract; no partial mutation on conflict. Tests: Mock auth/state tests; approved isolated concurrency/rollback test.
- **Verification level / handoff:** UNIT_VERIFIED then INTEGRATION_VERIFIED; update BACKEND_HANDOFF to FE-002.
- **Blockers / completion evidence:** Schema/installed-index preflight. Close only with API contract and tests.

## FE-002 — Add direct patient cancellation/rescheduling controls

- **Priority / owner / status:** P1 / Antigravity / NOT_STARTED.
- **Problem / source evidence:** Patient appointments screen books and lists but lacks controls. Evidence: `frontend/src/pages/patient/Appointments.jsx:326; services/hospitalService.js`.
- **Files / dependencies:** `frontend/src/pages/patient/Appointments.jsx; frontend/src/services/hospitalService.js`. Depends on: BE-002 contract.
- **Implementation / out of scope:** Use verified endpoint and availability; show conflict/reload. Exclude: Do not change backend or invent route.
- **Acceptance / required tests:** Active appointment can cancel/reschedule, linked visit explains denial. Tests: Frontend state and error tests; browser E2E later.
- **Verification level / handoff:** UNIT_VERIFIED then E2E_VERIFIED; update FRONTEND_HANDOFF; INTEGRATION_TRACKER.
- **Blockers / completion evidence:** BE-002 response/error contract. Close only with UI tests and E2E evidence.

## INT-001 — Verify appointment workflow

- **Priority / owner / status:** P1 / ChatGPT coordinator + both agents / NOT_STARTED.
- **Problem / source evidence:** Source/mocks cannot prove live slot claim, rollback or user flow. Evidence: `backend/src/appointment_service.py; frontend/src/pages/patient/Appointments.jsx`.
- **Files / dependencies:** `backend/tests/test_appointment_scheduling.py; backend/tests/test_appointment_encounter_postgres.py; frontend appointment page`. Depends on: BE-002; FE-002; authorized isolated DB.
- **Implementation / out of scope:** Run synthetic booking/cancel/reschedule, competing slot, linked visit, audit. Exclude: No real patients or main DB writes without approval.
- **Acceptance / required tests:** Concurrency and rollback proven with approved fixtures. Tests: API + browser + PostgreSQL integration.
- **Verification level / handoff:** E2E_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Test DB/fixtures approval. Close only with Run IDs, row/sequence checks.

## INT-002 — Verify patient-to-result clinical chain

- **Priority / owner / status:** P1 / ChatGPT coordinator + both agents / NOT_STARTED.
- **Problem / source evidence:** Connected registration→encounter→signed order→specialist result→reader unproven. Evidence: `patients_router.py; encounter_service.py; clinical_order_service.py; laboratory_service.py; radiology_service.py`.
- **Files / dependencies:** `backend/src/routers; frontend/src/pages/doctor; frontend/src/pages/patient`. Depends on: INT-001; QA-002/003 fixtures.
- **Implementation / out of scope:** Prove identity, visit, order, specimen/study, revision, clinician visibility. Exclude: No real patient fixtures.
- **Acceptance / required tests:** Authorized synthetic E2E chain with audit and rollback. Tests: Isolated persisted integration and browser reader.
- **Verification level / handoff:** E2E_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Fixture/DB approval. Close only with Recorded complete flow.

## QA-001 — Verify authentication and resource ownership

- **Priority / owner / status:** P1 / Codex + Antigravity / NOT_STARTED.
- **Problem / source evidence:** Role and object-scope denial not comprehensively proven. Evidence: `backend/src/auth.py; backend/src/clinical_write_access.py; frontend/src/App.jsx`.
- **Files / dependencies:** `backend/tests/test_identity_auth_phase4c.py; backend/tests/test_identity_auth_postgres.py; frontend/src/App.jsx`. Depends on: DOC-001.
- **Implementation / out of scope:** Positive/negative access matrix across roles/modules. Exclude: No production data.
- **Acceptance / required tests:** Forbidden cross-patient/department access denied. Tests: Mock then isolated API integration.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update TEST_RESULTS; SECURITY_AND_CLINICAL_SAFETY.
- **Blockers / completion evidence:** Synthetic roles and DB approval. Close only with Negative matrix evidence.

## QA-002 — Verify LIS specimens and result revisions

- **Priority / owner / status:** P1 / Codex / NOT_STARTED.
- **Problem / source evidence:** Aggregate logic, locks and rollback lack persisted proof. Evidence: `backend/src/laboratory_service.py:163,250,296`.
- **Files / dependencies:** `backend/tests/test_laboratory_workflow.py; backend/tests/test_laboratory_specimen_disposable_postgres.py`. Depends on: Authorized synthetic fixture and target.
- **Implementation / out of scope:** Exercise accepted→collected→received→result revisions/readers. Exclude: No main DB mutation.
- **Acceptance / required tests:** Version, audit, latest revision, rollback proven. Tests: Mock and isolated PostgreSQL.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update BACKEND_HANDOFF; TEST_RESULTS.
- **Blockers / completion evidence:** Disposable target provisioning review. Close only with Test run/row fingerprints.

## QA-003 — Verify radiology study/report revisions

- **Priority / owner / status:** P2 / Codex / NOT_STARTED.
- **Problem / source evidence:** Radiology workflow source exists; persisted revisions unproven. Evidence: `backend/src/radiology_service.py:85,105,120`.
- **Files / dependencies:** `backend/tests/test_radiology_workflow.py; frontend/src/pages/radiology/RadiologyWorkspace.jsx`. Depends on: Synthetic orders/staff.
- **Implementation / out of scope:** Exercise study, report, amendment, reader/denials. Exclude: No PACS claim.
- **Acceptance / required tests:** Latest report and authorization proven. Tests: Mock and isolated integration.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update TEST_RESULTS.
- **Blockers / completion evidence:** PACS remains separate. Close only with Runs and reader evidence.

## QA-004 — Verify inpatient and nursing

- **Priority / owner / status:** P2 / Codex + Antigravity / NOT_STARTED.
- **Problem / source evidence:** Bed/admission/task handoffs unverified. Evidence: `backend/src/inpatient_service.py; backend/src/nursing_service.py`.
- **Files / dependencies:** `backend/tests/test_inpatient_workflow.py; backend/tests/test_nursing_workflow.py`. Depends on: Authorized ward/staff fixtures.
- **Implementation / out of scope:** Prove reserve/admit/transfer/discharge and nursing record scope. Exclude: No real patients.
- **Acceptance / required tests:** No double occupancy; history and auth correct. Tests: Isolated concurrency/rollback + UI.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Fixtures and DB approval. Close only with Run evidence.

## QA-005 — Verify inventory

- **Priority / owner / status:** P2 / Codex / NOT_STARTED.
- **Problem / source evidence:** Receipts/movements/count decisions need persisted invariants. Evidence: `backend/src/inventory_service.py; backend/src/routers/inventory_router.py`.
- **Files / dependencies:** `backend/tests/test_inventory_workflow.py; frontend/src/pages/InventoryWorkspace.jsx`. Depends on: Authorized stock fixtures.
- **Implementation / out of scope:** Prove quantity and audit under concurrency. Exclude: Do not enable pharmacy dispense.
- **Acceptance / required tests:** No negative stock/duplicate decision. Tests: Isolated integration + mocks.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update TEST_RESULTS.
- **Blockers / completion evidence:** Fixture/DB approval. Close only with Run evidence.

## QA-006 — Verify workforce scopes

- **Priority / owner / status:** P2 / Codex / NOT_STARTED.
- **Problem / source evidence:** Assignments, overlaps and department authorization need persisted proof. Evidence: `backend/src/workforce_service.py:58,143,282`.
- **Files / dependencies:** `backend/tests/test_workforce_workflow.py; frontend/src/pages/WorkforceWorkspace.jsx`. Depends on: Authorized staff fixtures.
- **Implementation / out of scope:** Prove active/suspended/expired assignment and shift overlap. Exclude: No unauthorized grants.
- **Acceptance / required tests:** Downstream module access follows managed state. Tests: Isolated integration and negative auth.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update TEST_RESULTS.
- **Blockers / completion evidence:** Fixture/DB approval. Close only with Run evidence.

## QA-007 — Verify billing and insurance

- **Priority / owner / status:** P2 / Codex + Antigravity / NOT_STARTED.
- **Problem / source evidence:** Manual finance relationships and reconciliation unverified. Evidence: `backend/src/billing_service.py; backend/src/insurance_service.py`.
- **Files / dependencies:** `backend/tests/test_billing_workflow.py; backend/tests/test_insurance_workflow.py`. Depends on: Authorized synthetic invoices/policies.
- **Implementation / out of scope:** Prove amounts, releases, reversals and claim links. Exclude: No actual settlement or insurer claims.
- **Acceptance / required tests:** Arithmetic, scope and audit proven; manual labels retained. Tests: Isolated integration + UI.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Finance policy/config approval. Close only with Run evidence.

## QA-008 — Verify administration/reporting/audit

- **Priority / owner / status:** P2 / Codex + Antigravity / NOT_STARTED.
- **Problem / source evidence:** Dashboards and logs may not reconcile to clinical events. Evidence: `backend/src/routers/admin_router.py; analytics_router.py`.
- **Files / dependencies:** `backend/tests/test_admin_reports_json.py; frontend/src/pages/admin`. Depends on: QA-001; populated synthetic flows.
- **Implementation / out of scope:** Compare aggregates to underlying synthetic events and scopes. Exclude: No real patient reporting.
- **Acceptance / required tests:** Counts/roles/audit attribution correct. Tests: Isolated integration + UI.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update TEST_RESULTS.
- **Blockers / completion evidence:** Synthetic dataset. Close only with Run evidence.

## DB-001 — Reconcile migration and installed schema

- **Priority / owner / status:** P1 / Codex + operator / NOT_STARTED.
- **Problem / source evidence:** Source head and old docs cannot prove current database state. Evidence: `backend/alembic/versions/c0d1e2f3a4b5_appointment_slot_guard.py; backend/docs/appointment_slot_rollout.md`.
- **Files / dependencies:** `backend/alembic/versions; backend/docs; docs/shared/DATABASE_SCHEMA.md`. Depends on: Approved read-only identity preflight.
- **Implementation / out of scope:** Document chain and compare exact installed revision/index/constraint. Exclude: No migration/DDL without approval.
- **Acceptance / required tests:** Source and installed state independently recorded. Tests: Read-only guarded preflight.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update DATABASE_SCHEMA; DEPLOYMENT_GUIDE.
- **Blockers / completion evidence:** Connection authorization. Close only with Sanitized revision/schema evidence.

## OPS-001 — Define durable deployment and recovery

- **Priority / owner / status:** P2 / Codex + operator / NOT_STARTED.
- **Problem / source evidence:** Compose lacks DB service and persistent mounts for uploads/vector store. Evidence: `docker-compose.yml; backend/src/routers/medical_reports_router.py; backend/src/clinical_chat/vector_store.py`.
- **Files / dependencies:** `docker-compose.yml; backend/docs/backup_restore.md; docs/shared/DEPLOYMENT_GUIDE.md`. Depends on: ARCH-001; DB-001.
- **Implementation / out of scope:** Specify hosting, secrets, durable volumes, backup/restore, health, rollback. Exclude: No deployment during planning.
- **Acceptance / required tests:** Reviewed runbook and isolated restore proof. Tests: Static review then approved operational rehearsal.
- **Verification level / handoff:** RELEASE_READY gate; update DEPLOYMENT_GUIDE.
- **Blockers / completion evidence:** Infrastructure/operator decisions. Close only with Runbook and restore run.

## ARCH-001 — Decide first-release scope

- **Priority / owner / status:** P1 / Project owner + ChatGPT / BLOCKED.
- **Problem / source evidence:** External integrations and release boundary lack explicit product approval. Evidence: `backend/src/pharmacy_service.py; laboratory_service.py; radiology_service.py; billing_service.py; insurance_service.py`.
- **Files / dependencies:** `docs/shared/PROJECT_OVERVIEW.md; ARCHITECTURE_DECISIONS.md`. Depends on: Owner decision.
- **Implementation / out of scope:** Classify each integration required/deferred and safety gates. Exclude: No automatic activation.
- **Acceptance / required tests:** Approved release scope and acceptance gates. Tests: Decision review.
- **Verification level / handoff:** APPROVED decision target; update ARCHITECTURE_DECISIONS.
- **Blockers / completion evidence:** Owner approval. Close only with Signed scope decision.

## BE-003 — Atomic pharmacy inventory dispensing

- **Priority / owner / status:** P3 / Codex / BLOCKED.
- **Problem / source evidence:** Current gateway deliberately rejects dispense. Evidence: `backend/src/pharmacy_service.py:41,264`.
- **Files / dependencies:** `backend/src/pharmacy_service.py; inventory_service.py; models/migrations if approved`. Depends on: ARCH-001; QA-005; design approval.
- **Implementation / out of scope:** Design atomic stock claim, record, rollback/outbox behavior. Exclude: Do not enable dispensing before approval.
- **Acceptance / required tests:** No oversupply or external escape; end-to-end proof. Tests: Isolated concurrency/rollback.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update BACKEND_HANDOFF.
- **Blockers / completion evidence:** Explicit safety/design approval. Close only with Reviewed design and test evidence.

## BE-004 — Approved lab reference ranges

- **Priority / owner / status:** P3 / Codex / BLOCKED.
- **Problem / source evidence:** Gateway currently returns no ranges. Evidence: `backend/src/laboratory_service.py:46,271`.
- **Files / dependencies:** `backend/src/laboratory_service.py; approved catalogue source`. Depends on: ARCH-001; clinical range governance.
- **Implementation / out of scope:** Use approved versioned range by patient context; provenance. Exclude: No invented reference values.
- **Acceptance / required tests:** Range source/version visible and clinically reviewed. Tests: Clinical validation and integration.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update BACKEND_HANDOFF.
- **Blockers / completion evidence:** Clinical owner approval. Close only with Catalogue/provenance evidence.

## INT-003 — PACS integration

- **Priority / owner / status:** P3 / Codex + operator / BLOCKED.
- **Problem / source evidence:** Radiology projection reports PACS unavailable. Evidence: `backend/src/radiology_service.py:142`.
- **Files / dependencies:** `backend/src/radiology_service.py; frontend/src/pages/radiology`. Depends on: ARCH-001; vendor contract.
- **Implementation / out of scope:** Design secure study/image link and failure handling. Exclude: No fabricated images.
- **Acceptance / required tests:** Verified authorized image retrieval. Tests: Vendor sandbox integration.
- **Verification level / handoff:** E2E_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Vendor/approval. Close only with Sandbox test evidence.

## INT-004 — Payment settlement integration

- **Priority / owner / status:** P3 / Codex + operator / BLOCKED.
- **Problem / source evidence:** Billing records payments manually. Evidence: `backend/src/billing_service.py:130,367`.
- **Files / dependencies:** `backend/src/billing_service.py; frontend/src/pages/BillingWorkspace.jsx`. Depends on: ARCH-001; finance approval.
- **Implementation / out of scope:** Design gateway reconciliation and idempotent settlement. Exclude: No simulated transfer.
- **Acceptance / required tests:** Settlement evidence ties to invoice and reversal rules. Tests: Gateway sandbox integration.
- **Verification level / handoff:** E2E_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Provider/approval. Close only with Reconciliation evidence.

## INT-005 — Live insurer connectivity

- **Priority / owner / status:** P3 / Codex + operator / BLOCKED.
- **Problem / source evidence:** Eligibility integration unavailable; claim transitions are manual. Evidence: `backend/src/insurance_service.py:269; frontend/src/pages/InsuranceWorkspace.jsx`.
- **Files / dependencies:** `backend/src/insurance_service.py; insurer adapter`. Depends on: ARCH-001; insurer agreement.
- **Implementation / out of scope:** Design eligibility/submission/acknowledgement with provenance. Exclude: No invented insurer response.
- **Acceptance / required tests:** Trusted insurer evidence and retry/audit behavior. Tests: Insurer sandbox integration.
- **Verification level / handoff:** E2E_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Vendor/approval. Close only with Sandbox evidence.
