"""Fail-closed identity gate for the one approved DB-003 Alembic upgrade."""

import os

from sqlalchemy import text
from sqlalchemy.engine import make_url

from src.schema_registry import current_metadata


TARGET_REVISION = "d3e4f5a6b7c8"
BASE_REVISION = "c0d1e2f3a4b5"
SYSTEM_ID = "7713911594975124980"
DATABASE = "medinexus_lab_disposable_test"
OWNER = "medinexus_db002_owner"


def verify_db003_connection(connection, engine_url):
    if os.getenv("PYTHON_DOTENV_DISABLED") != "1" or os.getenv("HMS_DB003_GUARDED_UPGRADE") != "1":
        raise RuntimeError("DB-003 requires explicit guarded migration opt-in")
    url = make_url(engine_url)
    if (url.drivername, url.host, url.port, url.database, url.username) != (
        "postgresql+psycopg", "127.0.0.1", 15432, DATABASE, OWNER
    ) or url.query:
        raise RuntimeError("DB-003 migration URL is outside the approved disposable target")
    connected = connection.execute(text(
        "SELECT current_database(), current_user, host(inet_server_addr()), "
        "inet_server_port(), system_identifier::text FROM pg_catalog.pg_control_system()"
    )).one()
    if tuple(connected) != (DATABASE, OWNER, "127.0.0.1", 15432, SYSTEM_ID):
        raise RuntimeError("DB-003 migration connection identity differs")
    revision = connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all()
    if revision != [BASE_REVISION]:
        raise RuntimeError("DB-003 installed revision differs from the approved baseline")
    tables = connection.execute(text(
        "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='public'"
    )).scalars().all()
    baseline_tables = set(current_metadata().tables) - {"clinical_chat_operations"}
    if set(tables) != baseline_tables | {"alembic_version"} or len(tables) != 104:
        raise RuntimeError("DB-003 baseline table inventory differs")
    if connection.execute(text(
        "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
        "AND table_name <> 'alembic_version'"
    )).scalar_one() != 1068:
        raise RuntimeError("DB-003 baseline column inventory differs")


def run_db003_guarded_migration(connection, engine_url, migration_context, target_metadata):
    """Own one transaction for identity checks, DDL, and revision update.

    Alembic sees this as an external transaction and does not commit it. The
    SQLAlchemy context manager commits only after run_migrations succeeds.
    """
    with connection.begin():
        verify_db003_connection(connection, engine_url)
        migration_context.configure(connection=connection, target_metadata=target_metadata)
        with migration_context.begin_transaction():
            migration_context.run_migrations()
