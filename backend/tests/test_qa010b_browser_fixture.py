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
        "doctors": [(ids["doctor"], ids["doctor_user"], ids["department"], "Active", {"days": "all"})],
        "clinical_conversations": [(91, ids["patient_a"])],
        "clinical_messages": [(92, 91, ids["patient_a"], "patient"), (93, 91, None, "assistant")],
        "clinical_chat_operations": [(94, ids["patient_a"], 91, "patient_message")],
        "clinical_events": [(95, 91, ids["patient_a"])],
        "appointments": [(96, ids["patient_a"], ids["doctor"], ids["department"],
                          datetime(2027, 1, 4, 9), "09:00 AM", "REQUESTED")],
        "notifications": [(97, ids["doctor_user"], "APPOINTMENT", "Appointment Cancelled")],
        "audit_logs": [(98, ids["patient_a"], "appointment_cancelled", {"appointment_id": 96})],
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
    ("appointments", (777, 999, 1, None, datetime(2027, 1, 4, 9), "09:00 AM", "REQUESTED")),
    ("clinical_messages", (777, 888, None)),
    ("notifications", (777, 999, "APPOINTMENT", "Appointment Cancelled")),
    ("audit_logs", (777, None, "appointment_cancelled", {})),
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


def appointment_rows(manifest):
    ids = manifest["ids"]
    labels = fixture._fixture_labels(manifest)
    rows = owned_rows(manifest)
    rows["users"].append((ids["doctor_2_user"], labels["emails"][3], "doctor"))
    rows["doctors"].append((ids["doctor_2"], ids["doctor_2_user"], ids["department"],
                            "Inactive", {"days": "all"}))
    rows["appointments"] = []
    for name, (day, slot) in fixture.appointment_slots(manifest).items():
        if name == "available":
            continue
        clock = datetime.strptime(slot, "%I:%M %p").time()
        rows["appointments"].append((
            ids[name], ids["patient_b"] if name == "foreign_app" else ids["patient_a"],
            ids["doctor_2"] if name == "restricted_app" else ids["doctor"],
            ids["department"], datetime.combine(day, clock), slot,
            "CONFIRMED" if name == "confirmed_app" else "CANCELLED" if name == "cancelled_app" else "REQUESTED",
        ))
    marker = manifest["run_id"].replace("-", "")
    rows["encounters"] = [(ids["encounter"], ids["patient_a"], ids["linked_app"],
                           ids["doctor"], ids["department"], ids["doctor_user"],
                           f"qa010b-{marker}", marker * 2, "CHECKED_IN")]
    rows["audit_logs"] = [(98, ids["patient_a"], "appointment_cancelled",
                           {"appointment_id": ids["cancel_app"], "private": "do not print"})]
    return rows


def test_appointment_profile_manifest_and_canonical_distinct_slots():
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    assert manifest["version"] == 2 and manifest["profile"] == "appointments"
    assert len(set(manifest["ids"].values())) == len(manifest["ids"])
    slots = fixture.appointment_slots(manifest)
    assert len(set(slots.values())) == len(slots)
    assert all(day.weekday() < 5 for day, _ in slots.values())
    assert all(day > date.today() for day, _ in slots.values())
    assert fixture.new_manifest()["version"] == 1
    assert "profile" not in fixture.new_manifest()
    for bad in ({**manifest, "version": 1}, {**manifest, "profile": "clinical_chat"},
                {**manifest, "ids": {**manifest["ids"], "doctor_2": 1}},
                {**manifest, "slot": "9am"}):
        with pytest.raises(fixture.IntegrationSafetyError):
            fixture.validate_manifest(bad)


def test_appointment_profile_provisions_exact_relationships(monkeypatch):
    from src import auth
    monkeypatch.setattr(auth, "get_password_hash", lambda value: "hash-" + value)
    class Capture:
        def __init__(self):
            self.rows = []
        def execute(self, statement):
            self.rows.append((statement.table.name, statement.compile().params))
    capture = Capture()
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    ids = manifest["ids"]
    fixture.provision_rows(capture, manifest, ("synthetic-a", "synthetic-b", "synthetic-d", "synthetic-e"))
    assert [table for table, _ in capture.rows].count("appointments") == 7
    assert [table for table, _ in capture.rows].count("encounters") == 1
    users = [row for table, row in capture.rows if table == "users"]
    doctors = [row for table, row in capture.rows if table == "doctors"]
    apps = {row["id"]: row for table, row in capture.rows if table == "appointments"}
    encounter = next(row for table, row in capture.rows if table == "encounters")
    assert len(users) == 4 and all(row["password_hash"].startswith("hash-") for row in users)
    assert doctors[1]["status"] == "Inactive" and doctors[1]["user_id"] == ids["doctor_2_user"]
    assert apps[ids["foreign_app"]]["patient_id"] == ids["patient_b"]
    assert apps[ids["restricted_app"]]["doctor_id"] == ids["doctor_2"]
    assert apps[ids["confirmed_app"]]["status"] == "CONFIRMED"
    assert encounter["appointment_id"] == ids["linked_app"]
    assert encounter["patient_id"] == apps[ids["linked_app"]]["patient_id"]


def test_appointment_snapshot_redacts_side_effects_and_cleans_encounter_first():
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    connection = RowsConnection(appointment_rows(manifest))
    snapshot = fixture.owned_snapshot(connection, manifest)
    assert snapshot["records"]["encounters"][0]["appointment_id"] == manifest["ids"]["linked_app"]
    assert snapshot["records"]["notifications"][0]["event"] == "Appointment Cancelled"
    assert snapshot["records"]["audit_logs"][0]["appointment_id"] == manifest["ids"]["cancel_app"]
    assert "private" not in str(snapshot)
    fixture.cleanup_rows(connection, snapshot)
    order = [table for table, _ in connection.deletes]
    assert order.index("encounters") < order.index("appointments") < order.index("doctors")


def test_foreign_fixture_patient_cannot_be_reassigned_to_patient_a():
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    rows = appointment_rows(manifest)
    foreign_id = manifest["ids"]["foreign_app"]
    rows["appointments"] = [
        (row[0], manifest["ids"]["patient_a"], *row[2:]) if row[0] == foreign_id else row
        for row in rows["appointments"]
    ]
    with pytest.raises(fixture.IntegrationSafetyError, match="Seed appointment relationships"):
        fixture.owned_snapshot(RowsConnection(rows), manifest)


@pytest.mark.parametrize("index,value", [(0, 1), (1, 1), (2, 1), (3, 1),
                                           (4, 1), (5, 1), (6, "other"), (7, "other")])
def test_unowned_encounter_rejected_before_delete(index, value):
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    rows = appointment_rows(manifest)
    encounter = list(rows["encounters"][0])
    encounter[index] = value
    rows["encounters"][0] = tuple(encounter)
    connection = RowsConnection(rows)
    with pytest.raises(fixture.IntegrationSafetyError, match="Encounter ownership"):
        fixture.owned_snapshot(connection, manifest)
    assert not connection.deletes


def test_unauthorized_verification_field_rejected_before_connection(tmp_path):
    with pytest.raises(fixture.IntegrationSafetyError, match="verification field"):
        fixture.execute("verify", tmp_path, fixture.new_manifest()["run_id"],
                        verify_fields=["notification_body"], environ=environment(tmp_path),
                        engine_factory=lambda *_a, **_k: pytest.fail("connected"))


def test_profile_mismatch_rejected_before_connection(tmp_path):
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    fixture.save_manifest(fixture.manifest_path(tmp_path, manifest["run_id"]), manifest, create=True)
    with pytest.raises(fixture.IntegrationSafetyError, match="profile and manifest"):
        fixture.execute("verify", tmp_path, manifest["run_id"],
                        environ=environment(tmp_path),
                        engine_factory=lambda *_a, **_k: pytest.fail("connected"))


def test_unowned_encounter_rolls_back_cleanup_before_deletes(monkeypatch, tmp_path):
    _mock_execution_guards(monkeypatch)
    manifest = fixture.new_manifest(profile=fixture.APPOINTMENT_PROFILE)
    manifest["state"] = "committed"
    path = fixture.manifest_path(tmp_path, manifest["run_id"])
    fixture.save_manifest(path, manifest, create=True)
    rows = appointment_rows(manifest)
    bad = list(rows["encounters"][0])
    bad[2] = 999
    rows["encounters"][0] = tuple(bad)
    connection = RowsConnection(rows)
    engine = FakeEngine()
    actual_owned_snapshot = fixture.owned_snapshot
    monkeypatch.setattr(fixture, "_all_counts", lambda _conn:
                        {table: len(rows.get(table, [])) for table in fixture.TABLES})
    monkeypatch.setattr(fixture, "owned_snapshot", lambda _conn, _manifest, **_kw:
                        actual_owned_snapshot(connection, _manifest, **_kw))
    with pytest.raises(fixture.IntegrationSafetyError, match="Encounter ownership"):
        fixture.execute("cleanup", tmp_path, manifest["run_id"], profile=fixture.APPOINTMENT_PROFILE,
                        environ=environment(tmp_path), engine_factory=lambda *_a, **_k: engine)
    assert engine.connection.transaction.rolled_back
    assert not connection.deletes
    assert fixture.load_manifest(path, tmp_path)["state"] == "committed"
