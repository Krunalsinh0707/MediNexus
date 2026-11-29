# Development roadmap

Purpose: order work by dependency without inventing dates. Owner: project coordinator. Updated: 2026-11-28. Source: [task register](REMAINING_TASKS.md), [module status](PROJECT_STATUS.md), [current application](../../backend/src/api.py). Related: [tasks](REMAINING_TASKS.md), [decisions](ARCHITECTURE_DECISIONS.md). Verification: proposed plan from source; no implementation/test run for DOC-001.

| Phase | Objective and task IDs | Agents / parallelism | Entry → exit and proof | Risk / release blocker |
|---|---|---|---|---|
| 0. Documentation/protection | DOC-001, DOC-002 (`cdf18e1`), DOC-003, ARCH-001 initial scope | Coordinator; agents inspect own trees | Current source and Git baseline → 21 linked docs committed (`cdf18e1`) and reconciled (`DOC-003`), reviewed scope decisions | Concurrent docs changes, stale assumptions |
| 1. Safety/transactions | FE-001 (`UNIT_VERIFIED`), BE-001 (`UNIT_VERIFIED`), FE-003 (`NOT_STARTED`), DB-002, QA-009, QA-010, QA-001 | FE-003 immediate next (Antigravity); Git checkpoint/backup, DB-002, QA-009, QA-010 follow | Source-confirmed defects → `FE-001`/`BE-001` unit-verified; Phase 1 **not complete** until `FE-003`, `DB-002`, `QA-009`, and `QA-010` verify sibling dashboards, persisted DB transactions, and live browser/API behavior | Sibling dashboard fabrication (`FE-003`); unverified persisted DB atomicity (`QA-009`) and live browser display (`QA-010`) |
| 2. Appointments | BE-002 → FE-002 → INT-001 | Backend contract precedes frontend; independent UI design may start early | Stable appointment contract → booking/cancel/reschedule and linked-encounter/409 E2E proof | Concurrency and stale status |
| 3. Core clinical integration | INT-002, QA-002, QA-003, DB-001 | Lab/radiology verification can proceed separately after fixture and schema approval | Registered synthetic patient → visit/order/specialist result/reader, revision and rollback proof | Patient privacy, migration drift |
| 4. Departments | QA-004 through QA-008 | Independent module QA may run in parallel on isolated fixtures; cross-module handoffs sequential | Approved staff/department setup → inpatient, nursing, inventory, workforce, finance, reports verified | Bed/stock races, role leakage, manual finance claims |
| 5. External integrations | BE-003, BE-004, INT-003 through INT-005 | Only after ARCH-001 approves first-release scope and interface contracts | Approved gateway design → atomic inventory/dispense, range/PACS/payment/insurer behavior where required | External effects cannot be rolled back by ORM alone; pharmacy remains disabled |
| 6. Release verification | OPS-001, DB-001, remaining QA/INT/SEC work | Coordinator gates deployment; agents verify owned modules | All in-scope tasks have evidence → isolated E2E, backup/restore, migration, monitoring, security, operational sign-off | No release claim from source/mock results |

```mermaid
flowchart LR
  DOC[DOC-001/002/003] --> A[ARCH-001 release scope]
  DOC --> FE[FE-001 UNIT_VERIFIED]
  FE --> FE3[FE-003 sibling dashboards]
  FE3 --> QA10[QA-010 browser/API E2E]
  DOC --> BE[BE-001 UNIT_VERIFIED]
  BE --> DB2[DB-002 disposable PG]
  DB2 --> QA9[QA-009 persisted tx proof]
  BE --> BE2[BE-002 appointment contract]
  BE2 --> FE2[FE-002 patient controls]
  FE2 --> INT1[INT-001 appointment E2E]
  INT1 --> INT2[INT-002 clinical handoff]
  A --> EXT[Approved external integration tasks]
  INT2 --> OPS[OPS-001 and release checks]
  EXT --> OPS
```

The first-release scope, database access and synthetic fixture strategy require operator approval. QA tasks need explicit test-environment authorization; source tests alone do not satisfy phase exits. See [integration tracker](INTEGRATION_TRACKER.md), [security](SECURITY_AND_CLINICAL_SAFETY.md), and [test evidence](TEST_RESULTS.md).
