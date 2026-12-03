# Disposable laboratory integration harness

DB-002B.3 (2026-11-30): the restricted test role cannot read `data_directory` directly. One maintenance-owned `db002_identity.data_directory()` SECURITY DEFINER function is installed in a protected schema, with test-only USAGE/EXECUTE and no PUBLIC access. The harness compares its result with the fixed approved path on each connection, alongside a direct system identifier check. Live restricted identity verification passed. Application schema/revision guards will remain blocked until separately approved bootstrap. See the native runbook.

`tests/disposable_lab_harness.py` is preparation for one laboratory specimen
rollback proof. It does not create a database or connect on import. The
existing `tests/integration_harness.py` remains pinned to `medinexus` and must
not be pointed at a different database or have its identity guard weakened.

The candidate disposable name is `medinexus_lab_disposable_test`. This name is
not authorization to provision it. Before any database operation, approve the
exact database name, endpoint and role separately. The test process must set
`HMS_DISPOSABLE_LAB_TESTS=1`, `PYTHON_DOTENV_DISABLED=1`,
`HMS_DISPOSABLE_LAB_APPROVED_DATABASE` to that exact name,
`HMS_DISPOSABLE_LAB_APPROVED_ROLE=medinexus_db002_test`,
`HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID` from independent instance verification,
an isolated `HMS_DISPOSABLE_LAB_UPLOAD_ROOT` under the OS temp root, and
`HMS_DISPOSABLE_LAB_DATABASE_URL` explicitly. The URL must use
`postgresql+psycopg`, host `127.0.0.1`, native server port `15432`, the exact
database name and role, and no query overrides. `HMS_DATABASE_URL` and
`DATABASE_URL` must be absent. The connected PostgreSQL internal port is
`15432` for the selected native cluster; the harness also checks its exact
`D:/MediNexus-TestDB/db002/pgdata` data directory, cluster system ID, role,
public schema, sole
Alembic head `c0d1e2f3a4b5`, appointment guards and identity/review objects.
See `db002_disposable_postgres_runbook.md`. No live instance has been checked.

The harness requires the exact current model table and column set in `public`,
plus `alembic_version`, and every ORM table to have zero rows before it yields
one session bound to an outer rollback transaction. It verifies read-only mode
for before/after snapshots, blocks known external calls, secondary ORM session
construction, new or pooled SQLAlchemy checkouts, and schema DDL during the
test body. It compares
all ORM-table row fingerprints after rollback and rejects an escaped outer
transaction. The test must use only that session. The guards check named
critical objects but do not establish
that every index, constraint, trigger, function or view matches bootstrap;
they cannot contain a previously checked-out connection or session,
background work or filesystem writes. PostgreSQL sequences are not
transactional: the
synthetic patient's MRN trigger necessarily advances `patient_mrn_seq` even
when its row rolls back. A later proof must compare sequence state separately
and must not reset a sequence.

Provisioning, bootstrap, the actual specimen test, and eventual database
removal each require separate review and authorization. The existing fresh
bootstrap accepts a broader range of PostgreSQL names, so provisioning needs
its own exact-target and empty-database preflight before that tool is used.
The scaffold in `test_laboratory_specimen_disposable_postgres.py` remains
skipped without `HMS_DISPOSABLE_LAB_SPECIMEN_TESTS=1` and still skips after its
target guard until the proof itself is implemented and reviewed. It must use
only marked synthetic patients and keep pharmacy dispensing disabled.
