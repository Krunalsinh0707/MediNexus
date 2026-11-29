"""Mock-only tests: no PostgreSQL connection, bootstrap, migration, or DDL."""

import asyncio
from contextlib import nullcontext
from types import SimpleNamespace
import smtplib

import psycopg
import pytest
import requests
from sqlalchemy.engine import make_url

import integration_harness as harness


URL = "postgresql+psycopg://synthetic@127.0.0.1:5432/medinexus"
ENV = {"HMS_MEDINEXUS_INTEGRATION_TESTS": "1", "PYTHON_DOTENV_DISABLED": "1",
       "HMS_DATABASE_URL": URL}


@pytest.mark.parametrize("change", [
    {"HMS_MEDINEXUS_INTEGRATION_TESTS": "0"},
    {"PYTHON_DOTENV_DISABLED": "0"},
    {"HMS_DATABASE_URL": ""},
    {"HMS_DATABASE_URL": "postgresql+psycopg://synthetic@127.0.0.1:5432/health_analyzer"},
    {"HMS_DATABASE_URL": "postgresql+psycopg://synthetic@localhost:5432/medinexus"},
    {"HMS_DATABASE_URL": "postgresql+psycopg://synthetic@127.0.0.1:5433/medinexus"},
    {"HMS_DATABASE_URL": "postgresql+psycopg://synthetic@127.0.0.1:5432/medinexus?host=other"},
])
def test_target_allowlist_refuses_missing_opt_in_or_wrong_target(change):
    with pytest.raises(harness.IntegrationSafetyError):
        harness.require_target({**ENV, **change})


def test_target_allowlist_accepts_only_explicit_local_url():
    url = harness.require_target(ENV)
    assert (url.host, url.port, url.database) == ("127.0.0.1", 5432, "medinexus")


def test_synthetic_identity_is_unique_and_cannot_deliver_email():
    first, email = harness.synthetic_identity()
    second, _ = harness.synthetic_identity()
    assert first.startswith("medinexus-it-") and first != second
    assert email == first + "@example.test"


class Result:
    def __init__(self, value):
        self.value = value

    def scalar_one(self):
        return self.value

    def scalars(self):
        return self

    def all(self):
        return self.value


class Connection:
    def __init__(self, **values):
        self.values = {"current_database()": "medinexus", "inet_server_addr()": "127.0.0.1",
                       "inet_server_port()": 5432, "current_user": "synthetic",
                       "current_schema()": "public", "version_num": [harness.EXPECTED_HEAD], **values}
        self.queries = []

    def execute(self, query):
        sql = str(query)
        self.queries.append(sql)
        return Result(next(value for marker, value in self.values.items() if marker in sql))


@pytest.mark.parametrize("value", [
    {"current_database()": "other"}, {"inet_server_addr()": "127.0.0.2"},
    {"inet_server_port()": 5433}, {"current_user": "other"},
    {"current_schema()": "other"}, {"version_num": ["a8b9c0d1e2f3"]},
])
def test_connected_identity_fails_closed(value):
    connection = Connection(**value)
    with pytest.raises(harness.IntegrationSafetyError):
        harness.verify_identity(connection, make_url(URL))
    if "current_database()" in value:
        assert connection.queries == ["SELECT current_database()"]


def test_connected_identity_accepts_expected_revision():
    connection = Connection()
    harness.verify_identity(connection, make_url(URL))
    assert len(connection.queries) == 6


@pytest.mark.parametrize("address", ["127.0.0.1", "127.0.0.1/32"])
def test_connected_identity_accepts_exact_ipv4_host(address):
    connection = Connection(**{"inet_server_addr()": address})
    harness.verify_identity(connection, make_url(URL))
    assert len(connection.queries) == 6


@pytest.mark.parametrize("address", [
    "127.0.0.2", "127.1.0.1/32", "192.0.2.1", "127.0.0.1/24",
    "::1", "::ffff:127.0.0.1", "localhost", "", None,
])
def test_connected_identity_rejects_other_or_malformed_addresses(address):
    connection = Connection(**{"inet_server_addr()": address})
    with pytest.raises(harness.IntegrationSafetyError):
        harness.verify_identity(connection, make_url(URL))
    assert "SELECT current_schema()" not in connection.queries
    assert "SELECT version_num FROM public.alembic_version" not in connection.queries


def test_connected_identity_rejects_unstringifiable_address():
    class InvalidAddress:
        def __str__(self):
            raise TypeError("invalid address representation")

    connection = Connection(**{"inet_server_addr()": InvalidAddress()})
    with pytest.raises(harness.IntegrationSafetyError):
        harness.verify_identity(connection, make_url(URL))
    assert "SELECT current_schema()" not in connection.queries


def test_fingerprint_rejects_unknown_table_before_sql():
    connection = Connection()
    with pytest.raises(harness.IntegrationSafetyError):
        harness.fingerprint_rows(connection, ["users; DROP TABLE users"])
    assert connection.queries == []


def test_snapshot_sets_read_only_before_identity_or_row_inspection(monkeypatch):
    calls = []

    class SnapshotConnection:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            pass

        def begin(self):
            return nullcontext()

        def execute(self, statement):
            calls.append(str(statement))

    engine = SimpleNamespace(connect=SnapshotConnection)
    monkeypatch.setattr(harness, "verify_identity", lambda *_args: calls.append("identity"))
    monkeypatch.setattr(harness, "fingerprint_rows", lambda *_args: calls.append("fingerprint") or {})
    assert harness.read_only_snapshot(engine, make_url(URL), ("users",)) == {}
    assert calls == ["SET TRANSACTION READ ONLY", "identity", "fingerprint"]


class Outer:
    def __init__(self):
        self.is_active = True
        self.rollbacks = 0

    def rollback(self):
        self.rollbacks += 1
        self.is_active = False


class FakeConnection:
    def __init__(self):
        self.outer = Outer()

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        pass

    def begin(self):
        return self.outer


class FakeEngine:
    def __init__(self):
        self.connection = FakeConnection()
        self.disposed = False

    def connect(self):
        return self.connection

    def dispose(self):
        self.disposed = True


class FakeSession:
    def __init__(self, **kwargs):
        self.options = kwargs
        self.closed = False

    def commit(self):
        # A savepoint release does not commit the fake outer transaction.
        pass

    def close(self):
        self.closed = True


def mock_scope(monkeypatch, fingerprints=None):
    engine = FakeEngine()
    sessions = []
    observed = iter(fingerprints or [{"users": (0, "hash")}, {"users": (0, "hash")}])
    monkeypatch.setattr(harness, "create_engine", lambda *_args, **_kw: engine)
    monkeypatch.setattr(harness, "current_metadata", lambda: SimpleNamespace(tables={"users": None}))
    monkeypatch.setattr(harness, "read_only_snapshot", lambda *_args: next(observed))
    monkeypatch.setattr(harness, "verify_identity", lambda *_args: None)
    monkeypatch.setattr(harness, "block_external_calls", nullcontext)
    monkeypatch.setattr(harness.event, "listen", lambda *_args: None)
    monkeypatch.setattr(harness.event, "remove", lambda *_args: None)

    def session_factory(**kwargs):
        session = FakeSession(**kwargs)
        sessions.append(session)
        return session

    monkeypatch.setattr(harness, "Session", session_factory)
    return engine, sessions


def test_savepoint_commit_still_rolls_back_outer_transaction(monkeypatch):
    engine, sessions = mock_scope(monkeypatch)
    with harness.orm_rollback_scope(ENV) as session:
        session.commit()
    assert sessions[0].options["bind"] is engine.connection
    assert sessions[0].options["join_transaction_mode"] == "create_savepoint"
    assert sessions[0].closed and engine.connection.outer.rollbacks == 1 and engine.disposed


def test_exception_still_rolls_back_and_checks_snapshot(monkeypatch):
    engine, _ = mock_scope(monkeypatch)
    with pytest.raises(ValueError, match="synthetic failure"):
        with harness.orm_rollback_scope(ENV):
            raise ValueError("synthetic failure")
    assert engine.connection.outer.rollbacks == 1 and engine.disposed


def test_changed_rows_are_detected_after_rollback(monkeypatch):
    engine, _ = mock_scope(monkeypatch, [{"users": (0, "before")}, {"users": (1, "after")}])
    with pytest.raises(harness.IntegrationSafetyError, match="rows changed"):
        with harness.orm_rollback_scope(ENV):
            pass
    assert engine.connection.outer.rollbacks == 1 and engine.disposed


def test_escaped_outer_transaction_is_rejected(monkeypatch):
    engine, _ = mock_scope(monkeypatch)
    with pytest.raises(harness.IntegrationSafetyError, match="Outer transaction escaped"):
        with harness.orm_rollback_scope(ENV):
            engine.connection.outer.is_active = False
    assert engine.disposed


def test_external_mail_and_raw_postgres_connections_are_blocked():
    with harness.block_external_calls():
        with pytest.raises(harness.IntegrationSafetyError):
            smtplib.SMTP("smtp.example.test")
        with pytest.raises(harness.IntegrationSafetyError):
            psycopg.connect("postgresql://synthetic@127.0.0.1/medinexus")
        with pytest.raises(harness.IntegrationSafetyError):
            requests.post("https://api.example.test/")
        from src.services.email_service import email_service
        with pytest.raises(harness.IntegrationSafetyError):
            email_service._send_otp_sync("synthetic@example.test", "000000")


def test_preinitialized_asyncio_runner_works_inside_network_guard_and_closes():
    async def identity_value():
        return "synthetic-identity"

    with asyncio.Runner() as runner:
        event_loop = runner.get_loop()
        with harness.block_external_calls():
            assert runner.run(identity_value()) == "synthetic-identity"
        assert not event_loop.is_closed()

    assert event_loop.is_closed()


@pytest.mark.parametrize("sql", [
    "CREATE TABLE public.x (id integer)", "ALTER TABLE public.users ADD COLUMN x integer",
    "DROP TABLE public.users", "TRUNCATE public.users", "-- comment\n DELETE FROM public.users",
    "/* comment */ DO $$ BEGIN END $$",
])
def test_schema_write_guard_rejects_ddl_but_does_not_claim_to_block_dml(sql):
    if "DELETE FROM" in sql:
        # DML needs its own row-level containment and fingerprint verification.
        harness.reject_schema_write(None, None, sql, None, None, None)
    else:
        with pytest.raises(harness.IntegrationSafetyError):
            harness.reject_schema_write(None, None, sql, None, None, None)
