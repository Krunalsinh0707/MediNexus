# Phase 2B backend stage report

Backend implementation is in progress. Independent fresh-database acceptance and frontend implementation remain pending. Do not deploy this working tree yet.

## Implemented

- Six additive tables: encounters, encounter_notes, encounter_vitals, encounter_diagnoses, patient_allergies, encounter_allergy_reviews. Existing users remain the only patient identity model.
- Migration `f6a7b8c9d0e1`, parent `e4f5a6b7c8d9`, validates actual model-shaped Phase 2A schema before DDL. It checks columns, types, defaults, nullability, keys, checks, indexes, enums, MRN objects, privileges, schema resolution and reserved object names. Historical revisions are unchanged.
- Staff check-in, unique optional appointment link, creation-key idempotency, clinician assignment, versioned transitions and clinical records. Write lock order: appointment, patient, encounter.
- CHECKED_IN -> IN_PROGRESS -> COMPLETED; cancellation requires a reason. Only the assigned clinician may cancel after starting. Terminal visits cannot reopen.
- Admin/hospital_admin can check in and assign before start, view operational information, and cancel before start. They cannot sign or write clinical records merely because they are administrators.
- Active assigned doctor/emergency_doctor can document and sign; current assignment permits read-only completed patient history. Department administrators are denied. Patients see only their own completed visits and signed patient-facing summaries.
- Notes and corrections retain prior revisions; completed notes accept signed addenda. Completion requires assessment, plan, patient summary and explicit current allergy review. UNKNOWN is valid; legacy profile/medical-record text remains unverified.
- Appointment router and chatbot cancellation/rescheduling cannot bypass linked visit workflows. Unlinked appointment behavior is preserved. Existing report/chat authorization is not broadened.
- Audit entries contain actor, identifiers, assignment, version/status and time, without copying clinical narrative into the general audit feed. The paginated encounter list is audited too.

## Initialization behavior

API import no longer creates tables. Startup checks the migration revision and required tables/columns. The strict migration preflight remains separate from this readiness check.

Existing department, routing-rule and default-admin seed routines require explicit `HMS_SEED_DEFAULTS=true` after migration. Existing `DEFAULT_ADMIN_*` configuration is preserved. `init_db()` / `python -m src.database` now seed an already migrated schema; they do not create or repair tables.

An explicit default-admin seed failure now rolls back and aborts startup, so failed initialization cannot be mistaken for a ready application.

Fresh bootstrap retains its empty-database guards, creates shared ORM metadata and MRN objects, and stamps the current single head transactionally. Its implementation changed only in its docstring during this stage.

Legacy raw connections use `DB_*`; SQLAlchemy uses `DATABASE_URL`. Both must explicitly target the same authorized database at deployment. Neither is redirected automatically by this stage.

## Validation and database safety

Only target used: `localhost:5432/hms_rollback_test`, role `hms_test_user`, PostgreSQL 18.6. Test fixtures verify URL/actual identity, version and required permissions before writes. They bind sessions to the verified connection, never application `SessionLocal`.

Migration tests execute actual revision code through Alembic Operations/MigrationContext, including stamping. An outer transaction contains schema changes and synthetic users, reports, appointments and clinical-chat records; HTTP commits release savepoints only. Tests check original synthetic IDs/MRNs/relationships and compare existing table-content fingerprints and schema after rollback.

Latest combined backend run: **90 passed, 1 skipped**, seven dependency deprecation warnings. After the narrow default-admin seed failure correction, the source-only suite passed **67 tests**. Skipped: fresh-database validation awaiting provisioning. An initial two-session test failed because its own setup had already begun a SQLAlchemy transaction; the test was corrected, then the focused suite passed **54 tests** and the combined suite passed. Earlier tests caught unwanted enum creation and nondeterministic index ordering in draft DDL; these were corrected before database writes.

After rollback, revision remains `e4f5a6b7c8d9`, existing rows/schema are unchanged and no encounter tables remain. A two-connection test verified that a second PostgreSQL session cannot acquire the same check-in advisory lock while the first transaction holds it, then can acquire it after rollback. This test changes no rows or schema objects. PostgreSQL sequence counters may advance during rolled-back synthetic inserts; counters are not reset. No existing MRN is rewritten.

Normal application import/startup was exercised separately with both ORM and raw settings directed to verified `hms_rollback_test` and `HMS_SEED_DEFAULTS=true`. Startup refused the older revision before seeding. Revision `e4f5a6b7c8d9`, 142 public catalog objects and zero user rows were unchanged before/after. This validates refusal on the older schema, not startup success on the new head.

Commands, from backend (explicit URL contains no password):

```powershell
$env:HMS_ROLLBACK_TEST_DATABASE_URL = 'postgresql+psycopg://hms_test_user@localhost:5432/hms_rollback_test'
$env:HMS_PHASE2B_FRESH_VALIDATION = '0'
.\venv\Scripts\python.exe -m pytest -x -q -p no:cacheprovider tests/test_encounter_workflow_postgres.py tests/test_encounter_migration_postgres.py tests/test_encounter_fresh_postgres.py tests/test_encounter_startup.py tests/test_encounter_rules.py tests/test_encounter_schema.py tests/test_patient_identity_phase2a.py tests/test_fresh_db_bootstrap.py tests/test_phase1_foundation.py tests/test_rate_limiter.py

.\venv\Scripts\python.exe -m pytest -q -p no:cacheprovider tests/test_encounter_startup.py tests/test_encounter_rules.py tests/test_encounter_schema.py tests/test_patient_identity_phase2a.py tests/test_fresh_db_bootstrap.py tests/test_phase1_foundation.py tests/test_rate_limiter.py
```

Also ran the 66-test source-only subset, 54-test focused PostgreSQL subset, read-only Git/path/source/catalog inspection, offline DDL generation, `git diff --check`, `git diff --stat`, and `git status --short`. The startup refusal check used an inline Python script after setting `DATABASE_URL` and matching `DB_*` variables to `hms_rollback_test`, then invoked `app.router.lifespan_context(app)` with `HMS_SEED_DEFAULTS=true`. No Alembic CLI upgrade or live/shared application startup was executed. No credentials were printed.

## Changed files for this stage

Modified:

- `.gitignore`: narrow exception for the synthetic schema-only SQL fixture.
- `backend/src/api.py`: encounter routing, readiness and explicit seeding.
- `backend/src/database.py`: read-only readiness; preserve explicit seed entry point.
- `backend/src/models.py`: shared Base and additive model registration.
- `backend/src/routers/appointments_router.py`: linked-visit guard and locking.
- `backend/src/clinical_chat/clinical_actions.py`: same guard for cancellation/rescheduling.
- `backend/scripts/bootstrap_fresh_db.py`: docstring only.

New:

- `backend/alembic/versions/f6a7b8c9d0e1_encounter_management.py`
- `backend/alembic/baselines/e4f5a6b7c8d9.json`
- `backend/src/model_base.py`
- `backend/src/encounter_models.py`
- `backend/src/encounter_service.py`
- `backend/src/schemas/encounters.py`
- `backend/src/routers/encounters_router.py`
- `backend/tests/fixtures/phase2a_schema.sql`
- `backend/tests/test_encounter_schema.py`
- `backend/tests/test_encounter_rules.py`
- `backend/tests/test_encounter_startup.py`
- `backend/tests/test_encounter_migration_postgres.py`
- `backend/tests/test_encounter_workflow_postgres.py`
- `backend/tests/test_encounter_fresh_postgres.py`
- `backend/docs/phase2b_backend_stage_report.md`

Earlier Phase 1.5/2A pending changes remain. No frontend implementation changes were made in this stage. No commits, resets, historical migration rewrites, database creation or permission changes. No connection to health_analyzer or changes to the Bahmni reference repository.

## Remaining acceptance gates

1. User/DBA provisions empty `hms_phase2b_fresh_test` and supplies authorized `HMS_FRESH_DATABASE_URL`. Required: CONNECT and public schema USAGE/CREATE; no CREATEDB/superuser grant. All custom objects and Alembic tables must be absent.
2. Reverify identity/permissions/emptiness and execute the prepared test. It tests a disposable baseline missing profile_data, asserts refusal without migration DDL and unchanged schema/revision, tests valid upgrade, injected bootstrap stamping failure/rollback, successful bootstrap, fresh/upgrade schema equality and populated-database refusal. Success leaves the dedicated database initialized at the new head; do not reset it for a rerun.
3. Test genuinely concurrent encounter updates through independent sessions on an authorized initialized Phase 2B database. Current tests cover a real two-session creation-key advisory lock and sequential stale-version rejection. `hms_rollback_test` has only the Phase 2A schema; transactional encounter tables are invisible to a second connection. The new database can support this test after successful bootstrap. Do not commit or drop temporary encounter tables on `hms_rollback_test` to force the test.
4. Validate deployment/startup and explicit seeding with matching isolated ORM/raw settings. PostgreSQL integration has run on 18.6 only, not every version back to 10.
5. Proceed to frontend queue/workspace/history/summary implementation only after backend acceptance passes.

Prepared command, **not executed** (URL must already be configured securely; do not echo it):

```powershell
Set-Location 'D:\PROJECTS\MediNexus\backend'
$env:HMS_PHASE2B_FRESH_VALIDATION = '1'
.\venv\Scripts\python.exe -m pytest -x -q -p no:cacheprovider tests/test_encounter_fresh_postgres.py
```

Stop on identity, baseline, permission or rollback failures. Do not clean up, weaken guards, repair the historical baseline, or modify existing/shared databases to get validation past a failure.
