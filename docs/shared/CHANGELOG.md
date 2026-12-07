# Coordinated development changelog

2026-12-07 - CLOUD-004: Added Linux disposable profile/protected-artifact modules, isolated single-phase fixture CLI, offline safety tests and Linux runbook; extended shared fixture/harness/verifier paths while preserving Windows restrictions. Final offline selection 238 passed, 17 persisted skipped. Updated task/status/handoff/security/decision/evidence records. No live DB/Docker action, migration, provisioning, frontend/application feature change, service restart or push. CLOUD-005 and credential rotation remain pending; SEC-001 and INT-001B.2B/C are not resolved.

2026-12-07 - INT-001B.2A.R: Reconciled the approved operator-run disposable appointment fixture lifecycle as INTEGRATION_VERIFIED for that scope. Read-only protected inspection confirmed the cleaned v2 manifest and PostgreSQL startup/shutdown log markers; operator-reported provision, independent verification, scoped cleanup, post-cleanup schema/privilege/session checks and shutdown results are recorded in TEST_RESULTS. The earlier RAM preflight was a safe no-mutation stop. INT-001B.2B and INT-001B.2C and browser/API/CDP remain NOT_STARTED/NOT_VERIFIED. Documentation only; no live repeat, source change, commit, or push.

Finalized protected source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-final-20261206-233443/ (15 source files plus manifest and recovery note). Original checkpoint-008-20261206-231754 backup remains unchanged.

2026-12-06 - INT-001B.1B.3 / CHECKPOINT-008R3: CHECKPOINT-008 and CHECKPOINT-008R stopped on lifecycle findings; CHECKPOINT-008R2 passed those reviews and created backend commit 28ac2fb3 plus an initial protected backup, then stopped on staged CLI redaction. Replaced argument-dependent parser error and raw CLI exception output with fixed allowlisted classifications; added synthetic sentinel subprocess and serializer tests. Combined frontend offline selection 41/41 passed. Separate finalized source-only backup and remaining scoped frontend/documentation commits complete this checkpoint. Live CDP, Chrome and fixture lifecycle remain unverified.

CHECKPOINT-008R2 (2026-12-06): The original CHECKPOINT-008 and CHECKPOINT-008R stopped during review before backup/staging/commit. INT-001B.1B.1 bounded the active CDP lifecycle; INT-001B.1B.2 corrected cumulative cleanup timing and late connecting-socket disposal. CHECKPOINT-008R2 passed lifecycle review but stopped on staged CLI redaction; INT-001B.1B.3 corrected it. Protected 15-file source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-20261206-231754/ (manifest hashes refreshed after documentation finalization). Backend commit 28ac2fb3 and corrected frontend commit 2ff8bc8 are complete; this documentation commit completes CHECKPOINT-008R3; no push, database connection, browser/CDP run, service startup, migration or fixture action. INT-001B.1/1A/1B/1B.1/1B.2 are offline completed/UNIT_VERIFIED only. Actual CDP/Chrome behavior and appointment fixture provision/cleanup remain NOT_VERIFIED. INT-001B.2 and proposed INT-001B.2A are NOT_STARTED; INT-001 overall remains open. BE-008, dialog focus trapping, QA-010B, DB-001 historical/deployed proof and SEC-001 remain outstanding.

## 2026-12-06 — INT-001B.1B.2 — Shared cleanup deadline and late socket correction

Corrected two `CHECKPOINT-008R` review defects in `frontend/test_tools/int001b_appointment_response_loss.js` and `.test.js`: recomputed remaining budget against one absolute `cleanupDeadlineAt` (`2000 ms` total including `250 ms` drain) before every sequential `Fetch.continueRequest` and `Fetch.disable` (halting new awaited commands at `0 ms` with truthful `cleanup_uncertain_*`), and added `abandonConnectingSocket` minimal late-disposal listeners until terminal close when initial `close()` throws or leaves `readyState !== 3`. Offline verification: `39/39` bounded Node tests (`18` controller tests covering all new and prior cases + `8` `qa010a2` + `13` `FE-002A`), ESLint `0 errors/0 warnings`, Vite `3,151` modules, `0` bundle hits. `INT-001B.1B.2` is `UNIT_VERIFIED` offline; `CHECKPOINT-008R2` fresh review required; actual Chrome behavior and `INT-001B.2` remain `NOT_STARTED`/`NOT_VERIFIED`; `BE-008` and modal `Tab` focus trapping remain open.

## 2026-12-06 — INT-001B.1B.1 — Bounded CDP lifecycle correction

Corrected `INT-001B.1B` appointment response-loss controller (`frontend/test_tools/int001b_appointment_response_loss.js`, `_cli.js`, `.test.js`) and documentation after `CHECKPOINT-008` stopped during review before backup/staging/commit. Replaced unbounded DevTools target discovery (`fetchFn` + `response.json()`), unbounded WebSocket handshakes (`openBoundedSocket`), post-enablement timeout start, and unverified Chrome disconnect-release assertions with a single shared `config.timeoutMs` active deadline + `2000 ms` cleanup grace (`250 ms` drain grace; `timeoutMs + 2000 ms` max total), paused-ID retention on non-matching continuation failure, truthful `disarmResult` outcomes (`not_armed`, `disarmed_and_disabled`, `cleanup_uncertain_*`), and explicit `NOT_VERIFIED` disconnect documentation. Latest offline verification: `37/37` bounded Node tests (`16` controller tests covering all 23 lifecycle cases + `8` `qa010a2` + `13` `FE-002A`), ESLint `0 errors/0 warnings`, Vite build `3,151` modules, `0` bundle hits. Restored `INT-001B.1B` to `UNIT_VERIFIED` offline (`INT-001B.1B.1` `UNIT_VERIFIED`); `CHECKPOINT-008` requires a fresh review; `INT-001B.2` remains `NOT_STARTED`/`NOT_VERIFIED`; `BE-008` and modal `Tab` focus trapping remain open.

## 2026-12-06 — INT-001B.1B — Appointment response-loss test controller

Added standalone test-only appointment CDP response-loss controller under `frontend/test_tools/` (`int001b_appointment_response_loss.js`, `int001b_appointment_response_loss_cli.js`, `int001b_appointment_response_loss.test.js`), strictly outside `frontend/src/` and excluded from production Vite bundles. Implemented explicit `--arm --authorize-synthetic-test`, exact `cancel`/`reschedule` route + positive appointment ID matching without `Idempotency-Key` assumptions, one-shot `response_loss`/`timeout`/`malformed_200`/`server_500`/`server_503` modes, concurrent-event guard, paused-request cleanup, and redacted metadata output. Bounded offline tests (`31/31`), targeted ESLint (`0 errors/0 warnings`), Vite build (`3,151` modules), and bundle isolation (`0` hits) passed. Updated `INT001B_BROWSER_API_PLAN.md` and shared docs while preserving all inherited `INT-001B.1A` changes. Actual CDP interception, fixture provisioning, and `INT-001B.2` remain `NOT_STARTED`/`NOT_VERIFIED`; dialog `Tab` focus trapping and `BE-008` remain open.

2026-12-06 - INT-001B.1A: Added explicit appointment browser fixture profile, strict v2 manifest, deterministic synthetic appointments/inactive doctor/linked encounter, encounter-aware ownership and cleanup, and redacted appointment side-effect summaries. Isolated unit/harness selection passed; live fixture and browser verification remain unstarted. Registered separate INT-001B.1B frontend controller and outstanding dialog focus trapping. Preserved inherited documentation changes.


## 2026-12-06 — INT-001B.1 — Appointment browser/API integration preparation

Prepared [INT-001B plan](INT001B_BROWSER_API_PLAN.md) offline on clean `main` HEAD `7cdaddb1d042da10cfe837edd939c379ca9acec0`. Documented browser/API verification matrix A–H, disposable `15432` PostgreSQL safety gates, 8 GB RAM execution plan (`1,272 MiB` measured free RAM; Chrome/Edge available, no Playwright/Selenium), `qa010b_browser_fixture.py` reuse/extension gaps (`encounters`, restricted `Doctor 2`, redacted notification/audit summaries), and adapted one-shot appointment CDP fault-controller design. Updated only authorized shared docs (`REMAINING_TASKS.md`, `PROJECT_STATUS.md`, `INTEGRATION_TRACKER.md`, `TEST_RESULTS.md`, `FRONTEND_HANDOFF.md`, `KNOWN_ISSUES.md`, `SESSION_CONTEXT.md`, `CHANGELOG.md`). No production source change, DB connection, service startup, browser run, stage, commit, or push. INT-001B.2 remains NOT_STARTED/NOT_VERIFIED; INT-001 overall open; BE-008 NOT_STARTED.

## 2026-12-06 — CHECKPOINT-007 — Protected INT-001A local checkpoint

Reviewed the exact 11-file persisted appointment scope and prior isolated/live evidence. Created restricted source-only backup `D:/BACKUPS/MediNexus/checkpoint-007-20261206-215216/` with manifest, hashes, sizes and recovery note; made scoped local test/document commits. No application/database/browser test rerun or push. INT-001A remains integration verified only for tested disposable PostgreSQL; the original wrapper's blank pytest exit and offline-only correction remain documented. INT-001B.1 is next preparation; INT-001B.2, BE-008, QA-010B, DB-001 historical/deployed proof and SEC-001 remain outstanding.

## 2026-12-06 — INT-001A.3 — Persisted evidence and wrapper reconciliation

Reviewed protected logs confirming 17 persisted appointment cases passed. Reconciled operator-reported independent zero-row/schema/privilege checks and clean shutdown. Reproduced blank `Start-Process` exit property with harmless children; corrected protected manual sheet to capture a direct .NET Process exit code without changing test behavior or rerunning PostgreSQL. INT-001A integration verified only for the disposable scope; browser and BE-008 remain open.

## 2026-12-04 — INT-001A.2C — Credential configuration diagnosis

Recorded successful operator startup/admin schema preflight and test-role `no password supplied` stop. Corrected the protected outside-repository manual sheet to select passfiles by role and require an explicit 17-pass pytest summary. No database connection or test was run in this diagnosis; live appointment verification remains blocked.

## 2026-12-04 — INT-001A.2R — Read-only preflight recovery

Confirmed sandbox-account directory denial, operator-context offline cluster identity/shutdown, and protected test-passfile metadata. RAM remained below the 1 GiB runbook gate. No database connection, startup, tests or source changes; live verification remains pending.

## 2026-12-04 — INT-001A.2 — Live preflight stopped

Measured 904 MiB available RAM against the 1 GiB runbook gate and stopped before database startup. This shell could not read the dedicated cluster directory and had no protected passfile path. No PostgreSQL connection, persisted test, cleanup, shutdown or application source change occurred. INT-001A remains NOT_VERIFIED; INT-001B/BE-008/QA-010B and SEC-001 retain their prior open statuses.

## 2026-12-04 — INT-001A.1 — Persisted appointment test preparation

Added opt-in, exact-target appointment integration tests and a future guarded execution runbook. Covered cancellation, rescheduling, conflict/rollback, linked encounters, commit failures, ambiguous acknowledgement and transaction races. Offline collection/regressions passed; persisted cases skipped. No database, service, frontend or production route change. INT-001A.1 UNIT_VERIFIED offline; INT-001A.2/INT-001B, BE-008, QA-010B and SEC-001 remain open as recorded in REMAINING_TASKS.

## 2026-12-04 — CHECKPOINT-006 — Protected appointment source backup and local commits

Verified 25-file authorized inventory and empty index at `main` baseline `0a033ca2f62248a3fc9b46ce1cbaa1555168e81d`. Created restricted source-only backup `D:/BACKUPS/MediNexus/checkpoint-006-20261204-160127/` and verified file counts, sizes, SHA-256, exclusions and recovery instructions. Committed backend `61fb0d3` (2 files) and frontend `bc29c1d` (12 files); this documentation commit records status and reviewed evidence. No app tests were rerun, no live service/database/browser was used, and no push occurred. INT-001A/B remain NOT_STARTED; QA-010B remains NOT_STARTED/NOT_READY; BE-008 is accepted as a P1 follow-up after initial INT-001 verification, NOT_STARTED; SEC-001 remains open.

## 2026-12-04 — FE-002A — Appointment contract alignment and recovery safety

- **Change:** Verified BE-002A `doctor_id` alignment in `GET /appointments/my` (preserving fail-closed missing/invalid `doctor_id` handling without name matching and keeping independent cancellation); removed acknowledgement-only unlocking (`acknowledgeDifferingOutcome` in `appointmentManagementStore.js` and `Acknowledge & unlock actions` / `onAcknowledgeDiffering` in `AppointmentCard.jsx` and `Appointments.jsx`) plus removed non-functional orphan alert dismissal (`Appointments.jsx`); retained conflicting-mutation restrictions across `UNRESOLVED`, `CHECKING`, `OBSERVED_DIFFERING`, `MISSING`, `REFRESH_FAILED`, and mutable `RESCHEDULE OBSERVED_MATCHING` (`appointmentManagementModel.js`, allowing banner dismissal only for terminal `CANCEL OBSERVED_MATCHING` with `!can_cancel && !can_reschedule`); hoisted appointment store into account-scoped in-memory `AppointmentManagementProvider` (`AppointmentManagementContext.jsx`, `useAppointmentManagement.js`, `App.jsx`) for SPA navigation continuity and logout/role-switch/account-switch clearing without browser storage or clinical-chat changes; extended `appointmentManagement.test.js` (`13/13`) and documented proposed `BE-008` idempotency/reconciliation follow-up.
- **Test results:** `13/13` appointment tests (`node --test`) and `58/58` combined 9-file suite (`2419.5831ms`), `npm.cmd --prefix frontend run build` (`3151` modules, `8.91s`), targeted ESLint (`0 errors/0 warnings` across 11 files; `App.jsx` retains only pre-existing line-58 `useLayout` error). Live `INT-001` pending; `QA-010B` `NOT_STARTED`/`NOT_READY`.

## 2026-12-04 — BE-002A — Patient appointment-list doctor ID

Added the appointment record's `doctor_id` to each `GET /appointments/my` row. Extended offline route tests for HTTP serialization, ownership scope, existing fields/eligibility, availability path compatibility and absent/invalid doctor references. Backend regression: 94 passed, 16 warnings. Corrected the FE-002 contract blocker in source; FE-002A aligned frontend compatibility and safety offline. No frontend, migration, database, service, stage, commit or push; INT-001 remains pending and QA-010B NOT_STARTED/NOT_READY.

## 2026-12-04 — FE-002 — Direct patient appointment cancellation and rescheduling UI

- **Change:** Implemented direct patient appointment cancellation and rescheduling controls in `Appointments.jsx` using `hospitalService.js` (`createHospitalService`, empty-body `POST /appointments/{id}/cancel`, minimal `{appointment_date, time_slot}` `POST /appointments/{id}/reschedule`), pure model `appointmentManagementModel.js`, in-memory store `appointmentManagementStore.js`, and accessible components `AppointmentDateSlotFields.jsx`, `CancelAppointmentModal.jsx`, `RescheduleAppointmentModal.jsx`, and `AppointmentCard.jsx`. Enforced fail-closed backend eligibility (`can_cancel`, `can_reschedule`, `eligibility_reason`, valid positive integer `doctor_id`), fixed-doctor rescheduling with shared canonical availability picker and UTC-safe `YYYY-MM-DD` date handling, BE-002 `400`/`401`/`403`/`404`/`409`/`422`/`503` conflict/error recovery, in-memory uncertain-outcome tracking + `Check appointment status` (`GET /appointments/my`) reconciliation (no auto-retry, no browser storage persistence), synchronous duplicate-submission locking, out-of-order availability/list suppression, and logout/account-switch clearing. (Superseded/hardened by FE-002A after BE-002A resolved `GET /appointments/my` `doctor_id`.)
- **Test results:** `FE-002-UNIT` (`9/9` FE-002 tests in `appointmentManagement.test.js`, `54/54` combined frontend selection in 1391.94ms), `FE-002-BUILD` (`vite build`: 3149 modules in 6.03s), `FE-002-LINT` (`0 errors/0 warnings` across 9 FE-002 files), `FE-002-HYGIENE` (`git diff --check`, 0 trailing-whitespace hits on 7 new files, `check_tracked_uploads.py` pass).
- **Limitations:** Pure JS/mocked tests only (no DOM test runner in `package.json`), delayed direct requests lack persistent idempotency keys (`BE-008` proposed), in-memory state clears on page refresh/tab closure, and live persisted/browser verification remain pending `INT-001` (`QA-010B` remains `NOT_STARTED`/`NOT_READY`).

## 2026-12-04 — BE-002 — Direct patient appointment API

Added authenticated patient cancellation and rescheduling routes using existing appointment rules, a single request-owned transaction, server-derived notification recipients and direct cancellation audit. Added list eligibility fields, focused offline route/service tests, API contract and FE-002 handoff. The selected regression passed 90 tests with 16 warnings. No database, service, migration, frontend source, commit or push. BE-002 UNIT_VERIFIED offline; INT-001 persisted/browser checks remain. QA-010B remains NOT_STARTED/NOT_READY.

## 2026-12-04 — CHECKPOINT-005 — Protected source backup and local commits

Created protected source-only backup `D:/BACKUPS/MediNexus/checkpoint-005-20261204-110201/` for 40 reviewed changed files with manifest, recovery instructions, size/SHA-256 verification and restricted ACLs. Local commits: `8c48da2` FE-006/FE-006A, `ff66b2a` BE-007, `712e700` QA-010A.1, `9a88195` QA-010A.2; this documentation update is the fifth group. Excluded Git history, clinical uploads, credentials and runtime artifacts. Prior test evidence was reviewed without rerun; no service, database, migration or push. Next sequence: BE-002 → FE-002 → CHECKPOINT-006 → deferred QA-010B/INT-001 when prerequisites permit. QA-010B remains required and NOT_READY; SEC-001 remains open.

## 2026-12-04 — QA-010A.2 — One-shot browser response-loss tooling

Added an explicitly armed, local-only CDP controller and offline synthetic tests for one successful patient-chat response loss. Documented page/drawer operator steps, independent effect checks and cleanup. No production source, service, browser, database, migration, commit or push changed. QA-010A.2 UNIT_VERIFIED offline; QA-010B remains NOT_STARTED/NOT_READY.

## 2026-12-04 — QA-010A.1 — Guarded browser fixture tooling

Added exact-target, opt-in synthetic fixture provision/read-only verify/scoped cleanup CLI and isolated safety tests. Updated QA-010A plan with commands, manifest handling and ambiguous-commit recovery. Offline UNIT_VERIFIED only; QA-010B remains NOT_READY. No application behavior, frontend source, database, service, migration, commit or push changed.

## 2026-12-04 — QA-010A — Low-memory browser/API preparation

Added source-backed offline assessment and [gated QA-010B plan](QA010A_BROWSER_API_PLAN.md): exact disposable target, process-only backend/frontend configuration, synthetic fixture/cleanup design, browser cases A–P, and simulated response-loss boundary. Registered QA-010A completed as preparation and QA-010B NOT_STARTED/NOT_READY. No live service, database, browser test, source change, commit or push.

## 2026-12-04 — FE-006A — Frontend patient chatbot recovery safety review

- **Change:** Completed targeted safety review and hardening across `frontend/src/clinicalChat/*`, `ClinicalChatOperationContext.jsx`, `AuthContext.jsx`, `ChatOperationBanner.jsx`, `PatientChatPage.jsx`, `ChatbotDrawer.jsx`, and `App.jsx`. Preserved >24h unresolved metadata with advisory notice; separated bounded 5-attempt automatic `WAITING_COMPLETION` polling from manual status checks (`Retry-After` + 2s cooldown); added `OPERATION_STATUS.RECOVERY_UNAVAILABLE` for HTTP 503 replay/snapshot errors and blocked silent duplicates on `409 IDEMPOTENCY_KEY_REUSED`; enabled same-account logout recovery of the strict 6-field nonclinical metadata while wiping in-memory clinical state and purging cross-account/non-patient metadata; added stale `loadConversations`/`loadConversationMessages`/late-POST sequence guards; enforced `requireIdempotencyKey: true` on patient store writes; fixed 2 pre-existing `motion` `no-unused-vars` lint errors (`App.jsx`, `ChatbotDrawer.jsx`).
- **Tests:** `FE-006A-UNIT` (`37/37` Node tests passed: 16 FE-006/FE-006A + 21 regressions), `FE-006A-BUILD` (`vite build`: 3143 modules passed), `FE-006A-LINT` (`0 errors/0 warnings` on 18 clinical-chat files; 2 pre-existing `react-refresh/only-export-components` errors remain in `App.jsx`/`AuthContext.jsx`), `git diff --check` (pass), trailing-whitespace scan (`0` hits), `check_tracked_uploads.py` (pass).
- **Limitations:** Pure JS/mocked HTTP & storage tests only; live browser/API E2E (`QA-010`) remains `NOT_STARTED`; per-tab `sessionStorage` is deleted on session/tab closure and does not coordinate across tabs.

## 2026-12-04 — BE-007 — Clinical chat CORS compatibility

Added `Idempotency-Key` to the explicit backend CORS request-header allowlist and exposed `Idempotency-Replayed`/`Retry-After`. Added isolated actual-app preflight, header-exposure, auth, and restriction tests. BE-007 UNIT_VERIFIED; live browser QA-010 remains open. No frontend, database, migration, or clinical transaction change.

## 2026-12-03 — FE-006 — Patient chatbot idempotency and reconciliation UI

- **Change:** Integrated BE-006 patient chat idempotency and reconciliation across `PatientChatPage.jsx`, `ChatbotDrawer.jsx`, and `clinicalChatService.js` using shared operation state (`ClinicalChatOperationContext.jsx`, `frontend/src/clinicalChat/*`). Added cryptographically secure canonical lowercase UUIDv4 key generation, duplicate-submission guards across page/drawer/remounts, uncertain-outcome classification (`"Your request may already have been completed. Check its status before submitting another request."`), same-key retry with frozen in-memory payload, bounded `GET /clinical-chat/operations/{operation_type}/{key}` reconciliation respecting `Retry-After`, ID-based deduplication, strict 6-field nonclinical `sessionStorage` metadata persistence, and logout/account-switch isolation (`AuthContext.jsx`).
- **Affected files:** `frontend/src/clinicalChat/{chatIdempotencyKey,chatOperationStorage,chatDeduplication,chatOperationModel,chatOperationStore,chatIdempotency.test}.js`, `frontend/src/services/{api,clinicalChatService}.js`, `frontend/src/context/{AuthContext.jsx,ClinicalChatOperationContext.jsx,useClinicalChatOperations.js}`, `frontend/src/App.jsx`, `frontend/src/pages/patient/PatientChatPage.jsx`, `frontend/src/components/Chatbot/{ChatbotDrawer,ChatOperationBanner,ChatWindow,ChatInput,ChatMessage,SuggestedQuestions,ChatHistoryPanel}.jsx`, and `docs/shared/*`.
- **API / database changes:** None (frontend-only). Documented cross-origin CORS blocker in `backend/src/api.py:136-144` (`Idempotency-Key` missing from `ALLOWED_CORS_HEADERS`; `expose_headers` missing for `Idempotency-Replayed` and `Retry-After`).
- **Test results:** `FE-006-UNIT` (`node --test`: 32/32 passed including 11 new FE-006 tests and 21 existing frontend regressions), `FE-006-BUILD` (`vite build`: 3143 modules passed in 5.17s), `FE-006-LINT` (0 errors/0 warnings on 17 FE-006 files), `git diff --check` (pass), new-file trailing-whitespace check (0 hits), `check_tracked_uploads.py` (pass).
- **Limitations:** Pure JS/mocked HTTP & storage tests only; live browser/API E2E (`QA-010`) and multi-tab coordination remain unverified.

## 2026-12-03 — CHECKPOINT-004 — Protected source backup and local commit review

Created restricted source-only backup `D:/BACKUPS/MediNexus/checkpoint-004-20261203-182728/`, with 33 reviewed changed files, verified sizes and SHA-256 hashes, manifest and recovery instructions. Grouped BE-006, DB-003, QA-009 and shared records for explicit local commits; exact hashes are in the final execution report. Clinical uploads, Git objects, private credentials and runtime data are excluded. Existing test evidence was reviewed without rerunning tests or accessing PostgreSQL. FE-006 remains NOT_STARTED; SEC-001 remains IN_PROGRESS and public publication remains gated.

## 2026-12-03 — QA-009D.2 — Final persisted backend gap verification

On the exact approved disposable PostgreSQL cluster, ran only the three prepared restricted-role cases: real operation-row constraint failure with atomic rollback/same-key retry, equivalent accepted creation replay, and committed patient-message JSONB snapshot/replay/GET checks. All three passed; independent admin/test-role verification before and after found 104 tables, 1,081 columns, zero rows at `d3e4f5a6b7c8`. Original 13 did not require rerun. Fast-stopped the cluster; isolated selection passed 193 with 20 persisted skipped. Updated backend acceptance matrix, contract, status, safety and FE-006 handoff. BE-006/QA-009 INTEGRATION_VERIFIED for tested disposable backend scope only. No production feature, migration, frontend source, stage, commit or push.

## 2026-12-03 — QA-009D.1 — Isolated regression and coverage preparation

Corrected obsolete appointment test fixtures and query mocks without changing production behavior; 5/5 rules tests and the repeated isolated selection passed (193 passed, 20 persisted skipped). Added isolated operation-flush rollback/retry, canonicalization and patient-safe snapshot tests. Prepared three opt-in persisted cases for QA-009D.2; did not execute them or connect to PostgreSQL. Reconciled QA-009C acceptance coverage and documented the legacy missing-doctor 404 versus current 409 response, nested snapshot limits and genuine transport limitation. Database remained stopped; no migration, frontend edit, stage, commit or push.

## 2026-12-03 — QA-009C — Persisted patient chat verification

Added opt-in restricted-role PostgreSQL integration suite for keyed creation/message replay, actor and HMAC safety, advisory-lock overlap/timeout, competing appointment keys, precommit rollback, postcommit acknowledgment faults and reconciliation. Thirteen cases passed on the exact disposable cluster; independent cleanup left 104 tables empty at `d3e4f5a6b7c8`, and the cluster was shut down. Isolated set: 187 passed, 17 skipped, two existing appointment-rule fixture failures. Updated task, contract, handoff, safety and test records. BE-006/QA-009 stay IN_PROGRESS pending remaining coverage and regression disposition. No production feature edit, frontend edit, migration, stage, commit or push.

## 2026-12-03 — DB-003B — Disposable operation migration

Reverified exact cluster and empty `c0d1e2f3a4b5` baseline, reused the protected checkpoint, and executed one corrected guarded owner-role Alembic upgrade. Independent connections proved committed `d3e4f5a6b7c8`, 104 tables/1,081 columns, zero rows, operation constraints/indexes and restricted grants. Updated the disposable harness revision and critical checks; live read-only preflight and 200 isolated tests passed. Fast-stopped the disposable cluster. No QA-009C, frontend change, restore, stage, commit or push.

## 2026-12-03 — DB-003A — Alembic transaction boundary

Changed only the DB-003 opt-in online migration path to own one transaction around exact-target guard and Alembic execution. Added real local SQLAlchemy/Alembic transaction regressions, including the former rollback-on-close behavior. Fifteen focused and 198 isolated tests passed; offline SQL and metadata checks passed. Existing checkpoint reverified read-only. PostgreSQL remained stopped; no retry, restore, stage, commit or push. DB-003B migration retry needs separate authorization.

## 2026-12-03 — DB-003 — Stopped migration verification

Added a scoped exact-identity Alembic guard, offline guard tests and read-only schema verifier. Verified the approved disposable baseline and private recovery checkpoint. One owner-role Alembic attempt printed upgrade but left installed revision/schema unchanged; stopped without retry or restore. Recorded the transaction-boundary defect and controlled cluster shutdown. Harness revision unchanged; no QA-009C, frontend edit, stage, commit or push.

## 2026-12-03 — BE-006B — Patient chat idempotency backend

Added a completed-operation model and migration `d3e4f5a6b7c8`, versioned HMAC config, transaction-scoped advisory lock coordination, keyed patient write/replay and authenticated GET reconciliation. Refactored keyed conversation creation to snapshot a validated response before the single commit; preserved unkeyed and clinician behavior. Added focused synthetic tests and shared API/schema/handoff/task records. Isolated suite: 198 passed, four persisted skipped; offline Alembic head and metadata compiled. No database connection or migration. Installed schema, real locks, persisted replay and frontend integration remain unverified. No stage, commit or push.

## 2026-12-03 — SEC-001B — Clinical upload containment

Removed four `backend/uploads/` paths from the current index with `--cached`, preserving ignored working copies. Restricted two CHECKPOINT-002 backup trees to operator/SYSTEM/Administrators and verified descendant ACLs, file hashes and Git blobs. Added a tracked-upload guard and 12 path-only tests; 24 focused tests passed with a synthetic signing key. Operator reports public samples with no identifiers observed and public GitHub visibility; provenance, licensing and remote availability remain unresolved. No history rewrite, push or database operation.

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

## DB-002B.2 — 2026-11-30

Initialization succeeded; startup failed with socket bind permission denied at 127.0.0.1:55432. Cluster preserved and shut down; offline system ID 7713911594975124980. No database connection or application resources created. See TEST_RESULTS for identity, configuration, resource and diagnostic evidence. DB-002 remains in progress; DB-001/QA-009 unverified. Diagnosis and targeted retry require operator approval.

DB-002B.2 recovery (2026-11-30): Windows exclusion 55376–55475 explained the failed 55432 bind. One approved retry succeeded at 127.0.0.1:15432. Connected identity matched offline system ID 7713911594975124980 and D:/MediNexus-TestDB/db002/pgdata; maintenance role only, SCRAM and requested memory/durability settings verified. 97 mock tests passed. Cluster left idle; no application resources created. See TEST_RESULTS for evidence. DB-002 in progress; DB-001/QA-009 unverified. Application database/role creation needs separate approval.
DB-002B.3 (2026-11-30): exact preflight matched cluster 7713911594975124980 at 127.0.0.1:15432, dedicated data directory, PostgreSQL 18.6 and SCRAM. Created only medinexus_db002_owner and medinexus_db002_test (LOGIN, no superuser/CREATEDB/CREATEROLE/replication/BYPASSRLS; test membership count 0) and medinexus_lab_disposable_test owned by owner. Revoked database PUBLIC access and granted test CONNECT. Schema grant/default-privilege step stopped before mutation because maintenance pgpass lacked a line for the new database. Read-only checks: owner and test connect; public schema still grants PUBLIC USAGE, test has no CREATE; zero public relations and zero owner default ACL entries. Credentials stored outside Git in restricted private files. Preserve partial state; no automatic retry/drop. DB-002 IN_PROGRESS; DB-001/QA-009 unverified. Next approval: complete scoped schema privilege/default ACL configuration after adding a private maintenance passfile entry. No bootstrap, migration, synthetic records or persisted tests.
DB-002B.3 completion attempt (2026-11-30): Added only the exact maintenance pgpass entry for medinexus_lab_disposable_test; original entry preserved, no wildcard, private ACL grants inherited FullControl only to KRUNALSINH-PC/morik. Read-only preflight matched 127.0.0.1:15432, PostgreSQL 18.6, data directory D:/MediNexus-TestDB/db002/pgdata and approved offline/connected system ID 7713911594975124980. Owner/test connections work; roles retain least-privilege attributes and no test memberships. Zero public objects/default ACLs. Permission work stopped before mutation: both owner and test role receive InsufficientPrivilege for current_setting('data_directory'), which disposable_lab_harness.verify_identity requires. Granting broad pg_read_all_settings would conflict with the requested least privilege. Existing database-level PUBLIC revocation and test CONNECT remain; public schema still grants PUBLIC USAGE. No schema grants/default privileges/bootstrap/tests. Resolve the identity-check contract under separate review before resuming.
DB-002 identity review (2026-11-30): restricted test role can read cluster system ID directly but cannot read data_directory; PostgreSQL 18 parameter grants offer SET/ALTER SYSTEM, not narrow read. Selected proposed security-definer function exposes only data_directory to the test role, with explicit owner, search path and ACL checks; creating it needs separate approval. Harness now calls it on each restricted connection and compares fixed path plus direct system ID. 99 mock tests passed; live read-only preflight confirmed approved cluster ID/path and helper absent. Pending schema grants/default privileges remain untouched; DB-002 IN_PROGRESS, DB-001/QA-009 unverified.

DB-002B.3 final (2026-11-30): Installed protected maintenance-owned db002_identity.data_directory() helper with restricted ACL, completed public schema/default privilege configuration, and verified restricted live identity plus catalog ACLs. No application schema or records. Mock regression: 99/99 passed. Bootstrap and persisted tests remain pending separate approval.

DB-002B.4 (2026-12-03): Source review found that the fresh bootstrap empty-target guard rejects the approved protected identity schema/function. Stopped before database connection or mutation. Proposed narrow guard correction and regression coverage; no schema was installed.

DB-002B.4 (2026-12-03): Source review found that the fresh bootstrap empty-target guard rejects the approved protected identity schema/function. Stopped before database connection or mutation. Proposed narrow guard correction and regression coverage; no schema was installed.

DB-002B.4 correction (2026-12-03): Fresh bootstrap now permits only the verified protected identity schema/function under explicit exact-target opt-in, retaining ordinary empty-target rejection. Focused mocks: 128 passed. Approved cluster was stopped, so no live preflight or schema bootstrap occurred.

DB-002B.4 correction (2026-12-03): Fresh bootstrap now permits only the verified protected identity schema/function under explicit exact-target opt-in, retaining ordinary empty-target rejection. Focused mocks: 128 passed. Approved cluster was stopped, so no live preflight or schema bootstrap occurred.

DB-002B.4 startup preflight (2026-12-03): Read-only checks found stale running-state metadata and PID file on the approved disposable cluster, with no server or listener. Startup and bootstrap were not attempted.

DB-002B.4 startup preflight (2026-12-03): Read-only checks found stale running-state metadata and PID file on the approved disposable cluster, with no server or listener. Startup and bootstrap were not attempted.

DB-002B.4 recovery diagnosis (2026-12-03): Read-only process inspection could not prove that ten active PostgreSQL processes are unrelated to the approved data directory. Stopped before backup, PID handling, startup or bootstrap.

DB-002B.4 recovery diagnosis (2026-12-03): Read-only process inspection could not prove that ten active PostgreSQL processes are unrelated to the approved data directory. Stopped before backup, PID handling, startup or bootstrap.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.

QA-009 persisted subset (2026-12-03): Exact disposable preflight passed at 127.0.0.1:15432, system ID 7713911594975124980, expected helper/schema/revision and 103 empty application tables. New opt-in restricted-role test module exercised real commits for initial conversation, booking, reschedule and cancellation; actual duplicate booking safe rejection; five injected precommit action/notification/audit/assistant/commit failures with independent rollback comparisons; and two-connection competing booking with the database unique index rejecting the loser. Final persisted run 3/3 passed (7.64s). Independent post-run snapshot found all 103 tables empty after scoped cleanup. Isolated mock suite 160 passed, 3 persisted tests skipped by default. Ambiguous post-commit outcome remains unverified, so QA-009 IN_PROGRESS and BE-001 persisted verification is partial. Controlled fast shutdown of only the disposable cluster succeeded; offline control state shut down. DB-001 historical migration/deployed schema NOT_VERIFIED.

QA-009B (2026-12-03): Exact-target preflight passed on cleanly restarted disposable PostgreSQL 18.6; 103 application tables empty. The new focused test calls the real Session.commit(), raises only after it returns, then observes the orchestrator's rollback-and-reraise path. Independent connection found one committed appointment, one incoming and one assistant message, one notification and one audit record, with action/commit called once. Rollback after COMMIT did not remove rows. Full persisted module 4/4 passed (7.10s); isolated mocks 160 passed, four persisted cases skipped by default. Final read-only snapshot: 103 tables empty, revision c0d1e2f3a4b5 unchanged; sequences advanced, not reset. Clean fast shutdown verified. This deterministic postcommit simulation is not a network fault; API lacks request-key/idempotency/reconciliation semantics (BE-006). QA-009 IN_PROGRESS; DB-001 historical migration/deployed schema NOT_VERIFIED.
## 2026-12-03 — CHECKPOINT-003 privacy-preserving source checkpoint

Registered SEC-001 for four tracked clinical-upload paths and potential inclusion in the prior backup. Contents and remote exposure remain unverified. Source recovery backup excludes uploads and Git objects, so complete history restoration requires the original repository or another authorized source. Local commits are reviewed separately; no database access or push in this checkpoint.
