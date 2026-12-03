"""Mock-only disposable harness checks; no PostgreSQL connection is opened."""

from contextlib import nullcontext
from types import SimpleNamespace
import smtplib
from pathlib import Path
import tempfile

import psycopg
import pytest
import requests
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session as OrmSession
from sqlalchemy.pool import Pool

import disposable_lab_harness as harness


SYSTEM_ID = "1234567890123456789"
URL = "postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test"
ENV = {
    "HMS_DISPOSABLE_LAB_TESTS": "1",
    "PYTHON_DOTENV_DISABLED": "1",
    "HMS_DISPOSABLE_LAB_APPROVED_DATABASE": harness.DISPOSABLE_DATABASE,
    "HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY": harness.NATIVE_DATA_DIRECTORY.as_posix(),
    "HMS_DISPOSABLE_LAB_APPROVED_ROLE": harness.TEST_ROLE,
    "HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID": SYSTEM_ID,
    "HMS_DISPOSABLE_LAB_UPLOAD_ROOT": str(Path(tempfile.gettempdir()) / "medinexus-db002-uploads-test"),
    "HMS_DISPOSABLE_LAB_DATABASE_URL": URL,
}


@pytest.mark.parametrize("change", [
    {"HMS_DISPOSABLE_LAB_TESTS": "0"},
    {"PYTHON_DOTENV_DISABLED": "0"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL": ""},
    {"HMS_DISPOSABLE_LAB_APPROVED_DATABASE": "medinexus"},
    {"HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY": "D:/other/pgdata"},
    {"HMS_DISPOSABLE_LAB_APPROVED_ROLE": "other"},
    {"HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID": ""},
    {"HMS_DISPOSABLE_LAB_UPLOAD_ROOT": ""},
    {"HMS_DATABASE_URL": "application-target-must-not-be-used"},
    {"DATABASE_URL": "fallback-target-must-not-be-used"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL":
     "postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL":
     "postgresql+psycopg://medinexus_db002_test@localhost:15432/medinexus_lab_disposable_test"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL":
     "postgresql+psycopg://medinexus_db002_test@127.0.0.1:55432/medinexus_lab_disposable_test"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL":
     "postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test?host=other"},
])
def test_exact_process_target_guard_rejects_unsafe_configuration(change):
    with pytest.raises(harness.IntegrationSafetyError):
        harness.require_target({**ENV, **change})


def test_target_guard_accepts_only_explicit_disposable_url():
    url = harness.require_target(ENV)
    assert (url.host, url.port, url.database, url.username) == (
        "127.0.0.1", 15432, harness.DISPOSABLE_DATABASE, harness.TEST_ROLE)


class Result:
    def __init__(self, value):
        self.value = value

    def scalar_one(self):
        return self.value

    def scalars(self):
        return self

    def all(self):
        return self.value

    def one(self):
        return self.value


class IdentityConnection:
    def __init__(self, **values):
        self.values = {
            "current_database()": harness.DISPOSABLE_DATABASE,
            "inet_server_addr()": "127.0.0.1",
            "inet_server_port()": 15432,
            "current_user": harness.TEST_ROLE,
            "db002_identity.data_directory": harness.NATIVE_DATA_DIRECTORY.as_posix(),
            "system_identifier": SYSTEM_ID,
            "current_schema()": "public",
            "version_num": [harness.EXPECTED_HEAD],
            **values,
        }
        self.queries = []

    def execute(self, statement):
        query = str(statement)
        self.queries.append(query)
        return Result(next(value for marker, value in self.values.items() if marker in query))


@pytest.mark.parametrize("value", [
    {"current_database()": "medinexus"},
    {"inet_server_addr()": "127.0.0.2"},
    {"inet_server_port()": 55432},
    {"current_user": "other"},
    {"db002_identity.data_directory": "D:/other/pgdata"},
    {"system_identifier": "9999999999999999999"},
    {"current_schema()": "other"},
    {"version_num": ["a8b9c0d1e2f3"]},
])
def test_connected_identity_rejects_mismatch_before_application_queries(value):
    connection = IdentityConnection(**value)
    with pytest.raises(harness.IntegrationSafetyError):
        harness.verify_identity(connection, make_url(URL), SYSTEM_ID)
    assert all("users" not in statement for statement in connection.queries)
    if "current_database()" in value:
        assert connection.queries == ["SELECT current_database()"]


def test_connected_identity_accepts_exact_target_and_head():
    connection = IdentityConnection()
    harness.verify_identity(connection, make_url(URL), SYSTEM_ID)
    assert len(connection.queries) == 8
    assert "SELECT db002_identity.data_directory()" in connection.queries
    assert not any("current_setting('data_directory')" in query for query in connection.queries)


def test_missing_privileged_directory_evidence_fails_closed():
    connection = IdentityConnection(**{"db002_identity.data_directory": None})
    with pytest.raises(harness.IntegrationSafetyError, match="data directory"):
        harness.verify_identity(connection, make_url(URL), SYSTEM_ID)
    assert all("alembic_version" not in query for query in connection.queries)


def test_denied_directory_evidence_stops_before_schema_queries():
    class DeniedDirectory(IdentityConnection):
        def execute(self, statement):
            if "db002_identity.data_directory" in str(statement):
                raise PermissionError("privileged identity evidence unavailable")
            return super().execute(statement)

    connection = DeniedDirectory()
    with pytest.raises(PermissionError):
        harness.verify_identity(connection, make_url(URL), SYSTEM_ID)
    assert all("alembic_version" not in query for query in connection.queries)


def test_schema_layout_rejects_missing_columns_and_unrelated_tables():
    metadata = SimpleNamespace(tables={
        "users": SimpleNamespace(name="users", columns=[SimpleNamespace(name="id")]),
    })

    class CatalogConnection:
        def __init__(self, tables, columns):
            self.tables, self.columns = tables, columns

        def execute(self, statement):
            if "pg_catalog.pg_tables" in str(statement):
                return Result(self.tables)
            return Result(self.columns)

    with pytest.raises(harness.IntegrationSafetyError, match="table layout"):
        harness.verify_schema_layout(CatalogConnection(["users", "alembic_version", "other"], []), metadata)
    with pytest.raises(harness.IntegrationSafetyError, match="columns"):
        harness.verify_schema_layout(CatalogConnection(["users", "alembic_version"], []), metadata)
    harness.verify_schema_layout(CatalogConnection(["users", "alembic_version"], [("users", "id")]), metadata)


def test_snapshot_confirms_read_only_mode_before_identity_and_fingerprint(monkeypatch):
    calls = []

    class Connection:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            pass

        def begin(self):
            return nullcontext()

        def execute(self, statement):
            query = str(statement)
            calls.append(query)
            return Result("on")

    monkeypatch.setattr(harness, "verify_identity", lambda *_args: calls.append("identity"))
    monkeypatch.setattr(harness, "verify_schema_layout", lambda *_args: calls.append("schema"))
    monkeypatch.setattr(harness, "fingerprint_rows", lambda *_args: calls.append("fingerprint") or {})
    engine = SimpleNamespace(connect=Connection)
    monkeypatch.setattr(harness, "verify_required_objects", lambda *_args: calls.append("objects"))
    monkeypatch.setattr(harness, "verify_operation_objects", lambda *_args: calls.append("operation"))
    assert harness.read_only_snapshot(engine, make_url(URL), ("users",), SYSTEM_ID) == {}
    assert calls == ["SET TRANSACTION READ ONLY", "SELECT current_setting('transaction_read_only')",
                     "identity", "schema", "objects", "operation", "fingerprint"]


def test_operation_schema_and_grants_fail_closed():
    definitions = {
        "clinical_chat_operations_pkey": "PRIMARY KEY (id)",
        "clinical_chat_operations_actor_user_id_fkey": "FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT",
        "clinical_chat_operations_conversation_id_fkey": "FOREIGN KEY (conversation_id) REFERENCES clinical_conversations(id) ON DELETE RESTRICT",
        "uq_clinical_chat_operation_identity": "UNIQUE (actor_user_id, operation_type, key)",
        "ck_clinical_chat_operation_type": "CHECK (operation_type IN ('conversation_create', 'patient_message'))",
        "ck_clinical_chat_operation_hmac_length": "CHECK (length(request_hmac) = 32)",
        "ck_clinical_chat_operation_versions": "CHECK (hmac_key_version > 0 AND canonicalization_version > 0 AND response_schema_version > 0)",
        "ck_clinical_chat_operation_response_status": "CHECK (response_status = 200)",
    }
    indexes = {
        "ix_clinical_chat_operations_conversation_id": "CREATE INDEX ON clinical_chat_operations (conversation_id)",
        "uq_clinical_chat_operation_identity": "CREATE UNIQUE INDEX ON clinical_chat_operations (actor_user_id, operation_type, key)",
    }

    class Catalog:
        def __init__(self):
            self.constraints = definitions.copy()
            self.indexes = indexes.copy()
            self.sequence = "public.clinical_chat_operations_id_seq"
            self.grants = (True,) * 6

        def execute(self, statement):
            query = str(statement)
            if "pg_catalog.pg_constraint" in query:
                return Result(list(self.constraints.items()))
            if "pg_catalog.pg_indexes" in query:
                return Result(list(self.indexes.items()))
            if "pg_get_serial_sequence" in query:
                return Result(self.sequence)
            return Result(self.grants)

    valid = Catalog()
    harness.verify_operation_objects(valid)
    missing = Catalog()
    del missing.constraints["uq_clinical_chat_operation_identity"]
    with pytest.raises(harness.IntegrationSafetyError, match="constraints"):
        harness.verify_operation_objects(missing)
    bad_index = Catalog()
    bad_index.indexes["ix_clinical_chat_operations_conversation_id"] = "wrong"
    with pytest.raises(harness.IntegrationSafetyError, match="indexes"):
        harness.verify_operation_objects(bad_index)
    bad_sequence = Catalog()
    bad_sequence.sequence = "public.other_seq"
    with pytest.raises(harness.IntegrationSafetyError, match="sequence"):
        harness.verify_operation_objects(bad_sequence)
    bad_grants = Catalog()
    bad_grants.grants = (True, True, True, True, False, True)
    with pytest.raises(harness.IntegrationSafetyError, match="privileges"):
        harness.verify_operation_objects(bad_grants)


def test_disposable_harness_requires_installed_operation_revision():
    assert harness.EXPECTED_HEAD == "d3e4f5a6b7c8"
    with pytest.raises(harness.IntegrationSafetyError, match="expected head"):
        harness.verify_identity(IdentityConnection(**{"version_num": ["c0d1e2f3a4b5"]}),
                                make_url(URL), SYSTEM_ID)


def test_required_clinical_objects_fail_closed():
    class EmptyCatalog:
        def execute(self, statement):
            return Result([])

    with pytest.raises(harness.IntegrationSafetyError, match="clinical guards"):
        harness.verify_required_objects(EmptyCatalog())


def test_missing_appointment_index_or_check_definition_fails_closed():
    class Catalog:
        def __init__(self, bad_index=False, bad_check=False):
            self.bad_index, self.bad_check = bad_index, bad_check

        def execute(self, statement):
            query = str(statement)
            if "pg_get_constraintdef" in query:
                value = "wrong" if self.bad_check else "time_slot appointment_date REQUESTED CONFIRMED to_char"
            elif "indexdef" in query:
                value = "wrong" if self.bad_index else "CREATE UNIQUE INDEX ON appointments (doctor_id, appointment_date) WHERE status IN ('REQUESTED', 'CONFIRMED')"
            elif "pg_catalog.pg_constraint" in query:
                value = ["ck_appointments_active_canonical_slot"]
            elif "pg_catalog.pg_indexes" in query:
                value = ["uq_appointments_active_doctor_start"]
            elif "pg_catalog.pg_trigger" in query:
                value = ["users_patient_mrn_guard", "medical_review_revision_validate_insert",
                         "medical_review_revision_immutable_rows", "medical_review_revision_immutable_truncate"]
            else:
                value = ["assign_and_protect_patient_mrn", "validate_medical_review_revision_insert",
                         "reject_medical_review_revision_change"]
            return Result(value)

    harness.verify_required_objects(Catalog())
    with pytest.raises(harness.IntegrationSafetyError, match="slot check"):
        harness.verify_required_objects(Catalog(bad_check=True))
    with pytest.raises(harness.IntegrationSafetyError, match="index definition"):
        harness.verify_required_objects(Catalog(bad_index=True))


def test_missing_appointment_index_or_check_definition_fails_closed():
    class Catalog:
        def __init__(self, bad_index=False, bad_check=False):
            self.bad_index, self.bad_check = bad_index, bad_check

        def execute(self, statement):
            query = str(statement)
            if "pg_get_constraintdef" in query:
                value = "wrong" if self.bad_check else "time_slot appointment_date REQUESTED CONFIRMED to_char"
            elif "indexdef" in query:
                value = "wrong" if self.bad_index else "CREATE UNIQUE INDEX ON appointments (doctor_id, appointment_date) WHERE status IN ('REQUESTED', 'CONFIRMED')"
            elif "pg_catalog.pg_constraint" in query:
                value = ["ck_appointments_active_canonical_slot"]
            elif "pg_catalog.pg_indexes" in query:
                value = ["uq_appointments_active_doctor_start"]
            elif "pg_catalog.pg_trigger" in query:
                value = ["users_patient_mrn_guard", "medical_review_revision_validate_insert",
                         "medical_review_revision_immutable_rows", "medical_review_revision_immutable_truncate"]
            else:
                value = ["assign_and_protect_patient_mrn", "validate_medical_review_revision_insert",
                         "reject_medical_review_revision_change"]
            return Result(value)

    harness.verify_required_objects(Catalog())
    with pytest.raises(harness.IntegrationSafetyError, match="slot check"):
        harness.verify_required_objects(Catalog(bad_check=True))
    with pytest.raises(harness.IntegrationSafetyError, match="index definition"):
        harness.verify_required_objects(Catalog(bad_index=True))


def test_unconfirmed_read_only_snapshot_stops_before_identity(monkeypatch):
    class Connection:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            pass

        def begin(self):
            return nullcontext()

        def execute(self, _statement):
            return Result("off")

    monkeypatch.setattr(harness, "verify_identity", lambda *_args: pytest.fail("identity queried"))
    monkeypatch.setattr(harness, "verify_schema_layout", lambda *_args: pytest.fail("schema queried"))
    monkeypatch.setattr(harness, "fingerprint_rows", lambda *_args: pytest.fail("rows queried"))
    with pytest.raises(harness.IntegrationSafetyError, match="Read-only"):
        harness.read_only_snapshot(SimpleNamespace(connect=Connection), make_url(URL), ("users",), SYSTEM_ID)


def test_nonempty_target_is_rejected():
    with pytest.raises(harness.IntegrationSafetyError, match="contains application rows"):
        harness.require_empty_rows({"users": (1, "hash")})
    harness.require_empty_rows({"users": (0, "hash")})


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
        pass

    def close(self):
        self.closed = True


def mock_scope(monkeypatch, snapshots=None, live_rows=None):
    engine = FakeEngine()
    sessions = []
    observed = iter(snapshots or [{"users": (0, "hash")}, {"users": (0, "hash")}])
    monkeypatch.setattr(harness, "create_engine", lambda *_args, **_kwargs: engine)
    monkeypatch.setattr(harness, "current_metadata", lambda: SimpleNamespace(tables={"users": None}))
    monkeypatch.setattr(harness, "read_only_snapshot", lambda *_args: next(observed))
    monkeypatch.setattr(harness, "verify_identity", lambda *_args: None)
    monkeypatch.setattr(harness, "verify_schema_layout", lambda *_args: None)
    monkeypatch.setattr(harness, "verify_required_objects", lambda *_args: None)
    monkeypatch.setattr(harness, "verify_operation_objects", lambda *_args: None)
    monkeypatch.setattr(harness, "fingerprint_rows", lambda *_args: live_rows or {"users": (0, "hash")})
    monkeypatch.setattr(harness, "block_test_side_effects", nullcontext)
    monkeypatch.setattr(harness.event, "listen", lambda *_args: None)
    monkeypatch.setattr(harness.event, "remove", lambda *_args: None)

    def session_factory(**kwargs):
        session = FakeSession(**kwargs)
        sessions.append(session)
        return session

    monkeypatch.setattr(harness, "Session", session_factory)
    return engine, sessions


def test_offline_guard_failure_never_creates_engine(monkeypatch):
    monkeypatch.setattr(harness, "create_engine", lambda *_a, **_k: pytest.fail("engine created"))
    with pytest.raises(harness.IntegrationSafetyError):
        with harness.orm_rollback_scope({**ENV, "HMS_DISPOSABLE_LAB_TESTS": "0"}):
            pytest.fail("session yielded")


def test_nonempty_snapshot_stops_before_write_connection(monkeypatch):
    engine, sessions = mock_scope(monkeypatch, snapshots=[{"users": (1, "hash")}])
    with pytest.raises(harness.IntegrationSafetyError, match="contains application rows"):
        with harness.orm_rollback_scope(ENV):
            pytest.fail("session yielded")
    assert sessions == [] and engine.connection.outer.rollbacks == 0 and engine.disposed


def test_nonempty_live_target_stops_before_session(monkeypatch):
    engine, sessions = mock_scope(monkeypatch, live_rows={"users": (1, "hash")})
    with pytest.raises(harness.IntegrationSafetyError, match="contains application rows"):
        with harness.orm_rollback_scope(ENV):
            pytest.fail("session yielded")
    assert sessions == [] and engine.connection.outer.rollbacks == 1 and engine.disposed


def test_write_connection_identity_failure_stops_before_session(monkeypatch):
    engine, sessions = mock_scope(monkeypatch)

    def reject_identity(*_args):
        raise harness.IntegrationSafetyError("Wrong connected identity")

    monkeypatch.setattr(harness, "verify_identity", reject_identity)
    with pytest.raises(harness.IntegrationSafetyError, match="Wrong connected identity"):
        with harness.orm_rollback_scope(ENV):
            pytest.fail("session yielded")
    assert sessions == [] and engine.connection.outer.rollbacks == 1 and engine.disposed


def test_savepoint_commit_and_exception_both_rollback_outer_transaction(monkeypatch):
    engine, sessions = mock_scope(monkeypatch)
    with harness.orm_rollback_scope(ENV) as session:
        session.commit()
    assert sessions[0].options["bind"] is engine.connection
    assert sessions[0].options["join_transaction_mode"] == "create_savepoint"
    assert sessions[0].closed and engine.connection.outer.rollbacks == 1 and engine.disposed

    engine, sessions = mock_scope(monkeypatch)
    with pytest.raises(ValueError, match="synthetic"):
        with harness.orm_rollback_scope(ENV):
            raise ValueError("synthetic")
    assert sessions[0].closed and engine.connection.outer.rollbacks == 1 and engine.disposed


def test_changed_rows_or_escaped_outer_transaction_are_detected(monkeypatch):
    engine, _ = mock_scope(monkeypatch, snapshots=[{"users": (0, "before")}, {"users": (1, "after")}])
    with pytest.raises(harness.IntegrationSafetyError, match="rows changed"):
        with harness.orm_rollback_scope(ENV):
            pass
    assert engine.connection.outer.rollbacks == 1

    engine, _ = mock_scope(monkeypatch)
    with pytest.raises(harness.IntegrationSafetyError, match="Outer transaction escaped"):
        with harness.orm_rollback_scope(ENV):
            engine.connection.outer.is_active = False


def test_ddl_and_external_side_effects_are_blocked_without_real_connections():
    with pytest.raises(harness.IntegrationSafetyError):
        harness.reject_schema_write(None, None, "CREATE TABLE public.x (id integer)", None, None, None)
    with harness.block_test_side_effects():
        with pytest.raises(harness.IntegrationSafetyError):
            psycopg.connect("postgresql://synthetic@127.0.0.1/disposable")
        with pytest.raises(harness.IntegrationSafetyError):
            Engine.connect(None)
        with pytest.raises(harness.IntegrationSafetyError):
            Engine.raw_connection(None)
        with pytest.raises(harness.IntegrationSafetyError):
            Pool.connect(None)
        with pytest.raises(harness.IntegrationSafetyError):
            OrmSession()
        with pytest.raises(harness.IntegrationSafetyError):
            smtplib.SMTP("smtp.example.test")
        with pytest.raises(harness.IntegrationSafetyError):
            requests.post("https://api.example.test/")
