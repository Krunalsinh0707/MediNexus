"""Offline safety tests for the guarded QA-010B browser fixture tool."""

from datetime import date, datetime
import json
from pathlib import Path
import sys
import tempfile

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import qa010b_browser_fixture as fixture  # noqa: E402


@pytest.fixture(autouse=True)
def approved_synthetic_acl(monkeypatch):
    monkeypatch.setattr(fixture, "verify_artifact_acl", lambda _path: None)


def environment(tmp_path, **changes):
    passfile = tmp_path / "qa010b.pgpass"
    passfile.touch(exist_ok=True)
    values = {
        "HMS_QA010B_OPT_IN": "1",
        "HMS_QA010B_PROVISION": "1",
        "HMS_QA010B_CLEANUP": "1",
        "HMS_QA010B_APPROVED_ARTIFACT_DIR": str(tmp_path),
        "HMS_DISPOSABLE_LAB_TESTS": "1",
        "PYTHON_DOTENV_DISABLED": "1",
        "HMS_DISPOSABLE_LAB_UPLOAD_ROOT": str(Path(tempfile.gettempdir()) / "medinexus-db002-uploads-qa010b"),
        "HMS_DISPOSABLE_LAB_APPROVED_DATABASE": "medinexus_lab_disposable_test",
        "HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY": "D:/MediNexus-TestDB/db002/pgdata",
        "HMS_DISPOSABLE_LAB_APPROVED_ROLE": "medinexus_db002_test",
        "HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID": fixture.SYSTEM_ID,
        "HMS_DISPOSABLE_LAB_DATABASE_URL": "postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus_lab_disposable_test",
        "PGPASSFILE": str(passfile),
    }
    values.update(changes)
    return values


@pytest.mark.parametrize("change", [
    {"HMS_QA010B_OPT_IN": ""}, {"HMS_QA010B_PROVISION": ""},
    {"PYTHON_DOTENV_DISABLED": ""}, {"HMS_DATABASE_URL": "postgresql://real.invalid/db"},
    {"HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID": "7713911594975124981"},
    {"HMS_DISPOSABLE_LAB_APPROVED_ROLE": "medinexus_db002_admin"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL": "postgresql+psycopg://medinexus_db002_test@127.0.0.1:5432/medinexus_lab_disposable_test"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL": "postgresql+psycopg://medinexus_db002_test@127.0.0.1:15432/medinexus"},
    {"HMS_DISPOSABLE_LAB_DATABASE_URL": "postgresql+psycopg://medinexus_db002_test:synthetic@127.0.0.1:15432/medinexus_lab_disposable_test"},
    {"PGPASSWORD": "synthetic"},
    {"PGPASSFILE": ""},
])
def test_unsafe_environment_rejected_before_connection(tmp_path, change):
    calls = []
    def no_engine(*_args, **_kwargs):
        calls.append(True)
        raise AssertionError("connection attempted")
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.execute("provision", tmp_path, passwords=("synthetic-a", "synthetic-b", "synthetic-d"),
                        environ=environment(tmp_path, **change), engine_factory=no_engine)
    assert not calls


def test_cleanup_requires_separate_opt_in_before_connection(tmp_path):
    with pytest.raises(fixture.IntegrationSafetyError, match="cleanup opt-in"):
        fixture.execute("cleanup", tmp_path, fixture.new_manifest()["run_id"],
                        environ=environment(tmp_path, HMS_QA010B_CLEANUP=""),
                        engine_factory=lambda *_a, **_k: pytest.fail("connected"))


def test_future_date_and_canonical_slot():
    saturday = date(2026, 12, 5)
    manifest = fixture.new_manifest(today=saturday)
    target = date.fromisoformat(manifest["fixture_date"])
    assert target > saturday and target.weekday() < 5
    assert manifest["slot"] == "09:00 AM"


def test_provision_uses_hashing_and_only_minimal_synthetic_rows(monkeypatch):
    from src import auth
    monkeypatch.setattr(auth, "get_password_hash", lambda value: "hash-of-" + value)
    class Capture:
        def __init__(self):
            self.statements = []
        def execute(self, statement):
            self.statements.append((statement.table.name, statement.compile().params))
    connection = Capture()
    fixture.provision_rows(connection, fixture.new_manifest(), ("synthetic-a", "synthetic-b", "synthetic-d"))
    assert [name for name, _ in connection.statements] == [
        "users", "users", "users", "departments", "doctors"
    ]
    assert [params["password_hash"] for _, params in connection.statements[:3]] == [
        "hash-of-synthetic-a", "hash-of-synthetic-b", "hash-of-synthetic-d"
    ]
    assert all(params["email"].endswith("@example.test") for _, params in connection.statements[:3])
    assert connection.statements[-1][1]["availability"] == {"days": "all"}


def test_manifest_allowlist_and_no_sensitive_fields(tmp_path):
    manifest = fixture.new_manifest()
    assert set(manifest) == fixture.MANIFEST_FIELDS
    assert set(manifest["ids"]) == fixture.ID_FIELDS
    path = fixture.manifest_path(tmp_path, manifest["run_id"])
    fixture.save_manifest(path, manifest, create=True)
    assert fixture.load_manifest(path, tmp_path) == manifest
    payload = path.read_text(encoding="utf-8").lower()
    for forbidden in ("password", "token", "hmac", "secret", "clinical_message", "response_json"):
        assert forbidden not in payload
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.validate_manifest({**manifest, "password": "synthetic"})
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.validate_manifest({**manifest, "ids": {**manifest["ids"], "patient_a": 1}})
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.validate_manifest({**manifest, "ids": {**manifest["ids"], "patient_a": 1_600_000_000}})
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.validate_manifest({**manifest, "system_id": "0"})
    path.write_text(json.dumps({**manifest, "token": "synthetic"}), encoding="utf-8")
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.load_manifest(path, tmp_path)


def test_artifact_directory_must_be_explicit_and_outside_source(tmp_path):
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.approved_artifact_directory(tmp_path, {})
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.approved_artifact_directory(fixture.PROJECT_ROOT, {
            "HMS_QA010B_APPROVED_ARTIFACT_DIR": str(fixture.PROJECT_ROOT)
        })
    assert fixture.approved_artifact_directory(tmp_path, environment(tmp_path)) == tmp_path.resolve()


def test_acl_parser_rejects_broad_or_unknown_principals():
    path = Path("D:/MediNexus-TestDB/db002/private-qa010b")
    safe = (f"{path} KRUNALSINH-PC\\morik:(F)\n"
            "  NT AUTHORITY\\SYSTEM:(I)(F)\n  BUILTIN\\Administrators:(I)(F)\n")
    fixture.validate_acl_output(safe, path, "KRUNALSINH-PC\\morik")
    with pytest.raises(fixture.IntegrationSafetyError, match="unapproved principal"):
        fixture.validate_acl_output(safe + "  BUILTIN\\Users:(I)(RX)\n", path, "KRUNALSINH-PC\\morik")


class RowsConnection:
    def __init__(self, rows=None):
        self.rows = rows or {}
        self.deletes = []
        self.delete_sql = []

    def execute(self, statement, params=None):
        sql = str(statement)
        if sql.startswith("DELETE FROM"):
            self.deletes.append((sql.split('"')[1], params["ids"]))
            self.delete_sql.append(sql)
            return None
        if sql.startswith("SELECT count(*) FROM"):
            table = sql.split('"')[1]
            return Scalar(len(self.rows.get(table, [])))
        if sql.startswith("SELECT ") and "FROM public." in sql:
            table = sql.split('"')[1]
            return Result(self.rows.get(table, []))
        if "pg_catalog.pg_roles" in sql:
            return Result([(False,) * 7])
        raise AssertionError(sql)


class Scalar:
    def __init__(self, value):
        self.value = value
    def scalar_one(self):
        return self.value


class Result:
    def __init__(self, values):
        self.values = values
    def all(self):
        return self.values
    def one(self):
        return self.values[0]


def owned_rows(manifest):
    ids = manifest["ids"]
    labels = fixture._fixture_labels(manifest)
    return {
        "users": [(ids["patient_a"], labels["emails"][0], "patient"),
                  (ids["patient_b"], labels["emails"][1], "patient"),
                  (ids["doctor_user"], labels["emails"][2], "doctor")],
        "departments": [(ids["department"], labels["department_name"], labels["department_code"])],
        "doctors": [(ids["doctor"], ids["doctor_user"], ids["department"])],
        "clinical_conversations": [(91, ids["patient_a"])],
        "clinical_messages": [(92, 91, ids["patient_a"], "patient"), (93, 91, None, "assistant")],
        "clinical_chat_operations": [(94, ids["patient_a"], 91, "patient_message")],
        "clinical_events": [(95, 91, ids["patient_a"])],
        "appointments": [(96, ids["patient_a"], ids["doctor"], ids["department"],
                          datetime(2027, 1, 4, 9), "09:00 AM", "REQUESTED")],
        "notifications": [(97, ids["doctor_user"])],
        "audit_logs": [(98, ids["patient_a"])],
    }


def test_ownership_and_foreign_key_safe_cleanup_order():
    manifest = fixture.new_manifest()
    connection = RowsConnection(owned_rows(manifest))
    snapshot = fixture.owned_snapshot(connection, manifest)
    assert snapshot["counts"]["clinical_chat_operations"] == 1
    assert snapshot["ids"]["clinical_messages"] == [92, 93]
    assert snapshot["records"]["appointments"][0]["status"] == "REQUESTED"
    assert snapshot["records"]["operations"][0]["operation_type"] == "patient_message"
    fixture.cleanup_rows(connection, snapshot)
    assert [table for table, _ in connection.deletes] == [
        "clinical_chat_operations", "clinical_events", "clinical_messages",
        "clinical_conversations", "appointments", "notifications", "audit_logs",
        "doctors", "departments", "users",
    ]
    assert all("WHERE id = ANY(:ids)" in sql for sql in connection.delete_sql)
    assert all(ids for _, ids in connection.deletes)


@pytest.mark.parametrize("table,extra", [
    ("users", (999, "other@example.test", "patient")),
    ("clinical_conversations", (777, 999)),
    ("clinical_chat_operations", (777, 999, 91)),
    ("appointments", (777, 999, 1, None)),
    ("clinical_messages", (777, 888, None)),
    ("notifications", (777, 999)),
    ("audit_logs", (777, None)),
    ("medical_reports", (777,)),
])
def test_cleanup_rejects_unrelated_rows(table, extra):
    manifest = fixture.new_manifest()
    rows = owned_rows(manifest)
    rows.setdefault(table, []).append(extra)
    connection = RowsConnection(rows)
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.owned_snapshot(connection, manifest)
    assert not connection.deletes


@pytest.mark.parametrize("flags", [
    (True, False, False, False, False, 0, False),
    (False, False, False, False, False, 1, False),
    (False, False, False, False, False, 0, True),
])
def test_elevated_role_rejected(flags):
    class Elevated(RowsConnection):
        def execute(self, statement, params=None):
            if "pg_catalog.pg_roles" in str(statement):
                return Result([flags])
            return super().execute(statement, params)
    with pytest.raises(fixture.IntegrationSafetyError, match="elevated"):
        fixture.verify_restricted_role(Elevated())


@pytest.mark.parametrize("failed_guard", ["verify_identity", "verify_schema_layout"])
def test_wrong_identity_or_schema_stops_before_rows(monkeypatch, failed_guard):
    seen = []
    if failed_guard == "verify_schema_layout":
        monkeypatch.setattr(fixture, "verify_identity", lambda *_a, **_k: None)
        monkeypatch.setattr(fixture, "verify_restricted_role", lambda *_a, **_k: None)
    monkeypatch.setattr(fixture, failed_guard, lambda *_a, **_k: (_ for _ in ()).throw(
        fixture.IntegrationSafetyError("guard failed")))
    monkeypatch.setattr(fixture, "provision_rows", lambda *_a, **_k: seen.append(True))
    with pytest.raises(fixture.IntegrationSafetyError):
        fixture.guard_connection(RowsConnection(), object())
    assert not seen


class FakeTransaction:
    def __init__(self):
        self.committed = False
        self.rolled_back = False
    def __enter__(self):
        return self
    def __exit__(self, kind, _value, _traceback):
        if kind:
            self.rolled_back = True
        else:
            self.committed = True


class FakeWriteConnection:
    def __init__(self):
        self.transaction = FakeTransaction()
    def __enter__(self):
        return self
    def __exit__(self, *_args):
        pass
    def begin(self):
        return self.transaction
    def execute(self, *_args, **_kwargs):
        return None


class FakeEngine:
    def __init__(self):
        self.connection = FakeWriteConnection()
        self.disposed = False
    def connect(self):
        return self.connection
    def dispose(self):
        self.disposed = True


def _mock_execution_guards(monkeypatch):
    monkeypatch.setattr(fixture, "read_only_snapshot", lambda *_a, **_k: {})
    monkeypatch.setattr(fixture, "guard_connection", lambda *_a, **_k: None)
    monkeypatch.setattr(fixture, "lock_application_tables", lambda *_a, **_k: None)
    monkeypatch.setattr(fixture, "_all_counts", lambda *_a, **_k: {})


def test_provision_failure_rolls_back_and_leaves_recoverable_manifest(monkeypatch, tmp_path):
    _mock_execution_guards(monkeypatch)
    engine = FakeEngine()
    def fail(*_args):
        raise RuntimeError("synthetic write failure")
    monkeypatch.setattr(fixture, "provision_rows", fail)
    run_id = fixture.new_manifest()["run_id"]
    with pytest.raises(RuntimeError, match="synthetic write failure"):
        fixture.execute("provision", tmp_path, run_id,
                        passwords=("synthetic-a", "synthetic-b", "synthetic-d"),
                        environ=environment(tmp_path), engine_factory=lambda *_a, **_k: engine)
    assert engine.connection.transaction.rolled_back and not engine.connection.transaction.committed
    assert engine.disposed
    assert fixture.load_manifest(fixture.manifest_path(tmp_path, run_id), tmp_path)["state"] == "prepared"


def test_cleanup_failure_rolls_back_without_marking_clean(monkeypatch, tmp_path):
    _mock_execution_guards(monkeypatch)
    engine = FakeEngine()
    manifest = fixture.new_manifest()
    manifest["state"] = "committed"
    path = fixture.manifest_path(tmp_path, manifest["run_id"])
    fixture.save_manifest(path, manifest, create=True)
    monkeypatch.setattr(fixture, "owned_snapshot", lambda *_a, **_k: {"counts": {}, "ids": {}})
    monkeypatch.setattr(fixture, "cleanup_rows", lambda *_a, **_k: (_ for _ in ()).throw(
        RuntimeError("synthetic cleanup failure")))
    with pytest.raises(RuntimeError, match="synthetic cleanup failure"):
        fixture.execute("cleanup", tmp_path, manifest["run_id"],
                        environ=environment(tmp_path), engine_factory=lambda *_a, **_k: engine)
    assert engine.connection.transaction.rolled_back and engine.disposed
    assert fixture.load_manifest(path, tmp_path)["state"] == "committed"


def test_prepared_manifest_can_be_verified_for_ambiguous_commit(monkeypatch, tmp_path):
    _mock_execution_guards(monkeypatch)
    engine = FakeEngine()
    manifest = fixture.new_manifest()
    fixture.save_manifest(fixture.manifest_path(tmp_path, manifest["run_id"]), manifest, create=True)
    monkeypatch.setattr(fixture, "owned_snapshot", lambda *_a, **_k: {"counts": {}, "ids": {}})
    result = fixture.execute("verify", tmp_path, manifest["run_id"],
                             environ=environment(tmp_path), engine_factory=lambda *_a, **_k: engine)
    assert result["manifest_state"] == "prepared"
    assert result["run_id"] == manifest["run_id"]
    assert engine.connection.transaction.committed and engine.disposed


def test_unexpected_preexisting_rows_reject_provision_before_write(monkeypatch, tmp_path):
    _mock_execution_guards(monkeypatch)
    engine = FakeEngine()
    monkeypatch.setattr(fixture, "read_only_snapshot", lambda *_a, **_k: {"users": (1, "synthetic")})
    monkeypatch.setattr(fixture, "provision_rows", lambda *_a, **_k: pytest.fail("mutated"))
    with pytest.raises(fixture.IntegrationSafetyError, match="application rows"):
        fixture.execute("provision", tmp_path,
                        passwords=("synthetic-a", "synthetic-b", "synthetic-d"),
                        environ=environment(tmp_path), engine_factory=lambda *_a, **_k: engine)
    assert engine.disposed
    assert not engine.connection.transaction.committed
