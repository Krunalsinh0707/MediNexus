# Development roadmap

Purpose: order work by dependency without inventing dates. Owner: project coordinator. Updated: 2026-11-28. Source: [task register](REMAINING_TASKS.md), [module status](PROJECT_STATUS.md), [current application](../../backend/src/api.py). Related: [tasks](REMAINING_TASKS.md), [decisions](ARCHITECTURE_DECISIONS.md). Verification: proposed plan from source; no implementation/test run for DOC-001.

| Phase | Objective and task IDs | Agents / parallelism | Entry → exit and proof | Risk / release blocker |
|---|---|---|---|---|
| 0. Documentation/protection | DOC-001, ARCH-001 initial scope | Coordinator; agents inspect own trees | Current source and Git baseline → 21 linked docs, no source edits, reviewed scope decisions | Concurrent docs changes, stale assumptions |
| 1. Safety/transactions | FE-001, BE-001, QA-001 | FE-001 and BE-001 can run in parallel in separate owned files; QA-001 follows contract changes | Source-confirmed defects → no fabricated clinical readings and one request transaction; targeted mocks then approved persisted proof | Patient-facing false values; partial commit |
| 2. Appointments | BE-002 → FE-002 → INT-001 | Backend contract precedes frontend; independent UI design may start early | Stable appointment contract → booking/cancel/reschedule and linked-encounter/409 E2E proof | Concurrency and stale status |
| 3. Core clinical integration | INT-002, QA-002, QA-003, DB-001 | Lab/radiology verification can proceed separately after fixture and schema approval | Registered synthetic patient → visit/order/specialist result/reader, revision and rollback proof | Patient privacy, migration drift |
| 4. Departments | QA-004 through QA-008 | Independent module QA may run in parallel on isolated fixtures; cross-module handoffs sequential | Approved staff/department setup → inpatient, nursing, inventory, workforce, finance, reports verified | Bed/stock races, role leakage, manual finance claims |
| 5. External integrations | BE-003, BE-004, INT-003 through INT-005 | Only after ARCH-001 approves first-release scope and interface contracts | Approved gateway design → atomic inventory/dispense, range/PACS/payment/insurer behavior where required | External effects cannot be rolled back by ORM alone; pharmacy remains disabled |
| 6. Release verification | OPS-001, DB-001, remaining QA/INT/SEC work | Coordinator gates deployment; agents verify owned modules | All in-scope tasks have evidence → isolated E2E, backup/restore, migration, monitoring, security, operational sign-off | No release claim from source/mock results |

```mermaid
flowchart LR
  DOC[DOC-001 baseline] --> A[ARCH-001 release scope]
  DOC --> FE[FE-001 clinical display]
  DOC --> BE[BE-001 transaction owner]
  BE --> BE2[BE-002 appointment contract]
  BE2 --> FE2[FE-002 patient controls]
  FE2 --> INT1[INT-001 appointment E2E]
  INT1 --> INT2[INT-002 clinical handoff]
  A --> EXT[Approved external integration tasks]
  INT2 --> OPS[OPS-001 and release checks]
  EXT --> OPS
```

The first-release scope, database access and synthetic fixture strategy require operator approval. QA tasks need explicit test-environment authorization; source tests alone do not satisfy phase exits. See [integration tracker](INTEGRATION_TRACKER.md), [security](SECURITY_AND_CLINICAL_SAFETY.md), and [test evidence](TEST_RESULTS.md).
