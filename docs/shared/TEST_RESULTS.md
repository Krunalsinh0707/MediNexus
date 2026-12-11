# Test and verification register

## BE-008-NATIVE — authorized persisted verification (2026-12-11)

**BE_008_PERSISTED_VERIFIED within the approved disposable native scope.** Initial clean workspace/branch/HEAD matched feature/backend-appointment-reliability, implementation f01f40782a303ef6f7e274a9f0c1bfb8096f12fc, parent 24ebd513d35467da4a7e7a7dfefcd0e6a10d95ce; migration ancestry d3e4f5a6b7c8→f0a1b2c3d4e5 matched. Owner's BE-008-NATIVE attachment explicitly authorized conditional disposable startup, the one migration, required scoped privileges, nine native cases/fixtures/cleanup, independent verification, state restoration and a local verification commit. No push.

**Exact target:** medinexus-disposable-cloud-db / container 5d905471412774df2d6ff540d559c85d36f7c2d83d49711d2e3d0c09509678fc; image sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328; volume medinexus-disposable-cloud-pgdata; network medinexus-disposable-cloud-net / bca2406094fb7daaf167383bbcb2a3b4fa74929879acdac861d166118ca9324e. Host binding only 127.0.0.1:25432, bridge 172.18.0.2:5432; database medinexus_lab_disposable_test, PostgreSQL 18.7, physical and connected system ID 7716479205329244196. Profile SHA cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0 matches the approved protected file. Initial available RAM 12,007,844KiB; private mount/credential paths and separation from application storage verified. Physical control ID was read from stopped container pg_control without extraction to Git. Initial disposable/application containers stopped; port forwarding absent. Only the exact disposable container was started.

Prepared harness executed from the authorized workspace with existing interpreter /workspaces/MediNexus-latest/backend/.venv/bin/python; no packages installed. Task-local /tmp/be008_native_run.py adapts the documented isolated launcher, strips application URLs and inherited HMS/PG settings, supplies pinned profile/per-role private passfiles, and selects exactly the reviewed action flag. Native mode supplies restricted test-role-only credentials/gates and generates synthetic HMAC/auth secrets in child memory without printing/storing them. No real credential contents were read into reports/Git. Initial system-Python helper import failed for missing Alembic before database work; using the existing backend interpreter resolved that environment issue without changing guards.

| Exact action | Result |
|---|---|
| docker --host unix:///var/run/docker.sock start 5d905471412774df2d6ff540d559c85d36f7c2d83d49711d2e3d0c09509678fc | exit 0; initially stopped disposable only |
| python /tmp/be008_native_run.py verify-before | exit 0; independent admin/owner/test proof, d3e4f5a6b7c8,104 tables/1081 columns, zero rows |
| python /tmp/be008_native_run.py upgrade | invoked once, exit 0; only reviewed f0 revision committed; complete precommit and independent three-role postcommit proof passed |
| python /tmp/be008_native_run.py verify-after | exit 0; separate pre-fixture three-role full new-schema/zero-row proof |
| python /tmp/be008_native_run.py native (first attempt) | exit 1; first case stopped on over-narrow RESTRICT SQLSTATE assertion, 1 failed in 26.14s; fixture cleanup completed |
| python /tmp/be008_native_run.py verify-after | exit 0; independently proved intact new schema and zero rows after failed test cleanup |
| python /tmp/be008_native_run.py native (corrected assertion) | exit 0; **9 passed in 162.78s (0:02:42)**; affected first case plus eight previously unrun cases |
| python /tmp/be008_native_run.py final | exit 0; full prepared three-role verifier plus explicit independent per-role actual inventory/zero/prepared-transaction counts |
| docker --host unix:///var/run/docker.sock stop --time 30 5d905471412774df2d6ff540d559c85d36f7c2d83d49711d2e3d0c09509678fc | exit 0; restores initial stopped state, retains upgraded volume/schema |

Native child command: existing interpreter `-B -m pytest -q --tb=short -x backend/tests/test_be008_persisted.py`, authorized `HMS_BE008_PERSISTED=1`, `HMS_BE008_TEST_APPROVAL=f0a1b2c3d4e5`, all existing target/profile/role/URL isolation gates retained. No historical infrastructure or ML suite was repeated. No schema retry, downgrade, broad grant, restore, truncation or unrelated migration. Existing owner default privileges correctly granted new test-role DML and sequence USAGE/SELECT; manual permission changes were unnecessary.

**Nine exact native scenarios:**

1. Cancellation/replay visibility through new Session transactions; equal historical body, one operation/notification/audit effect; foreign actor GET and mutation denied; reviewed new RESTRICT constraints block appointment/user parent deletion.
2. Reschedule twice with different keys, replay/GET first historical result while current slot is newer; commit/replay UNCHANGED_SLOT business rejection without additional notification/audit.
3. Notification before-flush failure: full action/effect/operation rollback and no committed result.
4. Audit before-flush failure: same independent rollback/visibility checks.
5. Operation before-flush failure: same rollback/no committed result checks.
6. Real COMMIT followed by injected lost acknowledgment: safe 503 unresolved, subsequent original-key GET/replay returns the committed cancellation with single effects; no automatic re-execution.
7. Same-key overlap on separate connections: held transaction advisory lock yields pending reconciliation and 409 contention, then original commit/replay without duplicate effects. Native pending service result is None; HTTP202 formatting is covered by retained offline HTTP tests, not a live HTTP server here.
8. Different-key overlapping cancellation requests:200 then409 eligibility result, two terminal operations, one mutation/notification/audit. No cross-key deduplication claim or direct forced measurement of row-lock wait.
9. Existing occupied-slot rejection, same-key changed-payload409 conflict and unchanged slots. This does not force simultaneous slot claims against the unique index.

Added assertions address critical native ownership/retention requirements missing from the original first case. The first RESTRICT attempt correctly raised SQLSTATE 23001 (psycopg.errors.RestrictViolation), while the test initially expected only 23503 (ForeignKeyViolation). Corrected the assertion to accept 23001/23503 **and require one of the exact two reviewed appointment operation FK names**. Catalog expectations and application/migration logic were not relaxed or changed. Scoped cleanup and independent three-role zero proof were established before rerunning. Unique final coverage is nine passing cases, not ten passing scenarios. No genuine network fault is claimed; response loss is deliberately injected after actual COMMIT.

**Final independent measured results:**

| Connected role | Revision | Application tables | Columns | Application rows | Prepared transactions | System ID |
|---|---|---:|---:|---:|---:|---|
| medinexus_db002_admin | f0a1b2c3d4e5 |105|1095|0|0|7716479205329244196|
| medinexus_db002_owner | f0a1b2c3d4e5 |105|1095|0|0|7716479205329244196|
| medinexus_db002_test | f0a1b2c3d4e5 |105|1095|0|0|7716479205329244196|

The unchanged independent verifier checked full types/nullability/defaults/identity, constraints/indexes/FKs, sequences, ACL/default grants, RLS/persistence, clinical/appointment/chat guards, helper integrity, actual role/physical/connected identities and no unrelated clients. Counts exclude alembic_version. Each fixture deleted only its synthetic actor operations before appointments/doctor/department/users, plus fixture-owned notifications/audits; all 105 application tables empty after cleanup. No immutable clinical records were created or bypassed. Identity sequences may advance and were not reset.

Final Docker/physical proof: disposable Running=false, ExitCode 0, system ID 7716479205329244196 and upgraded medinexus-disposable-cloud-pgdata retained. Application container 534af262610b remained stopped, StartedAt 2026-12-08T18:45:40.740874981Z, FinishedAt 2026-12-09T04:36:07.123466162Z. Application URL/credentials were absent from execution environments; all connections were explicitly pinned to the approved disposable DB. No application connection/mutation or unrelated service operation. Final forwarding 25432 absent; clinical ML and FE-008 remain disabled.

Static post-verification: `python -m compileall -q backend/tests/test_be008_persisted.py`, `git diff --check`, `python backend/scripts/check_tracked_uploads.py` pass. Upload guard reports no tracked runtime uploads. Verification checkpoint contains only the strengthened native test and evidence/handoff documents; no runtime launcher, credentials/private env, uploads, models, logs/dumps or generated files.

[Precise Antigravity correction handoff](../../backend/docs/be008_frontend_corrections.md) includes exact committed-success/rejection, pending/missing/unresolved JSON, HTTP statuses/error codes, source/test references, current incompatible paths and regression cases. Persisted terminal business rejection is never inferred from failed lookup or pre-write retry denial; metadata/action locks must survive refresh failure. FE-008 stays disabled pending its three fixes and combined browser/API review. Browser/deployed bearer-auth E2E, genuine transport faults, forced concurrent slot-claim races and application DB migration remain outside this verification scope.

## BE-008 — offline implementation verified, native pending (2026-12-11)

**Status: BE_008_IMPLEMENTATION_VERIFIED_NATIVE_PENDING.** No application or disposable database connection, Docker/service action, migration execution, fixture provisioning, ML inference or retraining occurred. Native proof is not claimed. Initial worktree was clean on approved ML `24ebd513d35467da4a7e7a7dfefcd0e6a10d95ce`, parent `9b70d6328b440457fc334ef0ee7a6a510f6db995`. Created feature/backend-appointment-reliability from that exact baseline. `git ls-remote --heads origin` matched approved ML/report/combined frontend refs and preserved branches. Combined frontend e88670fe was fetched/read-only inspected; no FE-008A commit existed.

User supplied FE-008 local afdcb5b and the exact endpoint/header/HMAC/advisory/safety requirements. Subsequent `git ls-remote --heads origin feature/frontend-appointment-reliability` found **c3dff5c4bd3ecaf698dacf09e3d4527dfb5d8559**. Fetched that branch for read-only git show inspection of hospitalService.js, appointmentManagementModel.js, appointmentManagementStore.js, appointmentManagement.test.js and API_CONTRACTS.md. Aligned backend success envelope appointment_id, pending detail.code body, read-without-HMAC semantics and lock domain medinexus:appointments:v1. Published frontend validator accepts successful committed response_status200 but not terminal business-rejection envelopes; broad manual retry pre-write/auth errors can prematurely classify original uncertainty as rejection, and confirmed-rejection store path clears metadata before authoritative refresh. These activation gaps are documented in FRONTEND_HANDOFF/KNOWN_ISSUES and [detailed handoff](../../backend/docs/be008_appointment_reliability.md). No frontend tests/build were rerun or source edited; owner-reported frontend evidence is not backend evidence. No branch merge.

**Final focused command:**

```bash
SECRET_KEY=synthetic-be008-only PYTHONPATH=backend:backend/tests /workspaces/MediNexus-latest/backend/.venv/bin/python -m pytest -q backend/tests/test_be008_operations.py backend/tests/test_be008_migration.py backend/tests/test_be008_persisted.py backend/tests/test_be002_direct_appointments.py backend/tests/test_chat_idempotency.py backend/tests/test_appointment_scheduling.py backend/tests/test_appointment_rules_phase4d.py backend/tests/test_linux_fresh_bootstrap.py::test_source_head_mismatch_stops_without_engine
```

**135 passed, nine skipped, nine existing Pydantic class-Config deprecation warnings in 3.95s; exit 0.** Source/model/mock tests only. Native module's nine cases were collected and skipped by the explicit HMS_BE008_PERSISTED gate; HMS_BE008_TEST_APPROVAL also independently gates fixture use. The fresh-bootstrap selection is only the directly relevant source-head fail-closed test, not a rerun of historical infrastructure. Clinical-chat idempotency suite includes its existing transaction/replay/failure checks; no unrelated clinical integration fixture or SessionLocal-based tests were selected.

Coverage: valid/invalid UUIDv4, dedicated HMAC config absence/malformed/duplicate-version/secret reuse rejection, canonical actor/type/path/payload/version binding, stable JSON ordering, first result/replay/different-fingerprint conflict, actor/type/key separation, current ownership recheck, missing-result semantics, lock busy/Retry-After, historical snapshot preservation, confirmed business rejection after savepoint rollback, transient/auth/ownership failures not cached, operation/commit/mutation injected failures, lost acknowledgment after simulated commit and original-key reconciliation without duplicate notification/audit effects, version rotation/historical-key fail-closed, safe snapshot filtering, headers/status/role/schema errors, missing-HMAC read-only reconciliation, HTTP no-store on authorization/validation/lookup errors, and legacy unkeyed compatibility. Advisory SQL/ownership filters and exact published lock-domain hash are inspected. Mock rollback tests are not native atomicity/concurrency evidence.

Offline migration coverage: sole new revision f0a1b2c3d4e5 directly after d3e4f5a6b7c8, new table/columns/types/nullability/identity/FK/constraint/index model-vs-revision consistency, PostgreSQL upgrade SQL generation, downgrade lock/row-refusal ordering and SQL generation, exact task-specific migration opt-in/target rejection, no invalid action access to configuration, full independent catalog constraint/index expression compatibility for new metadata and frozen snapshot validation. Synthetic migration operations never connect. Initial local prototype reused a pre-existing historical revision identifier; graph validation caught it and the new revision was renamed before any execution/staging. Final sole-head proof passes with no duplicate revisions. Initial HMAC/JWT reuse fixture included a NUL in an environment value; corrected the synthetic fixture string, with no production relaxation.

**Static commands:**

```bash
python -m compileall -q backend/src/appointment_operations.py backend/src/models.py backend/src/routers/appointments_router.py backend/alembic/versions/f0a1b2c3d4e5_appointment_operations.py backend/scripts/be008_migration.py backend/scripts/linux_fresh_bootstrap.py backend/tests/test_be008_operations.py backend/tests/test_be008_migration.py backend/tests/test_be008_persisted.py
python backend/scripts/check_tracked_uploads.py
git diff --check
```

All pass, exit 0. Upload guard reports no runtime uploads tracked. An offline metadata compilation script using current_metadata, CreateTable/CreateIndex and postgresql.dialect compiled **415 statements**, **105 application tables**, **1,095 columns**. Explicit old-baseline metadata remains **104/1,081**. validated_module_ddl returns **301 unchanged frozen statements** with the original snapshot hash; frozen artifact was not edited. ScriptDirectory sole head **f0a1b2c3d4e5**, parent **d3e4f5a6b7c8**. No actual upgrade/downgrade, PG catalog reflection, native constraint/ACL/lock/visibility/cleanup or real transport fault is claimed.

**Prepared, unexecuted native cases:** cancellation/replay/committed visibility/foreign-actor lookup; historical rescheduling and cached business rejection; three before-flush failures (notification/audit/operation) with independent rollback comparison; actual COMMIT followed by injected acknowledgment loss; concurrent same-key requests/202 lookup/409 contention; concurrent different-key row-state eligibility; slot conflict/key-reuse conflict. Independent sessions, restricted test role, exact target identity/schema/catalog/privileges, empty preflight and fixture-scoped cleanup are required. Nine cases remain skipped, not passed. Real acknowledgment-loss simulation is not a genuine network fault.

[Guarded consolidated approval plan](../../backend/docs/be008_appointment_reliability.md) is concrete and prepared: exact 127.0.0.1:25432 / medinexus_lab_disposable_test / container medinexus-disposable-cloud-db / system ID7716479205329244196, protected pinned profile and isolation, independent admin/owner/test-role old/new complete catalog/ACL/empty checks, one owner DDL transaction introducing appointment_operations and head stamp, synthetic restricted-role tests/scoped cleanup, independent zero-row closure and stop-without-retry recovery on ambiguity. Application DB remains prohibited. The provided owner request sections10–11 explicitly withhold schema-changing execution authorization; implementation/local checkpoint is complete before requesting that consolidated approval. FE-008 flag and research inference remain disabled; release/clinical/deployment readiness is not claimed.

## BE-ML-001/002 — final research inference verification (2026-12-11)

**Result: BE_ML_001_002_RESEARCH_INFERENCE_VERIFIED for local backend research scope.** Docker/browser/deployed state and clinical validation remain NOT_VERIFIED. No application lifespan/service/database startup, connection, mutation, migration, seed or real patient data was used. No existing backend dependency was downgraded or replaced. Normal authenticated production access still uses the existing current-user dependency; test HTTP authentication is explicitly overridden.

Baseline: initial `git status --porcelain=v1` empty; HEAD `9b70d6328b440457fc334ef0ee7a6a510f6db995`. Created authorized `feature/backend-research-ml` from that exact commit. `git ls-remote --heads origin` verified baseline `2c708255acbce08d0f4f9ab1b427532ee8fe4f00`, report integration `9b70d6328b440457fc334ef0ee7a6a510f6db995`, research frontend `1968263241c7c9015f91cccb467446fd78fb55b1`, deployment readiness `bdb3a9b53146f9a419940fe17854187e68a12152`. Fetched frontend for read-only `git show` inspection of service/view-model/validation contracts; no merge. In-sandbox DNS failed, so remote reads used the approved network execution context.

Package: `/home/codespace/medinexus-transfer/medinexus_ml_integration_package.zip`, exactly **24,698 bytes**, SHA-256 **898c70afed1d9fb62a274adc6730a780e47040e413a51e68ebf8117ab5c33f3f**. `zipfile.testzip()` returned None. Explicit 14-entry inventory, regular/nonexecutable file types, no duplicate/traversal/symlink paths, transfer manifest sizes/hashes, all 13 manifest file hashes and both model checksum lists passed. `extract_package` securely extracted into protected external `/home/codespace/medinexus-research-ml/artifacts` and verified metadata/schema/evaluations before any deserialization. Source pins every expected file hash. Heart pipeline SHA `04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21`; diabetes pipeline SHA `bc9e1eb2d486d9033eff302b700f814f842798fc3e69efc022c30d6033b5ff4f`.

Isolation setup: system `python3.12 -m venv` failed for missing ensurepip; uv created an initial 3.13.8 venv, but its dependency installation timed out. pip installed the exact authorized requirements successfully. Subsequent worker executable trust checks correctly rejected the group-writable shared Python runtime; copied only the available Python runtime/stdlib into protected storage and created `inference-env` from that private Python. Final command:

```bash
/opt/python/3.13.8/bin/python -m pip --python /home/codespace/medinexus-research-ml/inference-env/bin/python install -r backend/requirements-research-inference.txt
```

Exit 0. Actual worker Python **3.13.8**, training minor **3.13** (recorded training patch 3.13.18). Exact installed primary versions: numpy **2.1.3**, pandas **2.3.3**, scipy **1.16.3**, scikit-learn **1.6.1**, joblib **1.6.0**. Required transitive installs: cloudpickle 3.1.3, python-dateutil 4.0.0, pytz 2026.6, threadpoolctl 3.8.0, tzdata 2026.6. No unrelated packages were installed. All environments/artifacts/runtime copies are outside Git.

**Final focused command:**

```bash
SECRET_KEY=synthetic-research-tests-only-not-a-deployment-key PYTHONPATH=backend HMS_TEST_TRUSTED_RESEARCH_ML=true HMS_TEST_ARTIFACT_ROOT=/home/codespace/medinexus-research-ml/artifacts HMS_RESEARCH_ML_ARTIFACT_ROOT=/home/codespace/medinexus-research-ml/artifacts HMS_RESEARCH_ML_PYTHON=/home/codespace/medinexus-research-ml/inference-env/bin/python /workspaces/MediNexus-latest/backend/.venv/bin/python -m pytest -q backend/tests/test_research_ml.py
```

**95 passed in 15.57s**, exit 0. Of these, 89 are offline API/schema/security/status tests, and six opt-in cases exercise actual trusted inference or the configured worker boundary: two model-specific deterministic inference/all-optional-imputation cases; ready/disabled/admin/actual HTTP inference; malformed/timeout/failure/busy protocol injection; isolated dependency/class-order guards; real timeout kill/reap/lock recovery. API-only tests use explicit synthetic authentication overrides; actual pipeline tests use the verified trained bytes and the separate exact-dependency interpreter. Database connection tripwires cover SQLAlchemy Engine.connect, psycopg.connect and sqlite3.connect for the entire research suite. Real worker reaping is asserted through captured Popen objects; the next prediction succeeds after timeout. Structural ZIP tests re-anchor only deliberately synthetic test ZIPs to reach traversal/symlink/duplicate/executable/extra-entry checks behind the outer checksum. No production trust anchors are modified.

Coverage includes bad package/artifact hashes, missing metadata, invalid schema/order, untrusted paths, unknown models, unexpected class ordering, dependency mismatch, required/extra/type/range/category/finite checks, optional null/imputation rules, explicit diastolic mapping and systolic rejection, fixed response shape, probability bounds/thresholds/repeatability, status distinctions, absent/default-disabled inference, role restrictions and no fabricated failure predictions. Initial collection without the required synthetic SECRET_KEY failed; corrected only the test process environment. The initial stricter interpreter check produced four expected environment failures (90 passed); the private runtime correction resolved all four. A sandbox TestClient attempt hung and was interrupted; final HTTP/ownership tests ran in the approved host context without changing trust checks.

**Actual synthetic results** (inputs and complete output contracts in [research handoff](../../backend/docs/research_ml.md)):

| Model | Probability | Class | Threshold | Imputed optional names |
|---|---:|---:|---:|---|
| heart | 0.1746287558789704 | 0 | 0.5 | none |
| diabetes | 0.6978439610151341 | 1 | 0.5 | insulin |

Repeated predictions are identical. Both-all-optional-null scenarios also pass. No numeric package reference examples were available; these are newly observed regression baselines, not an independent reference comparison or reevaluation of training accuracy. Verified internal holdout metrics are read from pinned JSON; no retraining.

**Targeted regression command:**

```bash
SECRET_KEY=synthetic-research-tests-only-not-a-deployment-key PYTHONPATH=backend /workspaces/MediNexus-latest/backend/.venv/bin/python -m pytest -q backend/tests/test_admin_reports_json.py backend/tests/test_medical_report_upload_status.py backend/tests/test_qa_batch_02.py backend/tests/test_qa_batch_01.py::test_admin_model_metrics_are_unavailable
```

**16 passed, six existing Pydantic deprecation warnings in 2.40s**, exit 0. Inspected selection uses mocked sessions/source checks only; no SQLite/PostgreSQL connection. Updated only the administrator model test's obsolete generic status expectation to the new honest research/deterministic labels, retaining null metric checks with artifact configuration explicitly absent.

**Static/security commands:**

```bash
python -m compileall -q backend/src/research_ml backend/src/routers/research_ml_router.py backend/src/routers/admin_router.py backend/src/api.py backend/tests/test_research_ml.py backend/tests/test_qa_batch_01.py backend/scripts/provision_research_ml.py
python backend/scripts/check_tracked_uploads.py
git diff --check
```

All exit 0. Tracked-upload guard: no runtime upload files tracked. AST inspection confirms import and app.include_router registration of research_ml_router without importing/starting the full application. Final staged inventory also excludes archives/joblib/datasets/venvs/credentials/private env/logs/uploads/dumps/runtime files. Local implementation commit is authorized; no push is authorized before exact commit review.

Frontend capability activation, narrowing its proposed roles, browser integration, private Python 3.13 worker integration into the existing Python 3.11 Docker image, nonroot mounts/flock/resource/timeout testing and deployed verification remain open. Application configuration stays disabled. Diabetes original redistribution terms remain uncertain and no verified original source establishes the secondary five-year target claim. SEC-001 and administrator credential rotation remain separate open tasks.

## INT-REPORT-001 — 2026-12-09

- Git: created `integration/report-workflow` from `2c708255`; merged exact backend `1a27c406` (`93788de`) and frontend `7435247f` (`076533d`). Six shared-document conflicts were reconciled with both agents' entries retained.
- Focused backend command: `timeout 90s env PYTHONPATH=backend SECRET_KEY=<synthetic-only> PYTHON_DOTENV_DISABLED=1 backend/.venv/bin/python -B -m pytest -q --tb=short --disable-warnings -p no:cacheprovider backend/tests/test_qa_batch_03b.py backend/tests/test_medical_report_upload_status.py backend/tests/test_file_upload_security.py backend/tests/test_medical_review_revisions_phase2d.py backend/tests/test_medical_review_migration_phase2d.py backend/tests/test_pdf_generator.py backend/tests/test_clinical_workflow_phase2d.py backend/tests/test_medical_history_phase2c.py` — 81 passed, 9 warnings, exit 0. An initial restricted-sandbox run stalled at the CBC threadpool case and timed out at 100s; the isolated test then passed in 0.91s with normal process permissions.
- Frontend `node --test src/**/*.test.js test_tools/*.test.js` — 132 passed, exit 0 with normal child-process permission. The restricted-sandbox attempt failed only the CLI subprocess test (`spawnSync EPERM`). Targeted ESLint for five changed frontend files exit 0. `npm run build` exit 0, 3,158 modules; initial restricted-sandbox output-directory `EACCES/ENOENT` was resolved by running with workspace write permission.
- Guarded committed test: `python /tmp/int_report_runner.py test` executing `backend/tests/test_int_report_001_persisted.py` — 1 passed. Approved profile SHA-256 `cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0`, system ID `7716479205329244196`, loopback port 25432. Independent connection confirmed committed upload/extraction/NULL confidence; minimal HTTP API checks confirmed `/my`, original/PDF bytes, private headers and cross-patient 404; independent connection confirmed committed uncorrected review and audit. Scoped cleanup removed only fixture rows/files. Admin and test-role installed verifiers passed after cleanup: revision `d3e4f5a6b7c8`, 104 tables, 1,081 columns, zero rows. No synthetic files remained.
- Prior QA-BATCH-03B native rollback-only correction/revision/rollback proof and synthetic OCR cases remain applicable because backend code was unchanged. Committed correction/amendment lifecycle and browser UI remain NOT_VERIFIED. No browser binary or browser automation dependency was found; no isolated browser services started. No application database access occurred.


## QA-BATCH-03B — 2026-12-09

- Dependencies: Tesseract 5.3.4 binary, pytesseract 0.3.13, Pillow 13.0.0, pdfplumber 0.11.11, pypdfium2 5.15.2 and ReportLab 5.1.3 available. Synthetic real-worker PNG, JPEG, text-PDF and scanned-PDF extraction passed; no real patient document was used.
- Source selection: `timeout 80s env PYTHONPATH=backend SECRET_KEY=<synthetic test key> PYTHON_DOTENV_DISABLED=1 backend/.venv/bin/python -B -m pytest -q --tb=short --disable-warnings -p no:cacheprovider backend/tests/test_qa_batch_03b.py backend/tests/test_medical_report_upload_status.py backend/tests/test_file_upload_security.py backend/tests/test_medical_review_revisions_phase2d.py backend/tests/test_medical_review_migration_phase2d.py backend/tests/test_pdf_generator.py backend/tests/test_clinical_workflow_phase2d.py backend/tests/test_medical_history_phase2c.py` — 81 passed, 9 warnings, exit 0. The newly added focused file has 10 passing cases, including text-PDF extraction without the optional scanned-PDF renderer and explicit PARTIAL status on truncation. An earlier legacy migration test expected head `b9c0d1e2f3a4`; it now checks the actual `d3e4f5a6b7c8` head while retaining its ancestry assertion.
- Exact approved disposable target read-only installed verifier before and after: revision `d3e4f5a6b7c8`, 104 application tables, 1,081 columns, zero application rows. The approved disposable container was initially exited and only that container was started. The final guarded native test passed in 4.14 s inside an outer rollback-only transaction. It exercised actual OCR upload persistence, NULL confidence, patient/assigned/signed-reviewer file authorization, original review plus correction revision 2, immutable revision trigger, stale revision rejection, injected late write rollback and PDF export. All synthetic rows and the owned temporary upload were removed; independent final all-table verification remained zero. This proves native transaction/schema compatibility, not a durable committed fixture lifecycle.
- The first native run exposed a real model default that stored confidence `1.0` despite the route passing `None`; removing the Python-side default made the native NULL assertion pass without a schema migration. A later test assertion expected 409 for a repeated review, but the completed assignment correctly returns 404 before duplicate-review evaluation; the assertion was corrected after independent zero-row proof. Neither failure left application rows.
- After the final native test, one independent installed verifier invocation returned generic `INDEPENDENT_VERIFICATION_FAILED` while the disposable container remained running. A read-only diagnostic invocation then passed, followed by a full independent installed verifier with 104 tables, 1,081 columns and zero rows. The transient cause was not established; no database write or repair was attempted during investigation.
- After moving OS resource limits into the child worker to avoid thread-pool `preexec_fn` risk, and marking text truncation PARTIAL, the focused extraction/upload selection (`test_qa_batch_03b.py`, `test_medical_report_upload_status.py`, `test_file_upload_security.py`) passed 22/22. AST parsing of 12 changed Python files, `git diff --check`, and the tracked-upload guard passed. No application database, service restart, frontend implementation edit, schema migration, real document, ML inference or RAG indexing occurred.

## QA-BATCH-03A / GIT-SYNC-003A — 2026-12-09 (`feature/frontend-report-workflow` on `2c70825`)

- Cloned `development/codespaces-baseline` (`2c708255acbce08d0f4f9ab1b427532ee8fe4f00`, tree `9747e15b8a94f4da2c60a766232f24f7e3c21c9d`) cleanly to `D:\PROJECTS\MediNexus-Development`, configured repo-local `http.sslBackend=openssl` and `http.sslVerify=true`, and verified `qa-batch-03a-change-package-20261209.zip` SHA-256 `a5e7318b87e0332bc66d9c33a089e40d8a4f88c77b466bfc23bd50ab6ae2206d`.
- Reconciled 17 frontend files and 7 shared documentation files (preserving all Codespaces auth/proxy/emergency/appointment/encounter/transaction updates and adding `classifyUploadOutcomeOnError` ambiguous post-transfer/cancel safety without automatic or blind immediate retry).
- Installed frontend dependencies from existing lockfile (`npm.cmd ci`, exit 0).
- Frontend source unit tests (`frontend/src/**/*.test.js`): **133 passed, 0 failed, 0 skipped** (`3595.872 ms`), including auth, emergency, appointments, clinical chat, and `QA-BATCH-03A` tests.
- Response-loss tooling tests (`frontend/test_tools/*.test.js`): **28 passed, 0 failed, 0 skipped** (`1647.1761 ms`).
- Targeted ESLint across all 17 `QA-BATCH-03A` frontend files: **0 errors, 0 warnings** (exit 0).
- Production build (`npm.cmd --prefix frontend run build`): **3,158 modules transformed in 6.06s** (exit 0).
- Diff & security guards: `git diff --check` exit 0; `backend/scripts/check_tracked_uploads.py` exit 0 (`Upload tracking check passed: no runtime upload files tracked.`). Live API/DB/OCR/PDF integration remains `NOT_VERIFIED`.

## GIT-SYNC-001 — 2026-12-09

- Read-only `git ls-remote --heads origin` twice: only `main` at `7f6eca7fa3c9a2fbe33143b0f66181dfb188edbe`. Codespaces `main` at `bb51bbde91911a3a83cf6fce513d052bfe2dcffb`, 31 commits ahead. Four SEC-001 upload paths are in the remote ancestor; outgoing objects contain no `backend/uploads/` paths. Windows Git history and worktree were not inspected.
- Protected external checkpoint captured Git metadata plus 98 extant changed/untracked files and two deletions before Git candidate preparation. Current source and 31-commit outgoing blob scan: zero private key blocks, cloud access keys, GitHub tokens or credential-bearing database URLs; assignment-pattern matches classified as placeholders/runtime references. No current upload, dump, credential file or ML model artifact in the candidate inventory. Pattern scan is bounded and cannot prove absence of all possible secrets.
- Isolated candidate staged-diff `git diff --cached --check HEAD`: exit 0; `python backend/scripts/check_tracked_uploads.py`: exit 0. Original worktree `git diff --check`: exit 0; original index remains empty. No database, application service, remote mutation or push.

## QA-BATCH-02 — 2026-12-09

- Approved disposable container was initially stopped; started only `medinexus-disposable-cloud-db`. Independent installed test-role verifier before and after: exit 0, revision `d3e4f5a6b7c8`, 104 tables, 1,081 columns, zero application rows. `backend/tests/test_qa_batch_02_persisted.py`: 1 passed (4.36 s), synthetic ownership/queue/assignment/forward transitions, committed results, injected late failure rollback, scoped cleanup. Application DB and services untouched.
- Backend source: `test_qa_batch_02.py` 6 passed; `test_appointment_rules_phase4d.py` 5; `test_appointment_scheduling.py` 32; `test_be002_direct_appointments.py` 24; `test_encounter_rules.py` 21; `test_encounter_schema.py` 6. Total 94 passed. The initial combined sandbox selection stalled after 44 dots and timed out at 120 s; isolated `test_be002_direct_appointments.py` stalled after its first case in sandbox at 30 s, but all 24 passed in 0.94 s under bounded escalated execution. No failed assertion in the isolated suite.
- Frontend `node --test --experimental-test-isolation=none` for emergency workflow, doctor patient view model and patient appointment management: 22 passed; all `src/**/*.test.js`: 124 passed; `test_tools/qa010a2_response_loss.test.js`: 8 passed. Targeted ESLint passed with `react-refresh/only-export-components` disabled only for the existing `App.jsx` exported `useLayout` pattern; unmodified rule reports that pre-existing `App.jsx:59` lint error. `npm run build` passed (3,156 modules; chunk-size advisory). Python compile and `git diff --check` passed. Live browser smoke not run.

## QA-BATCH-01A — 2026-12-09

- Target: approved `medinexus-disposable-cloud-db`, `127.0.0.1:25432/medinexus_lab_disposable_test`, PostgreSQL 18.7, system ID `7716479205329244196`. Protected profile hash and Docker ID/binding checked before starting only the existing disposable container. Independent installed test-role verifier before and after: revision `d3e4f5a6b7c8`, 104 application tables, 1,081 columns, zero application rows, exit 0. Each of five test fixtures independently checked empty baseline and scoped cleanup; final all-table zero-row verification passed. Application container and port 15432 were untouched.
- Persisted command: isolated protected-path runner `python /tmp/qa01a_runner.py test` with explicit `HMS_QA_BATCH_01A_PERSISTED=1`, approved test role/passfile and no application URL — **5 passed, 15 warnings, exit 0**. Tests cover OTP verify/reset/expiry/replay/account binding, two independent concurrent reset connections (exactly one success), password/OTP rollback on injected late failure, doctor insert rollback and committed success, clinician resolution rollback and committed success. No real data, external effects, migrations or historical replay.
- Backend focused command: `SECRET_KEY=<synthetic> PYTHONPATH=backend PYTHON_DOTENV_DISABLED=1 backend/.venv/bin/python -B -m pytest -q backend/tests/test_qa_batch_01.py backend/tests/test_rate_limiter.py backend/tests/test_admin_reports_json.py backend/tests/test_phase1_foundation.py::test_empty_admin_audit_log_does_not_create_events backend/tests/test_clinical_workflow_phase2d.py backend/tests/test_identity_auth_phase4c.py backend/tests/test_auth_signing_key_config.py` — **55 passed, 15 warnings, exit 0**. Relevant appointment/chat source selection (`test_chat_idempotency.py`, `test_appointment_rules_phase4d.py`, `test_appointment_scheduling.py`, `test_be002_direct_appointments.py`, `test_clinical_workflow_phase2d.py`) — **103 passed, 9 warnings, exit 0** under bounded execution. The previous sandbox stall was the `test_chat_idempotency.py::test_keyed_creation_and_reconciliation_headers` TestClient case; it passed outside the sandbox. A synthetic FakeDB assumption about clinician route commits was corrected; no product rollback defect remained.
- Frontend command: `node --test --experimental-test-isolation=none $(find src -type f -name "*.test.js" | sort) test_tools/qa010a2_response_loss.test.js` — **127 passed, exit 0**. Appointment response-loss suite — **20 passed, exit 0** outside the sandbox; its child-process case had failed with sandbox `spawnSync ... EPERM`. Targeted ESLint on nine changed files: exit 0. `npm run build`: exit 0, 3,154 modules; existing >500 kB chunk advisory only. `git diff --check` and Python compile: exit 0.
- Warnings: the 15 backend focused/persisted warnings are six Pydantic v2 `Field(example=...)` deprecations and nine class-based `Config` deprecations. Appointment/chat selection reported nine of the same class-based `Config` warnings. These are unrelated schema modernization work, not test failures. Browser E2E, SMTP delivery and runtime proxy behavior remain NOT_VERIFIED.


## QA-BATCH-01 — 2026-12-09

- Focused command: `SECRET_KEY=<synthetic test key> PYTHONPATH=backend PYTHON_DOTENV_DISABLED=1 backend/.venv/bin/python -B -m pytest -q --tb=line --disable-warnings backend/tests/test_qa_batch_01.py backend/tests/test_rate_limiter.py backend/tests/test_admin_reports_json.py backend/tests/test_phase1_foundation.py::test_empty_admin_audit_log_does_not_create_events backend/tests/test_clinical_workflow_phase2d.py backend/tests/test_identity_auth_phase4c.py backend/tests/test_auth_signing_key_config.py` — **53 passed, 15 warnings, exit 0**. Synthetic SQLite tests cover reset expiry/replay/account and code binding/one commit, doctor disclosure and rollback; mocked tests cover rate headers, admin counts/actors/unavailable metrics and clinician write rollback/commit boundary. The PostgreSQL row-lock race remains NOT_VERIFIED.
- A broader legacy selection stalled after initial cases and was interrupted. `test_clinical_chat.py` was not run: its fixture requires a bound DB. Neither selection is counted as a pass.
- `python -B -m compileall -q` on changed backend source: exit 0. `git diff --check`: exit 0. Application DB and disposable DB were not contacted. No migrations, fixtures, services, staging, commit or push. Previously completed CLOUD-005/006 suites were not repeated.


## SYNC-001B — unified frontend source integration (2026-12-08)

**UNIFIED_SOURCE_VERIFIED at source/test/build level.** Existing `main` HEAD
`bb51bbde91911a3a83cf6fce513d052bfe2dcffb` and all inherited CLOUD-005/006
backend/database work preserved. Archive
`/home/codespace/medinexus-transfer/MediNexus-frontend-sync-001.zip` size
**20,327,787 bytes**, SHA-256
`58937707e10bfd60c4bc43bb834ff0cb4b3c5401f547dbda7a9ee4dc6cb4eaad`.
ZIP integrity (`testzip`) passed. Exact manifest: 249 entries, 248 allowlisted source
files, source Windows HEAD `122a0f00fa81d6baa2df4190771241e3310bb82c`.
All per-file sizes/SHA-256 and dependency manifest hashes matched. No duplicate or
Unicode/case-normalized path collision, traversal, symlink, special/encrypted entry,
Git metadata, runtime uploads, credential/env file or clinical record path.
A separate archive text scan found zero private-key, AWS/GitHub/OpenAI token,
password-bearing PostgreSQL URL or bearer-JWT signatures.
34 static project assets have valid image/SVG signatures; two inherited `.png`
files contain JPEG bytes and are byte-identical to target. Verified and extracted
under 0700 `/tmp/medinexus-sync001b-sj6nur67` outside Git. Archive includes 38
substantive changes and 6 new paths versus recorded source HEAD; `source_head` is
provenance, not a claim that every archive byte was committed in that HEAD.

Target comparison: **80 byte-identical, 124 line-ending-only, 38 substantive**
(including `FRONTEND_HANDOFF.md`), **6 added**. Target-only files were exactly the
two explicitly approved legacy deletions; target frontend had no preexisting Git
changes or untracked source files. After reference checks, integrated the 37
substantive frontend changes and 6 additions with LF, preserved all 124
line-ending-only target files, deleted only `Login.jsx` and
`mockVitalsService.js`. Handoff archive adds exactly 22 lines ahead of existing
target entries; reconciled without replacing those entries. Verified 0700 protected,
source-only backup of 40 affected target files before sync, then added the one
narrow client correction for **41 backed-up files** total, each SHA-256 checked.
No environment file, backend implementation/harness, shared security record or
push protection was overwritten.

`frontend/package.json` and `package-lock.json` were identical; existing
`node_modules` passed `npm ls --depth=0 --omit=optional`, so no dependency install
was needed. `package.json` declares only Vite dev/build/lint and focused Node tests;
`vite.config.js` uses React, Babel/React Compiler and Tailwind plugins.
Exact final validation:

- Direct Node execution of all 25 `frontend/src/**/*.test.js` files, one process
  per file with each TAP summary counted: **112 passed, 0 failed/skipped/cancelled/todo**.
- Direct Node execution of both `frontend/test_tools/*.test.js`: **28 passed,
  0 failed/skipped/cancelled/todo**. Initial sandbox `node --test` file wrapper
  obscured counts and the CLI subprocess test hit sandbox `EPERM`; native
  child-process-permitted rerun passed without source change.
- `frontend/node_modules/.bin/eslint` on 43 imported/reconciled JS/JSX files,
  then on `dashboardService.js`: **exit 0**, no findings.
- `npm run build`: **exit 0, 3,153 modules transformed** (one >500 kB chunk
  warning). Final `dist` had 98 files, **zero** response-loss/test-tool,
  protected path, passfile, disposable role or private-key markers.
- `backend/.venv/bin/python -B backend/scripts/check_tracked_uploads.py`,
  `git diff --check`, `git diff --cached --quiet`: **exit 0**. Tracked runtime
  secret/upload files and frontend source `.env*` files: **zero**. Existing
  `backend/.env.example` is a template, not a runtime secret.

Static AST route audit enumerated 208 backend routes and all literal Axios calls
in frontend service modules. It found one dormant `dashboardService.trainCustomML`
client method using nonexistent `POST /ml/train-custom`, with no frontend caller.
Backed it up and removed the dead method without inventing an endpoint. Final
literal service-to-route match: **107/107**. Auth/password reset, patient registry,
appointments, patient keyed chat/reconciliation, encounters/orders, reports,
laboratory/radiology, pharmacy, administration and department service paths
matched source routers. Backend CORS permits `Idempotency-Key`, exposes
`Idempotency-Replayed` and `Retry-After`, and allows both loopback 5173 origins;
frontend password-reset client now shares `api.defaults.baseURL`. These are static
source/build checks, not live role, payload, external gateway or browser proof.
BE-008 direct appointment durable operation identity remains unimplemented.

Browser readiness: host Ubuntu 24.04 x86_64, Node 22 global WebSocket, current
frontend dependencies, ~9.6 GiB available RAM and 14 GiB free workspace storage.
No Chrome/Chromium/Edge executable on PATH; Ubuntu `chromium-browser` candidate
is a Snap transitional package. Prefer one private Google Chrome for Testing
Stable `linux64` ZIP from the official version/download JSON, unpacked outside
Git, with a separate 0700 user data directory. Budget **1 GiB free storage** for
ZIP, extraction and profile (planning allowance; actual download size not
measured); check `chrome-linux64/deb.deps` and `ldd` before any separately
authorized dependency installation. Controllers require frontend
`http://localhost:5173`, backend `http://127.0.0.1:8000`, and CDP
`http://127.0.0.1:9223`; one worker/tab, loopback binds and no public
forwarding. Later browser task must preflight exact empty disposable DB,
protected synthetic patient A/B, doctor/restricted doctor and clinical-chat
fixtures, operator-provided signing/HMAC keys, timezone `Asia/Kolkata`, then run
INT-001B.2B/2C, QA-010B and INT-002 flows with independent effects and scoped
cleanup. No browser package installed or application service started here.
Official references: https://github.com/GoogleChromeLabs/chrome-for-testing and
https://developer.chrome.com/blog/remote-debugging-port .

Next consolidated BE-008/FE-008 implementation: define keyed direct
`cancel`/`reschedule` transaction contract and independent synthetic acceptance
matrix first. Reuse BE-006 *patterns* (UUIDv4 key, actor/payload HMAC,
transaction-scoped advisory lock, bounded in-progress response, versioned safe
snapshot and authenticated reconciliation) but use a separate appointment
operation model/migration: existing `clinical_chat_operations` allows only
`conversation_create`/`patient_message` and has conversation-specific keys/FKs.
One owner transaction must lock appointment, enforce ownership/status/slot,
write notification/audit and operation response, then commit. Replays must
reauthorize; mismatched key/payload and revoked access fail closed; unkeyed
legacy behavior remains explicit. FE-008 should persist only opaque account-scoped
operation identifiers/keys across refresh, reconcile by authenticated GET and
never auto-repeat an uncertain direct mutation; keep conflicting controls
blocked until authoritative resolution. Require separate schema authorization,
then focused isolated, restricted persisted, response-loss browser and scoped
zero-row verification. Do not treat a matching current appointment state as
proof of a particular prior unkeyed request. SEC-001 and application administrator
credential rotation remain open.


## CLOUD-006 — Linux persisted appointment and patient-chat integration (2026-12-08)

**INTEGRATION_VERIFIED for this defined disposable backend scope.** The exact approved
PostgreSQL 18.7 profile/system ID 7716479205329244196 and restricted
`medinexus_db002_test` role were used. New `tests/linux_persisted_guard.py`
requires the frozen profile SHA-256, exact container/database/port/version/system ID,
protected passfile, no Codespaces forwarding and existing target guard. Three
persisted modules now pass Linux profile to connected identity/snapshot proof and
pin their engine passfile. Windows default system ID/path remains unchanged; explicit
per-suite opt-ins remain mandatory. No production application code changed.

Focused isolated command: bubblewrap private UID-owned root, sanitized env and
connection tripwire through `/tmp/cloud006_offline.py`, selecting
`test_linux_persisted_guard.py`, `test_linux_disposable_harness.py`, and the three
persisted modules with opt-ins off: **64 passed, 37 skipped, 0 failed, 0 deselected,
9 existing Pydantic warnings, exit 0**. After the teardown correction this same
selection again passed. AST checks for five affected Python modules, focused AST
assertion on both QA-009C snapshot calls, and `git diff --check` passed.

Immediate prewrite read-only admin/owner/test `db003_verify.py installed` and
`/tmp/cloud005f2_postflight.py` all exited 0: exact profile/physical+connected ID,
head `d3e4f5a6b7c8`, 104 tables/1081 columns, zero rows, restricted privileges,
helper/catalog/clinical guards, no competing sessions/prepared transactions/waiting
locks, unchanged stopped application database and absent 25432 forwarding.

Authorized appointment-profile fixture lifecycle used
`/tmp/cloud006_fixture_run.py` with protected profile/test passfile/artifact/upload
paths. `provision` exited 0 for run
`a8b9eb35-7f36-4c72-a3bc-f8c85071cbc5`; separate read-only `verify` exited 0,
manifest committed, 4 users, 2 doctors, 1 department, 7 appointments and 1 linked
encounter, no unrelated rows. Scoped `cleanup` exited 0; separate `verify` exited 0,
manifest cleaned and **0 rows in all 104 tables**. No broad DELETE/TRUNCATE/DROP.

Initial opt-in persisted command through `/tmp/cloud006_persisted_run.py` selected
`test_int001a_persisted.py`, `test_qa009_persisted.py`, `test_qa009c_persisted.py`
with restricted passfile, synthetic signing/HMAC keys and `-x`. Result: **22 passed,
1 teardown error, 0 skipped/deselected, 9 warnings, exit 1, 436.90s**. The 22
passing test bodies comprise 17 appointment cases, 4 QA-009 chat cases and the
first QA-009C case. The QA-009C fixture local `target` was overwritten by an
appointment date; after its scoped row deletion committed, teardown's final
read-only snapshot passed that date to `persisted_system_id`, raising TypeError.
This was a harness teardown defect, not a clinical assertion failure. Immediate
independent all-role installed verifiers and postflight all exited 0 with zero rows.
No failed mutation was automatically retried.

The QA-009C fixture now keeps `linux_target` distinct from the appointment date
for both pre/post snapshots and explicit passfile engines. Focused offline and AST
validation passed; a fresh independent all-role installed/zero-row/isolation preflight
again exited 0. Under explicit resume authorization:

| Selection | Result |
|---|---|
| Corrected `test_keyed_initial_creation_replays_committed_snapshot` once | **1 passed, 0 failed/skipped/deselected**, 9 warnings, exit 0, 18.04s; teardown zero-row proof passed |
| Remaining QA-009C module, explicitly deselecting that completed case | **15 passed, 0 failed/skipped, 1 deselected**, 9 warnings, exit 0, 299.50s |

**37 distinct persisted cases passed after correction**: 17 appointment, 4 QA-009
chat, 16 QA-009C keyed chat. The corrected first QA-009C case was run once after
fix; completed appointment/QA-009 cases were not repeated. Appointment coverage
includes booking/availability, cancel/reschedule ownership and status, slot conflict,
linked encounter denial, precommit rollback, concurrent serialization, notification
and audit effects, and simulated lost acknowledgment. Chat coverage includes persisted
messages/actions, booking/rejection/rollback/audit, keyed replay/mismatch/actor scope,
real advisory waits and concurrency, operation reconciliation, HMAC/config fail-closed,
operation constraint rollback/retry and patient-safe committed snapshots. These are
backend/TestClient plus PostgreSQL observations, not live browser or genuine network
interruption. Direct appointment BE-008 durable idempotency remains unimplemented.

Final independent admin/owner/test installed verifiers each exited 0: revision
`d3e4f5a6b7c8`, **104 application tables, 1,081 columns, zero application rows**.
Read-only physical/postflight check: 105 sequences, 3 clinical functions, 4 clinical
triggers, intact helper, no other client/prepared transaction/waiting lock,
application container snapshot unchanged/stopped, exact loopback binding and no
Codespaces port forwarding. The fixture cleaned-state verifier again found 0 rows
across all 104 tables. Git index empty; no commit or push. Push protections remain.

### Browser integration prerequisites and submission-critical backend work

Next separately authorized browser batch: recheck exact installed empty target and
resource floor; provision protected synthetic patient A/B, doctor and restricted
doctor appointment fixture plus clinical-chat synthetic accounts; start only one
FastAPI worker at `127.0.0.1:8000` with exact test-role DB URL/passfile, dotenv and
seeding disabled, protected synthetic signing/HMAC keys, hospital timezone
`Asia/Kolkata`; start Vite at `127.0.0.1:5173` with private API origin; use one
private browser tab/CDP at `127.0.0.1:9223` for INT-001B.2B/2C, QA-010B,
INT-002 preparation, appointment response-loss and patient-chat reconciliation.
Run patient/doctor/admin role and ownership smoke checks. Verify effects through
read-only restricted/admin checks after each group; stop services, scoped cleanup,
all-role zero-row closure. Current host has ~9.6 GiB available and Node/npm plus
Vite dependencies present; no Chrome/Chromium/Edge executable was found on PATH.
Browser/CDP runtime and frontend contracts/focus trapping remain unverified. No
browser-facing service or fixture was started for this preparation.

Next backend batch: BE-008 direct cancel/reschedule durable operation identity/replay
and reconciliation, followed by synthetic auth/resource-denial matrix (QA-001),
encounter/consultation and signed-order to laboratory/radiology result chain
(INT-002/QA-002/QA-003), clinician chat/report reader checks, then deployment/demo
preflight. Appointment and patient-chat persisted paths above are implemented and
verified for this scope; broader doctor/report/department/browser functionality is
source-implemented but lacks integrated proof. Pharmacy dispensing stays disabled;
LIS ranges and PACS remain unavailable. SEC-001, application administrator rotation,
backup/restore/deployment proof and browser tests remain release blockers.


## CLOUD-005F.2/G — successful S and independent installed proof (2026-12-08)

**S_VERIFIED_READY_FOR_INTEGRATION**. One newly authorized S attempt only. Immediate
`source /tmp/cloud005_launcher.sh; cloud005_run verify /tmp/cloud005e_preflight.py after`
returned exit 0: exact protected profile/physical and connected system ID, admin/owner/test
helper-only state and privileges, zero public relations, exclusive sessions, no conflict,
9,080 MiB available, 13.29 GiB disk free, application container unchanged/stopped,
and Codespaces port 25432 unforwarded. No second offline review cycle.

`cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty`
returned **exit 0**: `Fresh schema created and stamped at Alembic head d3e4f5a6b7c8.`
This was the single F.2 S attempt, separate from the earlier rolled-back attempt.
The owner transaction included schema, guards, privileges and Alembic stamp.

Independent fresh read-only connections, exact commands and results:

```bash
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_owner
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_test
```

Each exited **0**, state `installed`, revision `d3e4f5a6b7c8`, **104 application
tables, 1,081 columns, zero application rows**. The mandatory verifier uses current
frozen schema/head expectations and checks complete object inventory, native constraint
and index definitions, enum labels/types, appointment/clinical guards, internal FK
triggers, column defaults and generated/identity properties, 105 sequence structures
and attachments, helper definition/ACL, owner/test privileges including column ACLs and
marker protection, permanent relations/RLS flags, and all-table zero data rows. No
verifier weakening or compatibility override.

`cloud005_run verify /tmp/cloud005f2_postflight.py` exited **0**. Independent
read-only physical/connected identity and inventory: 104 tables, 1,081 columns,
105 sequences, three clinical functions, four clinical triggers. It confirmed no
unrelated client session, prepared transaction or waiting lock; application database
snapshot unchanged/stopped, exact disposable network, loopback profile and absent
Codespaces forwarding. No fixture provisioning, persisted test, helper reinstall,
migration replay, application DB operation, container restart, staging, commit or push.
Git index remains empty; inherited tracked/untracked changes and push blocks retained.

### Proposed CLOUD-006 consolidated integration batch — not yet executed

1. Adapt `test_int001a_persisted.py`, `test_qa009_persisted.py` and
   `test_qa009c_persisted.py` from Windows system ID 7713911594975124980 to
   explicit approved Linux profile/system ID 7716479205329244196 with fail-closed
   exact role/endpoint/protected-path checks. Preserve existing Windows path.
2. Run focused isolated harness tests and recheck target/role/installed empty baseline.
   Prepare private synthetic fixture inputs, protected artifact/upload directories,
   and separate per-phase authorization for `linux_disposable_fixture.py`
   `provision`, `verify`, `cleanup` (same run ID); verify manifest and scoped cleanup.
3. Under restricted test role, execute persisted appointment (`test_int001a_persisted.py`)
   and patient chatbot transaction/reconciliation (`test_qa009_persisted.py`,
   `test_qa009c_persisted.py`) selections in one guarded batch. Keep synthetic-only
   records and independent read-only before/after counts; stop on failure, do not
   rerun mutations automatically.
4. Establish browser integration prerequisites (approved frontend ownership, API/CDP,
   available memory, synthetic appointment fixture, focus/response-loss cases). Run
   browser tests only with separate authorization. Finish any fixture's scoped cleanup,
   verify all 104 tables have zero rows and rerun independent installed verifiers.

CLOUD-006 needs separate authorization for fixture/persisted mutations. SEC-001 and
application administrator credential rotation remain open; no application runtime was
started here.


## CLOUD-005F.1 — narrow catalog-char correction (2026-12-08)

**READY_FOR_S_REAUTHORIZATION**. Corrected only
`scripts/linux_schema_behavior.py` SEQUENCES attachment expression from
`a.attname||':'||d.deptype` to `a.attname||':'||d.deptype::text`.
Added `test_sequence_dependency_catalog_char_is_cast_before_concatenation`
in `tests/test_linux_schema_behavior.py`, asserting explicit serialization and
preservation of the serial/identity dependency filter. Adjacent concatenations
in linux_schema_catalog.py use namespace/name fields and opcdefault::text;
no adjacent uncast internal-char operands found. No verifier checks weakened.

Exact focused test invocation (existing connection-tripwire runner, same isolated
environment and selection documented in D.3):

```bash
bwrap --unshare-user --tmpfs / --ro-bind /usr /usr --ro-bind /lib /lib --ro-bind /lib64 /lib64 --ro-bind /etc /etc --ro-bind /home /home --bind /workspaces/MediNexus-latest /workspaces/MediNexus-latest --bind /tmp/cloud005d3-review /review --dir /tmp --proc /proc --dev /dev --chdir /workspaces/MediNexus-latest -- /usr/bin/python3 /review/run.py focused
```

**313 passed, seven deselected, zero failures/errors/skips/warnings, exit 0,
10.88s**. Selection: Linux behavior/catalog/bootstrap tests, excluding the seven
SQLite transaction cases. No complete regression-suite or persisted-test rerun.
AST validation used `ast.parse(Path(name).read_text())` for the two edited Python
modules; passed. `git diff --check` and `git diff --cached --quiet` passed.

Native read-only command through the unchanged isolated launcher:

```bash
source /tmp/cloud005_launcher.sh
cloud005_run verify /tmp/cloud005f1_readonly.py
```

Exit **0**. Script loads protected approved settings, checks exact target,
forces a read-only transaction, verifies independent maintenance/actor identity
and exclusive sessions, and executes the actual corrected `SEQUENCES` object
without string substitution. It returns **zero rows**, as required by the
helper-only database. Native tagged-value SELECT also passed:

```sql
SELECT 'public.probe.id:'::text || d.deptype::text
FROM (VALUES ('a'::"char"),('i'::"char")) AS d(deptype)
ORDER BY d.deptype::text
```

Results: public.probe.id:a / public.probe.id:i. This validates native operator
resolution and tag serialization; installed sequence attachments remain unproven
until a separately authorized successful S transaction.

The same invocation independently reran existing helper-only checks for admin,
owner and test: all passed. Physical/connected ID 7716479205329244196,
PostgreSQL 180007 and postmaster start 2026-12-08 17:21:48.101532+00:00 match.
Helper owner/body/fixed search path/exact ACL/inventory and restricted invocation
passed; zero public relations, hence no application tables/columns/marker/data.
No conflicting sessions/prepared transactions/waiting locks. Application selected
container snapshot unchanged/stopped; loopback binding and 25432 forwarding
absence retained. Final memory headroom 9121 MiB; free disk 13.30 GiB.

No current blocker to requesting S reauthorization. Next command, **not run**:

```bash
cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty
```

Do not automatically retry. Prior S failure/rollback evidence remains recorded.
No database mutations, H reinstall, migrations/fixtures, container operations,
application DB changes, forwarding, credential exposure, staging, commit or push.
Inherited changes/push protections preserved. SEC-001 and administrator rotation
remain open. Git has 11 modified tracked files/six untracked source files, index
empty; only the two existing untracked Python files and coordination/runbook
records changed in this task.


## CLOUD-005F/G — schema attempt and read-only investigation (2026-12-08)

**BLOCKED. S rolled back; H remains verified.** User authorized one S transaction
and subsequent independent installed verification; no fixture/integration writes.

Commands through the existing isolated launcher, native permissions:

```bash
source /tmp/cloud005_launcher.sh
cloud005_run verify /tmp/cloud005e_preflight.py after
cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty
# Failure handling only; no retry:
cloud005_run verify /tmp/cloud005fg_inspect.py
cloud005_run verify /tmp/cloud005fg_query_probe.py
```

Immediate read-only preflight exited 0: admin/owner/test helper-only states,
profile hash/protected paths/infrastructure, physical/connected ID
7716479205329244196, PostgreSQL 180007, owner permissions, exact helper definition/
ACL/inventory, same postmaster 2026-12-08 17:21:48.101532+00:00, no conflicting
sessions/prepared transactions/waiting locks, no forwarding and unchanged stopped
application container all passed. Available memory 9499 MiB, disk 13.30 GiB.

**S invoked exactly once, exit 1**, fixed CLI message:
`Linux initialization stopped; independently inspect state before retrying.`
No retry, repair, schema reset, historical migration replay or helper removal.
Independent inspection exited 0, from fresh forced-read-only connections:

| Persisted observation | Result |
|---|---|
| Public relations | 0 |
| Application tables / columns | 0 / 0 (expected installed 104 / 1081) |
| Alembic marker / revision | absent / none (expected d3e4f5a6b7c8) |
| Application data rows | 0; no application tables exist |
| Admin / owner / test helper-only verification | all pass, original H preserved |
| Target identity/postmaster | unchanged, no conflicts |
| Application database/container | remains stopped; selected-state/storage/network snapshot unchanged |
| Forwarding | 25432 absent; loopback binding retained |

This classifies **schema absent after rollback**, not uncertain commit or an
installed-schema mismatch. Installed-state checks cannot pass with no marker or
application tables; no completed schema installation is claimed.

Bounded PostgreSQL log inspection (last 100 lines / last ten minutes, ERROR
lines only) identified the S error at 2026-12-08 17:31:44.541 UTC:
`operator is not unique: text || "char" at character 291`.
Independent read-only execution of the existing SEQUENCES query reproduced:

```text
SQLSTATE 42725
operator is not unique: text || "char"
statement position 291
```

Exact source: scripts/linux_schema_behavior.py:34, sequence attachment ARRAY
expression ends with `a.attname||':'||d.deptype`. pg_depend.deptype is internal
PostgreSQL char; concatenation needs an explicit text cast. This native verifier
SQL compatibility defect occurred before the owner transaction could commit.
It is not evidence of a clinical model defect; installed behavior is unverified.

The diagnostic also executed this candidate **SELECT only**, inside a fresh
read-only transaction, without changing source or schema:

```python
text(str(SEQUENCES).replace('||d.deptype', '||d.deptype::text'))
```

Candidate query passed and returned zero rows on the helper-only target. This
proves operator resolution only, not native installed sequence attachment proof.
Diagnostic process exit 0 reflects successful diagnosis; it does not mean the
original query passed. No verifier was weakened or modified.

Minimal corrective action: cast pg_depend.deptype to text in the attachment
query, add a focused regression for this PostgreSQL catalog type and validate
that SELECT natively. Then obtain explicit authorization for one new guarded S
attempt and independent installed verification. Do not repeat broad offline
reviews or silently retry the failed mutation.

Integration preparation remains conditional on installed verification. The
existing Linux fixture CLI provides one-phase provision -> verify -> scoped
cleanup -> verify with --authorize, protected --approval-file/--passfile/
--artifact-dir/--upload-root and recorded --run-id. It has not been executed.
The appointment suite test_int001a_persisted.py and clinical-chat suites
(test_qa009_persisted.py, test_qa009c_persisted.py) explicitly pin Windows system
ID 7713911594975124980; their CLI opt-ins are HMS_INT001A_PERSISTED,
HMS_QA009_PERSISTED and HMS_QA009C_PERSISTED. Do not enable them against Linux
unchanged. After installation, consolidate a reviewed exact-profile Linux
adaptation, approved restricted-role appointment/chat batch and independent
zero-row closure; keep browser fixture ownership separate from self-cleaning
persisted cases. No tests/fixtures were run in this attempt.

No source/safety-control change, database recreation/reset, migration, fixture,
application DB operation, infrastructure/forwarding change, staging, commit or
push. Existing helper and all inherited source changes preserved. Credentials
used through protected passfiles, never exposed. Git main remains
bb51bbde91911a3a83cf6fce513d052bfe2dcffb; 11 tracked modifications/six new files,
nothing staged. SEC-001 and application administrator credential rotation stay open.


## CLOUD-005E — helper H execution (2026-12-08)

**H_VERIFIED_READY_FOR_S_AUTHORIZATION**. User explicitly authorized H only.
No regression suite repeated and no source/safety-control changes made.

The existing `cloud005_run` function was extracted unchanged from the runbook
into /tmp/cloud005_launcher.sh. Native execution permissions were used for real
protected-path validation. Exact immediate preflight and execution commands:

```bash
source /tmp/cloud005_launcher.sh
cloud005_run verify /tmp/cloud005e_preflight.py before
cloud005_run helper backend/scripts/linux_fresh_bootstrap.py helper --authorize helper
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_test
cloud005_run verify /tmp/cloud005e_preflight.py after
```

All five invocations exited **0**; H invoked **exactly once**. The H result was
`{"independently_verified": true, "state": "helper"}`. Each separately requested
admin/test verifier returned helper state and application_rows=0. No failed or
ambiguous outcome, retry, reinstall or removal occurred.

Before H: protected approved-profile byte hash, passfile protections, full Docker
identity/storage isolation, loopback-only binding, bridge membership/identity,
physical pg_controldata ID and independent admin/owner/test empty baseline,
role attributes/memberships/privileges, same-postmaster paired proof and exclusive
session checks passed. Zero prepared transactions and waiting DB locks. Initial
headroom 9585 MiB; free disk 13.30 GiB. No application URLs/libpq settings inherited.

After H, independent helper-only checks passed for all three roles. Verified:

- Only public schema, db002_identity schema and its data_directory() routine
  among user inventory; expected plpgsql extension/dependencies unchanged.
- Schema and function owner medinexus_db002_admin; SQL SECURITY DEFINER, text
  return, fixed search_path=pg_catalog and exact reviewed body
  `SELECT pg_catalog.current_setting('data_directory')`.
- Exact helper ACL/grantor/grant-option checks passed: PUBLIC has no helper
  access; restricted test role has intended schema USAGE/function EXECUTE, and
  invoking the helper returns the approved directory.
- Zero public relations (therefore no application tables/sequences/indexes or
  Alembic marker). Owner helper-only preflight passed, so target is eligible for S.
- Physical/connected system ID 7716479205329244196, PostgreSQL 180007 and common
  postmaster start 2026-12-08 17:21:48.101532+00:00 unchanged. Roles, grants and
  durability verified again; no conflicting sessions/prepared transactions or
  waiting database locks.
- Application container selected-state/storage/network snapshot unchanged;
  application database remains stopped. No application DB connections or changes.
- Codespaces 25432 forwarding absent, automatic-forward ignore rule and loopback
  binding retained. Final available memory 9557 MiB, free disk 13.30 GiB.

Only helper H DDL/privileges were executed. No S, migrations, fixtures, application
DB operations, infrastructure replacement, forwarding changes, staging, commit
or push. Credentials were used through protected passfiles, never printed/copied.
Inherited source changes and push protections preserved. Temporary preflight
wrapper performs read-only checks only; it does not install or remove anything.

**Next required separate authorization — S only:**

```bash
cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty
```

The existing launcher and S implementation revalidate the protected profile,
exact target/roles/helper-only baseline/isolation before the atomic owner schema,
guards/grants/stamp transaction, and independently verify installed state afterward.
Native installed catalog/deparser compatibility remains unverified until S. Stop
on failure/unknown commit; never automatically retry. No current blocker beyond
S authorization. SEC-001/publication and application administrator rotation remain
open separate work. Git main/HEAD unchanged, 11 modified tracked files/six new
files, nothing staged. Documentation records this result without another review phase.


## CLOUD-005-FASTTRACK — review, recovery and native empty preflight (2026-12-08)

**READY_FOR_H_AUTHORIZATION.** No unresolved blocking P0/P1 found in the focused
D.3 correction review. Mandatory verify_installed -> verify_catalog ->
verify_behavior integration remains intact; columns, sequences, RI configuration,
column ACLs, RLS/permanent relations, known public enum casts, parser limits and
extended statistics are covered. Identity/privilege/transaction/no-retry controls
remain preserved. Existing P2 boundaries are unchanged; no verifier expansion or
application source change was made in FASTTRACK.

Targeted command: the exact D.3 bubblewrap/connection-tripwire command recorded
below, ending `/usr/bin/python3 /review/run.py focused`. It selects
`test_linux_schema_catalog.py`, `test_linux_schema_behavior.py` and
`test_linux_fresh_bootstrap.py` with `-k 'not test_owner_transaction_atomic_stamp_and_no_retry'`.
Result: **312 passed, zero failures/errors/skips/warnings, seven deselected,
exit 0, 9.37s**. The 579-test selection was not repeated; no persisted tests or
SQLite connections were run.

Live operations used native execution permissions (not the synthetic filesystem
namespace): / and /home correctly stat as root-owned 0755, private directory
operator-owned 0700, profile/passfiles protected 0600. Approved profile SHA-256
cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0 matched.
The D.3 namespace remains an isolated-test solution only; this live invocation
validated actual native ancestors with unchanged production guards.

Temporary execution wrapper `/tmp/cloud005_fasttrack.py` has two fixed modes:
`prestart` and `recover-preflight`. Each process removes inherited HMS_/PG and
DATABASE_URL variables and disables dotenv. Exact invocation from workspace:

```bash
python3 - <<'FASTTRACK_RUN'
import os,subprocess
v={k:x for k,x in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
v.update(PYTHON_DOTENV_DISABLED='1',PYTHONDONTWRITEBYTECODE='1')
raise SystemExit(subprocess.run(['backend/.venv/bin/python','-B','/tmp/cloud005_fasttrack.py','recover-preflight'],env=v).returncode)
FASTTRACK_RUN
```

This command is **historical execution evidence, not a retry command**. It ran
once after the separate `prestart` invocation passed. Its sole service mutation:

```text
docker --host unix:///var/run/docker.sock start 5d905471412774df2d6ff540d559c85d36f7c2d83d49711d2e3d0c09509678fc
```

Both invocations exited 0. Before start: exact container/name/image, local volume
backing/mount, read-only secret mount, dedicated bridge/network membership,
application storage/network exclusion, protected paths/hash and loopback-only
binding matched. Codespaces port absence/ignore rule passed. Available memory
9,952 MiB at the final prestart gate (cgroup-aware); disk free 13.30 GiB. Initial
read-only resource check showed 9,975 MiB. No infrastructure was recreated or
replaced. One start only; bounded pg_isready polling; no mutation retries.

| Verified native property | Current evidence |
|---|---|
| Container | medinexus-disposable-cloud-db / 5d905471412774df2d6ff540d559c85d36f7c2d83d49711d2e3d0c09509678fc |
| Image | sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328 |
| Network | medinexus-disposable-cloud-net / bca2406094fb7daaf167383bbcb2a3b4fa74929879acdac861d166118ca9324e; only disposable member after start |
| Volume | medinexus-disposable-cloud-pgdata; local, no driver options, exact approved backing path |
| Database / endpoint | medinexus_lab_disposable_test / 127.0.0.1:25432, loopback only, not forwarded |
| PostgreSQL / directory | 180007 / /var/lib/postgresql/18/docker |
| Physical and connected ID | 7716479205329244196 |
| Common postmaster start | 2026-12-08 17:21:48.101532+00:00 |
| Roles | admin, owner and test identities/options/memberships, database/schema privileges and durability verified independently |
| Baseline | strict empty/native catalog inventory passed for all three roles; no helper, marker or application objects |
| Conflicts | independent paired maintenance/actor proof; zero unrelated client sessions; zero prepared transactions and waiting database locks |
| Isolation | application database container remained stopped; disjoint storage and networks; application URLs/PG options absent from verifier process |
| Final service state | disposable running, application database stopped; no H/S executed |

Preflight used only explicitly read-only transactions through the implemented
identity/baseline/verifier contracts. pg_controldata supplied physical ID; native
catalog SQL supplied independent role/empty-state evidence. No helper installation,
schema initialization, migration, fixture, application DB operation, forwarding
change, staging, commit or push. Credentials were used through protected passfiles
for authorized authentication; no credential contents were printed or copied.

SEC-001 remains a public-repository/history/provenance issue and blocks public
publication. Existing records identify independently generated disposable
credentials; fresh resource/path/network/role checks establish disposable target
isolation. No evidence links the exposed application administrator account to
these disposable credentials. This is not proof of absence of compromise or a
credential comparison; application administrator rotation remains required before
application use/public demonstration. Historical uploads were not accessed.

Immediate commands use `cloud005_run` exactly as defined in
[the existing runbook](../../backend/docs/linux_disposable_harness.md#exact-conditional-execution-commands-not-authorized-or-run-by-d),
which revalidates hash, identities and protected paths on each invocation:

```bash
# Next required separate authorization: H only. NOT executed by FASTTRACK.
cloud005_run helper backend/scripts/linux_fresh_bootstrap.py helper --authorize helper
# Independently verify H before requesting S authorization.
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_test
# Immediate next mutation request after H proof: S, separately authorized.
cloud005_run schema backend/scripts/bootstrap_fresh_db.py --confirm-empty
# Independent installed verification after authorized S.
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_owner
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_test
```

On H/S failure or ambiguous commit: stop; do not retry or clean up. Recheck
infrastructure/physical/connected identities, then run the relevant existing
read-only verifier, one state at a time:

```bash
cloud005_run verify backend/scripts/db003_verify.py empty medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py helper medinexus_db002_admin
cloud005_run verify backend/scripts/db003_verify.py installed medinexus_db002_admin
```

A failed verifier is not proof of rollback. If no state verifies, preserve the
unknown state for separately authorized investigation. S rollback leaves H intact.
Native installed/default/sequence/RI deparsing remains unverified until S; a
native compatibility failure must stop rather than trigger blind retries.

Shortest recommended path before **21 December 2026** (scope recommendation,
not authorization to implement unrelated tasks):

| Classification | Remaining work / sequencing |
|---|---|
| Submission-critical | H -> independent helper proof -> immediate S request -> installed proof; rotate exposed application administrator credentials before application use; resolve SEC-001 before public publication; use synthetic demo data and preserve pharmacy disablement. Confirm the demonstrated first-release scope. |
| Required integration | Authorize Linux fixture lifecycle separately; complete INT-001B.2B/C appointment browser/response-loss cases and QA-010B clinical-chat/display safety matrix; prove clean closure and privacy/auth boundaries. Establish demo application's installed revision/schema under separate authorization. |
| Core release dependency | BE-008 durable direct-appointment idempotency/reconciliation remains NOT_STARTED; schedule a bounded backend contract/implementation after initial appointment verification, with frontend alignment. Do not describe existing ambiguous-outcome handling as durable across reloads. |
| Optional enhancements | Additional UI polish, broad departmental coverage beyond chosen demonstration scope and nonessential infrastructure hardening; modal focus handling remains relevant to the demonstrated appointment workflow. |
| Deferred external integrations | Pharmacy dispensing/atomic stock gateway, governed lab reference catalog, PACS/DICOM, payment/insurer integrations; keep unavailable integrations disabled or clearly manual. |

Parallel allocation: Codex can prepare BE-008 contracts and the bounded backend
integration checklist while Antigravity prepares appointment modal focus handling
and QA-010/INT-001 browser scripts/evidence. Coordinate shared API contracts and
use one approved live fixture owner at a time. Do not make UI work wait on more
infrastructure reviews once H/S and installed proof succeed. Reserve the final
days before the deadline for end-to-end reruns, demo preparation and packaging.

Final Git remains main at bb51bbde91911a3a83cf6fce513d052bfe2dcffb, inherited
11 tracked modifications/six untracked source files, index empty. FASTTRACK
changed existing coordination/runbook documents only; no new repository source
or application feature. Push protections remain unchanged. Stop for H authorization.



## CLOUD-005D.3 — behavior/enforcement correction (2026-12-08)

**UNIT_VERIFIED offline; live initialization remains BLOCKED.** D.2's P1 default/
generated/identity, RI trigger, column ACL, RLS/persistence and enum-cast findings
are closed at source/unit level; structural sequence options/attachment, parser
bounds and extended statistics inventory are also covered. No native PostgreSQL
execution, database connection (including SQLite), Docker/service action, real
credential-content access, migration/fixture execution, staging, commit or push.
Independent correction review and separate service recovery/preflight/H/S
permissions remain necessary. SEC-001/administrator credential rotation stay open.

Final results (zero failures/errors):

| Selection | Passed | Failed | Errors | Skipped | Deselected | Warnings | Exit | Time |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Focused Linux catalog + behavior + bootstrap | 312 | 0 | 0 | 0 | 7 | 0 | 0 | 10.22s |
| Full permitted isolated selection below | 579 | 0 | 0 | 17 | 7 | 6 | 0 | 13.71s |

All 17 persisted cases remain disabled; six existing password-reset Pydantic
Field(example=) deprecations. This is the complete **permitted selection**, not
the entire repository suite. Seven parameterized SQLite owner-transaction tests
are deselected by name. Seven other SQLite cases are not selected from
`test_db003_migration_guard.py`: test_old_guard_order_would_rollback_reported_success,
test_guarded_migration_commits_on_success_and_closes_connection,
test_guarded_migration_rolls_back_on_migration_failure,
test_guard_failure_prevents_migration_and_rolls_back (two cases),
test_commit_error_propagates_without_persisted_success, and
test_ordinary_unguarded_alembic_transaction_still_commits. Their previous evidence
is historical; SQLite transaction tests were not rerun in D.3.

Added 108 adversarial cases: 105 in test_linux_schema_behavior.py and three
extended-statistics state cases. Manual positive catalog rows are independently
authored for serial/identity/generated columns, literal/time/JSON defaults and
RI restrict/cascade triggers; full source consistency fixtures additionally use
expectation builders and are not claimed to establish native catalog shapes.
Negatives cover wrong defaults/generation/identity/labels, sequence type/options/
attachment, missing/disabled/misattached/misconfigured RI triggers, column grants
(including marker UPDATE), RLS/force-RLS/unlogged/temporary flags, wrong enum
namespace/type/labels/casts, all parser limits, missing/duplicate rows and failed
catalog queries. Pipeline test proves behavior failure cannot be omitted.

Environment diagnosis: read-only /proc/self/uid_map shows inner 1000 -> outer 0
(single mapped UID); outer-root ancestors are unmapped and stat as 65534. New
synthetic private files are UID 1000/0600 with UID 1000/0700 parents, but outer
/ (65534/0755) and /tmp (65534/01757) correctly fail validation. A private
bubblewrap tmpfs root and /tmp stat as UID 1000/0755; the same validator accepts
private synthetic leaves there. No validation mock, UID-65534 allowance, real
chmod/chown, security assertion disabling or test skipping was used to fix the
path failures. The filesystem namespace only changes the test process view.
Host credential-path validity is NOT established. The full permitted selection
then passed, supporting the path-mapping diagnosis for D.2's 13 failures/69 setup
errors; no corresponding product regression remains in this selection.

Earlier D.3 runs, retained for transparency: direct catalog+behavior run 211
passed/one failed (exit 1, 4.25s): the token-limit negative input contained only
2,803 tokens, below the selected 4,096-token bound; corrected the test input to
4,403 tokens. Initial namespace focused selection 289 passed/seven deselected
(exit 0, 7.07s); intermediate full run 556 passed/three failed/17 skipped/seven
deselected/six warnings (exit 1, 10.08s): source consistency fixture incorrectly
reported the marker's type as int4; fixed the synthetic row to varchar, keeping
production verification strict. Intermediate focused 296 then 308 passed before
final added cases. One diagnostic import initially lacked backend on sys.path;
corrected before the recorded stat/guard proof. A network-namespace attempt failed
before tests because NETLINK_ROUTE sockets are prohibited; no host/service/network
configuration changed. Final filesystem namespace has DB connection tripwires.

Exact final commands from workspace root; /tmp files are synthetic review tools.
To reproduce after these temporary files expire, recreate the following files:

```bash
mkdir -p /tmp/cloud005d3-review
cat > /tmp/cloud005d3-review/no_database.py <<'PY_TRIPWIRE'
"""Test-process tripwire: every real DB connection is forbidden in D.3."""
import sqlite3
import psycopg
from sqlalchemy.engine import Engine

def forbidden(*args, **kwargs):
    raise AssertionError('CLOUD-005D.3 prohibits every real database connection')
sqlite3.connect = forbidden
psycopg.connect = forbidden
Engine.connect = forbidden
PY_TRIPWIRE
cat > /tmp/cloud005d3-review/run.py <<'PY_TEST_RUN'
import os, subprocess, sys
v={k:x for k,x in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
v.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud005d3-offline-synthetic-only',PYTHONDONTWRITEBYTECODE='1',PYTHONPATH='/review',TMPDIR='/tmp')
focused=['tests/test_linux_schema_catalog.py','tests/test_linux_schema_behavior.py','tests/test_linux_fresh_bootstrap.py']
full=focused+['tests/test_linux_disposable_harness.py','tests/test_fresh_db_bootstrap.py','tests/test_disposable_lab_harness.py','tests/test_qa010b_browser_fixture.py','tests/test_db003_migration_guard.py::test_guard_accepts_only_exact_baseline','tests/test_db003_migration_guard.py::test_guard_rejects_wrong_url_before_query','tests/test_integration_harness.py','tests/test_encounter_schema.py','tests/test_patient_identity_phase2a.py','tests/test_int001a_persisted.py']
a=['.venv/bin/python','-B','-m','pytest','-q','-p','no:cacheprovider','-p','no_database','--tb=short',*(focused if sys.argv[1]=='focused' else full),'-k','not test_owner_transaction_atomic_stamp_and_no_retry']
print('COMMAND:',repr(a),flush=True)
r=subprocess.run(a,cwd='backend',env=v)
print('EXIT:',r.returncode,flush=True)
raise SystemExit(r.returncode)
PY_TEST_RUN
bwrap --unshare-user --tmpfs / --ro-bind /usr /usr --ro-bind /lib /lib --ro-bind /lib64 /lib64 --ro-bind /etc /etc --ro-bind /home /home --bind /workspaces/MediNexus-latest /workspaces/MediNexus-latest --bind /tmp/cloud005d3-review /review --dir /tmp --proc /proc --dev /dev --chdir /workspaces/MediNexus-latest -- /usr/bin/python3 /review/run.py focused
bwrap --unshare-user --tmpfs / --ro-bind /usr /usr --ro-bind /lib /lib --ro-bind /lib64 /lib64 --ro-bind /etc /etc --ro-bind /home /home --bind /workspaces/MediNexus-latest /workspaces/MediNexus-latest --bind /tmp/cloud005d3-review /review --dir /tmp --proc /proc --dev /dev --chdir /workspaces/MediNexus-latest -- /usr/bin/python3 /review/run.py full
```

Database connections are denied in the pytest process via sqlite3.connect,
psycopg.connect and SQLAlchemy Engine.connect tripwires. Target mutation flags,
PG options and URL variables are removed and dotenv is disabled. Production
protected-path logic and all original safety assertions remain unchanged.

Static validation script and exact isolated invocation:

```bash
cat > /tmp/cloud005d3-review/static.py <<'PY_STATIC'
import ast,sys,re,subprocess
from pathlib import Path
sys.path[:0]=['backend','backend/tests']
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable,CreateIndex
from src.schema_registry import current_metadata,validated_module_ddl
from scripts.linux_fresh_bootstrap import source_head
from scripts.linux_schema_catalog import Expression
from scripts.linux_schema_behavior import sequences_expected,ri_expected
from test_linux_schema_catalog import constraint_rows
paths=['backend/scripts/linux_schema_catalog.py','backend/scripts/linux_schema_behavior.py','backend/scripts/linux_fresh_bootstrap.py','backend/scripts/bootstrap_fresh_db.py','backend/scripts/db003_verify.py','backend/tests/test_linux_schema_behavior.py','backend/tests/test_linux_schema_catalog.py','backend/tests/test_linux_fresh_bootstrap.py','backend/tests/test_linux_disposable_harness.py']
for p in paths:ast.parse(Path(p).read_text())
m=current_metadata();dialect=postgresql.dialect()
statements=[str(CreateTable(t).compile(dialect=dialect)) for t in m.sorted_tables]
statements += [str(CreateIndex(i).compile(dialect=dialect)) for t in m.tables.values() for i in t.indexes]
exprs=[str(k.sqltext) for t in m.tables.values() for k in t.constraints if hasattr(k,'sqltext')]
print('AST',len(paths),'TABLES',len(m.tables),'COLUMNS',sum(len(t.columns) for t in m.tables.values()),'DDL',len(statements),'FROZEN',len(validated_module_ddl()),'HEAD',source_head().get_heads())
print('MAX_SOURCE_CHECK_CHARS',max(map(len,exprs)),'MAX_SOURCE_CHECK_TOKENS',max(len(Expression(s).tokens) for s in exprs))
print('SEQUENCES',len(sequences_expected(m)),'RI_TRIGGERS',len(ri_expected(m,constraint_rows(m))))
changed=subprocess.check_output(['git','diff','--name-only'],text=True).splitlines()+subprocess.check_output(['git','ls-files','--others','--exclude-standard'],text=True).splitlines()
patterns=[r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',r'gh[pousr]_[A-Za-z0-9]{30,}',r'postgres(?:ql)?(?:\+[a-z0-9]+)?://[^\s:/]+:[^\s@]+@']
hits=0;whitespace=0
for p in changed:
 s=Path(p).read_text();hits+=sum(len(re.findall(pat,s)) for pat in patterns);whitespace+=sum(x.rstrip(' \t')!=x for x in s.splitlines())
print('PATHS',len(changed),'BOUNDED_PATTERN_HITS',hits,'TRAILING_WHITESPACE',whitespace)
assert hits==0 and whitespace==0
for command in [['git','diff','--check'],['git','diff','--cached','--quiet'],['backend/.venv/bin/python','-B','backend/scripts/check_tracked_uploads.py']]:subprocess.run(command,check=True)
PY_STATIC
python3 - <<'PY_STATIC_RUN'
import os,subprocess
v={k:x for k,x in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
v.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud005d3-offline-synthetic-only',PYTHONDONTWRITEBYTECODE='1')
raise SystemExit(subprocess.run(['backend/.venv/bin/python','-B','/tmp/cloud005d3-review/static.py'],env=v).returncode)
PY_STATIC_RUN
```

Static results: nine AST modules, 104 tables/1081 columns, 413 PostgreSQL DDL
compilations, 301 frozen statements, sole Alembic head d3e4f5a6b7c8; 105 structural
sequences and 1,136 source-derived RI triggers. Largest source CHECK 427 chars/
85 tokens; parser caps 16,384 chars/4,096 tokens/depth 64. Whitespace, tracked-upload,
index-empty and bounded content-pattern checks passed. No clinical uploads opened.
Final Git: main at bb51bbde91911a3a83cf6fce513d052bfe2dcffb; 11 modified tracked
files/six new files, nothing staged; push.default=nothing and disabled push URL
preserved. New production module: scripts/linux_schema_behavior.py; new tests:
tests/test_linux_schema_behavior.py; existing untracked catalog module/tests
extended. No application business logic or schemas changed.

P2 exclusions: malicious builtin/dependency-record tampering, runtime sequence
position, cluster-wide state beyond explicit target/session checks, comments/
security labels and large-object contents. Defaults/generation/identity, column
ACLs, RI configuration, RLS/persistence and structural sequences are no longer
excluded. Extended statistics are inventoried and rejected. Native PostgreSQL
18.7 catalog/deparser/privilege visibility, DDL installation, postcommit verification,
and native Windows behavior remain NOT_VERIFIED.

## CLOUD-005D.1 — Offline schema verifier hardening (2026-12-08)

CLOUD-005D.1 (2026-12-08): **UNIT_VERIFIED offline; live initialization remains BLOCKED**. Corrected D's P1-A (name-only CHECK/index comparison) with mandatory PostgreSQL catalog semantics and a bounded, fail-closed expression parser; P1-B (incomplete installed inventory) with exact empty/helper/installed inventories across user namespaces and enumerated database object classes. New scripts/linux_schema_catalog.py and tests/test_linux_schema_catalog.py; Linux adapter now requires catalog proof and independent frozen-module/head checks, with existing clinical/ACL/identity/transaction controls preserved. Expected 629 PK/unique/FK/CHECK constraints including marker and 309 explicit indexes derive from current metadata; module subset remains hash-frozen. Full expanded offline selection 485 passed/17 persisted skipped/6 existing warnings (9.87s); seven AST modules, 413 PostgreSQL DDL statements for 104 tables/1081 columns, 301 frozen statements and head d3e4f5a6b7c8 pass. Inventory rejects extra helper objects, relations, routines, triggers, types, indexes, extensions and enumerated catalog objects; only narrowly defined system/internal/plpgsql objects exempted. Unsupported definitions/options and query failures stop closed. Native PostgreSQL deparsing/catalog execution and native Windows behavior remain unverified; documented exclusions include builtin-catalog tampering, column defaults/sequence state and cluster-wide objects. No DB connection, Docker/service action, credentials/profile read, staging/commit/push; all inherited implementation/docs preserved. Both services remain last-observed stopped (D evidence, not rechecked). Next requires independent source review, separately authorized service recovery, full fresh target/role/forwarding/application preflight and separately authorized H then S. SEC-001/application credential rotation remain open. See Linux runbook and TEST_RESULTS.

Exact final command, workspace root (native operator permissions for strict
private-path synthetic fixtures; no live operations):

```bash
python3 - <<'CLOUD005D1_TEST_RUN'
import os,subprocess,tempfile
root=tempfile.mkdtemp(prefix='.medinexus-cloud005d1-unit-',dir='/home/codespace');os.chmod(root,0o700)
values={k:v for k,v in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
values.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud005d1-offline-synthetic-only',TMPDIR=root)
result=subprocess.run(['.venv/bin/python','-m','pytest','-q','tests/test_linux_schema_catalog.py','tests/test_linux_fresh_bootstrap.py','tests/test_linux_disposable_harness.py','tests/test_fresh_db_bootstrap.py','tests/test_disposable_lab_harness.py','tests/test_qa010b_browser_fixture.py','tests/test_db003_migration_guard.py','tests/test_integration_harness.py','tests/test_encounter_schema.py','tests/test_patient_identity_phase2a.py','tests/test_int001a_persisted.py'],cwd='backend',env=values)
print('Synthetic directory:',root)
raise SystemExit(result.returncode)
CLOUD005D1_TEST_RUN
```

Exit 0: **485 passed, 17 skipped, six warnings in 9.87s**. Private synthetic
root `/home/codespace/.medinexus-cloud005d1-unit-ndsr790n`. All 17 persisted
cases remain disabled; six existing password-reset Pydantic Field(example=)
deprecation warnings. Earlier targeted 323-pass run (5.67s), then expanded
481/17 run (9.23s), preceded final numeric/dependency/source-head/ancillary-FK
coverage. No test failed in these runs. One initial static import using the
wrong module root stopped before checks; corrected PYTHONPATH=backend:backend/tests.
No live PostgreSQL connection, network or container request was made.

Added 128 regression cases relative to C: synthetic catalog acceptance for the
full current metadata plus all three baseline states, CHECK expression and
column dependency drift, missing/extra CHECK, index key/order/predicate/status/
uniqueness/INCLUDE/opclass/collation/storage differences, FK target/actions/
match/deferral, unexpected schemas/helper objects/routines/relations/types/
triggers/policies/publications/event triggers/large-object metadata, extension
version/membership drift, missing/duplicate inventory, query failures and
unsupported expression/metadata options. Independent verifier integration
asserts catalog failure propagates. Old model/clinical tests now isolate the
new mandatory catalog layer explicitly; their original assertions remain.
System/internal exception SQL is source-checked; query filtering has NOT run
against PostgreSQL and is not claimed as live server evidence.

Static validation used `backend/.venv/bin/python -B -c` with isolated URLs/HMS/PG
and PYTHON_DOTENV_DISABLED=1/PYTHONPATH=backend:backend/tests: `ast.parse` of
linux_schema_catalog.py, linux_fresh_bootstrap.py, bootstrap_fresh_db.py,
db003_verify.py and their three changed/new Linux test modules; PostgreSQL
`CreateTable`/`CreateIndex` compilation for every current model;
`validated_module_ddl()`; `source_head().get_heads()`. Result: seven modules,
413 table/index statements, 104 tables/1081 columns, 301 frozen statements,
sole head d3e4f5a6b7c8. Source-derived counts are not installed catalog proof.

Final hygiene: `backend/.venv/bin/python -B backend/scripts/check_tracked_uploads.py`;
`git diff --check`; `git diff --cached --quiet`; bounded private-key/token/
password-in-URL patterns over all 14 changed paths; trailing-whitespace check
of those paths. No uploads opened or credentials inspected. All final hygiene checks exited 0: no trailing whitespace, zero high-risk pattern
hits across 14 paths, no runtime uploads tracked and index empty. An initial
hygiene heredoc delimiter typo stopped at Python parsing; it was corrected and
these checks then passed, without any application or database operation. Git remains main at bb51bbde91911a3a83cf6fce513d052bfe2dcffb;
10 modified files/four new files, empty index and push.default=nothing,
remote.origin.pushurl=disabled://cloud003-push-blocked.

## CLOUD-005D — Safety review/read-only preflight (2026-12-08)

CLOUD-005D (2026-12-08): **BLOCKED; review/read-only preflight only**. HEAD bb51bbde91911a3a83cf6fce513d052bfe2dcffb and all inherited changes preserved. Approved protected profile byte hash matches cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0; strict profile/secret/three-passfile protection validation reached the container gate. Disposable container ID/name/image match approval but State.Running=false / exited; application database container is also exited. Mandatory live preflight stopped before any database connection; no service repair/start authorized. Physical/connected IDs, roles, baseline, active sessions, current forwarding and application DB health were NOT reverified. Configured host bindings remain loopback 25432 and application 15432; inactive binding configuration is not connectivity proof. Source P1 finding: installed verifier compares general CHECK names and index names/uniqueness without complete expressions/keys/predicates; isolated mocked drift was accepted. Further installed-catalog coverage lacks database-wide unexpected-object proof (including extra helper-schema objects); harden/review before S. H/S transaction ownership, exact helper proof, guarded dispatch, paired identity, rollback/no-retry controls and fixture test-role-only restrictions remain intact on inspection/offline tests. Targeted offline selection 203 passed in 4.38s, no persisted tests selected; AST five modules, bounded secret-pattern scan zero hits, tracked-upload guard and git diff checks pass. Host available RAM 11,876,000 KiB (~11,598 MiB), disk free 13.32 GiB; cgroup memory.max=max. Existing evidence identifies exposed application administrator credentials; disposable credentials were generated independently, with no evidence linking the exposure to disposable/cloud credentials. Rotation and SEC-001 remain open. No application source edits, database connections/mutations, service/forwarding changes, staging, commit or push. Separate service-start authorization, verifier correction/review, fresh complete preflight and separate explicit H then S execution authorization are required. Exact conditional commands and failure procedures are in backend/docs/linux_disposable_harness.md; evidence in TEST_RESULTS.

Exact targeted offline command (workspace root; native operator permissions used
for strict synthetic private-path fixtures):

```bash
python3 - <<'CLOUD005D_TEST_RUN'
import os,subprocess,tempfile
root=tempfile.mkdtemp(prefix='.medinexus-cloud005d-unit-',dir='/home/codespace');os.chmod(root,0o700)
values={k:v for k,v in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
values.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud005d-offline-synthetic-signing-key-not-for-runtime',TMPDIR=root)
result=subprocess.run(['.venv/bin/python','-m','pytest','-q','tests/test_linux_fresh_bootstrap.py','tests/test_linux_disposable_harness.py','tests/test_fresh_db_bootstrap.py','tests/test_db003_migration_guard.py'],cwd='backend',env=values)
print('Synthetic directory:',root)
raise SystemExit(result.returncode)
CLOUD005D_TEST_RUN
```

Result: **203 passed in 4.38s**, exit 0; no persisted module selected, no warnings
reported. Synthetic root `.medinexus-cloud005d-unit-btv1dsy_` in private home.
This narrower review selection does not supersede C's historical 357/17 evidence.

Static commands: `backend/.venv/bin/python -B /tmp/cloud005d_offline_review.py`
under the same URL/HMS/PG-cleared environment; AST parse of five changed/new
Python modules; bounded private-key/token/password-in-URL patterns over the
12 changed paths; `backend/.venv/bin/python -B backend/scripts/check_tracked_uploads.py`;
`git diff --check`; `git diff --cached --quiet`. All exit 0. No clinical uploads
were opened. Zero high-risk pattern hits is a bounded scan, not a comprehensive
secret audit or SEC-001 resolution.

The offline review probe uses synthetic users(id) metadata with CHECK id>0 and
an index on id. It supplies reflected same-name CHECK id<0 and same-name,
same-uniqueness index with a different key/false predicate. Other independent
verification layers are mocked explicitly to isolate the model comparison;
`verify_installed` accepts these changed definitions. This confirms P1 verifier
incompleteness, not live catalog drift. `get_check_constraints` only names and
`get_indexes` only name/unique are compared in linux_fresh_bootstrap.py.
Additional source-only gap: installed mode does not run a complete database-wide
object inventory; extra objects in the existing helper schema, operators,
event triggers/publications etc. are not comprehensively rejected after S.
No production/source correction was made in this review task.

Bounded read-only wrapper `/tmp/cloud005d_preflight.py` used the exact recorded
hash, isolated environment and `require_settings('verify')`, intending empty
checks with fresh forced-read-only admin/owner/test engines. It failed at
`verify_container` with fixed message `Docker container identity differs` before
any database engine/connect call. Repeated only that failed gate once to expose
the fixed safe diagnostic, then inspected selected Docker identity/state fields:
expected full ID/name/image matched; both database containers exited. No failed
mutation or uncertain COMMIT exists in D; no schema execution was attempted.
Do not resume live DB proof until separately authorized service recovery and
full fresh preflight. No claim of current PostgreSQL health, connected version,
cluster identifier, empty baseline, roles or forwarding state is made.

## CLOUD-005C implementation — offline verification (2026-12-07)

**UNIT_VERIFIED offline** at unchanged HEAD
`bb51bbde91911a3a83cf6fce513d052bfe2dcffb`. Seven pre-existing documentation
modifications were preserved. No live target connection, Docker request,
forwarding change, helper/application schema/migration/fixture mutation, service
restart, commit or push was performed during this task. No actual credential
contents or production/patient data were inspected or emitted.

Source changes: new `backend/scripts/linux_fresh_bootstrap.py` and
`backend/tests/test_linux_fresh_bootstrap.py`; modified bootstrap_fresh_db.py,
db003_verify.py and the existing Linux verifier delegation regression in
test_linux_disposable_harness.py. New module imports do not load dotenv,
connect to a database or inspect Docker. Defaults still use the existing
Windows guards. Fixture role checking code remains untouched.

Exact final command from workspace root:

```bash
python3 - <<'CLOUD005C_TEST_RUN'
import os,subprocess,tempfile
root=tempfile.mkdtemp(prefix='.medinexus-cloud005c-unit-',dir='/home/codespace');os.chmod(root,0o700)
values={k:v for k,v in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
values.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud005c-offline-synthetic-signing-key-not-for-runtime',TMPDIR=root)
result=subprocess.run(['.venv/bin/python','-m','pytest','-q','tests/test_linux_fresh_bootstrap.py','tests/test_linux_disposable_harness.py','tests/test_fresh_db_bootstrap.py','tests/test_disposable_lab_harness.py','tests/test_qa010b_browser_fixture.py','tests/test_db003_migration_guard.py','tests/test_integration_harness.py','tests/test_encounter_schema.py','tests/test_patient_identity_phase2a.py','tests/test_int001a_persisted.py'],cwd='backend',env=values)
print('Synthetic test directory:',root)
raise SystemExit(result.returncode)
CLOUD005C_TEST_RUN
```

**357 passed, 17 skipped, 6 warnings in 5.95s**, exit 0. Native private synthetic
fixture directory `/home/codespace/.medinexus-cloud005c-unit-nwjjgifn`.
All inherited live URLs/HMS/PG options were cleared; persisted opt-ins absent.
New tests mock engines, Docker and forwarding calls; transaction/stamp tests
use transient in-memory SQLite. The six existing warnings are password-reset
Pydantic Field(example=) deprecations. The public synthetic signing constant
above is never a running-application credential. Intermediate selected runs
passed 321/17 (7.31s) and 352/17 (6.94s), before additional enum/role checks. A subsequent 356/17 run passed in 7.18s; the final 357/17 run also covers exclusion of transport secrets from approval context.

Coverage: explicit operation/hash/profile/passfile approval; changed file bytes,
missing/modified profiles and application targets; role/DB/endpoint/version/
cluster/postmaster mismatches and same-backend rejection; exact maintenance and
restricted-role permissions; private passfile pinning; complete helper catalog/
ACL exception and extra-object refusal; separate helper commit/rollback and
ambiguous acknowledgment; atomic owner metadata/clinical guards/stamp rollback;
postcommit proof failure with no retry; bad revision/type/nullability/enums/
keys/indexes/rows/ownership; exact guard bodies/trigger semantics and default/
object/marker ACLs; unexpected schemas/types; no-forward gates and CLI redaction;
existing Windows/default behavior and test-role-only fixture rejection.

Five changed/new Python modules passed `ast.parse` using
`backend/.venv/bin/python -B -` (exit 0). Source-only PostgreSQL compilation
produced 413 table/index statements across 104 tables/1081 columns;
`validated_module_ddl()` confirmed 301 frozen statements;
`source_head()` confirmed sole `d3e4f5a6b7c8`, without Alembic execution.
Derived serial/identity plus MRN sequence names are unique and within PostgreSQL
identifier limits (105 predicted sequences); this is source prediction, not a
new installed catalog observation. The first system-Python static attempt
stopped on a missing SQLAlchemy import before any connection; rerun used the
prescribed backend virtualenv. `git diff --check` passed.

Transaction guarantees are control-flow/offline proof only: caller-owned H and
S transactions never retry, stamp shares S, marker writes by test are revoked,
and fresh NullPool admin/owner/test read-only checks do not trust a success
response. SQLite rollback/stamp proof does not establish native PostgreSQL DDL
behavior. Real PostgreSQL reflection/ACL catalogs and native Windows execution
remain NOT_VERIFIED. Mutation gates also revalidate exact Docker/storage and
Codespaces forwarding state and use a nonblocking advisory lock plus privileged
other-session visibility; no sessions/resources are changed to force success.

All original provisioning/profile approval evidence remains below. Current
protected profile/credentials were not read or modified by offline tests.
Readiness: source adapters ready for review; live execution requires fresh exact
approved-profile hash/infrastructure/role/empty-baseline/forwarding checks and
explicit separate authorization for helper H and owner schema S. Exact common
configuration and future commands are in the CLOUD-005C runbook section. Clear
fixture/DB-002/DB-003/persisted flags and all PG variables; pin the three existing
private files via the new role-specific configuration. No authorization for
historical migrations, fixture provision, retry/cleanup or recovery is implied.
SEC-001, credential rotation and INT-001B.2B/C remain open.


## CLOUD-005 Phase B compatibility assessment only (2026-12-07)

Operator approved the previously reported complete profile, subject to exact
revalidation. Protected profile hash remains
`cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0`;
container/network/image/volume/paths match the approved profile. Physical and
three independently connected PostgreSQL system IDs match 7716479205329244196;
all roles observed postmaster start `2026-12-07 08:56:43.135421+00`. Explicit
read-only admin/owner/test transactions confirmed version 180007, exact users,
DB/bridge endpoint, restricted roles, test no CREATE/TEMP, durability on, zero
non-system relations/routines and absent helper/Alembic marker. Current filename
`target-profile.pending-approval.json` is retained for byte/path stability;
recorded operator approval supersedes its filename. No target mutation opt-in
was enabled for bootstrap, migrations or fixtures.

Read-only command `backend/.venv/bin/python -B /tmp/cloud005_phaseb_readonly.py`
exit 0. Initial system-Python attempt stopped at missing psycopg import before
any connection; corrected invocation used the prescribed project virtualenv.
Unchanged harness profile/container/storage validation passed. Application
resource identity/start/mount/port baseline unchanged; health HTTP 200/healthy.
Codespaces API confirms 25432 unforwarded, machine-local ignore rule retained.
No forwarding, credential, role, container/network or service change in Phase B.

Additional forced-read-only admin/owner SQLAlchemy checks invoked only existing
`assert_target_database` and `assert_database_empty`; both passed against this
approved target. These include full empty-catalog inspection beyond tables and
routines. No bootstrap method, metadata creation or migration ran on PostgreSQL.

Exact offline regression command from workspace root:

```bash
python3 - <<'PY'
import os,subprocess,tempfile
root=tempfile.mkdtemp(prefix='.medinexus-cloud005-phaseb-unit-',dir='/home/codespace');os.chmod(root,0o700)
values={k:v for k,v in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
values.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud005-phaseb-offline-synthetic-signing-key-not-for-runtime',TMPDIR=root)
r=subprocess.run(['.venv/bin/python','-m','pytest','-q','tests/test_linux_disposable_harness.py','tests/test_disposable_lab_harness.py','tests/test_qa010b_browser_fixture.py','tests/test_integration_harness.py','tests/test_fresh_db_bootstrap.py','tests/test_db003_migration_guard.py','tests/test_encounter_schema.py','tests/test_patient_identity_phase2a.py','tests/test_int001a_persisted.py'],cwd='backend',env=values)
print('Synthetic test directory:',root)
raise SystemExit(r.returncode)
PY
```

Result: **274 passed, 17 skipped, 6 warnings in 4.49s**, exit 0. Native private
synthetic directory `/home/codespace/.medinexus-cloud005-phaseb-unit-5gsljb1b`.
The 17 persisted writes remain disabled. Six existing Pydantic `Field(example=)`
deprecation warnings came from password-reset schemas. All signing keys and
records in this test command are synthetic; no runtime credential was used for
unit tests. Transaction tests use mocks/transient in-memory SQLite, not live
PostgreSQL migration/fixture mutations. Native Windows behavior remains unverified.

Source-only `backend/.venv/bin/python -B -` validation (exit 0) parsed twelve
reviewed bootstrap/migration/helper/harness modules with `ast.parse`, validated
`validated_module_ddl()` (301 statements), compiled every table/index with the
PostgreSQL dialect (104 app tables, 1081 columns), and inspected
`ScriptDirectory` to confirm sole head `d3e4f5a6b7c8` without executing Alembic
environment or migrations. Current dependency versions: SQLAlchemy 2.1.10,
psycopg 3.3.9, Alembic 1.20.1, python-dotenv 1.2.4. Native read-only cgroup RAM
preflight returned 8759 MiB; 1024 MiB provision gate passes. No PostgreSQL 18.7
SQL compilation incompatibility was found; server DDL execution remains unverified.

Offline calls confirmed `_db002_exact_url` rejects the Linux owner URL before
connection, and `verify_db003_connection` rejects it before any mock SQL query.
Bootstrap is pinned to Windows 15432/old system ID/directory and recognizes the
protected helper exception only through that Windows proof. Existing Linux
fixture identity requires test role and installed helper; installed verifier
supports test role only. These are intentional fail-closed stops, not evidence
that a Linux bootstrap may bypass checks. Historical migration replay is not
approved for this blank current-schema bootstrap.

**Readiness:** infrastructure/target approval and Phase B complete; NOT_READY
for direct schema/helper execution until the Linux bootstrap adapter and
independent admin/owner verification path are implemented, unit-tested and
reviewed under separate authorization. Exact transaction H (helper), S (owner
schema/default grants/clinical guards/atomic stamp), independent verification
and rollback/ambiguous-commit procedures are in
`backend/docs/linux_disposable_harness.md`. This assessment changed only that
runbook and the six existing shared CLOUD-005 records. No source/harness edits,
helper/schema/migration/fixture mutations, service changes, commits or pushes.
SEC-001, credential rotation and INT-001B.2B/C remain open.


## CLOUD-005 controlled replacement and Phase A completion (2026-12-07)

**PROVISIONED_PENDING_APPROVAL**; source HEAD remains
`bb51bbde91911a3a83cf6fce513d052bfe2dcffb`. This supersedes the partial
endpoint outcome below. Explicit operator authorization covered removal of
only disposable container `778e1b75e95ef807f903dd605445ecdf4965d1f115e7259964b95aaae2396aae`
and internal network `8db0a8cfb25cdb1f8119911ed86bd3a77d85c72848c456a943431c02eab50d55`.
Exact identities, sole network membership, persistent mount and unchanged
private credentials were checked before changes. The container stopped with
exit 0/no OOM; a networkless read-only volume inspection using `pg_controldata`
confirmed `shut down` and system ID `7716479205329244196`. Only those exact old
container/network IDs were removed; the persistent volume was never removed.

Execution: environment-cleared `backend/.venv/bin/python -B
/tmp/cloud005_resume.py` (HMS/PG/application URLs cleared, dotenv disabled),
exit 0. Recreated a standard non-internal bridge and the disposable container
from the original pinned image, entrypoint/command, existing volume and existing
read-only credential bind. Retained 768 MiB RAM/1 CPU/128 PID limits,
SCRAM authentication and fsync/full_page_writes/synchronous_commit on.
Volume inspection metadata and all four original credential files were
byte-for-byte unchanged. No credential values or hashes were emitted.

Created only restricted owner/test LOGIN roles and the dedicated database.
Both roles have NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS,
NOINHERIT, zero memberships and SCRAM passwords. Owner owns the disposable DB;
test has CONNECT and public-schema USAGE, no DB CREATE/TEMP or schema CREATE.
Both restricted roles lack CONNECT to the new cluster's postgres/template1.
PUBLIC database and public-schema ACL entries are zero. Narrow EXECUTE on
existing `pg_catalog.pg_control_system()` was granted for direct identity reads;
no broad pg_monitor membership or custom helper was installed.

Admin, owner and test independently connected through the actual host endpoint
and verified matching DB/user/bridge address/port/version/system ID in explicit
read-only transactions. All three found zero non-system relations and routines;
`public.alembic_version` and schema `db002_identity` are absent. This is an
uninitialized schema baseline, not a migrated integration result.

Observed pending profile (all identifiers from actual inspections):

```json
{
  "version": 1,
  "system_id": "7716479205329244196",
  "server_version_num": 180007,
  "host_port": 25432,
  "server_port": 5432,
  "server_address": "172.18.0.2",
  "database": "medinexus_lab_disposable_test",
  "owner_role": "medinexus_db002_owner",
  "test_role": "medinexus_db002_test",
  "admin_role": "medinexus_db002_admin",
  "data_directory": "/var/lib/postgresql/18/docker",
  "container_id": "5d905471412774df2d6ff540d559c85d36f7c2d83d49711d2e3d0c09509678fc",
  "container_name": "medinexus-disposable-cloud-db",
  "image_id": "sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328",
  "volume_name": "medinexus-disposable-cloud-pgdata",
  "volume_destination": "/var/lib/postgresql",
  "network_name": "medinexus-disposable-cloud-net",
  "network_id": "bca2406094fb7daaf167383bbcb2a3b4fa74929879acdac861d166118ca9324e",
  "secret_file": "/home/codespace/.medinexus-cloud005-private-8a19bnx4/postgres-admin-password"
}
```

Protected profile file:
`/home/codespace/.medinexus-cloud005-private-8a19bnx4/target-profile.pending-approval.json`

SHA-256: `cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0`.
Seven protected-path validations pass. `validate_profile` and unchanged
`verify_container` pass with local volume/no driver options, exact private
credential mount, dedicated network, exact port mapping and no application
storage overlap. Four negative application DB/port/container/volume cases
reject. An independent restricted read-only SQLAlchemy `verify_database` call
passes preceding identity/role checks and fails closed at the absent protected
helper as expected; no helper/schema check was bypassed or claimed complete.

Forwarding verification: `gh codespace ports --codespace <current>
--json sourcePort,visibility` showed 25432 absent before startup, then PRIVATE
after automatic discovery. Work stopped for correction. Only port 25432's
tunnel was removed using the service's specific port-deletion operation;
management auth stayed in memory and was never printed/stored. Machine-local
editor settings gained only `remote.portsAttributes.25432.onAutoForward=ignore`,
preserving all other settings/forwards. This necessary runtime editor change
is outside Git; application configuration was not changed. API absence was
confirmed twice afterward. `ss -H -ltn 'sport = :25432'` confirmed only
`127.0.0.1:25432`; host PostgreSQL authentication/connectivity passed. No public
visibility was observed or requested. No claim is made that forwarding was
never transiently present.

Application ID/image/start time/mounts/ports match the original saved baseline;
health remains HTTP 200/healthy/PostgreSQL/connected. No application DB changes
or application service restart. Available RAM 8802 MiB, disk 13.71 GiB;
disposable sample 37.73 MiB/768 MiB, CPU 0.00%, 9 PIDs.

Private supplemental evidence: `provisioning-complete-evidence.json`,
`port-forwarding-correction.json`, `final-network-verification.json`, and
`execution-state.json` under the protected root. Target approval is still
pending; no HMS_LINUX_DISPOSABLE_APPROVED execution opt-in was enabled for
fixtures. No helper installation, application schema/bootstrap, migration or
synthetic fixture mutation. The fresh-bootstrap implementation remains pinned
to Windows DB-002 and requires Linux compatibility review after profile approval.
CLOUD-004 remains UNIT_VERIFIED; INT-001B.2B/C, credential rotation and SEC-001
remain open. No source/harness change, commit or push in this execution.


## CLOUD-005 resumed provisioning — partial execution (2026-12-07)

Operator acceptance resolved the resource-name blocker below. HEAD remained
`bb51bbde91911a3a83cf6fce513d052bfe2dcffb`; six prior blocker documents were
already dirty and have been reconciled with this actual outcome.

Read-only preflight: approved names absent, loopback 25432 bind available,
application health HTTP 200/healthy/connected. Pinned local image verified
PostgreSQL 18.7 (Debian 18.7-1.pgdg13+5). RAM 8879 MiB and disk 13.75 GiB free.
Image entrypoint inspection used temporary networkless containers without any
application mounts; it confirmed arbitrary-UID initialization and temporary
SCRAM password handling. The host secret remains mode 0600/operator-owned;
the new PostgreSQL process runs UID/GID 1000, with only its own volume/socket
paths prepared by its startup wrapper.

Provisioning command: `backend/.venv/bin/python -B /tmp/cloud005_provision.py`.
Exit 1, sanitized `SAFE_STOP`, phase `container_created`, no automatic retry.
The script created new credentials, volume, internal bridge and container;
PostgreSQL initialized successfully. Requested HostConfig port binding was
`127.0.0.1:25432 -> 5432`, but Docker reports actual
`NetworkSettings.Ports={"5432/tcp": null}`. Host connectivity never became
ready. No owner/test role or integration database SQL was executed. This
internal-bridge choice prevented completion; no harness rule was relaxed.

Observed resources (not an approved integration profile):

| Field | Actual observation |
|---|---|
| Container | medinexus-disposable-cloud-db |
| Container ID | 778e1b75e95ef807f903dd605445ecdf4965d1f115e7259964b95aaae2396aae |
| Image ID/digest | sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328 |
| PostgreSQL | 18.7 / numeric 180007 |
| Physical and connected system ID | 7716479205329244196 |
| Data directory | /var/lib/postgresql/18/docker |
| Dedicated volume | medinexus-disposable-cloud-pgdata |
| Volume source | /var/lib/docker/volumes/medinexus-disposable-cloud-pgdata/_data |
| Network | medinexus-disposable-cloud-net; internal=true |
| Network ID | 8db0a8cfb25cdb1f8119911ed86bd3a77d85c72848c456a943431c02eab50d55 |
| Container address | 172.18.0.2:5432 |
| Integration DB | medinexus_lab_disposable_test — absent |
| Owner/test roles | medinexus_db002_owner / medinexus_db002_test — absent |
| Maintenance connection | medinexus_db002_admin to new cluster's postgres DB |

Subsequent read-only diagnostics exit 0: exact new container ID checked;
`pg_controldata` physical ID matched an explicit `BEGIN READ ONLY` maintenance
connection inside only that container. Target DB absence and zero owner/test
roles confirmed. `fsync`, `full_page_writes`, `synchronous_commit` all `on`;
all parsed HBA auth methods are `scram-sha-256`. No password/hash was printed.
Seven native protected-path checks passed for private root, artifacts, upload
root, admin password file and three dedicated passfiles. No source/harness
file was changed. Draft configuration passes structural `validate_profile`;
actual `verify_container` raises IntegrationSafetyError as required for the
unpublished port. Full helper-dependent identity verification is not runnable
before separately approved helper installation; no complete target profile
has been presented as verified or approved.

Private evidence (outside Git):
`/home/codespace/.medinexus-cloud005-private-8a19bnx4/` contains
`execution-state.json`, `application-baseline.json`,
`partial-provisioning-evidence.json`, private credentials and artifact/upload
directories. Do not print credential files or rerun the creation script.

Application container ID/image/start timestamp/mounts/ports matched its saved
preflight baseline; health remained HTTP 200/healthy/connected. No application
DB mutation or service restart. Final RAM 8810 MiB, disk 13.71 GiB free;
disposable container 34.92 MiB/768 MiB, CPU 0.02%, 9 PIDs (sample). The new
network, container, volume and credentials are retained. No existing container
or volume was deleted. Further work requires authorization to replace only the
new disposable container/network as a standard bridge, retaining data volume
and credentials, then complete Phase A and reobserve identity. Target approval
still precedes helper, schema/bootstrap, migration and synthetic fixtures.
SEC-001 and exposed application administrator credential rotation remain open.


## CLOUD-005 resource-name safety stop (2026-12-07)

HEAD `bb51bbde91911a3a83cf6fce513d052bfe2dcffb`, initially clean main.
Source-only `python3 -B` AST inspection extracted the actual name regex from
`backend/tests/linux_disposable_target.py` and applied `re.fullmatch`:

| Name | Source-derived namespace check |
|---|---|
| medinexus-cloud-disposable-db | REJECTED_NAME |
| medinexus-cloud-disposable-pgdata | REJECTED_NAME |
| medinexus-disposable-cloud-db | ACCEPTED_NAME |
| medinexus-disposable-cloud-pgdata | ACCEPTED_NAME |
| medinexus-disposable-cloud-net | ACCEPTED_NAME |

Command exit 0. This is not a complete profile or live identity validation.
Mandatory conflict triggers the user's explicit safe-stop instruction.
No Docker command, database connection, resource availability check,
credential generation, protected-path provisioning, schema/helper mutation,
fixture action or service restart was performed. Health/RAM/disk were not
reverified after the naming stop. Alternative names remain unapproved and
resource availability remains NOT_VERIFIED. Documentation only; no commit/push.

## CLOUD-004 final review and authorized local commit (2026-12-07)

Reviewed all 17 task paths, including all five new files. Found and fixed a
storage-isolation gap: a differently named Docker volume could alias existing
storage through driver options. The harness now independently inspects the
volume, requires local driver/scope with no options and exact mountpoint,
and rejects overlapping or ambiguous application mount source paths. Eight
additional offline regressions cover driver/option/identity/path mismatches.

Final review checks: exact 17-path scope confirmed; all seven Python modules
parse successfully; `git diff --check` exit 0. Added-line/new-file credential
pattern scan found zero high-risk hits; manual review found only synthetic test
identities and no runtime artifacts/configuration changes. Existing push
protections remain unchanged. No native Windows or live integration claim.

Repeated the exact isolated six-module command below after this fix:
**238 passed, 17 persisted skipped in 3.33s**, exit 0. Generated private
synthetic directory: `/home/codespace/.medinexus-cloud004-unit-ivswol7j`.
The prior 230/17 implementation evidence remains below as historical evidence.
Status remains UNIT_VERIFIED offline; native Windows and live Linux behavior
remain NOT_VERIFIED. No live DB/Docker action, provisioning, service restart,
application data mutation, runtime configuration edit or push.

Only the original 17 CLOUD-004 paths are authorized for this local commit,
using message `feat(testing): add Linux disposable integration harness`.
Credential rotation, SEC-001 and CLOUD-005 remain open.

## CLOUD-004 — Linux disposable harness offline evidence (2026-12-07)

Baseline: `main` / `122a0f00fa81d6baa2df4190771241e3310bb82c`; initially clean.
Final selection: **230 passed, 17 skipped in 3.32s**, exit 0. The 17 skips
are the opt-in Windows-targeted INT-001A persisted cases; no live mutation
opt-ins were supplied. Native Windows execution and live Linux Docker/DB
behavior are NOT_VERIFIED. Tests use synthetic filesystem artifacts and mocked
connections/container inspection; no database/container provisioning or fixture
provision/cleanup command was executed against a live service.

Exact final command from the workspace root:

```bash
python3 - <<'PY'
import os,subprocess,tempfile
root=tempfile.mkdtemp(prefix='.medinexus-cloud004-unit-',dir='/home/codespace');os.chmod(root,0o700)
values={k:v for k,v in os.environ.items() if not k.startswith(('HMS_','PG')) and 'DATABASE_URL' not in k}
values.update(PYTHON_DOTENV_DISABLED='1',SECRET_KEY='cloud004-offline-synthetic-signing-key-not-for-runtime',TMPDIR=root)
r=subprocess.run(['.venv/bin/python','-m','pytest','-q','tests/test_linux_disposable_harness.py','tests/test_disposable_lab_harness.py','tests/test_qa010b_browser_fixture.py','tests/test_integration_harness.py','tests/test_fresh_db_bootstrap.py','tests/test_int001a_persisted.py'],cwd='backend',env=values)
print('Synthetic test directory:',root)
raise SystemExit(r.returncode)
PY
```

Executed outside the sandbox using the authorized private-fixture test context;
final generated directory `/home/codespace/.medinexus-cloud004-unit-f0exz9_f`.
The signing key above is a public synthetic test constant, never an application
credential. Live DB URLs and all inherited HMS/PG mutation options are removed.

Coverage includes private Linux files/directories, permissions/ownership/ACLs,
symlinks/hardlinks/FIFOs, protected parent boundaries, missing opt-ins, cloud DB
and port rejection, cluster/version/owner/helper/container/network/volume
mismatches, local bounded Docker dispatch, libpq isolation, profile-bound
cleanup rejection, foreign-row rejection, prepared manifests after simulated
precommit failure and uncertain commit, redacted CLI/parser output, cgroup
ancestor memory limits and existing Windows ACL dispatch through mocks.
Existing transaction/schema/clinical/fixture/bootstrap regressions pass.

Earlier attempts, all offline: initial three-module selection stopped at
collection because an existing auth import requires `SECRET_KEY` (exit 2).
After supplying the synthetic test key, the first Linux path run had 6 failed,
124 passed, 17 skipped (exit 1): strict validators correctly rejected the
sandbox's virtual root identity and shared inherited POSIX ACL boundary.
Read-only host metadata confirmed `/tmp` default ACLs and unsuitable shared
workspace permissions. Shared permissions were not modified. Private home
fixtures and a separately protected Linux upload-parent contract resolved
this without relaxing protection. Intermediate selections: 218 passed/17
skipped (3.05s), then 227 passed/17 skipped (3.38s); additional memory/Docker
dispatch tests produced the final 229/17 intermediate result; the final credential-pinning regression produced 230/17 above.

CLOUD-005 must separately authorize resources, credentials, helper/schema
setup and actual synthetic lifecycle verification. Credential rotation,
SEC-001 and INT-001B.2B/C remain open. No commit, push, migration, runtime
configuration edit, service restart or application database mutation.

Final source-only checks: `git diff --check` exit 0; Python AST parsing of
all seven changed/new Python modules passed. `git diff --cached --quiet`
exit 0 (nothing staged). HEAD remains `122a0f00fa81d6baa2df4190771241e3310bb82c`;
`push.default=nothing` and the disabled origin push URL are unchanged.
Working tree: 12 modified and 5 new files, all within backend test tooling,
the Linux runbook and relevant shared documentation. Backend `src/` and the
frontend are unchanged. No runtime credential contents were inspected.

INT-001B.2A.R offline reconciliation (2026-12-07): **INT-001B.2A INTEGRATION_VERIFIED for one disposable appointment fixture lifecycle only.** Baseline `main`/HEAD `e7207d2f1bb2321eeca450646b6a7a25080a4191`, clean worktree before documentation edits. Operator used protected `D:/MediNexus-TestDB/db002/logs/INT001B2A_M_manual_execution.ps1` on `127.0.0.1:15432/medinexus_lab_disposable_test` as `medinexus_db002_test`, system ID `7713911594975124980`. Earlier low-RAM preflight stopped before PostgreSQL startup, connection, or fixture mutation; the completed run met gates: RAM pre-start/post-start/pre-provision/pre-verify/pre-cleanup/post-cleanup-verify **1165/1142/1235/1861/1405/1390 MiB**; D: free **134.75 GiB**. Operator-reported commands and exits: `scripts/db003_verify.py installed medinexus_db002_admin` and `... medinexus_db002_test` before/after (pass); `scripts/qa010b_browser_fixture.py provision --profile appointments --artifact-dir <protected directory>` (0); `verify --profile appointments --artifact-dir <protected directory> --run-id <run ID> --verify-field appointments --verify-field encounters --verify-field notifications --verify-field audit_logs` (0); analogous `cleanup --profile appointments ... --run-id <run ID>` (0); post-cleanup `verify` (0); restricted-role privilege gate PASS, active/idle test-role transactions 0. Independent persisted read reportedly found users 4, doctors 2, departments 1, appointments 7 (REQUESTED 5, CONFIRMED 1, CANCELLED 1), CHECKED_IN linked encounter 1, notifications/audit 0, all other application tables 0. Both-role installed checks reportedly preserved revision `d3e4f5a6b7c8`, 104 tables, 1081 columns, 1334 constraints, 479 indexes, 3 public functions, 4 triggers, and post-cleanup 0 rows in all 104 tables. Operator-reported exact-cluster stop exit 0, pg_ctl status exit 3/no server, control state shut down, no 15432 listener. No browser/API/CDP run.

Protected evidence inspected read-only in reconciliation: `D:/MediNexus-TestDB/db002-private/qa010b-int001b2a-20261207-112036/qa010b-548ad37d-57d6-4937-8bda-b974fe4e741b.json` is a regular non-reparse, operator-only 635-byte v2 `appointments` manifest in `cleaned` state, with exact run ID/system ID/database/role, fixture date `2026-12-28`, slot `09:00 AM` (SHA-256 `F587FA53AC2EB5B2D3AD85AAF79CECFC4E9955E27A354823A1A1A61371E910D0`). Protected `int001b2a-20261207-112036.pg.log` (1583 bytes; SHA-256 `A8A2E94965EBB8782BEE664B43896CDD258AC9019D4B598E97077F77CE763EB3`) contains loopback 15432 listening, ready, fast-shutdown-request, and shut-down markers. No protected fixture stdout/stderr log was available to independently reconstruct per-command exit codes or row counts; those facts remain operator-reported. Reconciliation made no database connection, mutation, service start, or test run. Historical offline suites were not rerun. INT-001B.2B and INT-001B.2C and browser/API/CDP remain NOT_STARTED/NOT_VERIFIED.

Reconciliation-only hygiene (2026-12-07): `git diff --check` exit 0 (line-ending notices only); ten changed Markdown files scanned for trailing whitespace, 0 hits; `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` exit 0 (`Upload tracking check passed: no runtime upload files tracked.`). Targeted consistency check required the current INT-001B.2A.R status and both follow-on phase IDs across the ten updated shared files: 10 checked, 0 missing, exit 0. `(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue` returned 757 MiB during reconciliation. No application test suite was run.

Finalized protected source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-final-20261206-233443/ (15 source files plus manifest and recovery note). Original checkpoint-008-20261206-231754 backup remains unchanged.

INT-001B.1B.3 / CHECKPOINT-008R3 offline verification (2026-12-06): node --test --test-timeout=15000 --test-concurrency=1 frontend/test_tools/int001b_appointment_response_loss.test.js frontend/test_tools/qa010a2_response_loss.test.js frontend/src/pages/patient/appointmentManagement.test.js -> 41 passed, 0 failed, 0 skipped, 2065.9349 ms (20 appointment controller including 2 redaction tests, 8 clinical-chat controller, 13 appointment management). Actual bounded CLI subprocess rejects synthetic sentinel without printing it in stdout/stderr; helper rejects arbitrary code/message/summary values and preserves known cleanup uncertainty codes. .\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js on the three appointment test-tool files -> exit 0, no errors/warnings. npm.cmd --prefix frontend run build -> exit 0, 3151 modules, 5.88s, existing chunk-size warning only. Production dist pattern scan -> 0 hits. git diff --check, four new-file whitespace checks and tracked-upload guard passed. Backend 106-pass/17-skip offline fixture evidence and earlier 17 persisted passes reviewed, not rerun. No live DB, browser, CDP or fixture action.

CHECKPOINT-008R2 (2026-12-06): The original CHECKPOINT-008 and CHECKPOINT-008R stopped during review before backup/staging/commit. INT-001B.1B.1 bounded the active CDP lifecycle; INT-001B.1B.2 corrected cumulative cleanup timing and late connecting-socket disposal. CHECKPOINT-008R2 passed lifecycle review but stopped on staged CLI redaction; INT-001B.1B.3 corrected it. Protected 15-file source-only backup: D:/BACKUPS/MediNexus/checkpoint-008-20261206-231754/ (manifest hashes refreshed after documentation finalization). Backend commit 28ac2fb3 and corrected frontend commit 2ff8bc8 are complete; this documentation commit completes CHECKPOINT-008R3; no push, database connection, browser/CDP run, service startup, migration or fixture action. INT-001B.1/1A/1B/1B.1/1B.2 are offline completed/UNIT_VERIFIED only. Actual CDP/Chrome behavior and appointment fixture provision/cleanup remain NOT_VERIFIED. INT-001B.2 and proposed INT-001B.2A are NOT_STARTED; INT-001 overall remains open. BE-008, dialog focus trapping, QA-010B, DB-001 historical/deployed proof and SEC-001 remain outstanding. CHECKPOINT-008R2 executed read-only exact-scope/index/offline cluster preflight, source and deterministic-test review, git diff --check, four new-file whitespace checks, tracked-upload guard and bounded sensitive-pattern scan (only synthetic test examples and older documented examples). Protected backup initial copy: 15 source files, 706505 bytes, 17 total files including manifest/recovery, source/copy SHA256 and sizes matched, operator/SYSTEM/Administrators ACL. Historical evidence reviewed only: frontend 39 passes, ESLint 0/0, Vite 3151 modules, bundle hits 0, 14 PowerShell blocks parse; backend 106 passes/17 skipped and earlier persisted 17 passes. Final post-documentation manifest verification and three scoped staged-diff checks follow. No live test or service.

INT-001B.1B.2 offline verification (2026-12-06, Antigravity): `CHECKPOINT-008R` stopped during fresh review before backup or staging due to two remaining defects in `frontend/test_tools/int001b_appointment_response_loss.js`: (1) `releasePausedRequests` passed the same static `releaseBudget` to every sequential `Fetch.continueRequest` rather than recomputing remaining budget against `cleanupDeadlineAt`; and (2) `openBoundedSocket` detached `'open'` before calling `safeCloseSocket`, leaving a connecting socket unhandled on late `'open'` if initial `close()` threw or stayed non-closed. Corrected `releasePausedRequests` to recompute remaining time from `cleanupDeadlineAt - nowFn()` before each continuation (within the single `2000 ms` teardown budget including `250 ms` drain, halting awaited cleanup at `0 ms` remaining), added `abandonConnectingSocket` retaining minimal late-disposal listeners until terminal close when initial `close()` fails or leaves `readyState !== 3`, and added 20 deterministic regression checks across multi-request budget exhaustion (`2000 ms` total with 5 paused requests + `250 ms` drain), slow multi-request release into `Fetch.disable`, successful multi-request cleanup, and throwing/delayed close + late `open`/`error`/`close` disposal (`39 passed, 0 failed, 0 skipped` in `1674.0778ms`: `18` `int001b_appointment_response_loss` tests + `8` `qa010a2` + `13` `FE-002A`; an earlier intermediate run hit 1 test-expectation mismatch where active-deadline expiration settled handlers simultaneously at `t=11_500`, refined to trigger a genuine `250 ms` drain wait). Targeted ESLint (`6` `test_tools` files): `0 errors, 0 warnings (exit 0)`. Production build: `npm.cmd --prefix frontend run build` -> `3,151` modules in `10.05s` (`exit 0`, existing >500 kB chunk warning only). Bundle isolation scan: `0` hits (verified cleanly after build). Offline/mocked transport only; actual Chrome behavior and `INT-001B.2` remain **NOT_VERIFIED** / **NOT_STARTED**; `CHECKPOINT-008` requires another fresh review (`CHECKPOINT-008R2`). `INT-001B.1B.2` is **UNIT_VERIFIED** offline.

INT-001B.1B.1 offline verification (2026-12-06, Antigravity): `CHECKPOINT-008` stopped during review before backup/staging/commit due to unbounded DevTools target discovery, unbounded WebSocket handshakes, post-enablement `timeoutMs` start, and an unverified Chrome disconnect-release claim. Corrected `frontend/test_tools/int001b_appointment_response_loss.js`, `frontend/test_tools/int001b_appointment_response_loss_cli.js`, and `frontend/test_tools/int001b_appointment_response_loss.test.js` with shared overall active deadline `config.timeoutMs` + bounded `2000 ms` cleanup grace (`250 ms` handler-drain grace; `config.timeoutMs + 2000 ms` max), bounded `fetchFn`/`response.json()` via `AbortController`, `openBoundedSocket`, bounded CDP commands, paused-ID retention on non-matching release failure, and truthful `disarmResult` (`not_armed`, `disarmed_and_disabled`, `cleanup_uncertain_*`). Bounded unit/regression command: `node --test --test-timeout=15000 --test-concurrency=1 frontend/test_tools/int001b_appointment_response_loss.test.js frontend/test_tools/qa010a2_response_loss.test.js frontend/src/pages/patient/appointmentManagement.test.js` -> **37 passed, 0 failed, 0 skipped (1591.8322ms)** (`16` `int001b_appointment_response_loss` tests including deterministic fake-clock/fake-WebSocket tests covering all 23 bounded-lifecycle cases + `8` `qa010a2` tests + `13` `FE-002A` appointment tests; earlier intermediate test drafts uncovered test fake-clock microtask ordering, `pausedRequestIds` non-matching release retention, and final-log/timestamp assertion fixes before this clean pass). Targeted ESLint: `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/test_tools/int001b_appointment_response_loss.js frontend/test_tools/int001b_appointment_response_loss_cli.js frontend/test_tools/int001b_appointment_response_loss.test.js frontend/test_tools/qa010a2_response_loss.js frontend/test_tools/qa010a2_cli.js frontend/test_tools/qa010a2_response_loss.test.js` -> **0 errors, 0 warnings (`exit 0`)**. Production build: `npm.cmd --prefix frontend run build` -> **Pass (`3,151` modules transformed in `5.69s`, `exit 0`, existing Rolldown >500 kB chunk-size warning only)**. Production bundle isolation scan on `frontend/dist` (`Get-ChildItem -Path 'frontend\dist' -Recurse -File | Select-String ...`) -> **`0` hits**. Offline checks only; actual CDP interception, Chrome disconnect behavior, fixture provisioning, and `INT-001B.2` remain **NOT_VERIFIED** / **NOT_STARTED**; `CHECKPOINT-008` requires a fresh review. `INT-001B.1B.1` and `INT-001B.1B` are **UNIT_VERIFIED** offline.

INT-001B.1B offline verification (2026-12-06, Antigravity): Preserved `main` HEAD `7cdaddb1d042da10cfe837edd939c379ca9acec0` and all inherited `INT-001B.1`/`INT-001B.1A` work. Added `frontend/test_tools/int001b_appointment_response_loss.js`, `frontend/test_tools/int001b_appointment_response_loss_cli.js`, and `frontend/test_tools/int001b_appointment_response_loss.test.js`. Bounded unit/regression command: `node --test --test-timeout=15000 --test-concurrency=1 frontend/test_tools/int001b_appointment_response_loss.test.js frontend/test_tools/qa010a2_response_loss.test.js frontend/src/pages/patient/appointmentManagement.test.js` -> **31 passed, 0 failed, 0 skipped (1573.8521ms)** (10 new appointment controller tests + 8 `qa010a2` clinical-chat controller tests + 13 `FE-002A` appointment tests; earlier initial run had 2 test-fixture assertion issues fixed before this clean pass). Targeted ESLint: `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/test_tools/int001b_appointment_response_loss.js frontend/test_tools/int001b_appointment_response_loss_cli.js frontend/test_tools/int001b_appointment_response_loss.test.js` -> **0 errors, 0 warnings (`ESLINT_EXIT=0`)** (earlier run flagged `Buffer` `no-undef` in tests, fixed via `atob`). Production build: `npm.cmd --prefix frontend run build` -> **Pass (`3,151` modules transformed in `6.94s`, `BUILD_EXIT=0`, existing Rolldown >500 kB chunk-size warning only)**. Production bundle isolation scan on `frontend/dist` (`Select-String` for `int001b_appointment_response_loss|AppointmentResponseLossController|Simulated post-success|authorize-synthetic-test`) -> **`DIST_HITS=0`**. Mocked CDP transport tests only; actual CDP interception, fixture provisioning, and browser/DB execution remain **NOT_VERIFIED** (`INT-001B.2` `NOT_STARTED`). `INT-001B.1B` is **UNIT_VERIFIED** offline.

INT-001B.1A offline verification (2026-12-06): From `backend/`, set process-scoped `PYTHON_DOTENV_DISABLED=1`, synthetic `SECRET_KEY` and `HMS_CLINICAL_CHAT_HMAC_KEY`, and clear `HMS_DATABASE_URL` / `HMS_DISPOSABLE_LAB_DATABASE_URL`; then ran `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_qa010b_browser_fixture.py tests/test_disposable_lab_harness.py tests/test_db003_migration_guard.py tests/test_int001a_persisted.py` -> **106 passed, 17 persisted skipped, 1 Starlette/httpx deprecation warning, 3.81s, exit 0**. Earlier development runs had one missing synthetic signing-key environment failure and one test-mock setup failure; both were corrected before this final passing run. Syntax/import: `.\backend\venv\Scripts\python.exe -c "import ast, pathlib; [ast.parse(pathlib.Path(p).read_text(encoding='utf-8')) for p in ('backend/scripts/qa010b_browser_fixture.py','backend/tests/test_qa010b_browser_fixture.py')]; import sys; sys.path.insert(0,'backend/scripts'); import qa010b_browser_fixture; print('syntax and import OK')"` -> `syntax and import OK`, exit 0. `git diff --check` -> exit 0 (line-ending notices only). `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` -> `Upload tracking check passed: no runtime upload files tracked.`, exit 0. New-file whitespace scan: no new source file in INT-001B.1A; the inherited untracked plan was checked separately. All tests were isolated/offline; no PostgreSQL connection, fixture provision/cleanup, service, browser, migration or persisted verification. INT-001B.1A UNIT_VERIFIED only.


INT-001B.1 offline preparation (2026-12-06, Antigravity): Initial `main` HEAD `7cdaddb1d042da10cfe837edd939c379ca9acec0`, clean working tree. No application tests, database connections, services, migrations, or browser sessions were started. Offline environment check: `(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue` returned **1,272 MiB** (`1.24 GiB`, below the proposed `>= 2,048 MiB` browser-stack floor); `[System.IO.DriveInfo]::GetDrives()` returned D: free **142,053,711,872 bytes** (`132.30 GiB`); `netstat -ano -p tcp` showed only unrelated `0.0.0.0:5432` listener (PID `10044`) among `15432|5432|55432|8000|5173|5174|9223`; offline `pg_ctl status` returned `no server running` and `pg_controldata` returned system ID `7713911594975124980`, state `shut down`; Node `v24.16.0`, `npm.cmd` `11.13.0`, Python `3.11.0`, Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`), Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`), and `frontend\node_modules\.bin\vite.cmd` confirmed present without Playwright/Selenium. Created [INT-001B plan](INT001B_BROWSER_API_PLAN.md). Offline validation passed: `31/31` referenced repository paths verified (`MISSING_PATHS=0`), `10/10` PowerShell code blocks parsed with `0` errors (`PARSE_ERRORS=0`), `git diff --check` exited `0` (CRLF notices only), `Select-String` trailing-whitespace scan on `INT001B_BROWSER_API_PLAN.md` returned `0` hits, `check_tracked_uploads.py` passed (`no runtime upload files tracked`), and `pg_ctl status` confirmed the disposable cluster remained stopped. INT-001B.2 remains NOT_STARTED / NOT_VERIFIED.

CHECKPOINT-007 (2026-12-06): **Reviewed historical evidence, not rerun:** 94 targeted backend isolated passes, 41 disposable-harness passes, 17 persisted appointment passes in 49.08s with one Starlette/httpx warning, independent operator-reported pre/post zero-row/schema/privilege/session checks and clean shutdown. Original pytest wrapper exit code was blank; corrected external wrapper was validated offline only. **Executed for checkpoint:** exact 11-file inventory and empty index at baseline `e392b180225eae97e48484926cede820c6eddf1f`; read-only `pg_ctl`/`pg_controldata` found exact system ID `7713911594975124980`, control state shut down, and no 15432 listener. `git diff --check`, new-file trailing-whitespace scan, bounded credential-pattern scan, and tracked-upload guard passed. Protected source-only backup `D:/BACKUPS/MediNexus/checkpoint-007-20261206-215216/` contains 11 allowlisted files plus `manifest.json` and `RECOVERY.txt`; initial source bytes 425803 before final documentation refresh. Source and copied file hashes/sizes and single-link/non-reparse checks passed; root ACL permits only operator, SYSTEM and Administrators. Final manifest/hash verification follows documentation refresh; no restore, database connection, tests, browser or push in CHECKPOINT-007.

INT-001A.3 evidence reconciliation (2026-12-06): Reviewed protected `D:/MediNexus-TestDB/db002/logs/int001a2-20261206-213907.stdout.log` (581 bytes, SHA-256 `087D0F453C5DF551F50C58808FD5B67754916C65F67635903F182FFDBD636C05`) and `.stderr.log` (0 bytes, SHA-256 `E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855`). Direct stdout evidence: 17 dots, `17 passed, 1 warning in 49.08s`, zero failed/skipped/collection errors. The one warning is the existing `StarletteDeprecationWarning` from FastAPI TestClient/httpx. The exact module and 17 collected cases are the unchanged `backend/tests/test_int001a_persisted.py`: cancellation ownership/privacy/effects (1); authenticated HTTP mutations (1); reschedule identity/slot/list/availability (1); occupied-slot rollback (1); four linked encounter states (4); notification/audit/precommit rollback faults (4); committed mutation with simulated lost acknowledgement (1); booking/rescheduling/same-row races (4). Operator-reported live facts: 1516/1492/1347 MiB RAM before startup/after startup/before pytest; both admin and test-role pre/post `db003_verify.py installed` passed at revision `d3e4f5a6b7c8`, 104 tables, 1081 columns, 1334 constraints, 479 indexes, three functions, four triggers and zero rows; restricted privilege gate passed; post-test verifier exits admin=0/test=0; zero active/idle test-role transaction sessions; exact cluster stopped, offline ID `7713911594975124980`, control state shut down and no 15432 endpoint. These independent DB/shutdown outputs were reported by the operator, not reread from a live connection in INT-001A.3. Original PowerShell wrapper printed blank pytest exit; no numeric exit code is claimed. Harmless local reproduction found blank `.ExitCode` for Start-Process `-PassThru` after WaitForExit for exit-0 and exit-7 children. Direct .NET Process with concurrent redirected stream reads returned 0 and 7, killed a test-owned timeout process after a 300ms wait, and a missing-code check fails closed. Protected sheet revised; four PowerShell blocks parsed with zero errors. No PostgreSQL connection or persisted rerun in reconciliation. **INT-001A.2/INT-001A INTEGRATION_VERIFIED for tested disposable scope**, qualified by missing historical wrapper exit code; no browser, genuine transport, deployed schema or BE-008 proof.

INT-001A.2C credential diagnosis (2026-12-04): Operator-reported manual INT-001A.2M run had 1975 MiB RAM before and 1908 MiB after successful disposable startup. Admin `db003_verify.py installed medinexus_db002_admin` passed at revision `d3e4f5a6b7c8`, 104 tables, 1081 columns, zero rows, 1334 constraints, 479 indexes, three functions, four triggers. Test-role verifier failed during authentication with `fe_sendauth: no password supplied` while `PGPASSFILE` selected `db002-private/pgpass.conf`; zero persisted tests executed. Operator reported guarded clean shutdown, independently checked no server, matching offline ID, shut-down control state and no 15432 endpoint. Read-only metadata confirmed existing operator-owned combined (245 bytes) and dedicated test-role (133 bytes) passfiles; contents were not read. Exact missing/malformed match in combined file was not inspected. The protected manual sheet now selects combined passfile for admin and dedicated test-role passfile for test-role verification, privilege check and pytest, with explicit switches for postchecks. Offline PowerShell parsing: four blocks, zero errors. Live test-role authentication and persisted behavior remain NOT_VERIFIED.

INT-001A.2R read-only recovery (2026-12-04, Codex): `main` HEAD `e392b180225eae97e48484926cede820c6eddf1f`; inherited 11-file uncommitted inventory preserved. Ordinary shell identity `KRUNALSINH-PC\CodexSandboxOffline`; `Test-Path` on `D:/MediNexus-TestDB/db002/pgdata` and parent failed and `icacls` returned access denied. Historical operator-only ACL evidence and a narrowly scoped elevated read-only command confirmed the access difference is the sandbox account context: elevated `whoami` returned `KRUNALSINH-PC\morik`, `pg_ctl -D ... status` returned `no server running`, and `pg_controldata` returned system ID `7713911594975124980`, state `shut down`. No connected identity/schema/rows were checked. Read-only metadata found `D:/MediNexus-TestDB/db002-private/medinexus_db002_test.pgpass.conf` (133 bytes), with inherited `morik:(F)` ACL; no contents read. `PGPASSFILE` was unset in the ordinary shell. Initial available RAM 189 MiB; final elevated recheck 711 MiB, **313 MiB below** the 1 GiB gate. Largest observed working sets: pyrefly 707.2 MiB, Memory Compression 399.7 MiB, several Code processes 361.2/301.7/291.6/247.5 MiB, Brave 313.5 MiB; these are nonadditive process working sets. D: free 142.25 GiB; no 15432 listener. No process terminated, database started/connected, test run, credential read, or ACL changed. INT-001A.2 remains blocked at preflight.

INT-001A.2 authorized preflight (2026-12-04, Codex): Initial `main` HEAD `e392b180225eae97e48484926cede820c6eddf1f`; nine modified shared docs plus the two untracked INT-001A.1 files were preserved. `(Get-Counter '\Memory\Available MBytes').CounterSamples.CookedValue` reported **904 MiB**, below the [runbook](INT001A2_PERSISTED_RUNBOOK.md) minimum of **1 GiB before startup**. `[System.IO.DriveInfo]::new('D:\').AvailableFreeSpace` reported **142.25 GiB**. `netstat -ano -p tcp | Select-String ':(15432|5432|55432|8000|5173|5174)\s'` found only unrelated `0.0.0.0:5432` listener PID 11112; no 15432 listener. `Get-CimInstance Win32_Process` returned no selected process rows in this shell, which does not independently establish process absence. `Test-Path D:\MediNexus-TestDB\db002\pgdata`, `pg_ctl -D ... status`, and `pg_controldata -D ...` each received **access denied**; offline identity/control state were therefore not reverified. `PGPASSFILE` was unset; no credential contents were read or printed. **Stopped before PostgreSQL startup or connection.** No schema/role/row preflight, persisted test, fixture write/cleanup or shutdown occurred. All 17 cases remain unexecuted; INT-001A.2/INT-001A are **NOT_VERIFIED**. The prior INT-001A.1 offline 94-pass, 41-pass, 17-skip results were not rerun.

INT-001A.1 offline (2026-12-04, Codex): Initial `main` HEAD `e392b180225eae97e48484926cede820c6eddf1f`, clean working tree. With `PYTHON_DOTENV_DISABLED=1`, synthetic `SECRET_KEY`, inherited database URLs and PostgreSQL overrides cleared, and `HMS_INT001A_PERSISTED` absent: from `backend/`, `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --disable-warnings tests/test_be002_direct_appointments.py tests/test_appointment_scheduling.py tests/test_appointment_rules_phase4d.py tests/test_chat_idempotency.py tests/test_identity_auth_phase4c.py` -> **94 passed, 16 warnings (3.73s)**. `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --disable-warnings tests/test_disposable_lab_harness.py tests/test_int001a_persisted.py` -> **41 passed, 17 skipped, 1 warning (2.83s)**. Initial module collection before two fault variants and an authenticated HTTP case found 14 skipped; final collection is 17 skipped. Syntax/import/collection and default no-connection skip passed. `git diff --check` passed (line-ending notices only); `rg -n '\s+$' backend/tests/test_int001a_persisted.py docs/shared/INT001A2_PERSISTED_RUNBOOK.md` found no trailing whitespace; `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed. No PostgreSQL start/connection, migration, service, browser, or production change. Actual persisted transactions, constraints, races, effects and cleanup remain **NOT_VERIFIED** until INT-001A.2. [Runbook](INT001A2_PERSISTED_RUNBOOK.md) prepared but not executed.

CHECKPOINT-006 (2026-12-04): **Reviewed prior evidence, not rerun:** BE-002A targeted backend regression 94 passed/0 failed/0 skipped/16 warnings; FE-002A appointment selection 13 passed; combined frontend regression 58 passed/0 failed/0 cancelled/0 skipped; Vite production build passed (3151 modules); targeted appointment ESLint 0 errors/0 warnings across 11 files. **New checkpoint checks:** `git diff --check` passed (line-ending warnings only); new-file trailing-whitespace check passed across 10 files; `backend/scripts/check_tracked_uploads.py` passed; exact 25-file inventory and empty index matched; bounded sensitive-path check passed; four secret-pattern matches were confined to documented synthetic-key examples in this file, with no value printed. Protected backup verified 25 files/665,057 source bytes before final documentation refresh; final counts/hashes/ACLs are reverified before staging documentation. Staged path inventories and `git diff --cached --check` passed for each implementation commit. No application test, service, browser or database execution in this checkpoint.

FE-002A offline run (2026-12-04, Antigravity): `node --test --test-timeout=15000 --test-concurrency=1 frontend/src/pages/patient/appointmentManagement.test.js` → **13 passed, 0 failed, 0 cancelled, 0 skipped** (628.173ms). Combined 9-file frontend regression selection (`node --test --test-timeout=15000 --test-concurrency=1 frontend/src/pages/patient/appointmentManagement.test.js frontend/src/pages/clinicalWriteErrors.test.js frontend/src/clinicalChat/chatIdempotency.test.js frontend/src/components/clinicalDisplayHelpers.test.js frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js frontend/test_tools/qa010a2_response_loss.test.js`) → **58 passed, 0 failed, 0 cancelled, 0 skipped** (2419.5831ms; 13 FE-002/FE-002A + 45 existing frontend/tooling tests). `npm.cmd --prefix frontend run build` passed (`3151` modules transformed in `8.91s`). Targeted ESLint across 11 FE-002/FE-002A JS/JSX files exited 0 (`0 errors, 0 warnings`); checking `frontend/src/App.jsx` reported only the pre-existing `App.jsx:58` `useLayout` `react-refresh/only-export-components` error (`AuthContext.jsx` also retains pre-existing line-179 `useAuth`). Pure ESM/mocked service tests only; PostgreSQL, FastAPI, Vite dev server, Docker, and DOM/browser interactions remain unstarted (`INT-001` pending; `BE-002A` resolved `GET /appointments/my` `doctor_id` offline; `QA-010B` remains `NOT_STARTED`/`NOT_READY`).

BE-002A offline run (2026-12-04, from `backend/`): `$env:PYTHON_DOTENV_DISABLED='1'; $env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:SECRET_KEY='synthetic-be002a-signing-key-only'; $env:HMS_CLINICAL_CHAT_HMAC_KEY='synthetic-be002a-hmac-key-only'; .\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_be002_direct_appointments.py tests/test_appointment_scheduling.py tests/test_appointment_rules_phase4d.py tests/test_chat_idempotency.py tests/test_identity_auth_phase4c.py` → **94 passed, 0 failed, 0 skipped, 16 warnings** (3.67s). One initial expanded run failed because the new synthetic availability HTTP fixture omitted `HMS_HOSPITAL_TIMEZONE`; setting `Asia/Kolkata` fixed it. The final run passed after adding null/zero/dangling doctor-ID cases. HTTP TestClient checks are offline with dependency overrides, and the query mock asserts the patient-ID SQL filter; no PostgreSQL, app service or browser ran. `git diff --check` exited 0 (Git line-ending normalization warnings only); `Select-String -Path 'backend/tests/test_be002_direct_appointments.py' -Pattern '[ \t]+$'` found zero hits; `.\venv\Scripts\python.exe scripts/check_tracked_uploads.py` passed. FE-002's previously recorded 54-test frontend evidence was preserved, not rerun. Persisted ownership, actual database relationships and browser behavior remain INT-001.

FE-002 offline run (2026-12-04, Antigravity): `node --test --test-timeout=15000 --test-concurrency=1 frontend/src/pages/patient/appointmentManagement.test.js` → **9 passed, 0 failed, 0 cancelled, 0 skipped** (322.94ms; after fixing a deferred-promise fixture bug in the rescheduling test where an initial diagnostic run timed out at 15000ms). Combined frontend selection (`node --test --test-timeout=15000 --test-concurrency=1 frontend/src/pages/patient/appointmentManagement.test.js frontend/src/pages/clinicalWriteErrors.test.js frontend/src/clinicalChat/chatIdempotency.test.js frontend/src/components/clinicalDisplayHelpers.test.js frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js frontend/test_tools/qa010a2_response_loss.test.js`) → **54 passed, 0 failed, 0 cancelled, 0 skipped** (1391.94ms; 9 new FE-002 + 45 existing frontend/tooling tests). `npm --prefix frontend run build` passed (`3149` modules transformed in `6.03s`). Targeted ESLint across all 9 changed/new FE-002 files exited 0 (`0 errors, 0 warnings`; 2 pre-existing `react-refresh/only-export-components` lint errors remain untouched in `App.jsx` and `AuthContext.jsx`). `git diff --check` (CRLF warnings only), new-file trailing-whitespace check (`0` hits across 7 new JS/JSX files), and `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed. Pure JS/mocked HTTP tests only; PostgreSQL, FastAPI, Vite dev server, Docker, and DOM/browser interactions were not run (prior `GET /appointments/my` `doctor_id` gap was later resolved offline in BE-002A and aligned in FE-002A; `INT-001` pending; `QA-010B` remains `NOT_STARTED`/`NOT_READY`).

BE-002 offline run (2026-12-04, from `backend/`): `$env:PYTHON_DOTENV_DISABLED='1'; $env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:SECRET_KEY='synthetic-be002-signing-key-only'; $env:HMS_CLINICAL_CHAT_HMAC_KEY='synthetic-be002-hmac-key-only'; .\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_be002_direct_appointments.py tests/test_appointment_scheduling.py tests/test_appointment_rules_phase4d.py tests/test_chat_idempotency.py tests/test_identity_auth_phase4c.py` → **90 passed, 0 failed, 0 skipped, 16 warnings** (11.34s). Earlier expanded runs failed once each from a missing synthetic timezone argument and a reset mock side effect; both fixtures were corrected before the final passing selection. First focused run before the extra cases: 51 passed. Tests use route and service mocks plus actual scheduling service logic and TestClient auth rejection, with no database connection. Mock rollback assertions do not prove persisted rollback, concurrent uniqueness or uncertain commit acknowledgment. BE-002 is UNIT_VERIFIED only for this isolated scope; INT-001 remains required. `git diff --check`, new-file trailing-whitespace check and `scripts/check_tracked_uploads.py` passed; Git printed line-ending normalization warnings for existing Markdown settings.

## CHECKPOINT-005 source preservation and local review (2026-12-04)

Initial `main` HEAD `8a619f019dddaecfdb8a5ed3da93f4617b888000`, ahead 16, empty index, 40 intended changed files grouped as 19 FE-006/FE-006A, 2 BE-007, 2 QA-010A.1, 3 QA-010A.2 and 14 README/shared documentation. No unrelated changed file was found. `D:/BACKUPS/MediNexus/checkpoint-005-20261204-110201/` was created with an explicit 40-file allowlist after checking destination identity, no reparse point, 152,744,452,096 free bytes and private ACL before source copy. Initial source-to-copy and manifest recheck: 40/40 SHA-256 and byte sizes matched, 725,123 source bytes, 59 backup items with ACL principals limited to operator/SYSTEM/Administrators. The documentation refresh again passed 40/40 size/hash and 59-item ACL checks; source bytes before this final evidence edit were 731,076. Manifest and `RECOVERY.md` document original HEAD and source-only restoration limits. Git history, uploads, patient/runtime files, credentials, browser artifacts, dependencies and builds were excluded; restoration was not attempted.

Bounded 40-file worktree and staged-group scans produced no private-key, bearer, credential-URL or secret-assignment matches. `git diff --check` passed with existing LF/CRLF warnings; 16 new files had zero trailing whitespace; `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed. Prior evidence was **reviewed, not rerun**: 45 frontend combined passes (including 8 response-loss tooling passes), 109 QA-010A.1 offline passes/10 warnings, 44 BE-007 targeted passes/16 warnings, 193 prior isolated backend regression passes, 16 persisted idempotency passes across recorded runs, and successful production frontend build. These selections overlap. Local staged inventories/diffs, staged whitespace and bounded secret checks passed before each implementation/tooling commit: `8c48da2` (19 FE files), `ff66b2a` (2 BE files), `712e700` (2 fixture files), `9a88195` (3 response-loss files). No full test suite, PostgreSQL, FastAPI, Vite, browser, Docker, fixture, migration, fetch or push was run during CHECKPOINT-005.

## QA-010A.2 one-shot browser response-loss tooling (2026-12-04)

From `frontend/`, `node --test test_tools/qa010a2_response_loss.test.js` passed **8/8** synthetic offline tests. The final overlapping selection, `node --test test_tools/qa010a2_response_loss.test.js src/clinicalChat/chatIdempotency.test.js src/pages/clinicalWriteErrors.test.js src/components/clinicalDisplayHelpers.test.js src/pages/profileModel.test.js src/pages/patient/patientDashboard.test.js src/pages/clinicalDashboardViewModel.test.js src/pages/navigationRoutes.test.js`, passed **45/45** (8 new plus 37 existing, non-additive). `.\node_modules\.bin\eslint.cmd test_tools/qa010a2_response_loss.js test_tools/qa010a2_cli.js test_tools/qa010a2_response_loss.test.js` exited 0 with no output. From root, `npm.cmd --prefix frontend run build` passed with Vite 8.3.3, 3,143 modules transformed. `rg --no-ignore -l 'qa010a2|ResponseLossController|Armed one-shot' frontend/dist` returned no matches (exit 1), corroborating production bundle exclusion. `git diff --check` exited 0 with existing LF/CRLF warnings; new-file trailing-whitespace check on the three JS files found 0 hits. `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed. Node v24 exposes native `WebSocket`; Chrome/Edge are installed, but no actual CDP connection was attempted. No service, browser test, database connection, fixture write, migration, install, commit or push. The mock tests establish command selection, one-shot cleanup and frontend network-error handling through existing FE-006/FE-006A tests, not real response loss or persisted effects. QA-010A.2 is UNIT_VERIFIED offline; QA-010B is NOT_STARTED/NOT_READY.

## QA-010A.1 guarded browser fixture tooling (2026-12-04)

From `backend/`, `PYTHON_DOTENV_DISABLED=1`, synthetic `SECRET_KEY=synthetic-qa010a1-signing-key-32-characters`, inherited `HMS_DATABASE_URL`/`DATABASE_URL` removed; no PostgreSQL service or connection. New-only first run `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --disable-warnings --tb=short tests/test_qa010b_browser_fixture.py` yielded 23 passed/1 failed because the schema-failure test had not stubbed the preceding identity guard. The test setup was corrected; subsequent new-only runs passed 28, then 29 tests as negative cases expanded. Final **overlapping**, non-additive selection: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --disable-warnings --tb=short tests/test_qa010b_browser_fixture.py tests/test_disposable_lab_harness.py tests/test_chat_idempotency.py tests/test_auth_signing_key_config.py` — **109 passed, 10 warnings (5.16s)**. Tests cover no-opt-in/no-connection, wrong URL/role/system ID/passfile, role elevation/membership/schema CREATE, schema/identity guard rejection, nonempty baseline, password hashing, deterministic fixture IDs/date/slot, manifest allowlist and ACL parser, owned/unowned rows, bound FK-safe deletion order, transaction rollback, and prepared-manifest recovery through mocks. No live database, browser, fixture or cleanup result is claimed. From project root, `git diff --check` passed (line-ending warnings only), both new Python files had 0 trailing-whitespace hits, `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed, and `netstat -ano -p tcp` showed no 15432/8000/5173 listener. Read-only offline `pg_ctl -D D:\MediNexus-TestDB\db002\pgdata status` returned `no server running` (expected nonzero exit for stopped server).

## QA-010A offline preparation evidence (2026-12-04)

No tests, service starts, browser requests, database connections, fixture writes or migrations were executed. `git status --short --branch` showed `main...origin/main [ahead 16]` with existing FE-006/FE-006A/BE-007/README/shared edits; `git rev-parse HEAD` returned `8a619f019dddaecfdb8a5ed3da93f4617b888000`. `Get-Counter '\Memory\Available MBytes'` returned 791; `System.IO.DriveInfo` returned D: free 142.26 GiB of 195.31 GiB. `Get-CimInstance` was access denied; `Get-PSDrive D` reported zeroes and was disregarded. `Get-Service *postgres*` showed `postgresql-x64-18` running. `Get-Process postgres` listed 10 processes. `netstat -ano -p tcp` showed port 5432 listener PID 11112, no 15432/55432/8000/5173/5174 listeners. Ordinary sandbox `pg_ctl status` and `pg_controldata` were permission denied; the same exact read-only offline commands with elevated filesystem access returned `pg_ctl: no server running`, system ID `7713911594975124980`, cluster state `shut down`. `node --version` returned v24.16.0; `npm --version` through PowerShell was blocked by execution policy, while `npm.cmd --version` returned 11.13.0. Backend venv Python returned 3.11.0. Chrome/Edge and frontend Vite binary were found; inspected local Playwright/Selenium paths and frontend `.env*` files were absent. `git diff --check` passed with line-ending warnings only; the new plan's trailing-whitespace check found 0 hits; `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed. These observations support preparation only; current connected schema/rows and browser behavior are NOT_VERIFIED. See [QA-010A plan](QA010A_BROWSER_API_PLAN.md).

## FE-006A isolated frontend recovery safety verification (2026-12-04)

`main` HEAD `8a619f019dddaecfdb8a5ed3da93f4617b888000` with existing FE-006, BE-007, README, and documentation changes preserved. PostgreSQL stopped, backend not started, Docker not started, no external services contacted, no dependencies installed.

- **FE-006A-UNIT** (`2026-12-04`, Antigravity): `node --test frontend/src/clinicalChat/chatIdempotency.test.js frontend/src/pages/clinicalWriteErrors.test.js frontend/src/components/clinicalDisplayHelpers.test.js frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` → **37 passed, 0 failed, 0 skipped (1803.48ms)** (16 FE-006/FE-006A tests covering >24h metadata preservation, bounded auto-polling + manual check override + `Retry-After` enforcement, HTTP 503 recovery errors, 409 key reuse blocking, logout same-account recovery vs. cross-account isolation, stale history/list/late-POST guards, and shared `api.js` compatibility + 21 existing frontend regressions). Pure ESM/mocked HTTP & `sessionStorage` tests only; DOM/browser interaction tests cannot run with existing `package.json` dependencies (pending `QA-010`).
- **FE-006A-BUILD** (`2026-12-04`, Antigravity): `npm --prefix frontend run build` → **Pass** (`3143` modules transformed, `10.76s`). Static bundle check only.
- **FE-006A-LINT** (`2026-12-04`, Antigravity):
  - `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js` on the 18 clinical-chat/FE-006A files (`chatIdempotencyKey.js`, `chatOperationStorage.js`, `chatDeduplication.js`, `chatOperationModel.js`, `chatOperationStore.js`, `chatIdempotency.test.js`, `api.js`, `clinicalChatService.js`, `ClinicalChatOperationContext.jsx`, `useClinicalChatOperations.js`, `PatientChatPage.jsx`, `ChatOperationBanner.jsx`, `ChatWindow.jsx`, `ChatInput.jsx`, `ChatMessage.jsx`, `SuggestedQuestions.jsx`, `ChatHistoryPanel.jsx`, `ChatbotDrawer.jsx`) → **0 errors / 0 warnings** (the pre-existing `ChatbotDrawer.jsx` `motion` `no-unused-vars` error was resolved).
  - Full 20-file run including `App.jsx` and `AuthContext.jsx` → **2 errors, 0 warnings** (pre-existing `react-refresh/only-export-components` on `App.jsx:57` `useLayout` and `AuthContext.jsx:179` `useAuth`; `App.jsx:2` `motion` `no-unused-vars` was resolved). Read-only `git show HEAD` ESLint check confirmed 4 errors + 1 warning existed before FE-006.
- **FE-006A-HYGIENE** (`2026-12-04`, Antigravity): `git diff --check` passed (CRLF warnings only), new-file trailing-whitespace check (`0` hits across 9 new files), and `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` → **Pass** (`no runtime upload files tracked`).

## BE-007 isolated CORS verification (2026-12-04)

- Environment for each pytest run: from `backend/`, set `PYTHON_DOTENV_DISABLED=1`, synthetic `SECRET_KEY=synthetic-be007-signing-key-32-characters`, remove inherited `HMS_DATABASE_URL` and `DATABASE_URL`; no private `.env`, PostgreSQL, network server, Docker, external service, or clinical upload access.
- Initial `python -m pytest tests/test_clinical_chat_cors.py -q` using system Python could not start: `No module named pytest` (0 collected). Existing `backend/venv` was used; no install.
- First `.\venv\Scripts\python.exe -m pytest tests/test_clinical_chat_cors.py -q`: 3 passed, 1 failed due to test auth dependency requiring a dummy database override. Test fixed; no database connection.
- An overbroad selection, `.\venv\Scripts\python.exe -m pytest tests/test_clinical_chat_cors.py tests/test_chat_idempotency.py tests/test_clinical_chat.py tests/test_patient_chatbot.py tests/test_identity_auth_phase4c.py tests/test_auth_signing_key_config.py -q --disable-warnings`, gave 47 passed, 1 failed, 25 errors. `test_clinical_chat.py` and most `test_patient_chatbot.py` cases require a bound database session; the final patient-chat UI source assertion also disagreed with existing FE-006 source. This selection was stopped, not treated as BE-007 evidence. No database URL or connection was used.
- Focused command: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --disable-warnings --tb=short tests/test_clinical_chat_cors.py tests/test_chat_idempotency.py tests/test_identity_auth_phase4c.py tests/test_auth_signing_key_config.py` — final run 44 passed, 16 warnings (5.66s). An earlier run of the same selection also passed 44/44 before the final assertion expansion; counts are overlapping and not additive.
- The new tests use the actual `src.api.app` without entering its database-checking lifespan. Allowed `localhost:5173` POST preflight returns 200, matching origin, credentials `true`, allowed authorization/content-type/idempotency and existing methods/headers; unapproved origin, synthetic header and TRACE preflights return 400. Preflight does not invoke the clinical action. Synthetic routed committed and replayed POSTs expose `Idempotency-Replayed`; mocked in-progress POST and pending GET expose `Retry-After`; all checked responses retain `Cache-Control: no-store`. A protected POST without auth returns 401. Mocked response paths do not prove persisted clinical transactions or browser access.
- `git diff --check` passed (line-ending warnings only); new `backend/tests/test_clinical_chat_cors.py` trailing-whitespace scan found 0 hits; `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` passed (`no runtime upload files tracked`).

## FE-006 isolated frontend verification (2026-12-03)

Initial `main` HEAD `8a619f019dddaecfdb8a5ed3da93f4617b888000`, clean working tree. PostgreSQL stopped, backend not started, Docker not started, no external services contacted, no dependencies installed.

- **FE-006-UNIT** (`2026-12-03`, Antigravity): `node --test frontend/src/clinicalChat/chatIdempotency.test.js frontend/src/pages/clinicalWriteErrors.test.js frontend/src/components/clinicalDisplayHelpers.test.js frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` → **32 passed, 0 failed, 0 skipped (398.48ms)** (11 FE-006 tests + 21 existing frontend regression tests). Pure ESM/mocked HTTP & `sessionStorage` tests; DOM/browser component interaction tests cannot run with existing `package.json` dependencies (pending `QA-010`).
- **FE-006-BUILD** (`2026-12-03`, Antigravity): `npm --prefix frontend run build` → **Pass** (`3143` modules transformed, `5.17s`). Static bundle check only.
- **FE-006-LINT** (`2026-12-03`, Antigravity): `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js` on the 17 FE-006 new/updated JS/JSX files (`chatIdempotencyKey.js`, `chatOperationStorage.js`, `chatDeduplication.js`, `chatOperationModel.js`, `chatOperationStore.js`, `chatIdempotency.test.js`, `api.js`, `clinicalChatService.js`, `ClinicalChatOperationContext.jsx`, `useClinicalChatOperations.js`, `PatientChatPage.jsx`, `ChatOperationBanner.jsx`, `ChatWindow.jsx`, `ChatInput.jsx`, `ChatMessage.jsx`, `SuggestedQuestions.jsx`, `ChatHistoryPanel.jsx`) → **0 errors / 0 warnings**. (Pre-existing files `App.jsx`, `AuthContext.jsx`, and `ChatbotDrawer.jsx` retain 5 pre-existing lint errors from `motion` `no-unused-vars` and `react-refresh/only-export-components`, with 0 new lint errors introduced by FE-006.)
- **FE-006-HYGIENE** (`2026-12-03`, Antigravity): `git diff --check` passed (CRLF warnings only), new-file trailing-whitespace check (`0` hits across 9 new files), and `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` → **Pass** (`no runtime upload files tracked`).

## CHECKPOINT-004 — 2026-12-03 source preservation checks

Before staging: `git diff --check` passed (line-ending warnings only); changed new-file trailing-whitespace scan found zero hits; `python backend/scripts/check_tracked_uploads.py` passed. Source migration `d3e4f5a6b7c8` names `c0d1e2f3a4b5` as parent, consistent with the previous DB-003 installed-revision evidence; no migration executed. Bounded secret-pattern review of 33 intended text files found two `.env.example` template hits, both placeholder values; no private key, bearer, service key or credential URL hit. Protected source-only backup at `D:/BACKUPS/MediNexus/checkpoint-004-20261203-182728/`: 33 source files matched SHA-256 and byte sizes, complete inventory with manifest/recovery metadata, restricted descendant ACLs. Existing QA-009C 13 persisted passes, QA-009D.2 three persisted passes and post-shutdown isolated 193 passed/20 skipped were reviewed, not rerun. No PostgreSQL connection or startup.

## DB-003B guarded disposable migration (2026-12-03)

Initial `main` HEAD `1db780a1ace49d688b4082764f08e25cf261a687`; existing changes preserved and unstaged. Offline `.\venv\Scripts\python.exe -m alembic heads` returned sole `d3e4f5a6b7c8`; metadata/DDL validation reported 104 tables and 1,081 columns. Pre-start offline control state was shut down with no PID or 15432 listener, system ID `7713911594975124980`, PostgreSQL 18.6, 906,756 KiB free RAM and 155,494,862,848 bytes free on D:. Low-memory, loopback, SCRAM and durability settings matched; the unrelated service remained on 5432.

After approved `pg_ctl ... start`, independent read-only maintenance and test-role commands `.\venv\Scripts\python.exe scripts/db003_verify.py baseline medinexus_db002_admin` and `... baseline medinexus_db002_test` each reported `c0d1e2f3a4b5`, 103 application tables, 1,068 columns, zero rows, 476 indexes, three public functions and four triggers. Exact endpoint/database/system ID/data directory/owner, role attributes/memberships, protected helper, appointment guards and existing table/sequence grants passed. The existing private `db003-pre-migration-20261203-151747.dump` matched 660,567 bytes, SHA-256 `DB2F354A34FAD5662F4F0A538BC9C3B6F473D7E85273E6A72D234001068A7A83`, 1,641 readable inventory lines, no operation table, operator-only archive/directory ACL and no credential files. Archive restore was not tested.

From `backend/`, with `PYTHON_DOTENV_DISABLED=1`, unrelated database URLs cleared, exact owner-role `HMS_DATABASE_URL`, protected owner passfile and `HMS_DB003_GUARDED_UPGRADE=1`, ran `.\venv\Scripts\python.exe -m alembic upgrade d3e4f5a6b7c8` exactly once. Exit 0; Alembic printed `Running upgrade c0d1e2f3a4b5 -> d3e4f5a6b7c8`. The reviewed source owns one outer transaction around guard and DDL; no broad SQL statement logging was enabled. Durable commit evidence is independent post-process catalog state, not CLI output.

New independent read-only admin and test-role commands `.\venv\Scripts\python.exe scripts/db003_verify.py installed medinexus_db002_admin` and `... installed medinexus_db002_test` each reported `d3e4f5a6b7c8`, 104 application tables, 1,081 columns, zero rows, 479 indexes, three functions and four triggers. Installed operation table has 13 nonnull columns, bigint identity PK, UUID/bytea/JSONB/timestamptz types, two RESTRICT FKs, named actor/type/key unique, type/HMAC/version/status checks, and conversation index; three table indexes were inspected. Table and identity sequence are owner-owned. Restricted-role SELECT/INSERT/UPDATE/DELETE and sequence USAGE/SELECT passed, with no schema CREATE, administrative attributes or role memberships. All public tables/sequences retained required test grants; protected helper ACL/definition unchanged. No active or idle migration transaction remained. No privilege adjustment was needed.

After verified installation, updated `tests/disposable_lab_harness.py` to expect `d3e4f5a6b7c8` and fail closed on operation constraints, indexes, identity sequence and grants. Its exact-target restricted-role `read_only_snapshot` passed over 104 empty tables. Final `pg_ctl -m fast stop` succeeded; `pg_ctl status` reported no server, 15432 had no listener, and `pg_controldata` reported shut down with the same system ID. No QA-009C clinical write, restore or live fresh bootstrap was run.

From `backend/` after shutdown, with `PYTHON_DOTENV_DISABLED=1`, synthetic `SECRET_KEY` and HMAC values, application URLs/passfile/provider keys cleared: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_db003_migration_guard.py tests/test_chat_idempotency.py tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_appointment_scheduling.py` — **200 passed, 0 skipped, 10 warnings (6.95s)**. Offline `alembic heads` and metadata validation again returned `d3e4f5a6b7c8`, 104 tables and 1,081 columns. `.\venv\Scripts\python.exe scripts/check_tracked_uploads.py`, `git diff --check` and new-file whitespace checks passed. DB-003 is INTEGRATION_VERIFIED for this disposable migration only; BE-006 persisted behavior remains UNIT_VERIFIED pending QA-009C.

## DB-003A offline transaction correction (2026-12-03)

Installed dependencies: SQLAlchemy 2.1.1 and Alembic 1.20.0. Local Alembic source confirms `MigrationContext` flags an already active connection transaction as externally owned and `begin_transaction()` returns a no-op context; SQLAlchemy `Connection.close()` rolls back an outstanding transaction. The prior DB-003 post-run catalog remained unchanged, consistent with this source behavior. `backend/alembic/env.py` now uses an explicit SQLAlchemy outer transaction for only the DB-003 opt-in path. The guard and migration run on the same connection; normal online and offline paths remain separate.

From `backend/`, with `PYTHON_DOTENV_DISABLED=1`, inherited database URLs/passfile/provider keys cleared and synthetic signing/HMAC values: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_db003_migration_guard.py` — **15 passed, 0 failed (2.87s)**. The local SQLite/Alembic regression reproduces the old reported-success/rollback-on-close path; corrected success persists, migration/guard failures roll back, commit failure propagates, connections close, and ordinary unguarded Alembic transaction behavior persists. Full isolated command: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_db003_migration_guard.py tests/test_chat_idempotency.py tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_appointment_scheduling.py` — **198 passed, 0 skipped, 10 warnings (6.60s)**. No persisted tests or database connection.

`.\venv\Scripts\python.exe -m alembic heads` returned sole head `d3e4f5a6b7c8`; offline `.\venv\Scripts\python.exe -m alembic upgrade c0d1e2f3a4b5:d3e4f5a6b7c8 --sql` with a synthetic URL generated `BEGIN`, operation-table DDL, Alembic revision update and `COMMIT`, without connecting. `current_metadata()` plus `validated_module_ddl()` passed: 104 application tables, 1,081 columns, 13 operation columns. The existing private checkpoint remained 660,567 bytes, SHA-256 `DB2F354A34FAD5662F4F0A538BC9C3B6F473D7E85273E6A72D234001068A7A83`, with 1,641 readable archive inventory lines and operator-only ACL. No restore test. Offline `pg_ctl status` reported no server, `pg_controldata` reported shut down and system ID `7713911594975124980`, and port 15432 had no listener. `git diff --check`, new-file whitespace checks and `.\venv\Scripts\python.exe scripts/check_tracked_uploads.py` passed. Installed revision was not queried in DB-003A; its last verified value remains `c0d1e2f3a4b5`.

## DB-003 stopped migration attempt (2026-12-03)

Offline: `.\venv\Scripts\python.exe -m alembic heads` returned `d3e4f5a6b7c8`; `current_metadata()` reported 104 tables, 1,081 columns and 13 operation columns; `validated_module_ddl()` passed. `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_db003_migration_guard.py` returned 8 passed. The final isolated command from `backend/`, with `PYTHON_DOTENV_DISABLED=1`, synthetic signing/HMAC values and all application database URLs/passfile/provider keys cleared, was `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_db003_migration_guard.py tests/test_chat_idempotency.py tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_appointment_scheduling.py`: **191 passed, 0 skipped, 10 warnings (7.20s)**. The approved cluster preflight found PostgreSQL 18.6, ID `7713911594975124980`, clean shutdown, 15432 free, SCRAM and durability settings intact. Read-only maintenance and test-role baseline verification each found revision `c0d1e2f3a4b5`, 103 application tables, 1,068 columns, zero rows, 476 indexes, three public functions and four triggers. Protected helper owner/definer/ACL and test role access were verified.

Restricted checkpoint outside Git: `D:/MediNexus-TestDB/db002/migration-backups/db003-pre-migration-20261203-151747.dump`; `pg_dump -Fc` succeeded; 660,567 bytes; SHA-256 `DB2F354A34FAD5662F4F0A538BC9C3B6F473D7E85273E6A72D234001068A7A83`; `pg_restore -l` had 1,641 lines. Directory ACL listed only the operator; no credential files. Archive inventory is readable; restore was not tested.

With `PYTHON_DOTENV_DISABLED=1`, inherited database URLs cleared, exact owner-role `HMS_DATABASE_URL`, protected owner passfile and `HMS_DB003_GUARDED_UPGRADE=1`, ran `.\venv\Scripts\python.exe -m alembic upgrade d3e4f5a6b7c8` once. CLI exited 0 and printed the upgrade step, but independent read-only connections saw the old revision; `clinical_chat_operations` was absent. Catalog recheck found 103 application tables, 1,068 columns, zero rows and no remaining active/idle transaction. Source inspection indicates the guard's SELECTs opened an implicit transaction that Alembic did not own; closing the connection rolled back its DDL. This cause is inferred from code and observed rollback, not a PostgreSQL trace. No retry or restore. `pg_ctl -m fast stop` succeeded; `pg_ctl status` reported no server, port 15432 had no listener, and control state was `shut down`. Final free physical memory was 786,404 KiB and D: had 155,495,231,488 bytes free. `git diff --check`, new-file whitespace checks, and `.\venv\Scripts\python.exe scripts/check_tracked_uploads.py` passed. DB-003 is not integration verified; harness still expects the old revision. QA-009C was not run.

## BE-006B isolated evidence (2026-12-03)

From `backend/` with `PYTHON_DOTENV_DISABLED=1`, synthetic `SECRET_KEY`, inherited application DB URLs and external provider keys cleared: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_chat_idempotency.py tests/test_appointment_scheduling.py tests/test_clinical_workflow_phase2d.py tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_qa009_persisted.py` — **198 passed, 4 skipped, 0 failed (6.00s)**. Initial narrower regression found one direct-call optional-header issue; it was corrected before the passing run. `.\venv\Scripts\python.exe -m alembic heads` showed `d3e4f5a6b7c8`; offline metadata compilation found 104 source tables and the new table's 13 columns, constraints and index. `.\venv\Scripts\python.exe scripts/check_tracked_uploads.py` passed. These are source/mock checks only. No database connection, migration, external service or persisted test occurred; PostgreSQL concurrency remains NOT_VERIFIED.

## SEC-001B focused verification (2026-12-03)

From `backend/`, with `PYTHON_DOTENV_DISABLED=1`, application database URL variables cleared, and a synthetic `SECRET_KEY`, ran `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_tracked_uploads_guard.py tests/test_file_upload_security.py tests/test_medical_report_upload_status.py`: **24 passed, 0 failed, 0 skipped (4.10s)**. The first attempt without `SECRET_KEY` stopped during collection in two upload modules; no tests ran in that attempt. `.\venv\Scripts\python.exe scripts/check_tracked_uploads.py` passed against the actual index. No database, clinical document contents or external service was accessed.

Purpose: authoritative evidence ledger; prevent source presence or historical claims from being mistaken for current verification. Owner: QA coordinator, with each implementing agent entering its runs. Updated: 2026-11-28. Source: [backend tests](../../backend/tests), [frontend package scripts](../../frontend/package.json), [integration harness](../../backend/tests/integration_harness.py), [disposable lab harness](../../backend/tests/disposable_lab_harness.py). Related: [status](PROJECT_STATUS.md), [tasks](REMAINING_TASKS.md), [safety](SECURITY_AND_CLINICAL_SAFETY.md). Verification: no application tests were run for DOC-001.

## Baseline evidence

| Run ID | Date | Task | Agent | Command / environment | Scope | Passed / failed / skipped | Result | Evidence / limitation / follow-up |
|---|---|---|---|---|---|---|---|---|
| DOC-001-SOURCE | 2026-11-28 | DOC-001 | Codex | Source inspection and static documentation checks only | Repository docs/source | N/A | SOURCE_INSPECTED | No test runner, database, browser or deployment invoked; all runtime outcomes NOT_VERIFIED. |
| FE-001-UNIT | 2026-11-28 | FE-001 | Antigravity | `node --test frontend/src/pages/patient/patientDashboard.test.js` | Patient dashboard clinical-display derivation | 4 / 0 / 0 | UNIT_VERIFIED | Pure JS model tests only; live browser/API E2E pending (`QA-010`). |
| FE-001-BUILD | 2026-11-28 | FE-001 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3132 modules) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-001-LINT | 2026-11-28 | FE-001 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js ...` (8 FE-001 files) | Targeted ESLint on FE-001 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-001 files; pre-existing repo-wide files not included. |
| BE-001-UNIT | 2026-11-28 | BE-001 | Codex | `.\venv\Scripts\python.exe -m pytest -q tests/test_appointment_scheduling.py` (from `backend/`, `HMS_DATABASE_URL` cleared) | Chatbot transaction ownership and appointment scheduling mocks | 32 / 0 / 0 (1.49s) | UNIT_VERIFIED | Mock-only; no PostgreSQL or external service accessed. Persisted atomicity/rollback/concurrency pending (`QA-009`, `DB-002`). |
| FE-003-UNIT | 2026-11-29 | FE-003 | Antigravity | `node --test frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` | Sibling dashboard view models (`Dashboard.jsx`, `AnalyticsPage.jsx`), FE-001 regression, navigation routes | 10 / 0 / 0 | UNIT_VERIFIED | Pure JS model/route tests only; live browser/API E2E pending (`QA-010`). |
| FE-003-BUILD | 2026-11-29 | FE-003 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3133 modules, 5.23s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-003-LINT | 2026-11-29 | FE-003 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/src/pages/Dashboard.jsx frontend/src/pages/patient/AnalyticsPage.jsx frontend/src/components/MetricCard.jsx frontend/src/pages/clinicalDashboardViewModel.js frontend/src/pages/clinicalDashboardViewModel.test.js` | Targeted ESLint on FE-003 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-003 files; pre-existing repo-wide files not included. |
| FE-004-UNIT | 2026-11-29 | FE-004 | Antigravity | `node --test frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` | Patient profile data integrity (`Profile.jsx`, `profileModel.js`), FE-001/FE-003 regressions, navigation routes | 15 / 0 / 0 | UNIT_VERIFIED | Pure JS model/route tests only; live browser/API E2E pending (`QA-010`). |
| FE-004-BUILD | 2026-11-29 | FE-004 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3134 modules, 6.92s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-004-LINT | 2026-11-29 | FE-004 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/src/pages/Profile.jsx frontend/src/pages/profileModel.js frontend/src/pages/profileModel.test.js` | Targeted ESLint on FE-004 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-004 files; pre-existing repo-wide files not included. |
| FE-005-UNIT | 2026-11-29 | FE-005 | Antigravity | `node --test frontend/src/components/clinicalDisplayHelpers.test.js frontend/src/pages/profileModel.test.js frontend/src/pages/patient/patientDashboard.test.js frontend/src/pages/clinicalDashboardViewModel.test.js frontend/src/pages/navigationRoutes.test.js` | AI probability (`AIAnalysisCard.jsx`, `ReportDetailModal.jsx`), doctor credentials (`DoctorsPage.jsx`), FE-001/FE-003/FE-004 regressions, navigation routes | 19 / 0 / 0 | UNIT_VERIFIED | Pure JS model/route tests only; live browser/API E2E pending (`QA-010`). |
| FE-005-BUILD | 2026-11-29 | FE-005 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3135 modules, 5.27s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime behavior pending (`QA-010`). |
| FE-005-LINT | 2026-11-29 | FE-005 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js frontend/src/components/AIAnalysisCard.jsx frontend/src/components/ReportDetailModal.jsx frontend/src/pages/patient/DoctorsPage.jsx frontend/src/components/clinicalDisplayHelpers.js frontend/src/components/clinicalDisplayHelpers.test.js` | Targeted ESLint on FE-005 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to FE-005 files; pre-existing repo-wide files not included. |
| BE-005-UNIT | 2026-11-29 | BE-005 | Codex | `$env:HMS_DATABASE_URL=''; .\venv\Scripts\python.exe -m pytest -q tests/test_pdf_generator.py tests/test_appointment_scheduling.py` from `backend/` | Synthetic PDF text extraction and prior BE-001 appointment regression | 46 / 0 / 0 (14 PDF, 32 appointment; 4.56s) | UNIT_VERIFIED | No database or external service; pdfplumber text extraction is not visual review or live endpoint proof. |
| DB-002B1-MOCK | 2026-11-29 | DB-002B.1 | Codex | `$env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:PYTHON_DOTENV_DISABLED='1'; .\venv\Scripts\python.exe -m pytest -q tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_fresh_db_bootstrap.py` from `backend/` | Exact-target and rollback harness guards, fresh bootstrap mocks | 95 / 0 / 0 (4.41s) | UNIT_VERIFIED | Mock-only; no database, Docker engine, schema or persisted transaction verification. Initial narrower run: 31 passed, 1 failed due to an outdated expected mock call order; corrected before final run. |
| DB-002-NATIVE-MOCK | 2026-11-29 | DB-002 native preparation | Codex | `$env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:PYTHON_DOTENV_DISABLED='1'; .\venv\Scripts\python.exe -m pytest -q tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_fresh_db_bootstrap.py` from `backend/` | Native exact port/data-directory and identity guards plus existing harness/bootstrap mocks | 97 / 0 / 0 (4.67s) | UNIT_VERIFIED | Mock-only; no database, server startup, installed schema or persisted transaction verification. |
| FE-002A-UNIT | 2026-12-04 | FE-002A | Antigravity | `node --test --test-timeout=15000 --test-concurrency=1` on `appointmentManagement.test.js` (13/13) and 8 existing frontend/tooling test files | BE-002A `doctor_id` alignment, removed ack unlock, retained unresolved/mutable-matching restrictions, SPA navigation/session lifecycle, plus 45 existing frontend regressions | 58 / 0 / 0 (13 FE-002/FE-002A + 45 existing; 2419.5831ms) | UNIT_VERIFIED | Pure JS/mocked service tests only; DOM/browser interactions and persisted DB behavior remain for `INT-001`. |
| FE-002A-BUILD | 2026-12-04 | FE-002A | Antigravity | `npm.cmd --prefix frontend run build` | Frontend production Vite build (3151 modules, 8.91s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime browser/API behavior pending (`INT-001`). |
| FE-002A-LINT | 2026-12-04 | FE-002A | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js ...` (11 FE-002/FE-002A files) + `App.jsx` | Targeted ESLint on FE-002A modified/added JS/JSX files (`App.jsx` checked separately) | 0 errors / 0 warnings on 11 files (`App.jsx`: 1 pre-existing error at line 58) | LINT_VERIFIED | Scoped to FE-002A files; pre-existing `App.jsx` `useLayout` & `AuthContext.jsx` `useAuth` `react-refresh` errors remain untouched. |
| FE-002-UNIT | 2026-12-04 | FE-002 | Antigravity | `node --test --test-timeout=15000 --test-concurrency=1` on `appointmentManagement.test.js` and 8 existing frontend/tooling test files | Direct patient appointment cancel/reschedule eligibility, service payloads, race/uncertain guards, plus 45 existing frontend regressions | 54 / 0 / 0 (9 FE-002 + 45 existing; 1391.94ms) | UNIT_VERIFIED | Pure JS/mocked service tests only; list `doctor_id` resolved in BE-002A and hardened in FE-002A; DOM/browser interactions remain for `INT-001`. |
| FE-002-BUILD | 2026-12-04 | FE-002 | Antigravity | `npm --prefix frontend run build` | Frontend production Vite build (3149 modules, 6.03s) | Pass | BUILD_VERIFIED | Static bundle check only; runtime browser/API behavior pending (`INT-001`). |
| FE-002-LINT | 2026-12-04 | FE-002 | Antigravity | `.\frontend\node_modules\.bin\eslint.cmd --config frontend/eslint.config.js ...` (9 FE-002 files) | Targeted ESLint on FE-002 modified/added JS/JSX files | 0 errors / 0 warnings | LINT_VERIFIED | Scoped to 9 FE-002 files; 2 pre-existing `react-refresh/only-export-components` errors remain in untouched `App.jsx` and `AuthContext.jsx`. |
| FE-002-HYGIENE | 2026-12-04 | FE-002 | Antigravity | `git diff --check`, new-file `\s+$` scan (7 files), `.\backend\venv\Scripts\python.exe backend/scripts/check_tracked_uploads.py` | Diff whitespace, new-file trailing whitespace, tracked-upload guard | Pass (0 errors / 0 hits) | HYGIENE_VERIFIED | CRLF/LF warnings only on modified files; no clinical uploads tracked. |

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


## DB-002B.2 initialization — 2026-11-30

Authorized native cluster initialization succeeded at `D:/MediNexus-TestDB/db002/pgdata`; maintenance role `medinexus_db002_admin`, PostgreSQL 18.6. Independent `pg_controldata` system identifier: `7713911594975124980`. Startup failed: binding `127.0.0.1:55432` returned `Permission denied`, followed by `FATAL: could not create any TCP/IP sockets`. No retry or cleanup performed; control metadata reports `shut down`, no listener reported. Endpoint and connected identity/configuration are NOT_VERIFIED; this system identifier is offline evidence for operator review only.

Preflight confirmed expected HEAD `3bc88cd7b5fdcc58974a85591782793abae4b2ae`, clean tree, absent dedicated paths, no port listener, no reparse points in existing target ancestors, approximately 150 GiB free disk. Existing Windows service uses `C:/Program Files/PostgreSQL/18/data` and was not changed. Private credential storage outside Git grants FullControl only to `KRUNALSINH-PC/morik`; initdb reported owner `morik`. SCRAM-only HBA rules were inspected. Requested low-memory settings plus explicit fsync/full_page_writes on were written, but effective server settings and running-process ownership remain unverified because startup failed.

Free physical memory: 785720 KiB before initialization, 1310288 KiB after failed startup; not a workload comparison. Initialized data files total 41639898 bytes (about 39.7 MiB). No running-cluster memory measurement is available. Diagnostic log: `D:/MediNexus-TestDB/db002/logs/postgres.log`. No database connection occurred, and no application database, additional role, application schema or test record was created. DB-002 remains IN_PROGRESS; DB-001/QA-009 remain unverified. Next approval: diagnose the Windows socket-binding denial and authorize a targeted startup retry only after its cause is established. Preserve all created directories and credentials; no teardown or Git commit authorized.

## DB-002B.2 port recovery — 2026-11-30

The failed 55432 startup is preserved above as historical evidence. Windows IPv4 and IPv6 TCP exclusions include 55376–55475, explaining the bind denial. Approved replacement 15432 was outside both lists and had no conflicting connection. Offline control metadata confirmed the unchanged shut-down cluster and system ID 7713911594975124980 before one authorized retry.

Startup succeeded at 127.0.0.1:15432. Read-only connection to postgres as medinexus_db002_admin verified PostgreSQL 18.6, port 15432, D:/MediNexus-TestDB/db002/pgdata, and matching independent system ID. The first verification command had a shell quoting error before connecting; a subsequent raw inet text comparison rejected CIDR formatting. Verification using host(inet_server_addr()) then passed. No writes were issued by verification.

Effective settings: shared_buffers 32MB, work_mem 2MB, maintenance_work_mem 32MB, max_connections 15, both parallel-worker settings 0, jit off, listen_addresses 127.0.0.1, fsync/full_page_writes on, password_encryption scram-sha-256. All HBA entries use SCRAM and have no parse errors. Only postgres/template0/template1 databases and the nonbuiltin maintenance role exist.

Listener PID 16988 runs C:/Program Files/PostgreSQL/18/bin/postgres.exe with the dedicated data-directory argument; owner KRUNALSINH-PC/morik matches initialization ownership. Free physical memory: 725792 KiB before retry, 715308 KiB after (about 709 and 699 MiB). Nine cluster processes totaled 125599744 bytes working set (about 119.8 MiB; shared pages may be counted repeatedly). Cluster left idle. Existing services were untouched.

Mock command from backend, with HMS_DATABASE_URL and DATABASE_URL cleared and PYTHON_DOTENV_DISABLED=1: .\venv\Scripts\python.exe -m pytest -q tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_fresh_db_bootstrap.py — 97 passed, 0 failed/skipped, 4.73s. The tests accept only 15432 and reject 55432, wrong databases, identities and data directories.

Only dedicated postgresql.conf and private pgpass port metadata changed outside Git; credentials retained and not printed. Repository guard/tests and native runbook updated. DB-002 remains IN_PROGRESS; DB-001/QA-009 remain unverified. Next approval: create only medinexus_lab_disposable_test and its dedicated owner/test roles and grants after exact identity recheck. No bootstrap, migrations or persisted integration tests authorized. No application database, additional roles, application schema or test records were created in this stage.
| DB-002B3-PROVISION | 2026-11-30 | DB-002B.3 | Codex | Exact read-only preflight; approved psycopg role/database creation; read-only catalog verification | Dedicated 127.0.0.1:15432 cluster only | 2 roles and 1 database created; database PUBLIC revoked/test CONNECT granted; schema grant step failed before mutation due missing maintenance passfile entry | PARTIAL | Cluster ID 7713911594975124980; owner/test login verified; no app tables; public schema USAGE and default ACL work remain. No bootstrap/migrations/test rows. |
| DB-002B3-PERMISSION-PREFLIGHT | 2026-11-30 | DB-002B.3 | Codex | Private passfile correction, read-only psycopg identity/catalog/role checks | Approved disposable cluster/database only | Identity and owner/test connections passed; data_directory query denied to both nonadmin roles | BLOCKED_FOR_REVIEW | No schema grants/default ACL mutation. Broad pg_read_all_settings would violate least privilege; harness identity contract needs review. |
| DB-002-IDENTITY-MOCK | 2026-11-30 | DB-002 identity contract | Codex | From backend with HMS_DATABASE_URL/DATABASE_URL cleared and PYTHON_DOTENV_DISABLED=1: .\venv\Scripts\python.exe -m pytest -q tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_fresh_db_bootstrap.py | Restricted identity helper contract plus prior harness/bootstrap mocks | 99 / 0 / 0 (7.20s) | UNIT_VERIFIED | Mock-only. Read-only live checks: maintenance path/system ID matched approved cluster; test role directly read system ID; helper absent. No schema grants or new function. |
| DB-002B3-FINAL-IDENTITY | 2026-11-30 | DB-002B.3 | Codex | Exact offline/connected identity preflight; one-transaction protected helper creation; read-only catalog/ACL checks; restricted live `verify_connected_target`; independent owner/test connections | Approved 127.0.0.1:15432 disposable database only | PASS: system ID/data directory, helper signature/owner/body/search_path/ACL, database/schema/default ACLs; zero application relations | INFRA_VERIFIED | No bootstrap, migrations, synthetic records or persisted integration tests. Initial verification script used invalid PUBLIC role argument; corrected to inspect ACLs. Initial Python invocation lacked src import path; corrected before successful live check. |
| DB-002B3-FINAL-MOCK | 2026-11-30 | DB-002B.3 | Codex | From `backend/`: `$env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:PYTHON_DOTENV_DISABLED='1'; .\venv\Scripts\python.exe -m pytest -q tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_fresh_db_bootstrap.py` | Fail-closed identity helper and existing harness/bootstrap mocks | 99 / 0 / 0 (4.17s) | UNIT_VERIFIED | Mock tests did not perform application writes. DB-001/QA-009 NOT_VERIFIED. |

| DB-002B4-BOOTSTRAP-REVIEW | 2026-12-03 | DB-002B.4 | Codex | Read `backend/scripts/bootstrap_fresh_db.py` and existing empty-guard tests; inspected Git status | Approved disposable target, source-only review | BLOCKED before connection: `assert_database_empty()` rejects `db002_identity` schema and helper routine | NOT_VERIFIED | No DB-002B.4 database connection, bootstrap command, DDL, application records, or persisted tests. Prior 99/99 mock result is historical evidence. |

| DB-002B4-BOOTSTRAP-REVIEW | 2026-12-03 | DB-002B.4 | Codex | Read `backend/scripts/bootstrap_fresh_db.py` and existing empty-guard tests; inspected Git status | Approved disposable target, source-only review | BLOCKED before connection: `assert_database_empty()` rejects `db002_identity` schema and helper routine | NOT_VERIFIED | No DB-002B.4 database connection, bootstrap command, DDL, application records, or persisted tests. Prior 99/99 mock result is historical evidence. |

| DB-002B4-GUARD-MOCK | 2026-12-03 | DB-002B.4 | Codex | From `backend/`: `$env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:PYTHON_DOTENV_DISABLED='1'; .\venv\Scripts\python.exe -m pytest -q tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py` | Bootstrap/helper fail-closed mocks and disposable harness | 128 / 0 / 0 (3.92s); preceding run 127 passed/1 failed, then corrected missing-helper guard | UNIT_VERIFIED | Mock only; no PostgreSQL connection. Read-only `pg_ctl -D D:/MediNexus-TestDB/db002/pgdata status` returned `no server running`; live preflight/bootstrap not attempted. |

| DB-002B4-GUARD-MOCK | 2026-12-03 | DB-002B.4 | Codex | From `backend/`: `$env:HMS_DATABASE_URL=''; $env:DATABASE_URL=''; $env:PYTHON_DOTENV_DISABLED='1'; .\venv\Scripts\python.exe -m pytest -q tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py` | Bootstrap/helper fail-closed mocks and disposable harness | 128 / 0 / 0 (3.92s); preceding run 127 passed/1 failed, then corrected missing-helper guard | UNIT_VERIFIED | Mock only; no PostgreSQL connection. Read-only `pg_ctl -D D:/MediNexus-TestDB/db002/pgdata status` returned `no server running`; live preflight/bootstrap not attempted. |

| DB-002B4-STARTUP-PREFLIGHT | 2026-12-03 | DB-002B.4 | Codex | Read-only pg_controldata, pg_ctl status, config/pg_hba/ACL, process/port/exclusion, RAM/disk/log checks on exact data directory | Approved native cluster only | BLOCKED: system ID 7713911594975124980 and config matched, but control state `in production` plus postmaster.pid PID 16988 conflict with no server/PID/listener | NOT_VERIFIED | No startup, database connection, bootstrap, schema mutation or persisted test. Free RAM 858124 KiB; D: free 161040162816 bytes. |

| DB-002B4-STARTUP-PREFLIGHT | 2026-12-03 | DB-002B.4 | Codex | Read-only pg_controldata, pg_ctl status, config/pg_hba/ACL, process/port/exclusion, RAM/disk/log checks on exact data directory | Approved native cluster only | BLOCKED: system ID 7713911594975124980 and config matched, but control state `in production` plus postmaster.pid PID 16988 conflict with no server/PID/listener | NOT_VERIFIED | No startup, database connection, bootstrap, schema mutation or persisted test. Free RAM 858124 KiB; D: free 161040162816 bytes. |

| DB-002B4-RECOVERY-DIAGNOSIS | 2026-12-03 | DB-002B.4 | Codex | Read-only pg_ctl/pg_controldata/PID, process, listener, config, reparse-point, RAM/disk and Windows event checks | Exact dedicated data directory only | BLOCKED: ten postgres.exe processes active with inaccessible command lines/paths/owners; cannot prove none uses approved data directory | NOT_VERIFIED | No offline backup, PID removal, startup, connection, bootstrap or persisted tests. Free RAM 777352 KiB; D: free 161040068608 bytes. |

| DB-002B4-RECOVERY-DIAGNOSIS | 2026-12-03 | DB-002B.4 | Codex | Read-only pg_ctl/pg_controldata/PID, process, listener, config, reparse-point, RAM/disk and Windows event checks | Exact dedicated data directory only | BLOCKED: ten postgres.exe processes active with inaccessible command lines/paths/owners; cannot prove none uses approved data directory | NOT_VERIFIED | No offline backup, PID removal, startup, connection, bootstrap or persisted tests. Free RAM 777352 KiB; D: free 161040068608 bytes. |

| DB-002B4-RECOVERY-BOOTSTRAP | 2026-12-03 | DB-002B.4 | Codex | Verified offline SHA-256/ACL backup; pg_ctl startup; read-only maintenance/owner/test preflight; live guard; one .\venv\Scripts\python.exe scripts/bootstrap_fresh_db.py --confirm-empty; read-only installed-schema and harness snapshot | Exact 127.0.0.1:15432 disposable cluster only | PASS: normal WAL recovery, c0d1e2f3a4b5, 103/103 tables, 1068/1068 columns, 0 application rows | INFRA_VERIFIED | Backup path D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314; no PID removal. 128/128 mock evidence historical; no persisted test body. DB-001 historical migration/deployed schema and QA-009 unverified. |

| QA-009-PERSISTED-SUBSET | 2026-12-03 | QA-009 | Codex | Exact-target preflight, then from backend with restricted passfile and explicit HMS_QA009_PERSISTED=1 plus disposable guards: .\venv\Scripts\python.exe -m pytest -q tests/test_qa009_persisted.py | Real commits/rollbacks, business rejection, initial conversation, reschedule/cancel, precommit failures, competing slot writes | 3 / 0 / 0 (7.64s) | PARTIAL_INTEGRATION_VERIFIED | First run failed missing HMS_HOSPITAL_TIMEZONE, cleaned; final run with Asia/Kolkata passed. Independent post-run snapshot: 103 tables empty. Ambiguous post-commit outcome not tested. |
| QA-009-MOCK-REGRESSION | 2026-12-03 | QA-009 | Codex | From backend with app DB env cleared and PYTHON_DOTENV_DISABLED=1: .\venv\Scripts\python.exe -m pytest -q tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_appointment_scheduling.py tests/test_qa009_persisted.py | Focused mock/safety regression, persisted tests opt-out | 160 passed, 3 skipped (3.41s) | UNIT_VERIFIED | Skipped persisted cases counted separately above. |

| QA-009B-POSTCOMMIT | 2026-12-03 | QA-009B | Codex | Restricted opt-in test: real Session.commit followed by injected RuntimeError at acknowledgment; independent read-only state check; full test_qa009_persisted.py run | Exact disposable PostgreSQL 18.6 only | Focused 1 passed, 3 deselected (2.66s); full module 4 passed (7.10s) | PARTIAL_INTEGRATION_VERIFIED | Committed booking/messages/notification/audit survive rollback; no automatic retry. No idempotency contract; transport failure unverified. Final 103 tables empty. |
| QA-009B-MOCK | 2026-12-03 | QA-009B | Codex | From backend with HMS_DATABASE_URL/DATABASE_URL cleared, PYTHON_DOTENV_DISABLED=1, HMS_QA009_PERSISTED absent: .\venv\Scripts\python.exe -m pytest -q tests/test_fresh_db_bootstrap.py tests/test_disposable_lab_harness.py tests/test_integration_harness.py tests/test_appointment_scheduling.py tests/test_qa009_persisted.py | Isolated focused regression | 160 passed, 4 skipped (3.57s) | UNIT_VERIFIED | Persisted tests opt-in only; four live cases counted in QA-009B-POSTCOMMIT. |

## QA-009C — 2026-12-03 persisted patient-chat verification

Initial Git: `main` at `1db780a1ace49d688b4082764f08e25cf261a687`, existing BE-006B/DB-003B work unstaged. Exact disposable PostgreSQL 18.6 at `127.0.0.1:15432`, database `medinexus_lab_disposable_test`, system ID `7713911594975124980`, data directory `D:/MediNexus-TestDB/db002/pgdata`, restricted role `medinexus_db002_test`. Offline startup guard and live read-only admin/test preflight passed with `d3e4f5a6b7c8`, 104 tables, 1,081 columns, zero rows. Synthetic secrets, dotenv disabled, unrelated DB URLs and provider keys cleared; no external calls.

Command from `backend/`, with exact disposable guards, restricted passfile, `HMS_QA009C_PERSISTED=1`: `.\venv\Scripts\python.exe -m pytest -q -x -p no:cacheprovider tests/test_qa009c_persisted.py` → **13 passed, 0 skipped, 0 failed**, 10 dependency warnings, 70.75s. Each test used independent real PostgreSQL connections, committed writes, and scoped cleanup followed by a fresh zero-row snapshot. Cases: keyed creation and response row/HMAC metadata; keyed real booking and unchanged replay counts; message/text and path mismatch 409; actor namespace and revoked role 403; completed/absent/cross-user/invalid reconciliation; HMAC rotation and missing historical/config/schema fail-closed; controlled advisory lock returning GET 202 and POST 409 after bounded wait; actual overlapping same-key creation and message requests with separate sessions and second lock entry observed; precommit snapshot fault rolling back booked appointment and retry; real COMMIT followed by injected acknowledgment exception for creation and booking, then stored replay; completed action rejection replay; concurrent different-key same-slot bookings yielding one appointment and one safe rejection. `clinical_events` holds creation audit; `audit_logs` remains zero for welcome-only creation. Booking tests independently asserted one appointment, two new messages and one operation; the full count map, including notifications and audit logs, was unchanged by replay. The appointment service source stages one notification and one appointment audit. Real concurrency used bounded events/barriers and terminated workers. The acknowledgment fault is test-only after real commit, not transport interruption.

Initial test-only failures and corrections: booking fixture omitted `Asia/Kolkata`; overlap signal relied on outer thread name despite FastAPI worker dispatch; creation audit assertion checked `audit_logs` instead of `clinical_events`. Each failed fixture cleaned synthetic rows; corrections were limited to the test module. No production behavior was modified. Final restricted-role `scripts/db003_verify.py installed medinexus_db002_test` passed: revision `d3e4f5a6b7c8`, 104 tables, 1,081 columns, **zero rows**, 1,334 constraints, 479 indexes, three functions, four triggers. Fast stop of exact cluster succeeded; `pg_ctl status` reported no server, control state `shut down`, port 15432 had no listener. Final available memory 782,880 KiB and D: free 155,494,338,560 bytes; initial preflight was 852,640 KiB and 155,494,596,608 bytes.

Post-shutdown isolated command: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_appointment_scheduling.py tests/test_appointment_rules_phase4d.py tests/test_pdf_generator.py tests/test_chat_idempotency.py tests/test_db003_migration_guard.py tests/test_disposable_lab_harness.py tests/test_fresh_db_bootstrap.py tests/test_qa009_persisted.py tests/test_qa009c_persisted.py tests/test_tracked_uploads_guard.py` with dotenv disabled, synthetic secrets, all DB URLs/opt-ins cleared → **187 passed, 17 skipped, 2 failed**. Both failures are existing `test_appointment_rules_phase4d.py` cases: hardcoded `2026-12-01T10:00:00+00:00` conflicts with the current date-only `YYYY-MM-DD` booking input; observed HTTP 400 instead of historical expectations. No production correction was authorized. `git diff --check` passed with CRLF conversion warnings only. Remaining QA-009C gaps: operation persistence fault after real action, equivalent request representation, full provider/snapshot privacy coverage and genuine transport interruption. BE-006 and QA-009 remain IN_PROGRESS; FE-006 NOT_STARTED; SEC-001 IN_PROGRESS.

## QA-009D.1 — 2026-12-03 isolated regression and coverage closure

Initial `main` HEAD `1db780a1ace49d688b4082764f08e25cf261a687`; BE-006/DB-003/QA-009C changes unstaged. No database URL or persisted opt-in was used. `pg_ctl -D D:/MediNexus-TestDB/db002/pgdata status` reported no server (exit 3) and port 15432 had zero listeners. No database connection or startup occurred.

Reproduction command from `backend/`: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_appointment_rules_phase4d.py -k 'test_booking_rejects_missing_doctor_before_any_write or test_booking_derives_patient_and_notification_targets_server_side'` with `PYTHON_DOTENV_DISABLED=1`, `HMS_HOSPITAL_TIMEZONE=Asia/Kolkata`, synthetic signing secret and DB URLs cleared → **2 failed, 3 deselected**. Both requests supplied string `appointment_date='2026-12-01T10:00:00+00:00'` and string `time_slot='10:00'`; `AppointmentCreate` accepted both strings, then `book()` called `parse_appointment_date()` and returned HTTP 400, detail `Provide a date in YYYY-MM-DD format.` before the intended doctor lookup/booking assertion. The fixed date was also in the past on 2026-12-03; the old slot label was noncanonical. Git `HEAD` already contains the same test fixture and scheduling implementation, and `git diff` had no appointment source changes; commit `7447c24` introduced both on 2026-11-29 before BE-006B. The legacy router before that commit returned 404 for a missing doctor; current `_validate_parties()` intentionally groups missing/unavailable doctors as `DOCTOR_UNAVAILABLE` HTTP 409. No explicit approved 404 response contract was found in `API_CONTRACTS.md`; compatibility intent is a coordinator decision, not proven by this test correction.

Test-only correction in `test_appointment_rules_phase4d.py`: future synthetic Tuesday `2099-12-01`, canonical `10:00 AM`, scoped `Asia/Kolkata`, and model-aware mock queries for patient, doctor, active slots and installed index. Missing doctor now asserts the source-defined 409/detail and no write; department mismatch asserts its specific detail; successful booking asserts patient, doctor, department, canonical slot, notification and audit targets, and one commit. Exact two-test rerun with the reproduction `-k` expression → **2 passed, 3 deselected**; full-file command `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_appointment_rules_phase4d.py` → **5 passed**. No production behavior changed.

New isolated tests in `test_chat_idempotency.py`: `test_operation_flush_failure_rolls_back_prepared_effects_and_allows_retry` stages synthetic clinical effects, fails only at operation flush, confirms zero commits/cleared effects and safe same-key retry; `test_validated_request_canonicalization_is_stable_and_distinguishes_changes` and `test_equivalent_accepted_post_representations_replay_through_route` cover request order/defaults, stable serialization and meaningful changes; `test_patient_safe_snapshots_strip_unapproved_fields_and_retain_response_text` checks top-level/nested message schema filtering, stored/replayed/reconciled snapshots and synthetic forbidden sentinels while retaining authorized text. Focused command `.\venv\Scripts\python.exe -m pytest -q -x -p no:cacheprovider tests/test_chat_idempotency.py -k 'operation_flush_failure or canonicalization or equivalent_accepted_post or patient_safe_snapshots'` → **5 passed, 22 deselected**. These isolated tests do not prove PostgreSQL rollback.

New opt-in cases prepared in `test_qa009c_persisted.py` and **not executed**: `test_operation_row_constraint_failure_rolls_back_booking_then_same_key_retries` deliberately gives a one-byte digest so PostgreSQL's real `ck_clinical_chat_operation_hmac_length` rejects the operation INSERT after actual booking staging; it compares independent counts for appointment, messages, notification, audit and operation, then retries/replays. `test_equivalent_create_representations_replay_without_new_rows` checks omitted/explicit defaults and JSON field order against independent counts. `test_stored_patient_message_snapshot_has_only_declared_fields` inspects actual JSONB, response/replay/GET equality, declared fields, authorized response text and no-store. Their module remains opt-in and skips by default.

Focused isolated selection (appointment rules/scheduling, idempotency, DB-003 guard, disposable/bootstrap guards, both persisted modules with opt-in absent): `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_appointment_rules_phase4d.py tests/test_appointment_scheduling.py tests/test_chat_idempotency.py tests/test_db003_migration_guard.py tests/test_disposable_lab_harness.py tests/test_fresh_db_bootstrap.py tests/test_qa009_persisted.py tests/test_qa009c_persisted.py` → **167 passed, 20 skipped**. Same post-QA-009C regression selection, with PDF and tracked-upload tests added: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_appointment_scheduling.py tests/test_appointment_rules_phase4d.py tests/test_pdf_generator.py tests/test_chat_idempotency.py tests/test_db003_migration_guard.py tests/test_disposable_lab_harness.py tests/test_fresh_db_bootstrap.py tests/test_qa009_persisted.py tests/test_qa009c_persisted.py tests/test_tracked_uploads_guard.py` → **193 passed, 20 skipped, zero failed**. Both commands used dotenv disabled, synthetic signing/HMAC keys, cleared DB URLs/provider keys and no persisted opt-in. Counts overlap and must not be added.

### QA-009C acceptance coverage audit

| Criterion | Executed test evidence | State | Remaining proof |
|---|---|---|---|
| A: keyed initial creation, snapshot, replay | `test_keyed_initial_creation_replays_committed_snapshot` (persisted) | PASS for creation, clinical event, operation identity, unchanged count map | Broader credential/provider snapshot check prepared below |
| B: keyed real appointment message and replay | `test_keyed_booking_replay_mismatch_and_reconciliation` (persisted) | PASS for one appointment, messages, operation, unchanged count map and single action/zero LLM calls on replay | Exact first notification/audit counts asserted in prepared operation-fault test |
| C: changed text/path and equivalent forms | `test_keyed_booking_replay_mismatch_and_reconciliation`, `test_changed_conversation_path_with_committed_message_key_rejected` (persisted); two new isolated canonicalization/route tests | PASS for mismatch and isolated equivalence | `test_equivalent_create_representations_replay_without_new_rows` prepared, not run |
| D: actor isolation and revoked access | `test_actor_scope_reconciliation_and_replay_authorization` (persisted) | PASS for separate key namespaces, cross-user denial, revoked role 403 | No independent patient-to-patient ownership transfer mechanism exists for a stronger revocation case |
| E: concurrent identical key, both write types | `test_overlapping_same_key_requests_serialize_and_replay[conversation_create]` and `[patient_message]` (persisted) | PASS for two workers, separate sessions, second lock-entry signal, one operation/effect, original replay | Signal is before the second PostgreSQL lock call; held-lock test independently proves wait behavior |
| F: bounded lock and pending reconciliation | `test_held_advisory_lock_bounds_wait_and_reconciliation` (persisted) | PASS for real held advisory lock, GET 202, POST 409/Retry-After: 2, bounded wait, release and success | No transport disruption tested |
| G: different-key slot contention | `test_different_keys_compete_for_one_appointment_slot` (persisted) | PASS for barrier overlap, one appointment, safe loser, distinct replay | None for defined two-worker case |
| H: precommit rollback and retry | `test_precommit_snapshot_failure_rolls_back_booking_then_retries` (persisted); new operation-flush isolated test | PASS for snapshot fault; isolated operation-flush PASS | Real operation-row constraint fault prepared, not run |
| I: real commit, simulated lost acknowledgment | `test_postcommit_acknowledgment_fault_replays_committed_creation`, `test_postcommit_acknowledgment_fault_replays_committed_message` (persisted) | PASS for both write types, independent state, retry/GET | Genuine network interruption NOT_VERIFIED |
| J: expected rejection replay | `test_expected_slot_rejection_is_committed_and_replayed` and actual loser replay in `test_different_keys_compete_for_one_appointment_slot` (persisted) | PASS for completed business rejection and no duplicate appointment | None for tested slot rejection |
| K: reconciliation | `test_keyed_booking_replay_mismatch_and_reconciliation`, `test_actor_scope_reconciliation_and_replay_authorization`, `test_held_advisory_lock_bounds_wait_and_reconciliation` (persisted) | PASS for completed, pending, absent, invalid, cross-user and no-store; read-only lock release in source and subsequent success | No separate held-GET lock-table inspection |
| L: HMAC and snapshot safety | `test_hmac_rotation_missing_key_and_snapshot_version_fail_closed`, creation snapshot test (persisted); new isolated privacy test | PASS for rotation/config/version/creation fields; isolated sentinels filtered at declared fields | Patient-message JSONB privacy assertion prepared, not run; opaque `action_result`/`workflow_state` dictionaries are not a general nested allowlist |

Genuine transport interruption remains NOT_VERIFIED. The deterministic real COMMIT then exception is sufficient for a scoped lost-acknowledgment recovery claim but does not establish all network failure modes; retain this as an explicit limitation for the defined QA-009 scope and consider a separate, separately authorized transport fault task only if release requirements demand it. QA-009D.1 is UNIT_VERIFIED for isolated regression and test preparation; BE-006 and QA-009 remain IN_PROGRESS. FE-006 is not ready for integration sign-off.

## QA-009D.2 — 2026-12-03 final persisted gap verification

Initial Git remained `main` at `1db780a1ace49d688b4082764f08e25cf261a687`; all inherited unstaged work was preserved. Offline preflight found PostgreSQL 18.6, exact data directory `D:/MediNexus-TestDB/db002/pgdata`, system ID `7713911594975124980`, control state `shut down`, no `postmaster.pid`, and no port 15432 listener. Available memory was 909,616 KiB and D: free space 155,493,892,096 bytes. Config retained loopback port 15432, 32 MB shared buffers, 2 MB work memory, 15 max connections, SCRAM and `fsync=on`/`full_page_writes=on`. All ten existing PostgreSQL processes descended from the separate `postgresql-x64-18` Windows service using `C:/Program Files/PostgreSQL/18/data`; the service was untouched. Only the approved cluster was started by `pg_ctl -D D:/MediNexus-TestDB/db002/pgdata -l D:/MediNexus-TestDB/db002/logs/postgres.log -o '-h 127.0.0.1 -p 15432' start`.

Independent read-only admin and restricted-role `scripts/db003_verify.py installed <role>` checks before writes, followed by the existing `disposable_lab_harness.read_only_snapshot()` with `require_target()`, all passed: exact `127.0.0.1:15432/medinexus_lab_disposable_test`, 18.6, system ID and directory, protected identity helper, revision `d3e4f5a6b7c8`, 104 model tables, 1,081 columns, **zero application rows**, 1,334 constraints, 479 indexes, three functions and four triggers. Harness checked operation constraints/index/identity and restricted-role privileges plus appointment guards. Clinical writes used only `medinexus_db002_test`, synthetic records/secrets, dotenv disabled, exact disposable environment guards, a private passfile and cleared application URLs/provider keys.

Persisted command from `backend/`: `.\venv\Scripts\python.exe -m pytest -q -x -p no:cacheprovider tests/test_qa009c_persisted.py -k 'operation_row_constraint_failure or equivalent_create_representations or stored_patient_message_snapshot'` with `HMS_QA009C_PERSISTED=1` and the guarded restricted target → **3 passed, 13 deselected, zero failed, 12.03s**. Exact cases:

1. `test_operation_row_constraint_failure_rolls_back_booking_then_same_key_retries`: actual supported booking staged an appointment, notification, audit and patient/assistant messages. A test-only one-byte request digest caused the real PostgreSQL `ck_clinical_chat_operation_hmac_length` constraint to reject the operation INSERT/flush before commit. The request raised `IntegrityError` without a success response; independent read-only counts for conversations, messages, events, appointments, notifications, audit and operations matched the pre-attempt baseline. After removing the fault, the same key/payload returned first execution `200`, exactly one appointment, two messages, one notification, one appointment audit and one additional completed operation. A third identical POST replayed the same response and left all counts unchanged; the booking action ran twice total (failed transaction plus successful retry), and the external LLM ran zero times.
2. `test_equivalent_create_representations_replay_without_new_rows`: omitted optional fields, explicit defaults and reversed JSON field order produced the same accepted request. The first POST returned `Idempotency-Replayed: false`; both equivalent requests returned `true` with identical response and IDs. An independent count map remained unchanged after replays.
3. `test_stored_patient_message_snapshot_has_only_declared_fields`: an independent authorized test connection read the committed `clinical_chat_operations.response_json` JSONB. It matched the HTTP response; top-level and patient/assistant message keys matched declared patient-safe schemas, authorized synthetic response text and expected rejection result remained, and forbidden credential/provider/clinician/internal field names were absent. Same-key POST replay and authenticated GET returned that snapshot with `Cache-Control: no-store`; external LLM calls remained zero.

Each fixture used scoped test-owned cleanup; after all three, independent admin and restricted `scripts/db003_verify.py installed <role>` reruns again found **zero rows across 104 application tables**, the same revision/columns/constraints/indexes/functions/triggers. No active or idle test transaction remained. `pg_ctl -m fast stop` stopped only PID 26960 from the approved data directory; subsequent `pg_ctl status` said no server, control state `shut down`, system ID unchanged and no port 15432 listener. Final available memory was 796,400 KiB and D: free space 155,493,859,328 bytes. Sequence advances were not reset or treated as rollback. No original 13-case rerun was required: the new cases passed, production source and shared fixtures/harness did not change, and independent cleanup remained exact.

Post-shutdown isolated command with `PYTHON_DOTENV_DISABLED=1`, synthetic signing/HMAC secrets, cleared DB URLs/provider keys and persisted opt-ins absent: `.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_appointment_scheduling.py tests/test_appointment_rules_phase4d.py tests/test_pdf_generator.py tests/test_chat_idempotency.py tests/test_db003_migration_guard.py tests/test_disposable_lab_harness.py tests/test_fresh_db_bootstrap.py tests/test_qa009_persisted.py tests/test_qa009c_persisted.py tests/test_tracked_uploads_guard.py` → **193 passed, 20 skipped, zero failed, 6.46s**. The skipped total is four QA-009 and sixteen QA-009C opt-in cases. This is separate from the three persisted results; counts overlap and are not summed.

### Final QA-009 backend acceptance matrix

| Criterion | Persisted execution evidence | Final tested-scope assessment |
|---|---|---|
| A — initial keyed creation/replay | QA-009C `test_keyed_initial_creation_replays_committed_snapshot` | PASS: operation identity, clinical event, snapshot and unchanged replay counts |
| B — booked patient message/replay | QA-009C `test_keyed_booking_replay_mismatch_and_reconciliation`; QA-009D.2 operation-row case | PASS: one booked effect, messages, notification/audit counts and no repeat on replay |
| C — request mismatch/equivalence | QA-009C text/path mismatch tests; QA-009D.2 `test_equivalent_create_representations_replay_without_new_rows` | PASS for tested accepted forms and meaningful changes |
| D — actor/role/ownership | QA-009C `test_actor_scope_reconciliation_and_replay_authorization` | PASS for two actors, cross-user denial, revoked role and replay reauthorization |
| E — concurrent identical keys | QA-009C `test_overlapping_same_key_requests_serialize_and_replay` for creation and message | PASS for two-worker effect/replay; second-entry signal precedes its actual PostgreSQL lock call, while F independently proves wait behavior |
| F — bounded advisory wait | QA-009C `test_held_advisory_lock_bounds_wait_and_reconciliation` | PASS for real held lock, bounded POST 409, GET 202, retry header and release |
| G — different-key slot contention | QA-009C `test_different_keys_compete_for_one_appointment_slot` | PASS: one active appointment and separately replayable winner/loser outcomes |
| H — precommit rollback/retry | QA-009C snapshot fault; QA-009D.2 `test_operation_row_constraint_failure_rolls_back_booking_then_same_key_retries` | PASS: independent zero-partial-effect checks, real operation constraint and same-key retry |
| I — postcommit acknowledgment fault | QA-009B and QA-009C creation/message acknowledgment tests | PASS for deterministic exception after real COMMIT, stored replay and GET; genuine transport interruption NOT_VERIFIED |
| J — business rejection replay | QA-009C expected rejection and contended-slot loser replay | PASS for tested slot rejection without second appointment |
| K — reconciliation | QA-009C completed/pending/absent/cross-user/invalid cases; QA-009D.2 snapshot GET | PASS for tested authenticated endpoint, no-store and no clinical action on GET |
| L — HMAC/snapshot safety | QA-009C rotation/missing-key/version tests; QA-009D.1 isolated sentinel filtering; QA-009D.2 committed JSONB message test | PASS for tested configuration and patient-safe response shapes; dynamic nested `action_result`/`workflow_state` are not a universal allowlist |

BE-006 and QA-009 are **INTEGRATION_VERIFIED for this defined disposable patient-chat backend scope only**. QA-009D.2 is INTEGRATION_VERIFIED for its three required cases. Genuine network/transport interruption, universal exactly-once delivery, broader dynamic nested-payload policy, frontend E2E, application-wide idempotency, deployed or historical schema and backup restoration remain outside this claim. The older appointment missing-doctor 404 versus current 409 compatibility decision remains open. FE-006 NOT_STARTED, SEC-001 IN_PROGRESS, CHECKPOINT-004 NOT_STARTED.
