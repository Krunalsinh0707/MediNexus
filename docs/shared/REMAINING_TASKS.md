# Remaining tasks

## BE-008-NATIVE — backend persisted scope completed (2026-12-11)

BE-008 backend is PERSISTED_VERIFIED for the specifically authorized disposable scope, superseding native-pending records below. Migration f0a1b2c3d4e5 executed once; nine native cases passed; independent admin/owner/test final 105 tables/1095 columns/zero rows and guarded identity/ACL proof passed. Initial stopped service state restored; schema retained. No application DB migration. Frontend owner must complete rejection parsing, safe manual-retry pre-write denial handling and refresh-before-unlock retention, then combined synthetic browser/API verification before FE-008 activation. [Exact correction scenarios](../../backend/docs/be008_frontend_corrections.md). Genuine transport faults, forced simultaneous slot-claim race and deployed state remain outside this native evidence. SEC-001/rotation remain separate open tasks.

## BE-008 current allocation and completion boundary (2026-12-11)

Codex/backend allocated by explicit owner request; backend offline scope IMPLEMENTATION_VERIFIED_NATIVE_PENDING, superseding the historical unassigned/not-started entry below. Dedicated appointment_operations and keyed request coordinator/reconciliation are implemented with migration f0a1b2c3d4e5 (105 tables/1095 columns expected), independent HMAC keys and historical terminal replay. Offline 135 passed; nine native cases prepared/skipped. No DB/service/migration execution. One consolidated approval is required for exact-profile disposable schema change, independent admin/owner/test checks, synthetic tests and scoped cleanup under the [reviewable execution plan](../../backend/docs/be008_appointment_reliability.md). Native proof, frontend rejection/retry/refresh follow-ups and combined integration remain open; FE-008 stays disabled, no exactly-once claim across different keys. Existing SEC-001/credential rotation remain separate open work.

## BE-ML-001/002 — secure trained research models and inference APIs

- Owner: Codex/backend. Date: 2026-12-11. Local backend research scope: `RESEARCH_INFERENCE_VERIFIED`; deployment/clinical readiness: NOT_VERIFIED.
- Completed: owner-approved ZIP and artifact verification; private external storage; exact isolated Python 3.13 ML dependencies; trusted loader; strict schema/diastolic mapping; doctor/admin role boundary; status/heart/diabetes endpoints; verified administrator metrics; actual synthetic inference, focused security/failure tests and relevant regressions.
- Remaining integration work: frontend owner narrows research roles and reviews capability activation; deployment owner supplies private Python 3.13 runtime/artifact mounts with matching nonroot UID and flock support; verify containers, browser and deployed availability before any controlled research activation. Existing Dockerfile is Python 3.11 and does not provide this worker. No approval to enable routine clinical inference exists. Diabetes raw-dataset redistribution remains uncertain.
- Task-specific technical handoff: [research_ml.md](../../backend/docs/research_ml.md). No retraining, legacy clinical linkage, database mutation or push.

## INT-REPORT-001 — Combined medical report integration (2026-12-09)

Status: PARTIALLY_VERIFIED on local `integration/report-workflow`. Contracts, frontend retrieval controls, source tests, guarded committed upload/uncorrected review, API checks and zero-row cleanup passed. Remaining: design an approved disposable-only way to verify committed corrected revisions and amendments while preserving immutable guards and zero-row baseline; obtain browser tooling for patient/doctor UI and response-loss verification; review the final local integration commit before approving any push. Do not weaken amendment immutability or operate on the application database. SEC-001 historical cleanup and administrator credential rotation remain open.


QA-BATCH-03B (2026-12-09): Backend OCR, report response alignment, private original/PDF downloads, signed initial corrections and CBC temporary cleanup are implemented and source/native rollback-scope verified. Antigravity QA-BATCH-03A must align with the documented extraction/validation states, null CBC interpretation and new retrieval routes. Live browser/service behavior, OCR quality across diverse real-world scans, and a durable committed report fixture lifecycle remain unverified. SEC-001 historical upload cleanup and administrator credential rotation remain open; no ML inference or RAG activation is authorized.

## QA-BATCH-03A — Medical report, OCR, and PDF frontend integration (`feature/frontend-report-workflow`)

- **Priority / owner / status:** P0 / Antigravity (frontend reconciled on `development/codespaces-baseline` `2c70825`) + Codex (backend handoff pending) / `UNIT_VERIFIED` offline (2026-12-09; live integration `NOT_VERIFIED`).
- **Scope:** Reconciled 17 frontend files (`OwnReportFlow.jsx`, `ReportProcessingUI.jsx`, `ReportDetailModal.jsx`, `MyReports.jsx`, `DoctorReports.jsx`, `DoctorPatientView.jsx`, `MedicalReports.jsx`, `SubmitReportModal.jsx`, `PatientDashboard.jsx`, `AIAnalysisCard.jsx`, `clinicalDisplayHelpers.js`/`.test.js`, `ReportContext.jsx`, `useReports.js`, `medicalReportsService.js`, `medicalReportWorkflow.js`/`.test.js`) with ambiguous post-transfer upload/cancel protection and zero regression to Codespaces auth/proxy/emergency/appointment changes.
- **Backend follow-ups handed off to Codex ([BACKEND_HANDOFF](BACKEND_HANDOFF.md)):** Image OCR activation in `POST /medical-reports/upload`, structured measurement/confidence schema & field consistency across report endpoints, `DoctorReviewCreate.corrected_parameters` persistence, temporary upload cleanup in `POST /cbc/upload-report`, proposed `GET /medical-reports/{report_id}/file` original-document retrieval, and proposed `GET /medical-reports/{report_id}/pdf` export.

GIT-SYNC-001 (2026-12-09): Source-only Codespaces development-branch candidate prepared in a protected external copy; owner approval of exact commit, branch and SEC-001 findings required before a normal push. Windows QA-BATCH-03A worktree/history must be inspected and protected before it consumes the baseline. Historical SEC-001 public uploads, provenance/redistribution review and administrator credential rotation remain open.

QA-BATCH-02 (2026-12-09): Source and scoped persisted workflow verification complete. Next: live browser smoke with synthetic accounts for patient submission, authorized queue/assignment/status, appointment confirm/reject, check-in, linked encounter and encounter-driven completion; check direct route rejection. BE-008 durable direct appointment idempotency, SEC-001 and administrator rotation remain separate open tasks.

QA-BATCH-01A (2026-12-09): **FULLY_VERIFIED for the authorized integration scope**. Five persisted PostgreSQL cases covered verified reset, expiry, replay, account binding, two-connection consumption, atomic rollback, doctor creation rollback/success and clinician rollback/success. Independent all-table zero-row cleanup passed. Next: separately scoped live browser/API E2E of reset, admin model display, directory booking and Codespaces proxy; configure explicit trusted proxy boundary before enabling forwarded headers. SEC-001 and application administrator rotation remain open.

QA-BATCH-01 (2026-12-09): **PARTIALLY_VERIFIED**. Backend source fixes and 53 isolated tests passed. Next: protected disposable PostgreSQL race/rollback verification for reset and clinician writes, trusted-proxy deployment configuration, frontend reset request must include the retained OTP; update copy for unavailable model metadata and hidden doctor registration IDs, then browser/API verification. No application DB mutation, migration, staging, commit or push. SEC-001 and administrator credential rotation remain open.

## SYNC-001B — unified source verified; browser and BE-008/FE-008 next

SYNC-001B (2026-12-08): **UNIFIED_SOURCE_VERIFIED at source/test/build level**. Verified 20,327,787-byte frontend archive SHA-256 58937707e10bfd60c4bc43bb834ff0cb4b3c5401f547dbda7a9ee4dc6cb4eaad, ZIP/248-file manifest/per-file hashes/path/type/asset checks. Reconciled 6 new and 38 modified frontend source files (37 from archive plus one safe removal of unused unsupported `/ml/train-custom` client method), removed only the two approved legacy files, preserved 124 line-ending-only target files, and manually merged the 22-line frontend handoff update. Protected 41-file source-only backup verified outside Git. Complete source unit tests 112/112 and response-loss controller tests 28/28; targeted ESLint 43 imported/reconciled files plus the narrow dashboard client correction passed, production Vite build 3153 modules passed, 98-file bundle isolation and tracked-upload/diff/sensitive-path checks passed. Static literal service-to-route audit: 107/107 match; browser/runtime/API E2E remains NOT_VERIFIED. No backend/database mutation, service startup, browser installation, staging/commit/push. Next: separately authorize browser integration, then BE-008/FE-008 durable direct appointment recovery. SEC-001/application administrator rotation remain open. See TEST_RESULTS SYNC-001B.

## CLOUD-006 — persisted Linux integration complete; browser and BE-008 next

CLOUD-006 (2026-12-08): **INTEGRATION_VERIFIED for the defined Linux disposable persisted scope**. Exact protected Linux target adapter preserves Windows defaults and test-role-only access. Focused offline: 64 passed, 37 intentionally skipped, 0 failed/deselected (9 existing Pydantic warnings). Initial persisted batch: 22 passed, 1 QA-009C teardown error from a local date/profile variable collision; read-only all-role proof showed zero rows and intact schema. After focused correction validation and fresh all-role zero-row preflight, the corrected case passed once (1 passed), and only its 15 unrun QA-009C peers passed (15 passed, 1 deliberate deselection). Unique coverage: 17 INT-001A appointment, 4 QA-009 chat, 16 QA-009C keyed chat cases; 37 distinct cases passed after correction. Synthetic appointment fixture a8b9eb35-7f36-4c72-a3bc-f8c85071cbc5 provision/verify/scoped cleanup and cleaned-state verify passed. Final independent admin/owner/test installed verification: head d3e4f5a6b7c8, 104 tables/1081 columns, zero rows; helper/physical ID/isolation/forwarding and no-conflict proof passed. Browser services/tests were not started; Chrome/CDP executable is not on PATH, and live frontend/API/browser work requires its own authorization. BE-008 direct appointment durable idempotency and SEC-001/application administrator rotation remain open. Details: TEST_RESULTS CLOUD-006.

## CLOUD-005F.2/G — installed schema verified; CLOUD-006 next

CLOUD-005F.2/G (2026-12-08): **S_VERIFIED_READY_FOR_INTEGRATION**. Newly authorized S attempt executed once, exit 0. Independent admin/owner/test installed verifiers each exited 0: PostgreSQL 18.7/system ID 7716479205329244196, revision d3e4f5a6b7c8, 104 application tables, 1,081 columns, zero application rows. Native source-derived catalog/constraint/index/enum/default/sequence/RI-trigger/ACL/RLS/persistence and clinical-guard checks passed. Final read-only postflight: 105 sequences, three clinical functions, four clinical triggers; exact physical ID, exclusive sessions, no prepared transactions/waiting locks, unchanged stopped application DB and absent 25432 forwarding. No fixtures or persisted tests. Next CLOUD-006: adapt three Windows-pinned persisted harnesses to exact approved Linux profile without weakening Windows guards; focused isolated tests; separately authorized synthetic fixture provision/verify/cleanup; restricted-role persisted appointment/chat batch; independent all-role/zero-row closure and browser prerequisites. SEC-001 and application administrator credential rotation remain open. See TEST_RESULTS CLOUD-005F.2/G.

## CLOUD-005F.1 — narrow compatibility fix; await S reauthorization

CLOUD-005F.1 (2026-12-08): **READY_FOR_S_REAUTHORIZATION**. Narrow correction: SEQUENCES attachment concatenation now casts pg_depend.deptype explicitly to text; one focused SQL regression added. Adjacent catalog concatenations contain names and an already explicit boolean text cast; no further internal-char ambiguity found. Focused Linux behavior/catalog/bootstrap selection 313 passed, seven SQLite cases deselected, zero failures/errors/warnings, exit 0 (10.88s); broad suite not repeated. AST for both edited modules and Git diff checks pass. Corrected SELECT executed read-only on approved PostgreSQL 18.7/system ID 7716479205329244196, zero rows on helper-only baseline; native serial/identity char-tag serialization passed. Independent admin/owner/test helper-only proof passed, zero public relations; application container unchanged/stopped and 25432 unforwarded. No S retry, helper reinstall, database mutation, migration/fixture, service change, staging/commit/push or credential exposure. Next requires explicit S reauthorization; installed-schema/native attachment coverage still awaits S. Evidence: TEST_RESULTS CLOUD-005F.1.

## CLOUD-005F/G — S rollback; native sequence-query compatibility blocker

CLOUD-005F/G (2026-12-08): **BLOCKED — S rolled back; helper preserved**. Immediate native all-role helper-only/identity/isolation/resource gates passed; S invoked exactly once via the existing launcher, exit 1. Independent read-only inspection found zero public relations, zero application tables/columns/rows and no Alembic marker; helper-only verifiers passed admin/owner/test. Exact native failure: linux_schema_behavior.SEQUENCES attachment query concatenates text with pg_depend.deptype (PostgreSQL internal char), SQLSTATE 42725, operator not unique at position 291. A read-only candidate SELECT with d.deptype::text parses/executes (zero rows on helper-only target); no source fix or S retry performed. This is a precommit verifier SQL compatibility defect, not a successful commit followed by drift. Application container unchanged/stopped; 25432 remains unforwarded. Next: narrowly fix the cast, focused/native query validation and separately authorize a new S attempt; no new broad review required. Installed revision/schema compatibility remains NOT_VERIFIED. Persisted appointment/chat suites also retain Windows system-ID pins and need explicit Linux adaptation before a consolidated authorized batch. No migrations, fixtures, reset/drop, helper removal, staging/commit/push or credential exposure. See TEST_RESULTS CLOUD-005F/G.

## CLOUD-005E — helper verified; await S authorization

CLOUD-005E (2026-12-08): **H_VERIFIED_READY_FOR_S_AUTHORIZATION**. Explicitly authorized helper H executed exactly once via the existing isolated launcher, exit 0 (`state=helper`, `independently_verified=true`). Separate admin/test CLI verifiers each exited 0. Final independent admin/owner/test helper-only, exact ACL/definition/inventory, physical/connected ID 7716479205329244196, same postmaster, no-conflict and no-forward checks passed. Helper schema/function owned by medinexus_db002_admin; SECURITY DEFINER SQL returns text with fixed pg_catalog search_path; test-only restricted access works. Zero public relations, no marker/application schema. Application container snapshot unchanged and remains stopped. Available memory 9557 MiB, disk 13.30 GiB. No S/migration/fixture/application DB operation, infrastructure replacement, staging/commit/push; no credential exposure or retry. Next: separate S authorization and immediate guarded schema command. See TEST_RESULTS CLOUD-005E for exact commands. SEC-001/application administrator rotation remain open.

## CLOUD-005-FASTTRACK — ready for helper authorization

CLOUD-005-FASTTRACK (2026-12-08): **READY_FOR_H_AUTHORIZATION**. Focused D.3 correction review found no unresolved blocking P0/P1; 312 targeted tests passed/seven SQLite cases deselected (exit 0, 9.37s); broad suite not repeated. Native protected profile/hash/path checks passed. Started only the existing approved disposable container once; PostgreSQL 18.7 physical/connected ID 7716479205329244196 and independent admin/owner/test empty-state inventories, role/ACL/durability and same-postmaster/exclusive-session checks passed. Disposable remains running at loopback 25432; application database remains stopped. No H/S/schema/fixtures/migrations executed. Next: separately authorize H, independently verify helper, then immediately request S. Exact evidence/commands and deadline plan: TEST_RESULTS FASTTRACK section. SEC-001/publication and exposed application administrator credential rotation remain open; storage/network/role isolation verified, no evidence links the recorded exposure to disposable credentials. Installed-state native deparsing remains unverified until authorized S.

## CLOUD-005D.3 — Linux verifier behavior and enforcement

CLOUD-005D.3 (2026-12-08): **UNIT_VERIFIED offline; live initialization remains BLOCKED**. Closed the D.2 behavior/enforcement gaps with mandatory source-derived column default/generated/identity, structural sequence/attachment, internal RI-trigger, column ACL, RLS and persistence proof. Added bounded enum-cast support with exact public enum identity/ordered labels; parser limits 16,384 characters / 4,096 tokens / depth 64. Extended statistics are rejected. Full permitted isolated selection: 579 passed, zero failures/errors, 17 persisted skipped, seven SQLite cases deselected, six existing warnings; exit 0. Seven additional SQLite cases were not selected. Focused final selection: 312 passed / seven deselected; exit 0. UID-65534 failures traced to unmapped ancestors in the outer user namespace; a private bubblewrap tmpfs root/temporary namespace provides real operator-owned ancestors without changing production validation or host permissions. Connection tripwires block SQLite/psycopg/SQLAlchemy connections. Nine AST modules, 104 tables/1081 columns, 413 PostgreSQL DDL compilations, 301 frozen statements and sole head d3e4f5a6b7c8 pass. No DB connection, Docker/service action, credential-content access, migration/fixture execution, staging/commit/push or forwarding change. Independent correction review, separate service recovery, fresh exact preflight and separate H/S authorization remain mandatory; native PostgreSQL 18.7 execution/reflection/deparsing and native Windows behavior NOT_VERIFIED. SEC-001 and exposed administrator credential rotation remain open.

## CLOUD-005D.1 — Linux schema verifier hardening

CLOUD-005D.1 (2026-12-08): **UNIT_VERIFIED offline; live initialization remains BLOCKED**. Corrected D's P1-A (name-only CHECK/index comparison) with mandatory PostgreSQL catalog semantics and a bounded, fail-closed expression parser; P1-B (incomplete installed inventory) with exact empty/helper/installed inventories across user namespaces and enumerated database object classes. New scripts/linux_schema_catalog.py and tests/test_linux_schema_catalog.py; Linux adapter now requires catalog proof and independent frozen-module/head checks, with existing clinical/ACL/identity/transaction controls preserved. Expected 629 PK/unique/FK/CHECK constraints including marker and 309 explicit indexes derive from current metadata; module subset remains hash-frozen. Full expanded offline selection 485 passed/17 persisted skipped/6 existing warnings (9.87s); seven AST modules, 413 PostgreSQL DDL statements for 104 tables/1081 columns, 301 frozen statements and head d3e4f5a6b7c8 pass. Inventory rejects extra helper objects, relations, routines, triggers, types, indexes, extensions and enumerated catalog objects; only narrowly defined system/internal/plpgsql objects exempted. Unsupported definitions/options and query failures stop closed. Native PostgreSQL deparsing/catalog execution and native Windows behavior remain unverified; documented exclusions include builtin-catalog tampering, column defaults/sequence state and cluster-wide objects. No DB connection, Docker/service action, credentials/profile read, staging/commit/push; all inherited implementation/docs preserved. Both services remain last-observed stopped (D evidence, not rechecked). Next requires independent source review, separately authorized service recovery, full fresh target/role/forwarding/application preflight and separately authorized H then S. SEC-001/application credential rotation remain open. See Linux runbook and TEST_RESULTS.

## CLOUD-005D — Bootstrap safety review and read-only preflight

CLOUD-005D (2026-12-08): **BLOCKED; review/read-only preflight only**. HEAD bb51bbde91911a3a83cf6fce513d052bfe2dcffb and all inherited changes preserved. Approved protected profile byte hash matches cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0; strict profile/secret/three-passfile protection validation reached the container gate. Disposable container ID/name/image match approval but State.Running=false / exited; application database container is also exited. Mandatory live preflight stopped before any database connection; no service repair/start authorized. Physical/connected IDs, roles, baseline, active sessions, current forwarding and application DB health were NOT reverified. Configured host bindings remain loopback 25432 and application 15432; inactive binding configuration is not connectivity proof. Source P1 finding: installed verifier compares general CHECK names and index names/uniqueness without complete expressions/keys/predicates; isolated mocked drift was accepted. Further installed-catalog coverage lacks database-wide unexpected-object proof (including extra helper-schema objects); harden/review before S. H/S transaction ownership, exact helper proof, guarded dispatch, paired identity, rollback/no-retry controls and fixture test-role-only restrictions remain intact on inspection/offline tests. Targeted offline selection 203 passed in 4.38s, no persisted tests selected; AST five modules, bounded secret-pattern scan zero hits, tracked-upload guard and git diff checks pass. Host available RAM 11,876,000 KiB (~11,598 MiB), disk free 13.32 GiB; cgroup memory.max=max. Existing evidence identifies exposed application administrator credentials; disposable credentials were generated independently, with no evidence linking the exposure to disposable/cloud credentials. Rotation and SEC-001 remain open. No application source edits, database connections/mutations, service/forwarding changes, staging, commit or push. Separate service-start authorization, verifier correction/review, fresh complete preflight and separate explicit H then S execution authorization are required. Exact conditional commands and failure procedures are in backend/docs/linux_disposable_harness.md; evidence in TEST_RESULTS.

## CLOUD-005C — Guarded Linux fresh-schema bootstrap adapters

- **Owner/status:** Codex / UNIT_VERIFIED offline (2026-12-07), uncommitted for review.
- **Resolved:** Dedicated Linux bootstrap/hash/paired maintenance-owner proof with exact helper exception; separately authorized helper transaction and atomic owner metadata/guards/grants/stamp; independent empty/helper/installed verification for admin/owner/test. No weakening of fixture test-role-only checks or Windows restrictions.
- **Evidence:** 357 passed, 17 persisted skipped, six existing warnings; AST/DDL/frozen head checks pass. See TEST_RESULTS and backend/docs/linux_disposable_harness.md.
- **Next required authorization:** Review adapters; freshly revalidate exact approved profile, passfiles, roles, empty state and no-forward restriction, then explicitly authorize transaction H and transaction S. Target approval or this implementation task alone does not authorize live initialization. No fixture/upgrade/recovery mutation is implied.
- **Limits:** Live PostgreSQL DDL/reflection and native Windows execution NOT_VERIFIED; historical migration/persisted paths remain Windows-pinned. SEC-001 and credential rotation remain open.

## CLOUD-004 — Linux-compatible disposable integration harness

- **Owner/status:** Codex / UNIT_VERIFIED offline (2026-12-07), final review complete; local commit authorized.
- **Implemented:** Strict Linux ownership/mode/type/symlink/parent/ACL checks; explicit protected JSON target evidence; exact Docker/PostgreSQL/role/directory/schema checks; cloud database/container/storage exclusions; bounded local inspection; protected manifests bound to target; environment-isolated, separately authorized fixture phases with RAM gates and no automatic retry/cleanup.
- **Evidence:** 238 passed, 17 persisted skipped; exact commands and qualification in TEST_RESULTS. Existing Windows behavior tested with mocks on Linux only. No application source, migration or frontend change.
- **Limits:** Existing Windows-targeted persisted suites and bootstrap procedures were not ported or executed. Live Linux lifecycle and native Windows execution remain NOT_VERIFIED.

## CLOUD-005 — Separately approved Linux disposable provisioning

- **Status:** Approved target retained uninitialized. Phase B compatibility assessment complete; its three implementation blockers are resolved offline by CLOUD-005C (357 passed/17 skipped). Await adapter review, fresh exact-target/forwarding/permission preflight and explicit helper/schema initialization authorization. No helper, application schema, migration or synthetic fixtures have been executed. See CLOUD-005C and the Linux execution runbook.
- **Required:** Review immutable image, dedicated loopback port (excluding 5432/15432), isolated container/network/volume and protected password-file bind; independently observe IDs; create protected operator evidence, separate credentials/restricted roles and maintenance-owned helper; review Linux bootstrap/migration route; verify current schema/clinical guards/grants/empty baseline independently before separately authorizing one synthetic fixture lifecycle.
- **Constraints:** Preserve medinexus_cloud, medinexus-cloud-db and its storage. No reuse of the application database. Credential rotation, SEC-001, browser/auth and INT-001B.2B/C remain separate open work. See [Linux runbook](../../backend/docs/linux_disposable_harness.md).

Finalized protected source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-final-20261206-233443/ (15 source files plus manifest and recovery note). Original checkpoint-008-20261206-231754 backup remains unchanged.

## INT-001B.1B.3 - CLI redaction correction and CHECKPOINT-008R3

- **Status:** UNIT_VERIFIED offline (2026-12-06). Fixed parser argument echo and CLI raw exception output using fixed allowlisted classifications; synthetic sentinel subprocess and serializer tests passed. Final targeted frontend selection 41/41, ESLint 0/0, build 3151 modules and bundle scan 0 hits. CHECKPOINT-008R2 stopped after the backend commit and initial pre-correction backup; CHECKPOINT-008R3 finalizes a separate backup and the remaining frontend/documentation commits. No live CDP, Chrome or fixture action.
- **Next:** INT-001B.2A is now INTEGRATION_VERIFIED for the disposable fixture lifecycle (see its current entry below). INT-001B.2B and INT-001B.2C and browser/API/CDP remain NOT_STARTED/NOT_VERIFIED.

## CHECKPOINT-008R2 - Protected appointment browser preparation

CHECKPOINT-008R2 (2026-12-06): The original CHECKPOINT-008 and CHECKPOINT-008R stopped during review before backup/staging/commit. INT-001B.1B.1 bounded the active CDP lifecycle; INT-001B.1B.2 corrected cumulative cleanup timing and late connecting-socket disposal. CHECKPOINT-008R2 passed lifecycle review but stopped on staged CLI redaction; INT-001B.1B.3 corrected it. Protected 15-file source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-20261206-231754/ (manifest hashes refreshed after documentation finalization). Backend commit 28ac2fb3 and corrected frontend commit 2ff8bc8 are complete; this documentation commit completes CHECKPOINT-008R3; no push, database connection, browser/CDP run, service startup, migration or fixture action. INT-001B.1/1A/1B/1B.1/1B.2 are offline completed/UNIT_VERIFIED only. Actual CDP/Chrome behavior and appointment fixture provision/cleanup remain NOT_VERIFIED. INT-001B.2 and proposed INT-001B.2A are NOT_STARTED; INT-001 overall remains open. BE-008, dialog focus trapping, QA-010B, DB-001 historical/deployed proof and SEC-001 remain outstanding.

## INT-001B.2A - Live appointment fixture lifecycle verification

- **Status / owner:** INTEGRATION_VERIFIED for the disposable fixture lifecycle (2026-12-07, INT-001B.2A.R reconciliation) / coordinator and backend operator. One approved appointment-profile provision (exit 0), independent persisted verification (exit 0), scoped cleanup (exit 0), cleaned-manifest verification (exit 0), both-role installed checks, privilege/session gates, and exact-cluster shutdown were reported. The protected v2 manifest was independently inspected in state `cleaned`; the protected PostgreSQL log confirms ready and fast-shutdown markers. See TEST_RESULTS for evidence attribution and limits. An earlier low-RAM preflight stopped safely before startup or mutation; it was not a fixture lifecycle failure.

## INT-001B.2B and INT-001B.2C - Browser/API follow-on phases

- **Status:** NOT_STARTED / NOT_VERIFIED. Normal browser/API workflow and response-loss/CDP execution require separate authorization, a fresh exact-target and empty-baseline preflight, protected synthetic fixtures, and satisfied browser-stack RAM gates (2048 MiB before stack start; 1792 after PostgreSQL; 1400 after FastAPI; 1100 after Vite; 512 after one browser tab). Available RAM measured during this reconciliation was 757 MiB. Do not infer browser behavior from INT-001B.2A. Preserve one-worker/one-tab limits and the separate protected passfiles. BE-008 and modal Tab focus trapping remain open.

## INT-001B.1B.2 - Shared cleanup deadline & late socket correction (CHECKPOINT-008R review fix)

- **Owner / status:** Antigravity / UNIT_VERIFIED offline (2026-12-06). Triggered after `CHECKPOINT-008R` stopped during fresh review due to: (1) `releasePausedRequests` reusing a static initial timeout across sequential continuations (exceeding `2000 ms` teardown with multiple stalled requests); and (2) `openBoundedSocket` detaching `'open'` before calling `safeCloseSocket` when initial close fails or leaves a socket connecting. Updated `frontend/test_tools/int001b_appointment_response_loss.js` and `.test.js` so drain (`250 ms`), sequential paused continuations, and `Fetch.disable` recompute remaining time from one absolute `cleanupDeadlineAt` (`2000 ms` max), stopping new awaited work at `0 ms`, and `abandonConnectingSocket` retains minimal late-disposal listeners until terminal close. Bounded Node tests: `39/39` passed (including 20 new deterministic cleanup/late-socket cases), ESLint `0/0`, Vite build `3,151` modules, `0` bundle hits. `CHECKPOINT-008` requires a fresh review (`CHECKPOINT-008R2`); actual Chrome behavior and `INT-001B.2` remain `NOT_STARTED`/`NOT_VERIFIED`.

## INT-001B.1B.1 - Bounded CDP lifecycle correction (CHECKPOINT-008 review fix)

- **Owner / status:** Antigravity / UNIT_VERIFIED offline (2026-12-06). Triggered after `CHECKPOINT-008` stopped during review for unbounded target discovery, unbounded WebSocket handshakes, post-enablement `timeoutMs` start, and an unverified Chrome disconnect-release claim. Updated `frontend/test_tools/int001b_appointment_response_loss.js`, `_cli.js`, and `.test.js` with a shared `config.timeoutMs` active lifecycle deadline + `2000 ms` cleanup grace (`250 ms` drain grace; `timeoutMs + 2000 ms` max), bounded `fetchFn`/`response.json()`, `openBoundedSocket`, bounded CDP commands, paused-ID retention on failed non-matching release, and truthful `disarmResult` (`not_armed`, `disarmed_and_disabled`, `cleanup_uncertain_*`). Restored `INT-001B.1B` to `UNIT_VERIFIED` offline (`37/37` bounded Node tests including all 23 deterministic lifecycle cases, ESLint `0/0`, Vite build `3,151` modules, `0` bundle hits). `CHECKPOINT-008` requires a fresh review; actual CDP interception, Chrome disconnect behavior, and `INT-001B.2` remain `NOT_STARTED`/`NOT_VERIFIED`.

## INT-001B.1A - Appointment browser fixture extension

- **Owner / status:** Codex / UNIT_VERIFIED offline (2026-12-06). Explicit `appointments` profile extends the protected QA-010B fixture with synthetic appointments, inactive Doctor 2, linked encounter, redacted side-effect verification, strict v2 manifest and scoped cleanup. Targeted isolated selection: 106 passed, 17 persisted skipped. No database connection or live fixture action. See INT-001B plan and TEST_RESULTS.
- **Boundary:** INT-001B.2 remains NOT_STARTED/NOT_VERIFIED; live fixture behavior and browser claims require separate authorized execution.

## INT-001B.1B - Appointment response-loss controller

- **Owner / status:** Antigravity / UNIT_VERIFIED offline (2026-12-06). Added standalone test-only CDP controller under `frontend/test_tools/` (`int001b_appointment_response_loss.js`, `int001b_appointment_response_loss_cli.js`, `int001b_appointment_response_loss.test.js`), strictly outside `frontend/src/` and excluded from `frontend/dist`. Supports one-shot `response_loss`, `timeout`, `malformed_200`, `server_500`, and `server_503` modes for `POST /appointments/{id}/cancel` and `/reschedule` after matching `200`, without `Idempotency-Key` assumptions or production edits. Bounded Node tests: 31 passed (10 new + 8 `qa010a2` + 13 `FE-002A`), targeted ESLint `0 errors/0 warnings`, Vite build `3,151` modules passed, bundle exclusion verified. Actual CDP interception, fixture provisioning, and live browser execution (`INT-001B.2`) remain `NOT_STARTED` / `NOT_VERIFIED`. Dialog `Tab` focus trapping remains outstanding accessibility work; no frontend production edit occurred.

## CHECKPOINT-007 — Protected INT-001A source backup and local commits

- **Scope / status:** COMPLETED locally (2026-12-06). Eleven authorized files: one persisted test module, one runbook and nine shared documentation files. Restricted source-only backup `D:/BACKUPS/MediNexus/checkpoint-007-20261206-215216/` has a manifest, SHA-256/size inventory and recovery note; no Git history or protected evidence logs. Two scoped local commits are recorded in the final checkpoint report. Prior 94 isolated, 41 harness and 17 persisted passes were reviewed, not rerun. No push, browser work or database run. INT-001A is INTEGRATION_VERIFIED only for tested disposable PostgreSQL; the original pytest wrapper exit code was blank.

## INT-001B.1 — Appointment browser/API preparation

- **Priority / owner / status:** P1 / coordinator and frontend / COMPLETED (preparation only, 2026-12-06). See [INT-001B plan](INT001B_BROWSER_API_PLAN.md).
- **Scope / evidence:** Reviewed `FE-002`/`FE-002A` frontend modules, `BE-002`/`BE-002A` backend appointment contracts, `backend/scripts/qa010b_browser_fixture.py`, and `frontend/test_tools/qa010a2_response_loss.js`. Documented browser/API verification matrix A–H, disposable DB safety gates, resource-conscious execution plan (`1,272 MiB` measured free RAM; Chrome/Edge available, no Playwright/Selenium), minimal proposed fixture extension (`encounters`, restricted `Doctor 2`, redacted notification/audit verification), and narrowly scoped one-shot appointment CDP response-loss/fault design. No live database, service, browser, or production source change occurred.

## INT-001B.2 — Live appointment browser workflow verification

- **Priority / owner / status:** P1 / coordinator and frontend / NOT_STARTED (NOT_VERIFIED). Requires reviewed [INT-001B plan](INT001B_BROWSER_API_PLAN.md), `INT-001B.1A` fixture profile and `INT-001B.1B` response-loss controller (both `UNIT_VERIFIED` offline), satisfied RAM gate (`>= 2,048 MiB` proposed browser-stack floor), and separately authorized browser/API/disposable-database run. Verify frontend controls and recovery against committed state. INT-001 overall remains open; BE-008 remains NOT_STARTED.

## INT-001A.1 — Persisted appointment test preparation

- **Status:** UNIT_VERIFIED offline (2026-12-04). Dedicated 17-case opt-in module covers cancellation ownership/effects, rescheduling/list/availability, occupied-slot rollback, four linked encounter states, four injected transaction failures, ambiguous post-commit acknowledgement, and four transaction races. All persisted behavior remains NOT_VERIFIED; no database was contacted. See TEST_RESULTS and [INT-001A.2 runbook](INT001A2_PERSISTED_RUNBOOK.md).
- **Boundary:** Reuses the exact-target DB-002/DB-003/QA-009 harness, requires empty baseline, and deletes only fixture-owned records. No production source changed. `BE-008` stays NOT_STARTED; `INT-001B` stays NOT_STARTED; `QA-010B` stays NOT_STARTED/NOT_READY; `SEC-001` remains open.

## INT-001A.2 — Execute guarded persisted appointment tests

- **INT-001A.3 reconciliation (2026-12-06):** INTEGRATION_VERIFIED for the tested disposable PostgreSQL appointment scope. Protected pytest stdout independently confirmed **17 passed, zero failed/skipped, 49.08s**; stderr empty. Operator-reported admin/test pre- and post-verifiers passed with 104 tables, 1081 columns, revision `d3e4f5a6b7c8`, zero rows and intact guards; test-role privilege gate and zero active/idle transaction session check passed. Operator confirmed clean shutdown and no 15432 listener. Original PowerShell wrapper printed a blank pytest exit code; no exit code of 0 is claimed. The launch/capture defect was reproduced and corrected offline. INT-001A is INTEGRATION_VERIFIED only for this disposable scope; INT-001B and BE-008 remain NOT_STARTED.
- **INT-001A.2C:** Operator-reported manual startup and admin installed verifier succeeded after RAM recovery, but test-role authentication returned `fe_sendauth: no password supplied` using the combined passfile. Zero persisted tests ran; guarded shutdown independently checked. Dedicated protected test-role passfile exists; manual sheet now switches passfiles per role. The combined file's exact contents were not inspected. Still BLOCKED/NOT_VERIFIED until fresh test-role verifier and all 17 persisted cases plus independent cleanup pass.
- **INT-001A.2R recovery:** Read-only operator-context `pg_ctl`/`pg_controldata` confirmed the historical system ID and `shut down` state. Test-role passfile metadata exists under `D:/MediNexus-TestDB/db002-private/` with operator-only ACL. The ordinary Codex sandbox account cannot read the cluster, and final available RAM was 711 MiB (313 MiB short). No live retry authorized or performed; installed schema/rows remain unverified.
- **Status:** BLOCKED_AT_PREFLIGHT / NOT_VERIFIED (2026-12-04). Authorized attempt stopped before startup: 904 MiB available RAM was below the 1 GiB runbook minimum. This shell also lacked access to the disposable data directory and had no protected `PGPASSFILE` path set. No cluster start, connection, writes, tests or shutdown occurred. A future attempt needs adequate RAM, approved data-directory access and protected credentials, then fresh identity/schema/privilege/zero-row checks. Follow the [runbook](INT001A2_PERSISTED_RUNBOOK.md).

## CHECKPOINT-006 — Protected appointment source backup and local commits

- **Status:** COMPLETED (2026-12-04). Protected source-only backup at `D:/BACKUPS/MediNexus/checkpoint-006-20261204-160127/` covers the 25 authorized changed/new files. Size, SHA-256, file count, restricted ACL, exclusion and recovery-instruction checks passed. Backend commit `61fb0d3cce6d9e62b27f75953ef37ab5ceca16b0` has 2 files; frontend commit `bc29c1dec7498b93940847e4d23713bda6d514ec` has 12 files; the shared-document commit is this record. No push or live service/database execution.
- **Status reconciliation:** BE-002, BE-002A, FE-002 and FE-002A remain `UNIT_VERIFIED` only. The `doctor_id` list contract blocker is resolved in source and isolated tests. `INT-001A` and `INT-001B` remain `NOT_STARTED`; `QA-010B` remains `NOT_STARTED` / `NOT_READY`; `SEC-001` remains open. Source-only backup restoration has not been tested.

## INT-001A — Initial direct appointment API and persisted verification

- **Priority / owner / status:** P1 / coordinator and backend / INTEGRATION_VERIFIED for the INT-001A.2 disposable PostgreSQL scope (2026-12-06). Direct mutation ownership, transactions, rollback, concurrency, authoritative list fields and controlled operation ambiguity passed the 17-case persisted module. Browser behavior and genuine transport interruption remain separate; see INT-001A.3 evidence.

## INT-001B — Appointment browser workflow verification

- **Priority / owner / status:** P1 / coordinator and frontend / NOT_STARTED. Requires authorized browser/API execution after the initial persisted scope. Verify controls, fail-closed eligibility, exact doctor availability, uncertain-response restrictions and account/session continuity. No browser run occurred in CHECKPOINT-006.

## CHECKPOINT-005 — Protected source backup and local commits

- **Status:** Source-only backup verified at `D:/BACKUPS/MediNexus/checkpoint-005-20261204-110201/`: 40 reviewed changed files, byte sizes/SHA-256 and restricted ACLs verified, including final documentation. Four local groups committed: FE-006/FE-006A `8c48da2`, BE-007 `ff66b2a`, QA-010A.1 `712e700`, QA-010A.2 `9a88195`; this documentation update is the fifth group. No public push, Git-history backup, service or database action.
- **Boundary:** Backup restoration remains untested and needs an authorized baseline repository; clinical uploads, credentials, runtime artifacts and Git objects are excluded. SEC-001 remains IN_PROGRESS. Sequence after this checkpoint: BE-002 → FE-002 → CHECKPOINT-006 → deferred QA-010B and INT-001 when prerequisites permit. QA-010B remains a release requirement and is NOT_STARTED/NOT_READY at low RAM and pending live gates.

## QA-010A.2 — Deterministic browser response-loss preparation

- **Priority / owner / status:** P0 / Codex (test-only frontend tooling) / UNIT_VERIFIED offline (2026-12-04).
- **Scope:** Explicitly armed, local-only, one-shot CDP response-stage failure for keyed patient conversation creation or message submission. No production application source changed. See [QA-010A plan](QA010A_BROWSER_API_PLAN.md).
- **Evidence / limits:** Eight isolated controller tests and 37 relevant frontend tests passed (45 total); targeted lint, production build and bundle exclusion check passed. No browser, API, or PostgreSQL was started or contacted. Live commit/effect verification and genuine interruption remain NOT_VERIFIED. QA-010B stays NOT_STARTED/NOT_READY at about 811 MiB free RAM and pending live startup gates.

## CHECKPOINT-004 — Privacy-safe source backup and reviewed local commits

- **Status:** Source backup verified at `D:/BACKUPS/MediNexus/checkpoint-004-20261203-182728/`: 33 reviewed changed source files, size/SHA-256 matched, restricted ACL and inventory checked. Four logical local commit groups are BE-006, DB-003, QA-009 and shared records. Commit hashes appear in the final execution report.
- **Boundary:** Source-only recovery requires an authorized baseline repository; backup restoration is untested. Git objects, uploads, clinical data, private credentials and runtime state are excluded. SEC-001 remains IN_PROGRESS and blocks public publication. FE-006 is ready for a separate frontend implementation assignment but remains NOT_STARTED.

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

## DOC-002 — Shared documentation Git checkpoint

- **Priority / owner / status:** P0 / Antigravity / IMPLEMENTED (`cdf18e13f5c483c74927cab7055ab2260bca25af`).
- **Problem / source evidence:** DOC-001 documentation needed an isolated commit checkpoint without mixing uncommitted application changes.
- **Files / dependencies:** `AGENTS.md; frontend/AGENTS.md; backend/AGENTS.md; docs/shared/*` (21 files). Depends on: DOC-001.
- **Acceptance / completion evidence:** Committed at `cdf18e13f5c483c74927cab7055ab2260bca25af` (`docs: establish shared multi-agent development documentation`); `git diff --cached --check` passed.

## DOC-003 — Reconcile FE-001 and BE-001 completion

- **Priority / owner / status:** P0 / ChatGPT coordinator / IN_PROGRESS (current reconciliation task).
- **Files / dependencies:** `docs/shared/*` (reconciled from `FRONTEND_HANDOFF.md` and `BACKEND_HANDOFF.md` on `cdf18e1` baseline). Depends on: DOC-002, FE-001, BE-001.
- **Acceptance / completion evidence:** Reconciles FE-001 and BE-001 as `UNIT_VERIFIED`, registers `FE-003`, `DB-002`, `QA-009`, and `QA-010`, and updates sequence without modifying application source or running tests.

## FE-001 — Remove fabricated clinical dashboard data

- **Priority / owner / status:** P0 / Antigravity / UNIT_VERIFIED (live browser/API E2E pending in QA-010).
- **Problem / source evidence:** Missing data could appear as measurements, estimated diastolic BP, simulated trends, artificial confidence scores, and fabricated activities. Evidence: `frontend/src/pages/patient/PatientDashboard.jsx; frontend/src/hooks/useDashboard.js`.
- **Files / dependencies:** `frontend/src/pages/patient/PatientDashboard.jsx; frontend/src/pages/patient/patientDashboardModel.js; frontend/src/pages/patient/patientDashboard.test.js; frontend/src/hooks/useDashboard.js; frontend/src/components/PatientDashboard/{HealthSummary,HealthTrendChart,PriorityFocus,RecentActivity}.jsx`. Depends on: DOC-001.
- **Implementation / out of scope:** Removed fabricated measurements, `0.67 * systolic` diastolic estimation, simulated trends, artificial confidence scores, and fake activity entries; added explicit unavailable/empty/error/partial states preserving real values, units, timestamps, and provenance. Backend endpoints do not currently provide BMI, separate diastolic BP (unless present), or multi-point HR/BMI trend series.
- **Acceptance / required tests:** 4/4 targeted regression tests (`node --test`), `vite build`, and targeted `eslint` passed. Live browser/API E2E tracked in `QA-010`.
- **Verification level / handoff:** UNIT_VERIFIED; see [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md) (`FE-H001`).

## FE-003 — Eliminate residual clinical data fabrication in sibling dashboards

- **Priority / owner / status:** P0 / Antigravity / UNIT_VERIFIED (live browser/API E2E pending in QA-010).
- **Problem / source evidence:** FE-001 handoff reported legacy fallback logic in sibling consumers of `useDashboard`, including `|| 0.15`, `|| 0.12`, `|| 0.20`, `|| 100`, `riskData.low || 1`, simulated HR/score sparklines, `null/null` BP rendering, unconditional `"Nominal"` status, hardcoded `trajectoryData`, `|| 98`, and `|| 8`/`|| 1`/`|| 4` fallbacks. Evidence: `frontend/src/pages/Dashboard.jsx; frontend/src/pages/patient/AnalyticsPage.jsx; frontend/src/components/MetricCard.jsx`.
- **Files / dependencies:** `frontend/src/pages/Dashboard.jsx; frontend/src/pages/patient/AnalyticsPage.jsx; frontend/src/components/MetricCard.jsx; frontend/src/pages/clinicalDashboardViewModel.js; frontend/src/pages/clinicalDashboardViewModel.test.js`. Depends on: FE-001.
- **Implementation / out of scope:** Extracted `deriveDashboardDisplay` and `deriveAnalyticsDisplay` in `clinicalDashboardViewModel.js`; removed all fabricated measurements, scores, confidence/risk fallbacks, and hardcoded `trajectoryData`; added explicit loading, error, partial-data, and unavailable states preserving real values, units, and zero counts. Unrelated fallback defaults in `frontend/src/pages/Profile.jsx` were left untouched and reported as a separate finding.
- **Acceptance / required tests:** 10/10 targeted tests (`node --test` covering FE-003, FE-001, and navigation routes), `vite build`, targeted `eslint`, and `git diff --check` passed. Live browser/API E2E tracked in `QA-010`.
- **Verification level / handoff:** UNIT_VERIFIED; see [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md) (`FE-H002`).

## FE-004 — Remove fabricated clinical data and fallbacks in patient profile

- **Priority / owner / status:** P0 (upgraded from P1 due to hardcoded `B+` blood group, `NKDA` allergy default, and fabricated `Dr. Aarav Shah` care assignment) / Antigravity / UNIT_VERIFIED (live browser/API E2E pending in QA-010).
- **Problem / source evidence:** `Profile.jsx` contained hardcoded fallback clinical and personal defaults (`bloodGroup: 'B+'`, `allergies: 'No known drug allergies (NKDA)'`, `dob: '1996-05-14'`, `primaryDoctor: 'Dr. Aarav Shah'`, `aiAssessmentsCount: ... : 3`, `doctorsCount: ... : 1`, `PAT-... || 2`, fake activity items). Evidence: `frontend/src/pages/Profile.jsx`.
- **Files / dependencies:** `frontend/src/pages/Profile.jsx; frontend/src/pages/profileModel.js; frontend/src/pages/profileModel.test.js`. Depends on: FE-003.
- **Implementation / out of scope:** Extracted `profileModel.js` (`buildInitialProfileForm`, `deriveProfileSummary`, `deriveCareTeamDisplay`, `formatPatientId`); removed all fabricated defaults, preserved legitimate zero counts, distinguished missing/failed endpoints (`---` / `Unavailable`) from confirmed absence (`0` / `Unassigned`), and added partial-error handling. Focused audit findings in `AIAnalysisCard.jsx`, `ReportDetailModal.jsx`, and `DoctorsPage.jsx` were logged separately under `FE-005` without expanding FE-004 scope.
- **Acceptance / required tests:** 15/15 targeted tests (`node --test` covering FE-004, FE-003, FE-001, and navigation routes), `vite build`, targeted `eslint`, and `git diff --check` passed. Live browser/API E2E tracked in `QA-010`.
- **Verification level / handoff:** UNIT_VERIFIED; see [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md) (`FE-H003`).

## FE-005 — Remove residual probability and doctor metadata fallbacks

- **Priority / owner / status:** P0 / Antigravity / UNIT_VERIFIED (live browser/API E2E pending in QA-010).
- **Problem / source evidence:** Focused frontend audit found artificial probability fallbacks in `frontend/src/components/AIAnalysisCard.jsx:19` (`analysis.probability || 0.5`) and `frontend/src/components/ReportDetailModal.jsx:204` (`report.ai_analysis.probability || 0.85`), misleading `'Model Confidence'` / `'LOW RISK'` / `'Normal'` fallbacks, plus doctor metadata fallbacks in `frontend/src/pages/patient/DoctorsPage.jsx:178` (`doc.qualification || 'MBBS, MD'`, `doc.experience_years || 5`).
- **Files / dependencies:** `frontend/src/components/AIAnalysisCard.jsx; frontend/src/components/ReportDetailModal.jsx; frontend/src/pages/patient/DoctorsPage.jsx; frontend/src/components/clinicalDisplayHelpers.js; frontend/src/components/clinicalDisplayHelpers.test.js`. Depends on: FE-004.
- **Implementation / out of scope:** Extracted `parseModelProbability`, `deriveRiskBadgeState`, and `deriveDoctorCredentials` in `clinicalDisplayHelpers.js`; removed `0.5`/`0.85` probability fallbacks and `'MBBS, MD'`/`5` credential fallbacks; preserved legitimate `0` probability and `0` years experience; rejected out-of-range/malformed probabilities without clamping; relabeled probability accurately as `Model Risk Probability`; replaced missing `risk_level` (`'RISK UNSPECIFIED'`) and unreferenced parameter (`'Unverified'`) fallbacks. Backend `backend/src/pdf_generator.py:88` (`|| 0.85`) remains outside frontend scope.
- **Acceptance / required tests:** 19/19 targeted tests (`node --test` covering FE-005, FE-004, FE-003, FE-001, and navigation routes), `vite build`, targeted `eslint`, and `git diff --check` passed. Live browser/API E2E tracked in `QA-010`.
- **Verification level / handoff:** UNIT_VERIFIED; see [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md) (`FE-H004`).

## BE-001 — Correct chatbot transaction ownership

- **Priority / owner / status:** P1 / Codex / UNIT_VERIFIED (persisted PostgreSQL verification pending in QA-009).
- **Problem / source evidence:** Action-level rollback could erase earlier caller writes and return failure dictionaries; report review committed inside an action; initial message could commit before conversation creation finished. Evidence: `backend/src/clinical_chat/clinical_actions.py; backend/src/clinical_chat/orchestration.py`.
- **Files / dependencies:** `backend/src/clinical_chat/clinical_actions.py; backend/src/clinical_chat/orchestration.py; backend/tests/test_appointment_scheduling.py`. Depends on: DOC-001.
- **Implementation / out of scope:** `process_patient_message()` and `create_conversation()` (with initial message) own a single commit/rollback boundary for incoming message, clinical action, DB-backed notifications, audit records, and assistant reply; removed unintended action-level rollback and nested report-review commit. Expected business rejections retain safe failure replies; unexpected infrastructure failures propagate as server errors. Request and success payloads unchanged.
- **Acceptance / required tests:** 32/32 targeted tests in `tests/test_appointment_scheduling.py` passed (mock-only; no DB/external service accessed). Persisted PostgreSQL verification tracked in `QA-009`.
- **Verification level / handoff:** UNIT_VERIFIED; see [BACKEND_HANDOFF](BACKEND_HANDOFF.md) (`BE-H002`).
- **Blockers / completion evidence:** Persisted PostgreSQL atomicity, rollback, concurrency, and ambiguous commit failure behavior remain unverified (`QA-009`, `DB-002`).

## BE-002 — Complete patient appointment API contract

- **Priority / owner / status:** P1 / Codex / UNIT_VERIFIED (2026-12-04 isolated scope; persisted INT-001 pending).
- **Problem / source evidence:** Direct patient reschedule path is absent; cancel and chat paths need unified contract. Evidence: `backend/src/routers/appointments_router.py; backend/src/appointment_service.py`.
- **Files / dependencies:** `backend/src/routers/appointments_router.py; backend/src/appointment_service.py; backend/src/schemas or route model`. Depends on: BE-001; DB-001 review.
- **Implementation / out of scope:** Document and implement ownership, lock, slot, status, linked-encounter, 409 behavior. Exclude: No DB migration without separate approval.
- **Acceptance / required tests:** Published request/response/error contract; no partial mutation on conflict. Tests: Mock auth/state tests; approved isolated concurrency/rollback test.
- **Verification level / handoff:** UNIT_VERIFIED then INTEGRATION_VERIFIED; update BACKEND_HANDOFF to FE-002.
- **Blockers / completion evidence:** Direct routes, list eligibility fields and contract documented; 90 offline tests passed with 16 warnings. Installed-index, persisted concurrency/rollback, direct-response acknowledgment and browser/API integration remain INT-001; no live proof claimed.

## FE-002 — Add direct patient cancellation/rescheduling controls

- **Priority / owner / status:** P1 / Antigravity / UNIT_VERIFIED (2026-12-04 isolated frontend scope; BE-002A corrected list `doctor_id`; hardened in `FE-002A`; browser/persisted E2E pending in `INT-001`).
- **Problem / source evidence:** Patient appointments screen books and lists but lacks controls. Evidence: `frontend/src/pages/patient/Appointments.jsx; frontend/src/services/hospitalService.js`.
- **Files / dependencies:** `frontend/src/pages/patient/Appointments.jsx; frontend/src/services/hospitalService.js; frontend/src/pages/patient/appointmentManagementModel.js; frontend/src/pages/patient/appointmentManagementStore.js; frontend/src/pages/patient/appointmentManagement.test.js; frontend/src/components/appointments/{AppointmentDateSlotFields,CancelAppointmentModal,RescheduleAppointmentModal,AppointmentCard}.jsx; frontend/src/context/{AppointmentManagementContext.jsx,useAppointmentManagement.js}; frontend/src/App.jsx`. Depends on: BE-002 contract and BE-002A `doctor_id` correction (both established offline).
- **Implementation / out of scope:** Added `cancelPatientAppointment` and `reschedulePatientAppointment` in `hospitalService.js`, fail-closed eligibility (`can_cancel`, `can_reschedule`, `eligibility_reason`, `doctor_id`), accessible modals, shared canonical availability selector, BE-002 error/conflict handling, account-scoped in-memory store/provider (`AppointmentManagementProvider`), uncertain-outcome tracking without acknowledgement unlock, and duplicate-click/out-of-order/account-isolation guards. No backend files changed.
- **Acceptance / required tests:** `9/9` FE-002 tests (`54/54` suite) and `13/13` FE-002A tests (`58/58` combined suite), `vite build` (`3151` modules), targeted ESLint (`0 errors / 0 warnings` across 11 FE-002A files; `App.jsx` shows only pre-existing line-58 `useLayout` error), `git diff --check`, trailing-whitespace scan, and `check_tracked_uploads.py` passed offline. DOM interactions and live browser/persisted verification remain in `INT-001`.
- **Verification level / handoff:** UNIT_VERIFIED offline; see [FRONTEND_HANDOFF](FRONTEND_HANDOFF.md) (`FE-H005A`, `FE-H005`).
- **Blockers / completion evidence:** BE-002A resolved `GET /appointments/my` `doctor_id` offline, and FE-002A removed acknowledgement unlock and added SPA navigation continuity. Live browser/persisted `INT-001` proof and proposed backend `BE-008` idempotency/reconciliation remain open.

## FE-002A — Appointment contract alignment and recovery safety

- **Priority / owner / status:** P1 / Antigravity / UNIT_VERIFIED (2026-12-04 isolated frontend scope; browser/persisted E2E pending in `INT-001`).
- **Files / dependencies:** `frontend/src/App.jsx; frontend/src/context/AppointmentManagementContext.jsx; frontend/src/context/useAppointmentManagement.js; frontend/src/pages/patient/Appointments.jsx; frontend/src/pages/patient/appointmentManagementModel.js; frontend/src/pages/patient/appointmentManagementStore.js; frontend/src/components/appointments/AppointmentCard.jsx; frontend/src/pages/patient/appointmentManagement.test.js`. Depends on: `BE-002` and `BE-002A`.
- **Implementation / rationale:**
  - Verified `GET /appointments/my` `doctor_id` alignment without name matching, keeping missing/invalid `doctor_id` fail-closed and `can_cancel` independent.
  - Removed `acknowledgeDifferingOutcome` and `Acknowledge & unlock actions` UI (`AppointmentCard.jsx`, `Appointments.jsx`, `appointmentManagementStore.js`), plus removed non-functional orphan alert dismissal.
  - Retained unresolved conflicting-write blocks for `UNRESOLVED`, `CHECKING`, `OBSERVED_DIFFERING`, `MISSING`, `REFRESH_FAILED`, and mutable `RESCHEDULE OBSERVED_MATCHING` (allowing banner dismissal only on terminal `CANCEL OBSERVED_MATCHING` where backend flags are both `false`), since direct endpoints lack idempotency keys/operation IDs to prove causal completion or rule out delayed gateway requests.
  - Moved the appointment store into account-scoped in-memory `AppointmentManagementProvider` (`App.jsx`), preserving in-flight and unresolved state across SPA navigation away from `/appointments` and clearing on logout, non-patient role switch, or account switch (cleared on page reload or browser tab closure; no browser storage used; clinical chat untouched).
- **Acceptance / required tests:** `13/13` appointment tests and `58/58` combined frontend regression suite (`node --test --test-timeout=15000 --test-concurrency=1`), `npm.cmd --prefix frontend run build` (`3151` modules, `8.91s`), targeted ESLint (`0 errors/0 warnings` across 11 files). Live `INT-001` remains required.

## BE-008 — Direct patient appointment idempotency and operation reconciliation

- **Priority / owner / status:** P1 / Unassigned (awaiting coordinator allocation) / ACCEPTED FOLLOW-UP — NOT_STARTED. Design and implementation follow initial `INT-001` verification; no implementation is authorized in CHECKPOINT-006. Durable direct mutation recovery remains a release-readiness dependency.
- **Problem / dependencies:** Direct patient `POST /appointments/{id}/cancel` and `POST /appointments/{id}/reschedule` (`BE-002`) currently have no `Idempotency-Key` support or persistent operation-reconciliation endpoint, so FE-002A must retain in-memory conflicting-mutation locks even on `RESCHEDULE OBSERVED_MATCHING` and cannot survive browser reloads or tab closures after uncertain failures. Depends on `BE-002`, `BE-002A`, and existing `BE-006`/`DB-003` operation patterns.
- **Proposed scope:** Persist keyed direct appointment mutation operations (`Idempotency-Key`) with deterministic replay/in-progress semantics and an authoritative reconciliation endpoint/fields so frontend can distinguish delayed in-flight work from committed outcomes across page reloads and multi-tab sessions.

## BE-002A — Correct patient appointment-list doctor identifier

- **Priority / owner / status:** P1 / Codex / UNIT_VERIFIED (2026-12-04 isolated backend scope).
- **Problem / source evidence:** FE-002 found `GET /appointments/my` omitted the authoritative `doctor_id` required by the availability route; the UI correctly failed closed.
- **Implementation / scope:** Added only `doctor_id: app.doctor_id` to patient-owned appointment list rows. No response model change, migration, mutation rule, or frontend source edit.
- **Acceptance / required tests:** Actual HTTP serialization, ownership filter, foreign-row exclusion, old fields/eligibility, availability path compatibility, and null/invalid/missing doctor handling; see TEST_RESULTS for the final targeted regression.
- **Verification / handoff:** UNIT_VERIFIED offline; FE-002 contract blocker resolved. Persisted database and browser behavior remain INT-001; QA-010B stays NOT_STARTED/NOT_READY.

## INT-001 — Verify appointment workflow

- **Priority / owner / status:** P1 / ChatGPT coordinator + both agents / NOT_STARTED (`GET /appointments/my` `doctor_id` contract corrected offline by BE-002A and aligned in FE-002A; persisted/browser authorization and resources still pending).
- **Problem / source evidence:** Source/mocks cannot prove live slot claim, rollback or user flow. Evidence: `backend/src/appointment_service.py; frontend/src/pages/patient/Appointments.jsx; frontend/src/context/AppointmentManagementContext.jsx`.
- **Files / dependencies:** `backend/tests/test_appointment_scheduling.py; backend/tests/test_appointment_encounter_postgres.py; frontend/src/pages/patient/Appointments.jsx; frontend/src/pages/patient/appointmentManagementStore.js; frontend/src/context/AppointmentManagementContext.jsx`. Depends on: BE-002, BE-002A (`doctor_id` on `GET /appointments/my`), FE-002/FE-002A, and authorized isolated DB.
- **Implementation / out of scope:** Run synthetic booking/cancel/reschedule, competing slot, linked visit, audit. Exclude: No real patients or main DB writes without approval.
- **Required FE-002 / FE-002A live browser/API cases:**
  - Verify `GET /appointments/my` includes `doctor_id`, `can_cancel`, `can_reschedule`, and `eligibility_reason`, uses exact `doctor_id` for `GET /appointments/doctor/{doctor_id}/availability`, and fails closed when `doctor_id` or eligibility booleans are missing/invalid without name matching.
  - Verify `Cancel` opens accessible confirmation modal with doctor/date/time/status, prevents duplicate submission while pending, returns `CANCELLED`, refreshes list, and disables obsolete controls; verify repeated cancel triggers `409 INVALID_STATE` refresh.
  - Verify `Reschedule` keeps physician fixed (no reassignment), loads `GET /appointments/doctor/{doctor_id}/availability`, clears stale slot on date change, ignores out-of-order availability responses, preserves original appointment on `409 SLOT_UNAVAILABLE`/`DOCTOR_UNAVAILABLE`/`UNCHANGED_SLOT` while refreshing availability, and commits `REQUESTED` status preserving appointment ID.
  - Verify `409 VISIT_WORKFLOW_REQUIRED`, `404 NOT_FOUND`, `403 PATIENT_REQUIRED`, `401`, `400`, `422`, and `503 SCHEDULING_NOT_READY` handling.
  - Simulate timeout / ambiguous 500 on direct cancel and reschedule: verify no automatic retry, no acknowledgement unlock button exists, unresolved restrictions persist across `OBSERVED_DIFFERING`, `MISSING`, `REFRESH_FAILED`, and mutable `RESCHEDULE OBSERVED_MATCHING` while `Check appointment status` (`GET /appointments/my`) shows current state accurately without claiming causal proof, navigating away from `/appointments` and returning preserves in-flight/unresolved state, zero clinical data enters browser storage, and logout/role-switch/account-switch clears in-memory state and suppresses late responses.
- **Acceptance / required tests:** Concurrency and rollback proven with approved fixtures. Tests: API + browser + PostgreSQL integration.
- **Verification level / handoff:** E2E_VERIFIED target; update INTEGRATION_TRACKER.
- **Blockers / completion evidence:** Test DB/fixtures authorization and live browser/API verification remain. The `doctor_id` contract blocker was resolved offline by BE-002A and aligned in FE-002A. Close only with Run IDs, row/sequence checks.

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

## QA-009 — Verify BE-001 persisted chatbot transaction atomicity

QA-009B (2026-12-03): A deterministic exception raised immediately after the real PostgreSQL COMMIT propagated through `process_patient_message`; its subsequent `rollback()` could not undo the committed booking, incoming and assistant messages, notification and audit rows. An independent connection verified one consistent committed action and no automatic retry. This verifies the behavior of this simulated acknowledgment failure, while transport-level failure remains unverified. QA-009 remains IN_PROGRESS because the API has no idempotency or uncertain-outcome reconciliation contract; see BE-006.

- **Priority / owner / status:** P1 / Codex / INTEGRATION_VERIFIED for the tested disposable patient-chat backend scope (QA-009D.2, 2026-12-03). QA-009, QA-009B, QA-009C and QA-009D.2 persisted evidence covers defined commit, rollback, concurrency, rejection, keyed replay and reconciliation paths. Genuine transport interruption and broader product/deployment scope remain unverified.
- **Problem / source evidence:** BE-001 persisted tests proved tested commit, rollback, rejection and concurrency paths. QA-009B established postcommit acknowledgment ambiguity; BE-006 added keyed replay and reconciliation. QA-009C and QA-009D.2 verified those paths on the disposable target. Genuine transport interruption remains unverified.
- **Files / dependencies:** `backend/src/clinical_chat/clinical_actions.py; backend/src/clinical_chat/orchestration.py; backend/tests/`. Depends on: BE-001, DB-002 (and DB-001).
- **Implementation / out of scope:** On an approved disposable PostgreSQL database with synthetic patients, verify successful commit, expected business conflict with preserved chat reply, unexpected flush/audit/assistant failure rollback of all request rows, concurrent slot/linked-encounter behavior, and post-failure persisted state. Do not claim rollback proves ambiguous commit outcome.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update `BACKEND_HANDOFF.md` and `TEST_RESULTS.md`.
- **Blockers / completion evidence:** Exact disposable PostgreSQL authorization and executed QA-009/QA-009B/QA-009C/QA-009D.2 evidence are recorded in TEST_RESULTS. Tested backend scope complete; transport, deployment and frontend remain separate.

## BE-007 — Clinical chat CORS compatibility

- **Priority / owner / status:** P1 / Codex / UNIT_VERIFIED (2026-12-04); live browser/API verification remains QA-010 NOT_STARTED.
- **Problem / change:** FE-006 found that the actual `backend/src/api.py` CORS allowlist omitted `Idempotency-Key` and exposed neither `Idempotency-Replayed` nor `Retry-After`. Added the one request header and two exposed response headers without changing origins, methods, credentials, authentication, or clinical operations.
- **Verification:** In-process production-app CORS tests cover allowed and unapproved preflight, response exposure on synthetic success/replay/in-progress/pending paths, auth, no-store, and unchanged restrictions. Isolated BE-006/auth/config regressions pass; see TEST_RESULTS. PostgreSQL, browser, and deployment remain unverified.

## FE-006A — Frontend patient chatbot recovery safety review & hardening

- **Priority / owner / status:** P1 / Antigravity / UNIT_VERIFIED (2026-12-04; live browser/API E2E pending in `QA-010`). Depends on: FE-006, BE-006, BE-007.
- **Confirmed defects & corrections:**
  - **(A) Unresolved metadata >24h expiry:** `loadPendingOperationMetadata` in `chatOperationStorage.js` silently cleared unresolved metadata after 24 hours, implying failure and allowing unsafe replacement requests even though backend `clinical_chat_operations` does not expire rows after 24h. Preserved valid unresolved metadata >24h for `GET` recovery, kept blocking new submissions, and added `isOperationMetadataAged` advisory banner notice.
  - **(B) Reconciliation attempt limit deadlock:** `MAX_RECONCILIATION_ATTEMPTS = 5` blocked manual `Check request status` permanently after 5 attempts. Separated bounded automatic polling (`MAX_AUTO_RECONCILIATION_ATTEMPTS = 5` in `ClinicalChatOperationContext.jsx` for `WAITING_COMPLETION` respecting `Retry-After`) from manual checks (`canCheckOperationStatus(..., { automatic: false })`), which remain available subject to `Retry-After` and a 2s rapid-request cooldown (`MANUAL_RECONCILE_COOLDOWN_MS`).
  - **(C) HTTP 503 & contract error handling:** `IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE`, `UNSUPPORTED_RESPONSE_SCHEMA`, `RESPONSE_UNAVAILABLE`, and retry-attempt `IDEMPOTENCY_CONFIG_UNAVAILABLE` were treated like pre-write `CONTRACT_ERROR`s that dropped optimistic messages and unblocked duplicate submissions. Added `OPERATION_STATUS.RECOVERY_UNAVAILABLE` (persisted in storage, blocks duplicates, preserves optimistic message, allows `GET` where valid such as `IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE` / retry `IDEMPOTENCY_CONFIG_UNAVAILABLE`, and offers consultation reload for unrecoverable snapshots), and ensured `409 IDEMPOTENCY_KEY_REUSED` also blocks new submissions until reconciled/dismissed.
  - **(D) Logout & same-account recovery:** `AuthContext.logout()` and `setAccountScope(null)` unconditionally wiped `sessionStorage`, unnecessarily losing unresolved operation identity for same-account re-login. Retained only the strict 6-field nonclinical metadata across logout while clearing all in-memory clinical state (`activeOperation`, `originalPayload`, `conversations`, `messagesByConversation`, `sessionEpoch += 1`), purging on cross-account login or non-patient login (`ClinicalChatOperationContext.jsx`).
  - **(E) Stale async history & late POST responses:** `loadConversations()` could overwrite newly committed/recovered conversations and `loadConversationMessages()` could revert updated conversation metadata on concurrent fetches; `executeWriteOperation` did not explicitly check `appliedOperationKeys.has(operation.key)` after `await`. Added `conversationsMutationSeq` / `conversationMutationSeqById` / `deletedConversationIds` guards and post-await `appliedOperationKeys` checks.
  - **(F) Shared HTTP client compatibility:** Confirmed `api.js` keeps auth/401/unkeyed behavior unchanged; enforced `requireIdempotencyKey: true` on all `chatOperationStore` patient writes.
  - **(G) Pre-existing lint issues:** Verified via read-only `git show HEAD` comparison that 4 errors + 1 warning existed before FE-006 (`App.jsx`, `AuthContext.jsx`, `ChatbotDrawer.jsx`). Fixed the 2 `no-unused-vars` `motion` lint errors via `MotionDiv`/`MotionButton` aliases (`App.jsx`, `ChatbotDrawer.jsx`); `2` `react-refresh/only-export-components` errors (`App.jsx:57` `useLayout`, `AuthContext.jsx:179` `useAuth`) remain untouched to avoid unrelated cross-page hook-export refactoring.
- **Verification / handoff:** `node --test` (`37/37` passed: 16 FE-006/FE-006A + 21 existing frontend regressions), `npm --prefix frontend run build` (`3143` modules passed), targeted ESLint (`0 errors/0 warnings` across 18 clinical-chat/FE-006A files including `ChatbotDrawer.jsx`), `git diff --check` (pass), new-file trailing-whitespace check (0 hits), `check_tracked_uploads.py` (pass). Ready for `QA-010` browser/API E2E; see `FRONTEND_HANDOFF.md`, `TEST_RESULTS.md`, and `SECURITY_AND_CLINICAL_SAFETY.md`.

## QA-010A — Low-memory browser/API integration preparation

- **Priority / owner / status:** P0 / coordinator + Codex / COMPLETED (preparation only, 2026-12-04).
- **Scope / evidence:** Offline resource, port, process, disposable cluster and dependency assessment; source-backed startup/isolation commands; synthetic fixture and cleanup design; browser matrix A–P; fault-interception plan. See [QA-010A plan](QA010A_BROWSER_API_PLAN.md). No service, database connection, fixture, migration or browser test was run. Available RAM was 791 MiB; offline cluster ID matched and state was shut down.
- **Next gate:** QA-010B requires separate live authorization, adequate RAM, reviewed exact-target fixture/cleanup implementation, and a reviewed deterministic response-stage fault method. No browser/API result is claimed.

## QA-010A.1 — Guarded browser fixture and cleanup tooling

- **Priority / owner / status:** P0 / Codex / UNIT_VERIFIED for offline tooling (2026-12-04). No database connection or fixture write.
- **Implementation:** `backend/scripts/qa010b_browser_fixture.py` adds explicit per-action opt-ins, exact disposable harness target/identity/schema/role checks, unique synthetic patients A/B and doctor, canonical future slot, strict protected manifest, read-only scoped verification and FK-ordered cleanup with ownership checks. `backend/tests/test_qa010b_browser_fixture.py` covers negative safety boundaries and rollback/recovery behavior with mocks.
- **Evidence / limits:** Focused offline selection passed 109 tests; see TEST_RESULTS and [QA-010A plan](QA010A_BROWSER_API_PLAN.md). Actual PostgreSQL behavior, browser integration, and response-stage interception remain NOT_VERIFIED. QA-010B remains NOT_STARTED/NOT_READY due to RAM and fault-tooling gate.

## QA-010B — Execute isolated browser/API integration matrix

- **Priority / owner / status:** P0 / coordinator + Antigravity + Codex / NOT_STARTED; NOT_READY at QA-010A handoff.
- **Scope / acceptance:** Under separate authorization, reverify exact disposable target and zero-row schema, create only scoped synthetic fixtures, start one loopback API worker and Vite, run [matrix A–P](QA010A_BROWSER_API_PLAN.md), independently inspect committed effects, clean only fixture rows, prove zero-row closure and fast-stop only the disposable cluster. Distinguish actual browser observations from simulated response loss/provider behavior. QA-010 parent remains NOT_STARTED until live execution.

## QA-010 — Verify FE-001, FE-003, FE-004, FE-005, and FE-006 live browser/API clinical display and chatbot reliability

- **Priority / owner / status:** P0 / Antigravity / NOT_STARTED.
- **Problem / source evidence:** FE-001, FE-003, FE-004, FE-005, FE-006, and FE-006A are `UNIT_VERIFIED` via Node unit tests and Vite build; live browser/API rendering of `PatientDashboard`, `Dashboard`, `AnalyticsPage`, `Profile`, `AIAnalysisCard`, `ReportDetailModal`, and `DoctorsPage` under empty, partial, real, invalid, and error states, as well as live browser/API execution of `PatientChatPage` and `ChatbotDrawer` (`FE-006`/`FE-006A`), remain unverified.
- **Files / dependencies:** `frontend/src/pages/patient/PatientDashboard.jsx; frontend/src/pages/Dashboard.jsx; frontend/src/pages/patient/AnalyticsPage.jsx; frontend/src/pages/Profile.jsx; frontend/src/components/AIAnalysisCard.jsx; frontend/src/components/ReportDetailModal.jsx; frontend/src/pages/patient/DoctorsPage.jsx; frontend/src/pages/patient/PatientChatPage.jsx; frontend/src/components/Chatbot/ChatbotDrawer.jsx; frontend/src/services/clinicalChatService.js`. Depends on: FE-001, FE-003, FE-004, FE-005, FE-006, FE-006A, and BE-007 (CORS update in `backend/src/api.py`, `UNIT_VERIFIED`).
- **Implementation / out of scope:** Verify live browser rendering against authorized synthetic backend/API responses for empty, partial, real, invalid, and failure states; confirm zero fabricated readings, trends, AI probabilities, blood group/allergy defaults, doctor credentials/assignments, or summary counts. For FE-006/FE-006A chatbot verification, exercise both `PatientChatPage` and `ChatbotDrawer` against real keyed `POST` requests, verify browser CORS access to `Idempotency-Key`, `Idempotency-Replayed`, and `Retry-After`, verify duplicate-click and navigation-remount prevention, verify bounded automatic polling (5 attempts) plus manual status check override, verify >24h recovery metadata preservation, simulate uncertain response/timeout/503 recovery and refresh/same-account re-login reconciliation via `GET /clinical-chat/operations/{operation_type}/{key}` (with retry disabled post-refresh/logout), verify same-key retry with original payload, verify cross-account isolation, and verify actual appointment booking/rejection outcome display.
- **Verification level / handoff:** E2E_VERIFIED target; update `FRONTEND_HANDOFF.md`, `TEST_RESULTS.md`, and `SECURITY_AND_CLINICAL_SAFETY.md`.

## BE-006 — Patient chatbot write idempotency and uncertain commit outcome contract

- **Priority / owner / status:** P1 / Codex + coordinator / INTEGRATION_VERIFIED for the tested disposable patient-chat backend scope (2026-12-03). QA-009C 13/13 and QA-009D.2 3/3 persisted cases passed with independent zero-row cleanup, alongside isolated regression 193 passed/20 opt-in skipped. FE-006 E2E and deployment remain separate.
- **Problem / evidence:** QA-009B proved a successful booking COMMIT can be followed by an exception observed by the caller. BE-006 addressed that tested ambiguity with actor-scoped keyed replay and authenticated reconciliation, now verified on the disposable target. Unkeyed requests still have no idempotency promise.
- **Implemented source:** BE-006B adds optional UUIDv4 patient-write keys, actor-scoped HMAC request matching, a completed-operation model and migration `d3e4f5a6b7c8`, transaction-scoped advisory lock coordination, atomic response snapshot persistence, identical POST replay and authenticated GET reconciliation. Unkeyed and clinician paths retain existing behavior. DB-003B installed the migration on the disposable target; QA-009C passed 13 persisted cases including real same-key concurrency.
- **Verification target:** QA-009D.1 resolved isolated appointment fixture failures; QA-009D.2 verified the real operation-row rollback/retry, equivalent accepted request replay and patient-message JSONB snapshot. FE-006 integration remains unstarted. Genuine transport interruption and broader nested-payload policy remain documented limits. No push while SEC-001 remains open.

## DB-003 — Verify BE-006 operation migration on the disposable PostgreSQL target

- **Priority / owner / status:** P1 / Codex + operator / INTEGRATION_VERIFIED for the approved disposable schema upgrade (2026-12-03). The original guarded command exited 0 but rolled back; DB-003A corrected transaction ownership. DB-003B independently verified a clean `c0d1e2f3a4b5` baseline and protected checkpoint, ran the corrected owner-role upgrade once, then verified committed `d3e4f5a6b7c8`, 104 empty application tables, 1,081 columns, operation constraints/indexes/grants, preserved clinical guards and restricted-harness read-only preflight. Controlled shutdown and 200 isolated tests passed. Live fresh-bootstrap, archive restore, DB-001 historical/deployed schema and BE-006 persisted behavior remain separate gaps.

DB-003A (2026-12-03): Source correction UNIT_VERIFIED. The exact-target guard and Alembic migration now run in one explicitly owned SQLAlchemy transaction on the same connection. The outer context commits only after Alembic succeeds; guard/migration failures roll back, and a commit error propagates without reported success. Fifteen focused guard tests and 198 isolated tests passed; offline revision/SQL and 104-table/1,081-column metadata checks passed. No PostgreSQL startup or connection. Installed revision and disposable harness remain `c0d1e2f3a4b5`; DB-003 remains IN_PROGRESS.

## DB-003B — Reviewed retry of the disposable BE-006 migration

- **Priority / owner / status:** P1 / Codex + operator / INTEGRATION_VERIFIED for the exact disposable migration. Independent admin/test-role catalog checks and the updated harness passed; no privilege adjustment was needed. QA-009C and FE-006 remain separately authorized tasks. See TEST_RESULTS and DATABASE_SCHEMA for actual installed evidence.

## FE-006 — Patient clinical chat retry and reconciliation UI

- **Priority / owner / status:** P1 / Antigravity / UNIT_VERIFIED (2026-12-03; live browser/API E2E pending in `QA-010`). Depends on verified BE-006 backend contract and DB-003. Implemented shared operation management (`frontend/src/clinicalChat/*`, `ClinicalChatOperationContext.jsx`), extended `clinicalChatService.js`, logout cleanup in `AuthContext.jsx`, and integrated `PatientChatPage.jsx`, `ChatbotDrawer.jsx`, and `ChatOperationBanner.jsx` with canonical lowercase UUIDv4 keys, uncertain-outcome state, same-key retry with frozen original payload, bounded `GET /clinical-chat/operations/{operation_type}/{key}` reconciliation, ID-based deduplication, and `sessionStorage` metadata-only persistence (no clinical text stored). `node --test` (32/32 across FE-006 + existing frontend models), `vite build`, targeted `eslint`, `git diff --check`, and `check_tracked_uploads.py` passed. Separate backend CORS blocker identified in `backend/src/api.py` (`Idempotency-Key` missing from `ALLOWED_CORS_HEADERS`; `expose_headers` missing for `Idempotency-Replayed` and `Retry-After`).

## QA-009C — Persisted patient chat idempotency and reconciliation proof

- **Priority / owner / status:** P1 / Codex + QA / INTEGRATION_VERIFIED for the defined tested disposable backend scope after QA-009D.2 (2026-12-03). QA-009C passed 13/13 original cases; QA-009D.2 passed all three gap cases. Independent cleanup left 104 application tables empty and the cluster stopped. Genuine transport interruption remains NOT_VERIFIED. See TEST_RESULTS final matrix.

## QA-009D.1 — Isolated regression resolution and gap preparation

- **Priority / owner / status:** P1 / Codex / UNIT_VERIFIED for isolated scope (2026-12-03). Corrected obsolete Phase 4D appointment test date/slot/mock fixtures; all five rules tests now reach intended branches and pass. Added isolated operation-flush rollback/retry, canonicalization and patient-safe snapshot tests. Same isolated regression selection: 193 passed, 20 persisted skipped. Prepared three additional opt-in PostgreSQL cases without running them. See TEST_RESULTS coverage matrix. No production feature, database or migration change.

## QA-009D.2 — Execute prepared persisted gap cases

- **Priority / owner / status:** P1 / Codex + operator / INTEGRATION_VERIFIED for the approved exact-target three-case scope (2026-12-03). `test_operation_row_constraint_failure_rolls_back_booking_then_same_key_retries`, `test_equivalent_create_representations_replay_without_new_rows`, and `test_stored_patient_message_snapshot_has_only_declared_fields` passed 3/3 using restricted-role synthetic writes. Independent admin/test checks found revision `d3e4f5a6b7c8`, 104 tables, 1,081 columns, zero rows after scoped cleanup; cluster fast-stopped. Original 13 did not need rerun; isolated regression 193 passed/20 persisted skipped. See TEST_RESULTS.

## DB-001 — Reconcile migration and installed schema

- **Priority / owner / status:** P1 / Codex + operator / NOT_STARTED.
- **Problem / source evidence:** Source head and old docs cannot prove current database state. Evidence: `backend/alembic/versions/c0d1e2f3a4b5_appointment_slot_guard.py; backend/docs/appointment_slot_rollout.md`.
- **Files / dependencies:** `backend/alembic/versions; backend/docs; docs/shared/DATABASE_SCHEMA.md`. Depends on: Approved read-only identity preflight.
- **Implementation / out of scope:** Document chain and compare exact installed revision/index/constraint. Exclude: No migration/DDL without approval.
- **Acceptance / required tests:** Source and installed state independently recorded. Tests: Read-only guarded preflight.
- **Verification level / handoff:** INTEGRATION_VERIFIED target; update DATABASE_SCHEMA; DEPLOYMENT_GUIDE.
- **Blockers / completion evidence:** Connection authorization. Close only with Sanitized revision/schema evidence.

## DB-002 — Provision approved disposable PostgreSQL integration environment

DB-002B.2 (2026-11-30): initdb succeeded; native startup failed with socket bind permission denied on 127.0.0.1:55432. Cluster remains shut down and preserved. Offline system ID `7713911594975124980`; no connected verification or application database creation. See TEST_RESULTS. Diagnosis and retry require operator approval.

- **Priority / owner / status:** P1 / Codex + operator / IN_PROGRESS (DB-002B.1 safety preparation only; provisioning not authorized).
- **Problem / source evidence:** Persisted transaction, constraint, and concurrency tests (`QA-009`, `INT-001`, `QA-001`–`QA-008`) require an isolated disposable PostgreSQL environment using synthetic fixtures only.
- **Files / dependencies:** `backend/tests/integration_harness.py; backend/tests/disposable_lab_harness.py; backend/alembic/versions/`. Depends on: Explicit operator approval.
- **Implementation / out of scope:** Provision an isolated disposable PostgreSQL target with exact identity guard and synthetic fixtures; never touch shared/production databases or real patient data. All PostgreSQL operations require separate explicit operator approval.
- **Verification level / handoff:** INTEGRATION_VERIFIED prerequisite; update `TEST_RESULTS.md` and `DEPLOYMENT_GUIDE.md`.
- **Blockers / completion evidence:** BE-005 checkpoint `1dd65aadaaa3c47deb5dae106ac51e4c5a797a56`; native PostgreSQL 18.6 is preferred because of limited RAM. Native data/log paths were absent and no port 55432 listener was reported at preparation; 97 mock tests passed. Separate operator approvals required before initialization, startup, roles, bootstrap, test writes, stopping or teardown. Docker deferred.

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

## BE-005 — Clinical PDF data integrity

- **Priority / owner / status:** P0 / Codex / UNIT_VERIFIED (PDF text extraction only; live API/database verification pending).
- **Problem / source evidence:** `backend/src/pdf_generator.py:88` falls back to `0.85` (`report_data.get('probability') or 0.85`), line 90 fabricates `'Low'` risk fallback when `risk_level` is missing, and line 93 labels probability as `'Model Confidence'`.
- **Files / dependencies:** `backend/src/pdf_generator.py`; targeted backend PDF tests (`backend/tests/`). Depends on: DOC-001.
- **Implementation / out of scope:** Preserve valid zero probabilities; reject missing, malformed, and out-of-range probabilities; remove fabricated risk classifications; use accurate model probability terminology; display unavailable when information is missing; inspect directly related PDF clinical fallbacks. Exclude: Do not use real patient data; do not modify unrelated PDF layout unless required for missing-data display.
- **Acceptance / required tests:** Targeted regression tests added and passing; synthetic PDF output generated and inspected with no fabricated clinical values.
- **Verification level / handoff:** UNIT_VERIFIED target; update `BACKEND_HANDOFF.md`, `KNOWN_ISSUES.md` (`KI-016`), and `TEST_RESULTS.md`.
- **Blockers / completion evidence:** 14 synthetic PDF tests passed with extracted-text assertions; 32 existing appointment tests passed. No database, live API, or visual PDF verification.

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

DB-002B.2 recovery (2026-11-30): Windows exclusion 55376–55475 explained the failed 55432 bind. One approved retry succeeded at 127.0.0.1:15432. Connected identity matched offline system ID 7713911594975124980 and D:/MediNexus-TestDB/db002/pgdata; maintenance role only, SCRAM and requested memory/durability settings verified. 97 mock tests passed. Cluster left idle; no application resources created. See TEST_RESULTS for evidence. DB-002 in progress; DB-001/QA-009 unverified. Application database/role creation needs separate approval.
DB-002B.3 (2026-11-30): exact preflight matched cluster 7713911594975124980 at 127.0.0.1:15432, dedicated data directory, PostgreSQL 18.6 and SCRAM. Created only medinexus_db002_owner and medinexus_db002_test (LOGIN, no superuser/CREATEDB/CREATEROLE/replication/BYPASSRLS; test membership count 0) and medinexus_lab_disposable_test owned by owner. Revoked database PUBLIC access and granted test CONNECT. Schema grant/default-privilege step stopped before mutation because maintenance pgpass lacked a line for the new database. Read-only checks: owner and test connect; public schema still grants PUBLIC USAGE, test has no CREATE; zero public relations and zero owner default ACL entries. Credentials stored outside Git in restricted private files. Preserve partial state; no automatic retry/drop. DB-002 IN_PROGRESS; DB-001/QA-009 unverified. Next approval: complete scoped schema privilege/default ACL configuration after adding a private maintenance passfile entry. No bootstrap, migration, synthetic records or persisted tests.
DB-002B.3 completion attempt (2026-11-30): Added only the exact maintenance pgpass entry for medinexus_lab_disposable_test; original entry preserved, no wildcard, private ACL grants inherited FullControl only to KRUNALSINH-PC/morik. Read-only preflight matched 127.0.0.1:15432, PostgreSQL 18.6, data directory D:/MediNexus-TestDB/db002/pgdata and approved offline/connected system ID 7713911594975124980. Owner/test connections work; roles retain least-privilege attributes and no test memberships. Zero public objects/default ACLs. Permission work stopped before mutation: both owner and test role receive InsufficientPrivilege for current_setting('data_directory'), which disposable_lab_harness.verify_identity requires. Granting broad pg_read_all_settings would conflict with the requested least privilege. Existing database-level PUBLIC revocation and test CONNECT remain; public schema still grants PUBLIC USAGE. No schema grants/default privileges/bootstrap/tests. Resolve the identity-check contract under separate review before resuming.
DB-002 identity review (2026-11-30): restricted test role can read cluster system ID directly but cannot read data_directory; PostgreSQL 18 parameter grants offer SET/ALTER SYSTEM, not narrow read. Selected proposed security-definer function exposes only data_directory to the test role, with explicit owner, search path and ACL checks; creating it needs separate approval. Harness now calls it on each restricted connection and compares fixed path plus direct system ID. 99 mock tests passed; live read-only preflight confirmed approved cluster ID/path and helper absent. Pending schema grants/default privileges remain untouched; DB-002 IN_PROGRESS, DB-001/QA-009 unverified.

DB-002B.3 final (2026-11-30): Exact target and offline/connected system ID reverified. Protected maintenance-owned db002_identity.data_directory() helper installed with test-only invocation; restricted live harness identity check passed. PUBLIC public-schema access revoked; owner CREATE and test USAGE without CREATE verified. Owner default table DML/sequence USAGE+SELECT ACLs and PUBLIC function EXECUTE revocation verified. Zero application relations; independent owner/test login and 99/99 isolated mock tests passed. DB-002 IN_PROGRESS. Next separately approved task: fresh schema bootstrap, then read-only schema/revision/object and actual privilege verification. DB-001/QA-009 remain NOT_VERIFIED.

DB-002B.4 blocker (2026-12-03): Source review of `bootstrap_fresh_db.py` found `assert_database_empty()` rejects every nondefault schema and its object query rejects every non-system routine. The approved `db002_identity.data_directory()` therefore prevents bootstrap before application DDL. No preflight connection or mutation occurred. Next approval: narrowly update the bootstrap guard to recognize only this exact, independently verified protected helper/schema, add fail-closed regression tests, then repeat exact-target preflight and authorize one fresh bootstrap. DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED.

DB-002B.4 blocker (2026-12-03): Source review of `bootstrap_fresh_db.py` found `assert_database_empty()` rejects every nondefault schema and its object query rejects every non-system routine. The approved `db002_identity.data_directory()` therefore prevents bootstrap before application DDL. No preflight connection or mutation occurred. Next approval: narrowly update the bootstrap guard to recognize only this exact, independently verified protected helper/schema, add fail-closed regression tests, then repeat exact-target preflight and authorize one fresh bootstrap. DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED.

DB-002B.4 correction (2026-12-03): Targeted guard and fail-closed tests implemented; 128/128 focused mocks passed. Read-only `pg_ctl` status on exact approved data directory returned `no server running`. No connection or schema mutation. Next approval: start only the verified disposable cluster, then repeat exact-target live preflight before one bootstrap. DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED.

DB-002B.4 correction (2026-12-03): Targeted guard and fail-closed tests implemented; 128/128 focused mocks passed. Read-only `pg_ctl` status on exact approved data directory returned `no server running`. No connection or schema mutation. Next approval: start only the verified disposable cluster, then repeat exact-target live preflight before one bootstrap. DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED.

DB-002B.4 startup preflight (2026-12-03): Exact target config/system ID matched, but stale postmaster.pid and `in production` control state conflict with `pg_ctl: no server running`; PID 16988 and 15432 listener absent. Stopped before startup per mismatch gate. Next: review crash state and authorize a targeted recovery/startup plan; preserve files. DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED.

DB-002B.4 startup preflight (2026-12-03): Exact target config/system ID matched, but stale postmaster.pid and `in production` control state conflict with `pg_ctl: no server running`; PID 16988 and 15432 listener absent. Stopped before startup per mismatch gate. Next: review crash state and authorize a targeted recovery/startup plan; preserve files. DB-002 IN_PROGRESS; DB-001/QA-009 NOT_VERIFIED.

DB-002B.4 recovery diagnosis (2026-12-03): Ten active postgres.exe processes could not be tied to or ruled out from the approved data directory because Windows withheld command lines, paths and owners. Exact cluster still has stale `in production` state/PID; no 15432 listener. Stopped before offline backup and startup per process-isolation gate. Next: obtain trusted process-to-data-directory evidence; then complete protected backup and standard recovery. DB-002 IN_PROGRESS.

DB-002B.4 recovery diagnosis (2026-12-03): Ten active postgres.exe processes could not be tied to or ruled out from the approved data directory because Windows withheld command lines, paths and owners. Exact cluster still has stale `in production` state/PID; no 15432 listener. Stopped before offline backup and startup per process-isolation gate. Next: obtain trusted process-to-data-directory evidence; then complete protected backup and standard recovery. DB-002 IN_PROGRESS.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.

QA-009 persisted subset (2026-12-03): Exact disposable preflight passed at 127.0.0.1:15432, system ID 7713911594975124980, expected helper/schema/revision and 103 empty application tables. New opt-in restricted-role test module exercised real commits for initial conversation, booking, reschedule and cancellation; actual duplicate booking safe rejection; five injected precommit action/notification/audit/assistant/commit failures with independent rollback comparisons; and two-connection competing booking with the database unique index rejecting the loser. Final persisted run 3/3 passed (7.64s). Independent post-run snapshot found all 103 tables empty after scoped cleanup. Isolated mock suite 160 passed, 3 persisted tests skipped by default. Ambiguous post-commit outcome remains unverified, so QA-009 IN_PROGRESS and BE-001 persisted verification is partial. Controlled fast shutdown of only the disposable cluster succeeded; offline control state shut down. DB-001 historical migration/deployed schema NOT_VERIFIED.
## SEC-001 — Clinical Data Repository Exposure and History Remediation

- **Priority / owner / status:** P0 / coordinator + security owner / IN_PROGRESS.
- **Confirmed finding:** Four files under `backend/uploads/` were tracked from the initial commit and remain in historical Git objects and both CHECKPOINT-002 snapshots. SEC-001B removed only their current index entries, preserved local working copies, restricted both backup ACLs, and added a tracked-upload check. The operator reports four public samples with no identifiable patient information observed and confirms the GitHub repository is public. Provenance, licensing, redistribution rights, and current remote availability remain unverified; no patient-data breach is confirmed.
- **Acceptance criteria:** Current tracking containment and backup access restriction are complete. SEC-001C should assess provenance, licensing, current remote availability, and whether separately approved history remediation is warranted. Preserve historical evidence; no rewrite or remote change is authorized.
- **Checkpoint scope:** CHECKPOINT-003 creates a source-only backup excluding uploads and Git objects. SEC-001 remediation is not part of this checkpoint.
