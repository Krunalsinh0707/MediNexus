# MediNexus project overview

Purpose: define the product and its current versus proposed scope. Owner: project coordinator. Updated: 2026-11-28. Source: [README](../../README.md), [API registration](../../backend/src/api.py), [frontend routes](../../frontend/src/App.jsx), [services](../../backend/src). Related: [status](PROJECT_STATUS.md), [roadmap](DEVELOPMENT_ROADMAP.md). Verification: source inspection only; see [status](PROJECT_STATUS.md).

MediNexus is a React/FastAPI/PostgreSQL hospital management application. It aims to connect patient identity, booking, encounters, clinical documentation, orders, specialist departments, finance, staffing, communication, and patient-facing reporting. Users include patients, clinicians, department staff, nurses, registrars, administrators, and operators. `User.role`, department assignments, and workforce assignments provide several layers of authorization; roles are not interchangeable.

## Existing source scope

| Domain | Source-defined capability | Boundary |
|---|---|---|
| Identity and access | JWT login, patient registration/MRN, admin/doctor roles, protected React routes | Cross-role and ownership integration NOT_VERIFIED |
| Appointments and encounters | Hospital-local 30-minute booking, status transitions, check-in, encounter notes/vitals/diagnoses/allergies | Patient cancellation/reschedule UI incomplete; live concurrency NOT_VERIFIED |
| Clinical orders/history | Signed orders, medication orders, reader projections, provenance-aware history | Specialist result handoffs need persisted proof |
| Laboratory | Specimens, workflow and result revisions, authorized staff, final-results reader | No approved reference-range gateway |
| Radiology | Studies and report revisions | PACS unavailable (`pacs_available: False`) |
| Pharmacy | Signed prescription review | Dispensing intentionally disabled by unavailable inventory gateway |
| Inpatient/nursing | Ward/bed/admission/transfer/discharge, observations/plans/tasks | Real allocation and cross-module flows NOT_VERIFIED |
| Inventory | Items, batches, receipts, movements, counts | Not wired as atomic pharmacy dispense gateway |
| Billing/insurance | Invoices and manual payment records, policies and claims with manual evidence | No verified payment settlement or live insurer eligibility |
| Workforce | Assignments, shifts, attendance, corrections | Requires real authorized setup; concurrency NOT_VERIFIED |
| Communication/AI | Clinical chat, deterministic triage, bounded LLM fallback, vector lookup, notifications and audit | External failures and privacy require review |
| Administration/reporting | Admin dashboards, analytics, report/PDF routes | Accuracy against populated workflows NOT_VERIFIED |

Evidence: [appointment service](../../backend/src/appointment_service.py), [encounter service](../../backend/src/encounter_service.py), [clinical orders](../../backend/src/clinical_order_service.py), [LIS](../../backend/src/laboratory_service.py), [radiology](../../backend/src/radiology_service.py), [pharmacy](../../backend/src/pharmacy_service.py), [billing](../../backend/src/billing_service.py), [insurance](../../backend/src/insurance_service.py), [workforce](../../backend/src/workforce_service.py).

## Objectives and first-release proposal

Functional success means an authorized user can complete identity → appointment → encounter → signed order → result → reader, with audited corrections and safe failure handling. Administrative success means staff can operate admissions, nursing, inventory, finance and workforce within approved scopes. Non-functional requirements are privacy, accurate clinical provenance, transaction atomicity, concurrency control, accessible UI, recoverable storage, and observable failures.

**Proposed, not approved:** first release could prioritize core patient/clinical workflows, human-operated departmental review, and explicitly labeled manual finance. [ARCH-001](REMAINING_TASKS.md#arch-001--decide-first-release-scope) must decide whether PACS, reference ranges, insurer connectivity, settlement, and dispensing belong in release one. Dispensing stays disabled until separately approved and verified. No source presence alone implies certification, regulatory compliance, or release readiness. See [clinical safety](SECURITY_AND_CLINICAL_SAFETY.md), [roadmap](DEVELOPMENT_ROADMAP.md), and [integration tracker](INTEGRATION_TRACKER.md).
