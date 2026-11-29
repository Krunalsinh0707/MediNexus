"""Offline-only checks for the operator-controlled catalog preflight."""

import getpass
import socket
import warnings

import pytest

from scripts import admin_database_existence_preflight as preflight


TARGET = ("127.0.0.1", "5432", "approved_maintenance", "catalog_reader")


@pytest.fixture(autouse=True)
def forbid_real_connections(monkeypatch):
    def forbidden(*_args, **_kwargs):
        raise AssertionError("A real connection was attempted by an offline test")

    monkeypatch.setattr(preflight.psycopg, "connect", forbidden)
    monkeypatch.setattr(socket.socket, "connect", forbidden)
    monkeypatch.setattr(socket.socket, "connect_ex", forbidden)


class Result:
    def __init__(self, row):
        self.row = row

    def fetchone(self):
        return self.row


class FakeConnection:
    def __init__(self, *, mode=("on",), identity=None, exists=False,
                 error_at=None):
        self.mode = mode
        self.identity = identity or (
            "approved_maintenance", "127.0.0.1", 5432,
            "catalog_reader", "catalog_reader",
        )
        self.exists = exists
        self.error_at = error_at
        self.calls = []
        self.closed = False

    def execute(self, statement, params=None):
        self.calls.append((statement, params))
        if self.error_at and self.error_at in statement:
            raise RuntimeError("mock server detail must never be output")
        if "transaction_read_only" in statement:
            return Result(self.mode)
        if "current_database()" in statement:
            return Result(self.identity)
        if "pg_catalog.pg_database" in statement:
            return Result((self.exists,))
        return Result(None)

    def close(self):
        self.closed = True


def invoke(values=TARGET + TARGET, *, env=None, connection=None,
           password="private-password", connect_error=None):
    prompts = []
    values = iter(values)
    output = []
    connection = FakeConnection() if connection is None else connection
    attempts = []

    def read(prompt):
        prompts.append(prompt)
        return next(values)

    def secret(prompt):
        prompts.append(prompt)
        return password

    def connect(**kwargs):
        attempts.append(kwargs)
        if connect_error:
            raise RuntimeError(connect_error)
        return connection

    status = preflight.main(
        input_fn=read, password_prompt=secret, output=output.append,
        connect_fn=connect, environ={"PYTHON_DOTENV_DISABLED": "1"} if env is None else env,
    )
    return status, prompts, output, attempts, connection


@pytest.mark.parametrize("target", [
    ("localhost", "5432", "approved_maintenance", "catalog_reader"),
    ("127.0.0.1", "5433", "approved_maintenance", "catalog_reader"),
    ("127.0.0.1", "5432", "", "catalog_reader"),
    ("127.0.0.1", "5432", "medinexus", "catalog_reader"),
    ("127.0.0.1", "5432", "health_analyzer", "catalog_reader"),
    ("127.0.0.1", "5432", preflight.CANDIDATE_DATABASE, "catalog_reader"),
    ("127.0.0.1", "5432", "template1", "catalog_reader"),
    ("127.0.0.1", "5432", "approved_maintenance", ""),
    ("127.0.0.1", "5432", "approved_maintenance", "role with spaces"),
])
def test_invalid_target_stops_before_password_and_connection(target):
    status, prompts, output, attempts, _ = invoke(target)
    assert status == 1
    assert len(prompts) == 4
    assert attempts == []
    assert output == ["FAIL candidate_exists=unknown"]


def test_dotenv_gate_stops_before_any_prompt_or_connection():
    status, prompts, output, attempts, _ = invoke(env={})
    assert (status, prompts, output, attempts) == (
        1, [], ["FAIL candidate_exists=unknown"], [],
    )


@pytest.mark.parametrize("index", range(4))
def test_wrong_approval_stops_before_password_and_connection(index):
    approved = list(TARGET)
    approved[index] = "different"
    status, prompts, output, attempts, _ = invoke(TARGET + tuple(approved))
    assert status == 1
    assert len(prompts) == 8
    assert attempts == []
    assert output == ["FAIL candidate_exists=unknown"]


def test_missing_approval_stops_before_password_and_connection():
    status, prompts, output, attempts, _ = invoke(TARGET)
    assert status == 1
    assert len(prompts) == 5
    assert attempts == []
    assert output == ["FAIL candidate_exists=unknown"]


def test_empty_password_stops_before_connection():
    status, prompts, output, attempts, _ = invoke(password="")
    assert status == 1
    assert len(prompts) == 9
    assert attempts == []
    assert output == ["FAIL candidate_exists=unknown"]


def test_echo_fallback_warning_stops_before_connection():
    output = []
    prompts = iter(TARGET + TARGET)
    attempts = []

    def warning_prompt(_prompt):
        warnings.warn("echo fallback", getpass.GetPassWarning)
        return "should-not-be-used"

    status = preflight.main(
        input_fn=lambda _prompt: next(prompts),
        password_prompt=warning_prompt,
        output=output.append,
        connect_fn=lambda **kwargs: attempts.append(kwargs),
        environ={"PYTHON_DOTENV_DISABLED": "1"},
    )
    assert status == 1
    assert attempts == []
    assert output == ["FAIL candidate_exists=unknown"]


def test_application_url_environment_is_not_a_connection_fallback():
    connection = FakeConnection()
    status, _, output, attempts, _ = invoke(
        connection=connection,
        env={"PYTHON_DOTENV_DISABLED": "1",
             "HMS_DATABASE_URL": "secret-app-url",
             "DATABASE_URL": "secret-fallback-url",
             "HMS_FRESH_DATABASE_URL": "secret-bootstrap-url"},
    )
    assert status == 0 and len(attempts) == 1
    assert output == ["PASS candidate_exists=no"]
    assert all("secret" not in str(value) for value in attempts[0].values())


@pytest.mark.parametrize("exists", [False, True])
def test_exact_one_connection_ordered_read_only_identity_and_catalog(exists):
    connection = FakeConnection(exists=exists)
    status, prompts, output, attempts, _ = invoke(connection=connection)
    assert status == 0
    assert len(prompts) == 9
    assert output == ["PASS candidate_exists=" + ("yes" if exists else "no")]
    assert len(attempts) == 1
    assert attempts[0] == {
        "host": "127.0.0.1", "hostaddr": "127.0.0.1", "port": 5432,
        "dbname": "approved_maintenance", "user": "catalog_reader",
        "password": "private-password", "connect_timeout": 5,
        "target_session_attrs": "any", "autocommit": True,
    }
    statements = [query for query, _params in connection.calls]
    assert statements[0] == "BEGIN READ ONLY"
    assert "transaction_read_only" in statements[1]
    assert "current_database()" in statements[2]
    assert "pg_catalog.pg_database" in statements[3]
    assert statements[4] == "ROLLBACK"
    assert len(statements) == 5
    assert connection.calls[3][1] == (preflight.CANDIDATE_DATABASE,)
    assert connection.closed


@pytest.mark.parametrize("mode", [("off",), None])
def test_read_only_failure_stops_before_identity_and_catalog(mode):
    connection = FakeConnection(mode=mode)
    status, _, output, attempts, _ = invoke(connection=connection)
    assert status == 1 and len(attempts) == 1
    assert output == ["FAIL candidate_exists=unknown"]
    assert len(connection.calls) == 3
    assert connection.calls[-1][0] == "ROLLBACK"
    assert connection.closed


@pytest.mark.parametrize("index", range(5))
def test_identity_mismatch_stops_before_catalog(index):
    identity = list(FakeConnection().identity)
    identity[index] = "wrong"
    connection = FakeConnection(identity=tuple(identity))
    status, _, output, attempts, _ = invoke(connection=connection)
    assert status == 1 and len(attempts) == 1
    assert output == ["FAIL candidate_exists=unknown"]
    assert not any("pg_catalog.pg_database" in query for query, _ in connection.calls)
    assert connection.calls[-1][0] == "ROLLBACK"
    assert connection.closed


@pytest.mark.parametrize("error_at", ["BEGIN READ ONLY", "transaction_read_only",
                                       "current_database()", "pg_catalog.pg_database",
                                       "ROLLBACK"])
def test_query_errors_are_sanitized_and_connection_is_closed(error_at):
    connection = FakeConnection(error_at=error_at)
    status, _, output, attempts, _ = invoke(connection=connection)
    assert status == 1 and len(attempts) == 1
    assert output == ["FAIL candidate_exists=unknown"]
    assert connection.calls[-1][0] == "ROLLBACK"
    assert connection.closed


def test_connection_failure_is_sanitized_without_retry():
    status, _, output, attempts, _ = invoke(connect_error="private-password in driver error")
    assert status == 1 and len(attempts) == 1
    assert output == ["FAIL candidate_exists=unknown"]
