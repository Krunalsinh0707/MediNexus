"""Opt-in tests. Only the previously authorized local rollback target is accepted.

Every DDL transaction rolls back; no schema is reset or existing rows changed.
Run with HMS_ROLLBACK_TEST_DATABASE_URL explicitly set.
"""
import importlib.util
import json
import os
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

import pytest
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("encounter_migration_pg", ROOT / "alembic/versions/f6a7b8c9d0e1_encounter_management.py")
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


@pytest.fixture
def connection():
    value = os.environ.get("HMS_ROLLBACK_TEST_DATABASE_URL")
    if not value:
        pytest.skip("An explicit authorized rollback test URL is required")
    url = make_url(value)
    if (url.get_backend_name(), url.host, url.database, url.username) != ("postgresql", "localhost", "hms_rollback_test", "hms_test_user"):
        pytest.fail("Refusing unverified PostgreSQL target before connecting")
    if (url.port or 5432) != 5432 or set(url.query) - {'sslmode', 'connect_timeout', 'application_name'}:
        pytest.fail("Refusing a different PostgreSQL port or connection-target override")
    engine = create_engine(url, hide_parameters=True)
    with engine.connect() as connection:
        with connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            identity = connection.execute(text("SELECT current_database(), current_user, current_setting('server_version_num')::int, current_setting('port')::int")).one()
            assert identity[0] == url.database and identity[1] == url.username and identity[2] >= 100000 and identity[3] == 5432
            migration.validate_baseline(connection)
            assert connection.execute(text("SELECT has_table_privilege('public.alembic_version','UPDATE')")).scalar_one()
        before = migration.schema_signature(connection, json.loads((ROOT / 'alembic/baselines/e4f5a6b7c8d9.json').read_text())['tables'])
        for table in before['tables']:
            for privilege in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES'):
                assert connection.execute(text('SELECT has_table_privilege(:table,:privilege)'), {'table': 'public.' + table, 'privilege': privilege}).scalar_one()
        sequences = connection.execute(text("SELECT sequencename FROM pg_sequences WHERE schemaname='public'")).scalars().all()
        for sequence in sequences:
            assert connection.execute(text('SELECT has_sequence_privilege(:sequence,\'USAGE\')'), {'sequence': 'public.' + sequence}).scalar_one()
        def contents():
            # Only fingerprints are retained; no patient data is logged.
            return {name: connection.execute(text('SELECT md5(COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id)::text,\'\')) FROM public.' + name + ' t')).scalar_one() for name in before['tables']}
        before_data = contents()
        connection.rollback()
        yield connection
        connection.rollback()
        # Verify externally visible schema/revision after every test's rollback.
        assert not set(migration.NEW_TABLES).intersection(inspect(connection).get_table_names(schema="public"))
        assert connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all() == [migration.down_revision]
        assert migration.schema_signature(connection, before['tables']) == before
        assert contents() == before_data
        connection.rollback()
    engine.dispose()


def test_actual_upgrade_and_stamp_are_transactional(connection):
    with connection.begin() as transaction:
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            migration.upgrade()
        context.stamp(ScriptDirectory.from_config(Config(str(ROOT / "alembic.ini"))), migration.revision)
        assert set(migration.NEW_TABLES).issubset(inspect(connection).get_table_names(schema="public"))
        assert connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all() == [migration.revision]
        transaction.rollback()


def test_injected_failure_rolls_back_created_tables(connection, monkeypatch):
    with pytest.raises(RuntimeError, match="injected after table creation"):
        with connection.begin():
            context = MigrationContext.configure(connection)
            with Operations.context(context):
                execute = migration.op.execute
                calls = 0

                def fail_after_creation(statement):
                    nonlocal calls
                    execute(statement)
                    calls += 1
                    if calls == 2:
                        raise RuntimeError("injected after table creation")

                monkeypatch.setattr(migration.op, "execute", fail_after_creation)
                migration.upgrade()


def test_two_postgres_sessions_serialize_same_checkin_key(connection):
    """Exercise the real idempotency lock, without committing Phase 2B schema."""
    key = 'encounter:2000000000:concurrent-request-test'
    statement = text('SELECT pg_advisory_xact_lock(hashtext(:key)::bigint)')
    def contender():
        with connection.engine.connect() as second:
            with second.begin():
                second.execute(text('SET TRANSACTION READ ONLY'))
                identity = second.execute(text("SELECT current_database(),current_user,current_setting('server_version_num')::int,current_setting('port')::int,pg_backend_pid()")).one()
                assert identity[0] == 'hms_rollback_test' and identity[1] == 'hms_test_user'
                assert identity[2] >= 100000 and identity[3] == 5432
                assert identity[4] != first_pid
                second.execute(text("SET LOCAL lock_timeout = '400ms'"))
                second.execute(statement, {'key': key})

    with connection.begin() as transaction:
        connection.execute(text('SET TRANSACTION READ ONLY'))
        first_pid = connection.execute(text('SELECT pg_backend_pid()')).scalar_one()
        connection.execute(statement, {'key': key})
        with ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(contender)
            with pytest.raises(OperationalError) as error:
                future.result(timeout=5)
            assert error.value.orig.sqlstate == '55P03'  # lock_not_available
        transaction.rollback()

    with connection.engine.connect() as second:
        with second.begin():
            second.execute(text('SET TRANSACTION READ ONLY'))
            second.execute(statement, {'key': key})
