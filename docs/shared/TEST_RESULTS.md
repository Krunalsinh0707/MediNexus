# Test and verification register

Purpose: authoritative evidence ledger; prevent source presence or historical claims from being mistaken for current verification. Owner: QA coordinator, with each implementing agent entering its runs. Updated: 2026-11-28. Source: [backend tests](../../backend/tests), [frontend package scripts](../../frontend/package.json), [integration harness](../../backend/tests/integration_harness.py), [disposable lab harness](../../backend/tests/disposable_lab_harness.py). Related: [status](PROJECT_STATUS.md), [tasks](REMAINING_TASKS.md), [safety](SECURITY_AND_CLINICAL_SAFETY.md). Verification: no application tests were run for DOC-001.

## Baseline evidence

| Run ID | Date | Task | Agent | Command / environment | Scope | Passed / failed / skipped | Result | Evidence / limitation / follow-up |
|---|---|---|---|---|---|---|---|---|
| DOC-001-SOURCE | 2026-11-28 | DOC-001 | Codex | Source inspection and static documentation checks only | Repository docs/source | N/A | SOURCE_INSPECTED | No test runner, database, browser or deployment invoked; all runtime outcomes NOT_VERIFIED. |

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
