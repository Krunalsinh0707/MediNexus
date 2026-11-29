"""Opt-in ORM rollback scope for one separately approved disposable lab database.

This module does not load dotenv or connect on import. It never provisions a
database. PostgreSQL sequences survive transaction rollback and must be checked
separately by any integration proof that uses this scope.
"""

from contextlib import contextmanager
import os
from unittest.mock import patch

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import Pool

from integration_harness import (
    EXPECTED_HEAD, IntegrationSafetyError, block_external_calls,
    fingerprint_rows, reject_schema_write, synthetic_identity,
)
from src.schema_registry import current_metadata


# This is a candidate, not authorization to create or use a database.
DISPOSABLE_DATABASE = "medinexus_lab_disposable_test"


def require_target(environ=None):
    """Validate a process-supplied URL against an independently approved name."""
    values = os.environ if environ is None else environ
    if values.get("HMS_DISPOSABLE_LAB_TESTS") != "1":
        raise IntegrationSafetyError("Explicit disposable lab test opt-in is required")
    if values.get("PYTHON_DOTENV_DISABLED") != "1":
        raise IntegrationSafetyError("Disable dotenv loading for this process")
    if values.get("HMS_DATABASE_URL") or values.get("DATABASE_URL"):
        raise IntegrationSafetyError("Application database URLs must be absent from this process")
    if values.get("HMS_DISPOSABLE_LAB_APPROVED_DATABASE") != DISPOSABLE_DATABASE:
        raise IntegrationSafetyError("The disposable database name was not separately approved")
    approved_role = values.get("HMS_DISPOSABLE_LAB_APPROVED_ROLE")
    if not approved_role or not approved_role.strip() or approved_role != approved_role.strip():
        raise IntegrationSafetyError("An exact disposable database role is required")
    raw = values.get("HMS_DISPOSABLE_LAB_DATABASE_URL")
    if not raw:
        raise IntegrationSafetyError("Supply the disposable database URL explicitly")
    try:
        url = make_url(raw)
    except Exception:
        raise IntegrationSafetyError("Invalid disposable database URL") from None
    if (url.drivername, url.host, url.port, url.database, url.username) != (
        "postgresql+psycopg", "127.0.0.1", 5432,
        DISPOSABLE_DATABASE, approved_role,
    ) or url.query:
        raise IntegrationSafetyError("Disposable database target is outside the exact allowlist")
    return url


def verify_identity(connection, url):
    """Inspect the connected endpoint before any application-table query."""
    if connection.execute(text("SELECT current_database()")).scalar_one() != DISPOSABLE_DATABASE:
        raise IntegrationSafetyError("Connected database differs from the approved disposable target")
    address = connection.execute(text("SELECT inet_server_addr()")).scalar_one()
    port = connection.execute(text("SELECT inet_server_port()")).scalar_one()
    role = connection.execute(text("SELECT current_user")).scalar_one()
    if str(address) != "127.0.0.1" or port != 5432 or role != url.username:
        raise IntegrationSafetyError("Connected endpoint or role differs from the approved target")
    if connection.execute(text("SELECT current_schema()")).scalar_one() != "public":
        raise IntegrationSafetyError("The current schema is not public")
    revision = connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all()
    if revision != [EXPECTED_HEAD]:
        raise IntegrationSafetyError("The disposable schema is not at the expected head")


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


def read_only_snapshot(engine, url, table_names):
    """Verify read-only mode and identity before fingerprinting ORM tables."""
    with engine.connect() as connection:
        with connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            mode = connection.execute(text("SELECT current_setting('transaction_read_only')")).scalar_one()
            if mode != "on":
                raise IntegrationSafetyError("Read-only transaction could not be confirmed")
            verify_identity(connection, url)
            verify_schema_layout(connection, current_metadata())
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
    url = require_target(environ)
    engine = create_engine(url, hide_parameters=True, connect_args={"connect_timeout": 5})
    tables = tuple(current_metadata().tables)
    try:
        before = read_only_snapshot(engine, url, tables)
        require_empty_rows(before)
        escaped = False
        try:
            with engine.connect() as connection:
                outer = connection.begin()
                try:
                    verify_identity(connection, url)
                    verify_schema_layout(connection, current_metadata())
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
            after = read_only_snapshot(engine, url, tables)
            if before != after:
                raise IntegrationSafetyError("Application rows changed despite transaction rollback")
            if escaped:
                raise IntegrationSafetyError("Outer transaction escaped the disposable test scope")
    finally:
        engine.dispose()
