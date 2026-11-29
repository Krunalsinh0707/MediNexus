# MediNexus integration harness: source-level candidate

`tests/integration_harness.py` is an opt-in **ORM-only** rollback scope for the
existing local `medinexus` database. Phase 4A validates its guards with mocks.
`tests/test_integration_rollback_postgres.py` is the only Phase 4B database
write proof: it inserts one synthetic `audit_logs` row with an explicit
negative ID, calls `Session.commit()` inside the harness savepoint, exits via
the normal outer-rollback path, then reconnects read-only and proves the row is
absent and the table row count is unchanged. The harness also compares counts
and content hashes for every ORM table before and after the scope.

Phase 4B was executed once against the verified local `medinexus` target on
2026-10-17. The test passed: the synthetic row was visible inside the managed
session, including after `Session.commit()`, and absent through an independent
read-only connection after scope exit. The pre-existing `audit_logs` count and
all application-table fingerprints were unchanged.

The harness requires `HMS_MEDINEXUS_INTEGRATION_TESTS=1`, an explicitly
process-supplied `HMS_DATABASE_URL` for
`postgresql+psycopg://...@127.0.0.1:5432/medinexus`, and
`PYTHON_DOTENV_DISABLED=1`. It never reads `.env` itself. It verifies the
connected database, TCP endpoint, role, public schema, and revision
`b9c0d1e2f3a4` before application-table queries. It snapshots every ORM table
by row count and hash before and after the test. The supplied SQLAlchemy
session binds to one outer connection transaction, uses savepoints for
`Session.commit()`, and rolls back the outer transaction at exit. It rejects
schema DDL and truncation on that connection, and blocks known external
network, SMTP, SMS, and AI paths during the test body. `synthetic_identity()`
provides a unique `medinexus-it-...` marker and a non-deliverable
`@example.test` email for future test records.

Do **not** use this scope for real identity, appointment, encounter, or
departmental writes without a separate review. The scope cannot
contain raw psycopg connections, independent `SessionLocal` sessions,
background jobs, filesystem writes, or native network clients that bypass its
patches. Those paths require a separate reviewed strategy. PostgreSQL sequence
values can advance despite transaction rollback; the Phase 4B proof avoids
that side effect by supplying an unused negative primary key. Snapshot hashes protect
application rows but are not a substitute for reviewing each route's side
effects. Tests must not use real patient information or send actual messages.

Existing `test_clinical_chat.py` and `test_patient_chatbot.py` commit fixtures
without proven cleanup. The older PostgreSQL encounter tests target other
databases or migration heads, and one deliberately retains committed rows.
None of these suites is approved for `medinexus` as written.

## Phase 4C identity boundary

The public registration, login, and profile routes in `auth_router.py` use
raw `get_db_connection()` connections. Their commits cannot be enclosed by
`orm_rollback_scope()`, so Phase 4C tests those routes with mocks only. The
password-reset routes and token validation accept an injected SQLAlchemy
session; their database operations are containable only when the exact harness
session is supplied. Email delivery remains mocked or blocked.

`test_identity_auth_postgres.py` provides one opt-in database proof. It creates
one credentialed synthetic administrator using an explicit negative ID, checks
normalized lookup, password verification, database-backed token identity and
role refresh, and normalized duplicate-email rejection. The user role is
`admin`, so the patient MRN trigger does not consume `patient_mrn_seq`. The
harness rolls back the user, and an independent read-only check verifies the
row count and synthetic identity are unchanged afterward.
