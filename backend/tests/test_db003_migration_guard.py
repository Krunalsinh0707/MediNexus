"""Offline fail-closed checks for the one approved disposable upgrade."""

from unittest.mock import Mock, patch

import pytest
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, event, text
from sqlalchemy.pool import StaticPool

from src.db003_migration_guard import run_db003_guarded_migration, verify_db003_connection
from src.schema_registry import current_metadata


URL = "postgresql+psycopg://medinexus_db002_owner@127.0.0.1:15432/medinexus_lab_disposable_test"


def connection(*, identity=None, revision=None, tables=None, columns=1068):
    db = Mock()
    identity = identity or (
        "medinexus_lab_disposable_test", "medinexus_db002_owner", "127.0.0.1",
        15432, "7713911594975124980",
    )
    revision = revision if revision is not None else ["c0d1e2f3a4b5"]
    tables = tables if tables is not None else [
        *sorted(set(current_metadata().tables) - {"clinical_chat_operations"}),
        "alembic_version",
    ]
    db.execute.side_effect = [
        Mock(one=Mock(return_value=identity)),
        Mock(scalars=Mock(return_value=Mock(all=Mock(return_value=revision)))),
        Mock(scalars=Mock(return_value=Mock(all=Mock(return_value=tables)))),
        Mock(scalar_one=Mock(return_value=columns)),
    ]
    return db


@pytest.mark.parametrize("changes", [
    {},
    {"identity": ("medinexus_lab_disposable_test", "medinexus_db002_owner", "127.0.0.1", 15432, "wrong")},
    {"revision": ["wrong"]},
    {"tables": ["alembic_version"]},
    {"columns": 1067},
])
def test_guard_accepts_only_exact_baseline(changes):
    with patch.dict("os.environ", {"PYTHON_DOTENV_DISABLED": "1", "HMS_DB003_GUARDED_UPGRADE": "1"}):
        db = connection(**changes)
        if changes:
            with pytest.raises(RuntimeError):
                verify_db003_connection(db, URL)
        else:
            verify_db003_connection(db, URL)


@pytest.mark.parametrize("url", [
    "postgresql+psycopg://medinexus_db002_owner@127.0.0.1:5432/medinexus_lab_disposable_test",
    "postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test",
    "postgresql+psycopg://medinexus_db002_owner@127.0.0.1:15432/other",
])
def test_guard_rejects_wrong_url_before_query(url):
    with patch.dict("os.environ", {"PYTHON_DOTENV_DISABLED": "1", "HMS_DB003_GUARDED_UPGRADE": "1"}):
        db = Mock()
        with pytest.raises(RuntimeError):
            verify_db003_connection(db, url)
        db.execute.assert_not_called()


class SyntheticMigration:
    """Exercise Alembic's real transaction detection without PostgreSQL."""

    def __init__(self, *, fail=False):
        self.fail = fail
        self.ran = False

    def configure(self, *, connection, target_metadata):
        self.connection = connection
        self.context = MigrationContext.configure(
            connection=connection, opts={"transactional_ddl": True}
        )

    def begin_transaction(self):
        return self.context.begin_transaction()

    def run_migrations(self):
        self.ran = True
        self.connection.execute(text("INSERT INTO migration_effect (value) VALUES (1)"))
        if self.fail:
            raise RuntimeError("synthetic migration failure")


def synthetic_engine():
    engine = create_engine("sqlite:///:memory:", poolclass=StaticPool)
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE migration_effect (value INTEGER)"))
    return engine


def synthetic_guard(connection, _url):
    connection.execute(text("SELECT 1")).scalar_one()
    assert connection.in_transaction()


def row_count(engine):
    with engine.connect() as connection:
        return connection.execute(text("SELECT count(*) FROM migration_effect")).scalar_one()


def test_old_guard_order_would_rollback_reported_success():
    engine = synthetic_engine()
    with engine.connect() as connection:
        synthetic_guard(connection, URL)
        assert connection.in_transaction()  # SQLAlchemy autobegin remains active.
        migration = SyntheticMigration()
        migration.configure(connection=connection, target_metadata=None)
        assert migration.context._in_external_transaction
        with migration.begin_transaction():
            migration.run_migrations()
        assert migration.ran
    assert row_count(engine) == 0  # Closing the old unmanaged connection rolls back.
    engine.dispose()


def test_guarded_migration_commits_on_success_and_closes_connection():
    engine = synthetic_engine()
    migration = SyntheticMigration()
    with patch("src.db003_migration_guard.verify_db003_connection", synthetic_guard):
        with engine.connect() as connection:
            run_db003_guarded_migration(connection, URL, migration, None)
            assert migration.context._in_external_transaction
            assert not connection.in_transaction()
        assert connection.closed
    assert row_count(engine) == 1
    engine.dispose()


def test_guarded_migration_rolls_back_on_migration_failure():
    engine = synthetic_engine()
    migration = SyntheticMigration(fail=True)
    with patch("src.db003_migration_guard.verify_db003_connection", synthetic_guard):
        with engine.connect() as connection:
            with pytest.raises(RuntimeError, match="synthetic migration failure"):
                run_db003_guarded_migration(connection, URL, migration, None)
            assert not connection.in_transaction()
        assert connection.closed
    assert migration.ran and row_count(engine) == 0
    engine.dispose()


@pytest.mark.parametrize("guard_failure", ["reject", "query"])
def test_guard_failure_prevents_migration_and_rolls_back(guard_failure):
    engine = synthetic_engine()
    migration = SyntheticMigration()

    def failing_guard(connection, _url):
        if guard_failure == "query":
            connection.execute(text("SELECT * FROM missing_guard_table"))
        else:
            connection.execute(text("SELECT 1"))
            raise RuntimeError("identity rejected")

    with patch("src.db003_migration_guard.verify_db003_connection", failing_guard):
        with engine.connect() as connection:
            with pytest.raises(Exception):
                run_db003_guarded_migration(connection, URL, migration, None)
            assert not connection.in_transaction()
        assert connection.closed
    assert not migration.ran and row_count(engine) == 0
    engine.dispose()


def test_commit_error_propagates_without_persisted_success():
    engine = synthetic_engine()
    migration = SyntheticMigration()

    def fail_commit(_connection):
        raise RuntimeError("synthetic commit failure")

    event.listen(engine, "commit", fail_commit)
    try:
        with patch("src.db003_migration_guard.verify_db003_connection", synthetic_guard):
            with engine.connect() as connection:
                with pytest.raises(RuntimeError, match="synthetic commit failure"):
                    run_db003_guarded_migration(connection, URL, migration, None)
            assert connection.closed
        assert migration.ran and row_count(engine) == 0
    finally:
        event.remove(engine, "commit", fail_commit)
        engine.dispose()


def test_ordinary_unguarded_alembic_transaction_still_commits():
    engine = synthetic_engine()
    with engine.connect() as connection:
        migration = SyntheticMigration()
        migration.configure(connection=connection, target_metadata=None)
        assert not migration.context._in_external_transaction
        with migration.begin_transaction():
            migration.run_migrations()
    assert migration.ran and row_count(engine) == 1
    engine.dispose()
