"""Explicitly opted-in fresh validation. Successful bootstrap leaves the new schema.

Never run on a populated database; no database creation, grants, or cleanup.
"""
import os

import pytest
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import make_url

from test_encounter_migration_postgres import ROOT, migration
from scripts import bootstrap_fresh_db as bootstrap
from src.models import Base


@pytest.mark.skipif(os.environ.get('HMS_PHASE2B_FRESH_VALIDATION') != '1', reason='Fresh PostgreSQL validation requires explicit opt-in and a provisioned empty database')
def test_fresh_path_baseline_refusal_rollback_and_upgrade_equivalence(monkeypatch):
    value = os.environ.get('HMS_FRESH_DATABASE_URL')
    assert value, 'Set the authorized HMS_FRESH_DATABASE_URL; no fallback is used'
    url = make_url(value)
    assert url.get_backend_name() == 'postgresql'
    assert url.host == 'localhost' and url.database == 'hms_phase2b_fresh_test' and url.username == 'hms_test_user', 'Refusing a different database target or role before connecting'
    assert (url.port or 5432) == 5432 and not set(url.query) - {'sslmode', 'connect_timeout', 'application_name'}, 'Refusing a different port or connection-target override'
    engine = create_engine(url, hide_parameters=True)

    def verify_empty():
        with engine.connect() as connection:
            with connection.begin():
                connection.execute(text('SET TRANSACTION READ ONLY'))
                identity = connection.execute(text("SELECT current_database(),current_user,current_setting('server_version_num')::int,has_database_privilege(current_user,current_database(),'CONNECT'),has_schema_privilege('public','USAGE'),has_schema_privilege('public','CREATE'),current_setting('port')::int,current_schema()")).one()
                assert identity[0] == url.database and identity[1] == url.username and identity[2] >= 100000
                assert identity[3] and identity[4] and identity[5] and identity[6] == 5432 and identity[7] == 'public'
                bootstrap.assert_database_empty(connection)

    try:
        verify_empty()  # Refuse a rerun against the previously successful bootstrap.
        fixture = (ROOT / 'tests/fixtures/phase2a_schema.sql').read_text(encoding='utf-8')
        with engine.connect() as connection:
            with connection.begin() as transaction:
                connection.exec_driver_sql(fixture)
                # Only disposable objects created in this same transaction are altered.
                connection.exec_driver_sql('ALTER TABLE public.users DROP COLUMN profile_data')
                before = migration.schema_signature(connection, [name for name in Base.metadata.tables if name not in migration.NEW_TABLES])
                statements = []

                def capture(conn, cursor, statement, parameters, context, executemany):
                    statements.append(statement.lstrip().upper())

                event.listen(connection, 'before_cursor_execute', capture)
                try:
                    with Operations.context(MigrationContext.configure(connection)):
                        with pytest.raises(RuntimeError, match='profile_data'):
                            migration.upgrade()
                finally:
                    event.remove(connection, 'before_cursor_execute', capture)
                assert not any(sql.startswith(('CREATE ', 'ALTER ', 'DROP ', 'INSERT ', 'UPDATE ', 'DELETE ')) for sql in statements)
                assert migration.schema_signature(connection, before['tables']) == before
                assert connection.execute(text('SELECT version_num FROM public.alembic_version')).scalars().all() == [migration.down_revision]
                transaction.rollback()
        verify_empty()

        with engine.connect() as connection:
            with connection.begin() as transaction:
                connection.exec_driver_sql(fixture)
                context = MigrationContext.configure(connection)
                with Operations.context(context):
                    migration.upgrade()
                context.stamp(ScriptDirectory.from_config(Config(str(ROOT / 'alembic.ini'))), migration.revision)
                upgraded = migration.schema_signature(connection, Base.metadata.tables)
                transaction.rollback()
        verify_empty()

        # Run the real bootstrap with a stamping exception; inspect after rollback.
        with monkeypatch.context() as patch:
            def fail_stamp(*args, **kwargs):
                raise RuntimeError('injected stamping failure')
            patch.setattr(bootstrap.MigrationContext, 'stamp', fail_stamp)
            with pytest.raises(RuntimeError, match='injected stamping failure'):
                bootstrap.bootstrap(value)
        verify_empty()

        assert bootstrap.bootstrap(value) == migration.revision
        with engine.connect() as connection:
            connection.execute(text('SET TRANSACTION READ ONLY'))
            fresh = migration.schema_signature(connection, Base.metadata.tables)
            assert fresh == upgraded, 'Fresh/upgrade schema mismatch; leave state for inspection, do not clean up'
            assert set(inspect(connection).get_table_names(schema='public')) == set(Base.metadata.tables) | {'alembic_version'}
            assert connection.execute(text("SELECT count(*) FROM pg_sequences WHERE schemaname='public'")).scalar_one() == len(Base.metadata.tables) + 1
            assert connection.execute(text('SELECT version_num FROM public.alembic_version')).scalars().all() == [migration.revision]
        with pytest.raises(bootstrap.UnsafeDatabase, match='not empty|already has'):
            bootstrap.bootstrap(value)
        with engine.connect() as connection:
            connection.execute(text('SET TRANSACTION READ ONLY'))
            assert migration.schema_signature(connection, Base.metadata.tables) == fresh
            assert connection.execute(text('SELECT version_num FROM public.alembic_version')).scalars().all() == [migration.revision]
    finally:
        engine.dispose()
