"""Opt-in ORM rollback scope for one separately approved disposable lab database.

This module does not load dotenv or connect on import. It never provisions a
database. PostgreSQL sequences survive transaction rollback and must be checked
separately by any integration proof that uses this scope.
"""

from contextlib import contextmanager
import os
from pathlib import Path
import tempfile
from unittest.mock import patch

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import Pool

from integration_harness import (
    IntegrationSafetyError, block_external_calls,
    fingerprint_rows, reject_schema_write, synthetic_identity,
)
from src.schema_registry import current_metadata
from linux_disposable_target import (
    load_profile, verify_container, verify_database, verify_libpq_environment, connection_args,
)


# This is a candidate, not authorization to create or use a database.
DISPOSABLE_DATABASE = "medinexus_lab_disposable_test"
HOST_PORT = 15432
SERVER_PORT = 15432
TEST_ROLE = "medinexus_db002_test"
EXPECTED_HEAD = "d3e4f5a6b7c8"
NATIVE_DATA_DIRECTORY = Path("D:/MediNexus-TestDB/db002/pgdata")


def require_target(environ=None, *, target=None):
    """Validate a process-supplied URL against an independently approved name."""
    values = os.environ if environ is None else environ
    target = load_profile(values) if target is None else target
    if values.get("HMS_DISPOSABLE_LAB_TESTS") != "1":
        raise IntegrationSafetyError("Explicit disposable lab test opt-in is required")
    if values.get("PYTHON_DOTENV_DISABLED") != "1":
        raise IntegrationSafetyError("Disable dotenv loading for this process")
    if values.get("HMS_DATABASE_URL") or values.get("DATABASE_URL"):
        raise IntegrationSafetyError("Application database URLs must be absent from this process")
    upload_root = values.get("HMS_DISPOSABLE_LAB_UPLOAD_ROOT", "")
    temporary_root = Path(tempfile.gettempdir()).resolve()
    candidate = Path(upload_root).resolve() if upload_root else None
    if target:
        from protected_artifacts import verify_linux_path
        candidate = verify_linux_path(upload_root)
        if not candidate.is_dir():
            raise IntegrationSafetyError("Linux upload root must be a private directory")
        temporary_root = Path(values["HMS_LINUX_DISPOSABLE_PROFILE_FILE"]).parent
    if not candidate or candidate.parent != temporary_root or \
       not candidate.name.startswith("medinexus-db002-uploads-"):
        raise IntegrationSafetyError("An isolated disposable upload directory is required")
    if values.get("HMS_DISPOSABLE_LAB_APPROVED_DATABASE") != DISPOSABLE_DATABASE:
        raise IntegrationSafetyError("The disposable database name was not separately approved")
    directory = values.get("HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY", "")
    expected_directory = target["data_directory"] if target else NATIVE_DATA_DIRECTORY.as_posix()
    if (directory if target else directory.replace("\\", "/").casefold()) != \
       (expected_directory if target else expected_directory.casefold()):
        raise IntegrationSafetyError("The dedicated native cluster directory was not approved")
    approved_role = values.get("HMS_DISPOSABLE_LAB_APPROVED_ROLE")
    if approved_role != TEST_ROLE:
        raise IntegrationSafetyError("The dedicated disposable test role is required")
    system_id = values.get("HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID", "")
    if not system_id.isascii() or not system_id.isdecimal() or not 18 <= len(system_id) <= 20:
        raise IntegrationSafetyError("Independent disposable cluster identity evidence is required")
    if target and system_id != target["system_id"]:
        raise IntegrationSafetyError("Linux system identity approval differs")
    raw = values.get("HMS_DISPOSABLE_LAB_DATABASE_URL")
    if not raw:
        raise IntegrationSafetyError("Supply the disposable database URL explicitly")
    try:
        url = make_url(raw)
    except Exception:
        raise IntegrationSafetyError("Invalid disposable database URL") from None
    if (url.drivername, url.host, url.port, url.database, url.username) != (
        "postgresql+psycopg", "127.0.0.1", target["host_port"] if target else HOST_PORT,
        DISPOSABLE_DATABASE, approved_role,
    ) or url.query:
        raise IntegrationSafetyError("Disposable database target is outside the exact allowlist")
    if target:
        if url.password is not None:
            raise IntegrationSafetyError("Inline disposable credentials are prohibited")
        verify_libpq_environment(values)
        verify_container(target)
    return url


def verify_connected_target(connection, url, system_id, *, target=None):
    """Inspect the restricted connection before any application-table query."""
    if target:
        verify_database(connection, url, system_id, target)
        return
    if connection.execute(text("SELECT current_database()")).scalar_one() != DISPOSABLE_DATABASE:
        raise IntegrationSafetyError("Connected database differs from the approved disposable target")
    address = connection.execute(text("SELECT inet_server_addr()")).scalar_one()
    port = connection.execute(text("SELECT inet_server_port()")).scalar_one()
    role = connection.execute(text("SELECT current_user")).scalar_one()
    if str(address) != "127.0.0.1" or port != SERVER_PORT or role != url.username:
        raise IntegrationSafetyError("Connected endpoint or role differs from the approved target")
    # This function must be separately approved, owned by the maintenance role,
    # and executable only by the disposable test role. A missing function fails closed.
    data_directory = connection.execute(text("SELECT db002_identity.data_directory()")).scalar_one()
    if str(data_directory).replace("\\", "/").casefold() != NATIVE_DATA_DIRECTORY.as_posix().casefold():
        raise IntegrationSafetyError("Connected PostgreSQL process uses a different data directory")
    actual_system_id = connection.execute(text(
        "SELECT system_identifier::text FROM pg_catalog.pg_control_system()"
    )).scalar_one()
    if actual_system_id != system_id:
        raise IntegrationSafetyError("Connected cluster is not the independently approved instance")


def verify_identity(connection, url, system_id, *, target=None):
    verify_connected_target(connection, url, system_id, target=target)
    if connection.execute(text("SELECT current_schema()")).scalar_one() != "public":
        raise IntegrationSafetyError("The current schema is not public")
    revision = connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all()
    if revision != [EXPECTED_HEAD]:
        raise IntegrationSafetyError("The disposable schema is not at the expected head")


def verify_required_objects(connection):
    """Check guards that model table/column comparison cannot establish."""
    constraints = set(connection.execute(text(
        "SELECT conname FROM pg_catalog.pg_constraint WHERE connamespace='public'::regnamespace"
    )).scalars().all())
    indexes = set(connection.execute(text(
        "SELECT indexname FROM pg_catalog.pg_indexes WHERE schemaname='public'"
    )).scalars().all())
    triggers = set(connection.execute(text(
        "SELECT tgname FROM pg_catalog.pg_trigger WHERE NOT tgisinternal "
        "AND tgrelid IN (SELECT oid FROM pg_catalog.pg_class WHERE relnamespace='public'::regnamespace)"
    )).scalars().all())
    functions = set(connection.execute(text(
        "SELECT proname FROM pg_catalog.pg_proc WHERE pronamespace='public'::regnamespace"
    )).scalars().all())
    if "ck_appointments_active_canonical_slot" not in constraints or \
       "uq_appointments_active_doctor_start" not in indexes or \
       not {"users_patient_mrn_guard", "medical_review_revision_validate_insert",
            "medical_review_revision_immutable_rows", "medical_review_revision_immutable_truncate"} <= triggers or \
       not {"assign_and_protect_patient_mrn", "validate_medical_review_revision_insert",
            "reject_medical_review_revision_change"} <= functions:
        raise IntegrationSafetyError("Disposable schema is missing required clinical guards")
    check_definition = connection.execute(text(
        "SELECT pg_get_constraintdef(oid) FROM pg_catalog.pg_constraint "
        "WHERE connamespace='public'::regnamespace "
        "AND conname='ck_appointments_active_canonical_slot'"
    )).scalar_one()
    if not all(fragment in check_definition for fragment in (
        "time_slot", "appointment_date", "REQUESTED", "CONFIRMED", "to_char",
    )):
        raise IntegrationSafetyError("Disposable appointment slot check differs")
    index_definition = connection.execute(text(
        "SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname='public' "
        "AND indexname='uq_appointments_active_doctor_start'"
    )).scalar_one()
    if "UNIQUE" not in index_definition.upper() or \
       "doctor_id" not in index_definition or "appointment_date" not in index_definition or \
       "WHERE" not in index_definition.upper() or \
       "REQUESTED" not in index_definition or "CONFIRMED" not in index_definition:
        raise IntegrationSafetyError("Disposable appointment index definition differs")


def verify_operation_objects(connection):
    """Require the installed operation identity, checks, index and test grants."""
    definitions = dict(connection.execute(text(
        "SELECT conname, pg_get_constraintdef(oid) FROM pg_catalog.pg_constraint "
        "WHERE conrelid='public.clinical_chat_operations'::regclass"
    )).all())
    required = {
        "clinical_chat_operations_pkey": ("PRIMARY KEY (id)",),
        "clinical_chat_operations_actor_user_id_fkey": ("REFERENCES users(id)", "ON DELETE RESTRICT"),
        "clinical_chat_operations_conversation_id_fkey": ("REFERENCES clinical_conversations(id)", "ON DELETE RESTRICT"),
        "uq_clinical_chat_operation_identity": ("UNIQUE (actor_user_id, operation_type, key)",),
        "ck_clinical_chat_operation_type": ("conversation_create", "patient_message"),
        "ck_clinical_chat_operation_hmac_length": ("length(request_hmac) = 32",),
        "ck_clinical_chat_operation_versions": ("hmac_key_version > 0", "canonicalization_version > 0", "response_schema_version > 0"),
        "ck_clinical_chat_operation_response_status": ("response_status = 200",),
    }
    if any(name not in definitions or not all(part in definitions[name] for part in parts)
           for name, parts in required.items()):
        raise IntegrationSafetyError("Disposable operation constraints differ")
    indexes = dict(connection.execute(text(
        "SELECT indexname, indexdef FROM pg_catalog.pg_indexes "
        "WHERE schemaname='public' AND tablename='clinical_chat_operations'"
    )).all())
    conversation_index = indexes.get("ix_clinical_chat_operations_conversation_id", "")
    identity_index = indexes.get("uq_clinical_chat_operation_identity", "")
    if "(conversation_id)" not in conversation_index or \
       "UNIQUE" not in identity_index or \
       "(actor_user_id, operation_type, key)" not in identity_index:
        raise IntegrationSafetyError("Disposable operation indexes differ")
    sequence = connection.execute(text(
        "SELECT pg_get_serial_sequence('public.clinical_chat_operations','id')"
    )).scalar_one()
    if sequence != "public.clinical_chat_operations_id_seq":
        raise IntegrationSafetyError("Disposable operation identity sequence differs")
    grants = connection.execute(text(
        "SELECT has_table_privilege(current_user,'public.clinical_chat_operations','SELECT'), "
        "has_table_privilege(current_user,'public.clinical_chat_operations','INSERT'), "
        "has_table_privilege(current_user,'public.clinical_chat_operations','UPDATE'), "
        "has_table_privilege(current_user,'public.clinical_chat_operations','DELETE'), "
        "has_sequence_privilege(current_user,'public.clinical_chat_operations_id_seq','USAGE'), "
        "has_sequence_privilege(current_user,'public.clinical_chat_operations_id_seq','SELECT')"
    )).one()
    if not all(grants):
        raise IntegrationSafetyError("Disposable operation privileges differ")


def verify_schema_layout(connection, metadata):
    """Reject missing or unrelated public tables and model columns."""
    expected_tables = set(metadata.tables)
    actual_tables = set(connection.execute(text(
        "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='public'"
    )).scalars().all())
    if actual_tables != expected_tables | {"alembic_version"}:
        raise IntegrationSafetyError("Disposable public table layout differs from the current models")
    actual_columns = set(connection.execute(text(
        "SELECT table_name, column_name FROM information_schema.columns "
        "WHERE table_schema='public'"
    )).all())
    expected_columns = {(table.name, column.name) for table in metadata.tables.values()
                        for column in table.columns}
    model_columns = {pair for pair in actual_columns if pair[0] in expected_tables}
    if model_columns != expected_columns:
        raise IntegrationSafetyError("Disposable public columns differ from the current models")


def read_only_snapshot(engine, url, table_names, system_id, *, target=None):
    """Verify read-only mode and identity before fingerprinting ORM tables."""
    with engine.connect() as connection:
        with connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            mode = connection.execute(text("SELECT current_setting('transaction_read_only')")).scalar_one()
            if mode != "on":
                raise IntegrationSafetyError("Read-only transaction could not be confirmed")
            if target:
                verify_identity(connection, url, system_id, target=target)
            else:
                verify_identity(connection, url, system_id)
            verify_schema_layout(connection, current_metadata())
            verify_required_objects(connection)
            verify_operation_objects(connection)
            return fingerprint_rows(connection, table_names)


def require_empty_rows(snapshot):
    """Refuse any pre-existing application rows, including synthetic ones."""
    if any(count != 0 for count, _digest in snapshot.values()):
        raise IntegrationSafetyError("Disposable database contains application rows")


@contextmanager
def block_test_side_effects():
    """Block known external paths, including reused SQLAlchemy pool connections."""
    def deny(*_args, **_kwargs):
        raise IntegrationSafetyError("Secondary database connections are prohibited")

    with (block_external_calls(),
          patch.object(Engine, "connect", deny),
          patch.object(Engine, "raw_connection", deny),
          patch.object(Pool, "connect", deny),
          patch.object(Session, "__init__", deny)):
        yield


@contextmanager
def orm_rollback_scope(environ=None):
    """Yield one bound ORM session and always roll back its outer transaction.

    Session.commit() can release an inner savepoint only. This scope cannot
    contain raw connections, background jobs, filesystem writes, or PostgreSQL
    sequence increments. The caller must independently check sequence effects.
    """
    values = os.environ if environ is None else environ
    target = load_profile(values)
    url = require_target(values, target=target)
    options = {"target": target} if target else {}
    system_id = values["HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID"]
    engine = create_engine(url, hide_parameters=True,
                           connect_args=connection_args(values) if target else {"connect_timeout": 5})
    tables = tuple(current_metadata().tables)
    try:
        before = read_only_snapshot(engine, url, tables, system_id, **options)
        require_empty_rows(before)
        escaped = False
        try:
            with engine.connect() as connection:
                outer = connection.begin()
                try:
                    verify_identity(connection, url, system_id, **options)
                    verify_schema_layout(connection, current_metadata())
                    verify_required_objects(connection)
                    verify_operation_objects(connection)
                    # Close the gap between the independent snapshot and this connection.
                    require_empty_rows(fingerprint_rows(connection, tables))
                    event.listen(connection, "before_cursor_execute", reject_schema_write)
                    session = Session(bind=connection, join_transaction_mode="create_savepoint",
                                      expire_on_commit=False)
                    try:
                        with block_test_side_effects():
                            yield session
                    finally:
                        try:
                            session.close()
                        finally:
                            event.remove(connection, "before_cursor_execute", reject_schema_write)
                finally:
                    escaped = not outer.is_active
                    if not escaped:
                        outer.rollback()
        finally:
            after = read_only_snapshot(engine, url, tables, system_id, **options)
            if before != after:
                raise IntegrationSafetyError("Application rows changed despite transaction rollback")
            if escaped:
                raise IntegrationSafetyError("Outer transaction escaped the disposable test scope")
    finally:
        engine.dispose()
