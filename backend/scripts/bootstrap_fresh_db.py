"""Create the current model schema in an explicitly selected empty PostgreSQL DB.

This is a fresh-install path, not a repair or upgrade tool. It intentionally
requires HMS_FRESH_DATABASE_URL and never reads the application's HMS_DATABASE_URL.
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import sys

from alembic.config import Config
from alembic.script import ScriptDirectory
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

# Support direct invocation as ``python scripts/bootstrap_fresh_db.py`` from
# the backend directory, where Python otherwise places only ``scripts/`` first.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from src.schema_registry import current_metadata, validated_module_ddl
from src.patient_identity_db import install_patient_identity_database_objects
from src.medical_review_db_v1 import install_medical_review_revision_guards


ALEMBIC_INI = BACKEND_ROOT / "alembic.ini"
DB002_DATABASE = "medinexus_lab_disposable_test"
DB002_HOST = "127.0.0.1"
DB002_PORT = 15432
DB002_OWNER = "medinexus_db002_owner"
DB002_ADMIN = "medinexus_db002_admin"
DB002_SYSTEM_ID = "7713911594975124980"
DB002_DATA_DIRECTORY = "d:/medinexus-testdb/db002/pgdata"
DB002_HELPER_SOURCE = "SELECT pg_catalog.current_setting('data_directory')"
DB002_HELPER_OBJECT = ("db002_identity", "data_directory", "routine")
DB002_HELPER_SCHEMA = ("db002_identity",)
OBJECTS_QUERY = text(
    """
    -- Relations cover tables, indexes, sequences, views, partitions, foreign
    -- tables, and other relation-backed objects, including user-created types
    -- attached to a table.
    SELECT n.nspname, c.relname, c.relkind::text AS kind
      FROM pg_catalog.pg_class AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, p.proname, 'routine'::text
      FROM pg_catalog.pg_proc AS p
      JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    -- Exclude only automatically-created array types and composite row types
    -- owned by a relation. Include standalone composite and base types.
    SELECT n.nspname, t.typname, 'type'::text
      FROM pg_catalog.pg_type AS t
      JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
       AND t.typrelid = 0
       AND (t.typtype <> 'b' OR t.typelem = 0)
    UNION ALL
    SELECT n.nspname, o.oprname, 'operator'::text
      FROM pg_catalog.pg_operator AS o
      JOIN pg_catalog.pg_namespace AS n ON n.oid = o.oprnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, c.conname, 'conversion'::text
      FROM pg_catalog.pg_conversion AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.connamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, c.collname, 'collation'::text
      FROM pg_catalog.pg_collation AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.collnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, o.opcname, 'operator class'::text
      FROM pg_catalog.pg_opclass AS o
      JOIN pg_catalog.pg_namespace AS n ON n.oid = o.opcnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, o.opfname, 'operator family'::text
      FROM pg_catalog.pg_opfamily AS o
      JOIN pg_catalog.pg_namespace AS n ON n.oid = o.opfnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, d.dictname, 'text search dictionary'::text
      FROM pg_catalog.pg_ts_dict AS d
      JOIN pg_catalog.pg_namespace AS n ON n.oid = d.dictnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, c.cfgname, 'text search configuration'::text
      FROM pg_catalog.pg_ts_config AS c
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.cfgnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, p.prsname, 'text search parser'::text
      FROM pg_catalog.pg_ts_parser AS p
      JOIN pg_catalog.pg_namespace AS n ON n.oid = p.prsnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, t.tmplname, 'text search template'::text
      FROM pg_catalog.pg_ts_template AS t
      JOIN pg_catalog.pg_namespace AS n ON n.oid = t.tmplnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, s.stxname, 'extended statistics'::text
      FROM pg_catalog.pg_statistic_ext AS s
      JOIN pg_catalog.pg_namespace AS n ON n.oid = s.stxnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT n.nspname, e.extname, 'extension'::text
      FROM pg_catalog.pg_extension AS e
      JOIN pg_catalog.pg_namespace AS n ON n.oid = e.extnamespace
     WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
       AND n.nspname NOT LIKE 'pg_toast%'
    UNION ALL
    SELECT 'database', l.oid::text, 'large object'::text
      FROM pg_catalog.pg_largeobject_metadata AS l
    UNION ALL
    SELECT 'database', p.pubname, 'publication'::text
      FROM pg_catalog.pg_publication AS p
    UNION ALL
    SELECT 'database', s.subname, 'subscription'::text
      FROM pg_catalog.pg_subscription AS s
    UNION ALL
    SELECT 'database', e.evtname, 'event trigger'::text
      FROM pg_catalog.pg_event_trigger AS e
    UNION ALL
    SELECT 'database', l.lanname, 'procedural language'::text
      FROM pg_catalog.pg_language AS l
     WHERE l.lanname NOT IN ('internal', 'c', 'sql', 'plpgsql')
    UNION ALL
    SELECT 'database', w.fdwname, 'foreign data wrapper'::text
      FROM pg_catalog.pg_foreign_data_wrapper AS w
    UNION ALL
    SELECT 'database', s.srvname, 'foreign server'::text
      FROM pg_catalog.pg_foreign_server AS s
    UNION ALL
    SELECT 'database', a.amname, 'access method'::text
      FROM pg_catalog.pg_am AS a
     WHERE a.amname NOT IN ('heap', 'btree', 'hash', 'gist', 'gin', 'spgist', 'brin')
    """
)


class UnsafeDatabase(RuntimeError):
    """Raised when the selected database is not demonstrably fresh."""


def require_fresh_postgres_url(value: str | None) -> str:
    if not value:
        raise UnsafeDatabase("Set HMS_FRESH_DATABASE_URL to the dedicated fresh-install database.")
    url = make_url(value)
    if not url.drivername.startswith("postgresql"):
        raise UnsafeDatabase("Fresh bootstrap is supported only for PostgreSQL URLs.")
    if not url.database:
        raise UnsafeDatabase("The PostgreSQL URL must name an explicit database.")
    if url.database.casefold() == "health_analyzer":
        raise UnsafeDatabase("The legacy health_analyzer database is not a fresh-install target.")
    return value


def assert_target_database(connection, expected_name: str) -> None:
    """Check the actual connection and privileges before any schema DDL."""
    if connection.dialect.name != "postgresql":
        raise UnsafeDatabase("Fresh bootstrap requires PostgreSQL.")
    actual = connection.execute(text("SELECT current_database()")).scalar_one()
    if actual != expected_name or actual.casefold() == "health_analyzer":
        raise UnsafeDatabase("Connected database does not match the authorized fresh-install target.")
    version = int(connection.execute(text("SHOW server_version_num")).scalar_one())
    if version < 100000:
        raise UnsafeDatabase("Fresh bootstrap requires PostgreSQL 10+.")
    if connection.execute(text("SELECT current_schema()")).scalar_one() != "public":
        raise UnsafeDatabase("Fresh bootstrap requires public as the current schema.")
    if not connection.execute(text(
        "SELECT has_database_privilege(current_database(), 'CONNECT') "
        "AND has_schema_privilege('public', 'USAGE') "
        "AND has_schema_privilege('public', 'CREATE')"
    )).scalar_one():
        raise UnsafeDatabase("Database CONNECT and public schema USAGE/CREATE privileges are required.")


def assert_database_empty(connection, *, verified_db002_helper: bool = False) -> None:
    """Reject user-created objects in any non-system schema or database catalog."""
    schemas = connection.execute(
        text(
            "SELECT nspname FROM pg_catalog.pg_namespace "
            "WHERE nspname NOT IN ('pg_catalog', 'information_schema') "
            "AND nspname NOT LIKE 'pg_toast%' AND nspname <> 'public'"
        )
    ).fetchall()
    if (schemas != [DB002_HELPER_SCHEMA] if verified_db002_helper else bool(schemas)):
        raise UnsafeDatabase(f"Target database has non-default schemas: {schemas!r}")

    objects = connection.execute(OBJECTS_QUERY).fetchall()
    if (objects != [DB002_HELPER_OBJECT] if verified_db002_helper else bool(objects)):
        names = ", ".join(f"{schema}.{name} ({kind})" for schema, name, kind in objects[:8])
        raise UnsafeDatabase(f"Target database is not empty; found: {names}")

    # Defense in depth: explicitly check the marker even if catalog filtering changes.
    inspector = connection.dialect.identifier_preparer
    version_table = inspector.quote("alembic_version")
    exists = connection.execute(
        text("SELECT to_regclass(:qualified_name)"),
        {"qualified_name": f"public.{version_table}"},
    ).scalar_one()
    if exists is not None:
        raise UnsafeDatabase("Target database already has public.alembic_version.")


def _db002_exact_url(value: str | None, role: str):
    if not value:
        raise UnsafeDatabase("DB-002 requires an explicit private-passfile connection URL")
    try:
        url = make_url(value)
    except Exception:
        raise UnsafeDatabase("Invalid DB-002 connection URL") from None
    if (url.drivername, url.host, url.port, url.database, url.username) != (
        "postgresql+psycopg", DB002_HOST, DB002_PORT, DB002_DATABASE, role,
    ) or url.password is not None or url.query:
        raise UnsafeDatabase("DB-002 URL differs from the exact approved target")
    return url


def _db002_scalar(connection, sql: str):
    return connection.execute(text(sql)).scalar_one()


def _db002_identity(connection, role: str):
    if (_db002_scalar(connection, "SELECT current_database()"),
        _db002_scalar(connection, "SELECT current_user"),
        str(_db002_scalar(connection, "SELECT inet_server_addr()")),
        _db002_scalar(connection, "SELECT inet_server_port()")) != (
        DB002_DATABASE, role, DB002_HOST, DB002_PORT,
    ):
        raise UnsafeDatabase("DB-002 connected endpoint, database, or role differs")
    system_id = str(_db002_scalar(connection,
        "SELECT system_identifier::text FROM pg_catalog.pg_control_system()"))
    started = _db002_scalar(connection, "SELECT pg_catalog.pg_postmaster_start_time()")
    if system_id != DB002_SYSTEM_ID or os.environ.get(
        "HMS_DB002_APPROVED_SYSTEM_ID"
    ) != DB002_SYSTEM_ID or started is None:
        raise UnsafeDatabase("DB-002 cluster identity is not independently approved")
    return system_id, started


def _db002_acl(connection, sql: str, oid: int):
    return set(connection.execute(text(sql), {"oid": oid}).fetchall())


def _verify_db002_helper(connection):
    schema = connection.execute(text(
        "SELECT n.oid, r.rolname FROM pg_catalog.pg_namespace n "
        "JOIN pg_catalog.pg_roles r ON r.oid=n.nspowner "
        "WHERE n.nspname='db002_identity'"
    )).fetchall()
    if len(schema) != 1 or schema[0][1] != DB002_ADMIN:
        raise UnsafeDatabase("DB-002 helper schema owner differs")
    schema_acl = _db002_acl(connection,
        "SELECT CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE gr.rolname END, "
        "a.privilege_type, grantor.rolname, a.is_grantable FROM pg_catalog.pg_namespace n, "
        "LATERAL pg_catalog.aclexplode(n.nspacl) a "
        "LEFT JOIN pg_catalog.pg_roles gr ON gr.oid=a.grantee "
        "JOIN pg_catalog.pg_roles grantor ON grantor.oid=a.grantor "
        "WHERE n.oid=:oid", schema[0][0])
    if schema_acl != {
        (DB002_ADMIN, "USAGE", DB002_ADMIN, False),
        (DB002_ADMIN, "CREATE", DB002_ADMIN, False),
        ("medinexus_db002_test", "USAGE", DB002_ADMIN, False),
    }:
        raise UnsafeDatabase("DB-002 helper schema ACL differs")
    functions = connection.execute(text(
        "SELECT p.oid, p.pronargs, pg_catalog.pg_get_function_identity_arguments(p.oid), "
        "p.prorettype::regtype::text, l.lanname, owner.rolname, p.prosecdef, "
        "p.prosrc, p.proconfig FROM pg_catalog.pg_proc p "
        "JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace "
        "JOIN pg_catalog.pg_language l ON l.oid=p.prolang "
        "JOIN pg_catalog.pg_roles owner ON owner.oid=p.proowner "
        "WHERE n.nspname='db002_identity' AND p.proname='data_directory'"
    )).fetchall()
    if len(functions) != 1:
        raise UnsafeDatabase("DB-002 protected helper missing or overloaded")
    oid, nargs, args, result, language, owner, definer, source, config = functions[0]
    if (nargs, args, result, language, owner, definer, source, config) != (
        0, "", "text", "sql", DB002_ADMIN, True,
        DB002_HELPER_SOURCE, ["search_path=pg_catalog"],
    ):
        raise UnsafeDatabase("DB-002 protected helper definition differs")
    function_acl = _db002_acl(connection,
        "SELECT CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE gr.rolname END, "
        "a.privilege_type, grantor.rolname, a.is_grantable FROM pg_catalog.pg_proc p, "
        "LATERAL pg_catalog.aclexplode(p.proacl) a "
        "LEFT JOIN pg_catalog.pg_roles gr ON gr.oid=a.grantee "
        "JOIN pg_catalog.pg_roles grantor ON grantor.oid=a.grantor "
        "WHERE p.oid=:oid", oid)
    if function_acl != {
        (DB002_ADMIN, "EXECUTE", DB002_ADMIN, False),
        ("medinexus_db002_test", "EXECUTE", DB002_ADMIN, False),
    }:
        raise UnsafeDatabase("DB-002 protected helper ACL differs")
    if _db002_scalar(connection,
        "SELECT pg_catalog.has_schema_privilege('medinexus_db002_owner', "
        "'db002_identity', 'CREATE') OR "
        "pg_catalog.has_schema_privilege('medinexus_db002_test', "
        "'db002_identity', 'CREATE')"):
        raise UnsafeDatabase("DB-002 application roles can modify protected schema")


def _db002_evidence(connection, database_url: str):
    if make_url(database_url).database != DB002_DATABASE and not os.environ.get(
        "HMS_DB002_FRESH_BOOTSTRAP"
    ):
        return None
    if os.environ.get("HMS_DB002_FRESH_BOOTSTRAP") != "1" or \
       os.environ.get("PYTHON_DOTENV_DISABLED") != "1" or \
       os.environ.get("HMS_DATABASE_URL") or os.environ.get("DATABASE_URL"):
        raise UnsafeDatabase("DB-002 opt-in and dotenv isolation are required")
    _db002_exact_url(database_url, DB002_OWNER)
    admin_url = os.environ.get("HMS_DB002_MAINTENANCE_URL")
    _db002_exact_url(admin_url, DB002_ADMIN)
    admin_engine = create_engine(admin_url, pool_pre_ping=True)
    try:
        with admin_engine.connect() as admin:
            with admin.begin():
                admin.exec_driver_sql("SET TRANSACTION READ ONLY")
                identity = _db002_identity(admin, DB002_ADMIN)
                data_dir = str(_db002_scalar(admin,
                    "SELECT pg_catalog.current_setting('data_directory')"))
                if data_dir.replace("\\", "/").casefold() != DB002_DATA_DIRECTORY:
                    raise UnsafeDatabase("DB-002 data directory differs")
                _verify_db002_helper(admin)
                if _db002_identity(connection, DB002_OWNER) != identity:
                    raise UnsafeDatabase("DB-002 owner connection differs from maintenance preflight")
    finally:
        admin_engine.dispose()
    return True


def bootstrap(database_url: str) -> str:
    """Atomically create current models and stamp the single current Alembic head."""
    if os.environ.get("HMS_DISPOSABLE_LAB_PROFILE", "windows_db002") != "windows_db002":
        from scripts.linux_fresh_bootstrap import bootstrap_linux
        return bootstrap_linux(database_url)
    database_url = require_fresh_postgres_url(database_url)
    validated_module_ddl()
    metadata = current_metadata()
    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        with engine.connect() as connection:
            with connection.begin():
                assert_target_database(connection, make_url(database_url).database)
                verified_db002_helper = _db002_evidence(connection, database_url)
                if verified_db002_helper:
                    assert_database_empty(connection, verified_db002_helper=True)
                else:
                    assert_database_empty(connection)
                metadata.create_all(connection)
                install_patient_identity_database_objects(connection)
                install_medical_review_revision_guards(connection)

                config = Config(str(ALEMBIC_INI))
                scripts = ScriptDirectory.from_config(config)
                heads = scripts.get_heads()
                if len(heads) != 1:
                    raise RuntimeError(f"Expected one Alembic head, found {heads!r}")
                MigrationContext.configure(connection).stamp(scripts, heads[0])
                return heads[0]
    finally:
        engine.dispose()


def main() -> int:
    class LinuxParser(argparse.ArgumentParser):
        def error(self, _message):
            self.exit(2, "Invalid Linux bootstrap command\n")
    parser_class = (LinuxParser if os.environ.get("HMS_DISPOSABLE_LAB_PROFILE", "windows_db002")
                    != "windows_db002" else argparse.ArgumentParser)
    parser = parser_class(description=__doc__)
    parser.add_argument(
        "--confirm-empty",
        action="store_true",
        help="Confirm this is a dedicated, authorized empty PostgreSQL database.",
    )
    args = parser.parse_args()
    if not args.confirm_empty:
        raise SystemExit("Refusing to continue without --confirm-empty.")

    try:
        database_url = require_fresh_postgres_url(os.environ.get("HMS_FRESH_DATABASE_URL"))
        head = bootstrap(database_url)
    except Exception:
        if os.environ.get("HMS_DISPOSABLE_LAB_PROFILE", "windows_db002") != "windows_db002":
            print("Linux initialization stopped; independently inspect state before retrying.", file=sys.stderr)
            return 1
        raise
    print(f"Fresh schema created and stamped at Alembic head {head}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
