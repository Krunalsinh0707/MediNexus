"""Offline Linux/Windows safety regression; all identifiers below are synthetic."""

import copy
import json
import os
from pathlib import Path
from types import SimpleNamespace
import sys

import pytest
from sqlalchemy.engine import make_url

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import disposable_lab_harness as harness
import linux_disposable_target as linux
import protected_artifacts as protection
import qa010b_browser_fixture as fixture
import linux_disposable_fixture as runner

Error = harness.IntegrationSafetyError


@pytest.fixture
def profile(tmp_path):
    tmp_path.chmod(0o700)
    secret = tmp_path / "postgres-secret"
    secret.write_text("synthetic-only-not-a-real-password")
    secret.chmod(0o600)
    return {
        "version": 1, "system_id": "1234567890123456789", "server_version_num": 180007,
        "host_port": 25432, "server_port": 5432, "server_address": "172.25.0.2",
        "database": linux.DATABASE, "owner_role": linux.OWNER_ROLE,
        "test_role": linux.TEST_ROLE, "admin_role": linux.ADMIN_ROLE,
        "data_directory": "/var/lib/postgresql/18/docker", "container_id": "a" * 64,
        "container_name": "medinexus-disposable-unit", "image_id": "sha256:" + "b" * 64,
        "volume_name": "medinexus-disposable-unit-data", "volume_destination": "/var/lib/postgresql",
        "network_name": "medinexus-disposable-unit-net", "network_id": "c" * 64,
        "secret_file": str(secret),
    }


def environment(tmp_path, p):
    approval = tmp_path / "approval.json"
    approval.write_text(json.dumps(p)); approval.chmod(0o600)
    passfile = tmp_path / "test.pgpass"
    passfile.write_text("synthetic-only"); passfile.chmod(0o600)
    uploads = tmp_path / "medinexus-db002-uploads-unit"
    uploads.mkdir(mode=0o700, exist_ok=True)
    return {
        "HMS_DISPOSABLE_LAB_PROFILE": "linux_docker", "HMS_LINUX_DISPOSABLE_APPROVED": "1",
        "HMS_LINUX_DISPOSABLE_PROFILE_FILE": str(approval), "HMS_DISPOSABLE_LAB_TESTS": "1",
        "PYTHON_DOTENV_DISABLED": "1", "HMS_DISPOSABLE_LAB_APPROVED_DATABASE": linux.DATABASE,
        "HMS_DISPOSABLE_LAB_APPROVED_DATA_DIRECTORY": p["data_directory"],
        "HMS_DISPOSABLE_LAB_APPROVED_ROLE": linux.TEST_ROLE,
        "HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID": p["system_id"],
        "HMS_DISPOSABLE_LAB_UPLOAD_ROOT": str(uploads),
        "HMS_DISPOSABLE_LAB_DATABASE_URL": f"postgresql+psycopg://{linux.TEST_ROLE}@127.0.0.1:25432/{linux.DATABASE}",
        "PGPASSFILE": str(passfile), "HMS_QA010B_OPT_IN": "1", "HMS_QA010B_PROVISION": "1",
        "HMS_QA010B_CLEANUP": "1", "HMS_QA010B_APPROVED_ARTIFACT_DIR": str(tmp_path),
    }


def container(p):
    binding = {"5432/tcp": [{"HostIp": "127.0.0.1", "HostPort": str(p["host_port"])}]}
    return {
        "Id": p["container_id"], "Name": "/" + p["container_name"], "Image": p["image_id"],
        "State": {"Running": True},
        "HostConfig": {"NetworkMode": p["network_name"], "Privileged": False, "PortBindings": binding},
        "NetworkSettings": {"Ports": binding, "Networks": {p["network_name"]: {
            "NetworkID": p["network_id"], "IPAddress": p["server_address"]}}},
        "Mounts": [
            {"Type": "volume", "Name": p["volume_name"], "Source": "/synthetic/disposable-volume",
             "Destination": p["volume_destination"], "RW": True},
            {"Type": "bind", "Source": p["secret_file"],
             "Destination": "/run/secrets/medinexus-postgres-password", "RW": False},
        ],
        "Config": {"Env": ["PGDATA=" + p["data_directory"], "POSTGRES_USER=" + linux.ADMIN_ROLE,
                             "POSTGRES_PASSWORD_FILE=/run/secrets/medinexus-postgres-password"]},
    }


def mock_docker(monkeypatch, p, target=None, app=None):
    target = target or container(p)
    app = app or {"Id": "d" * 64, "Mounts": [{"Name": "cloud-data", "Source": "/synthetic/cloud-volume"}]}
    monkeypatch.setattr(linux, "inspect_container", lambda name: app if name == "medinexus-cloud-db" else target)
    monkeypatch.setattr(linux, "inspect_volume", lambda name: {
        "Name": name, "Driver": "local", "Scope": "local", "Options": None,
        "Mountpoint": "/synthetic/disposable-volume",
    })


def test_real_linux_private_paths(profile, tmp_path):
    assert protection.verify_linux_path(tmp_path) == tmp_path
    assert protection.read_protected_text(profile["secret_file"]) == "synthetic-only-not-a-real-password"


@pytest.mark.parametrize("mode", [0o644, 0o666, 0o400, 0o700, 0o4600])
def test_credential_permissions_fail_closed(profile, mode):
    path = Path(profile["secret_file"]); path.chmod(mode)
    with pytest.raises(Error): protection.verify_linux_path(path)


def test_symlinks_hardlinks_parent_permissions_and_types(profile, tmp_path):
    link = tmp_path / "link"; link.symlink_to(profile["secret_file"])
    with pytest.raises(Error): protection.verify_linux_path(link)
    linked_parent = tmp_path / "linked-parent"; linked_parent.symlink_to(tmp_path, target_is_directory=True)
    with pytest.raises(Error): protection.verify_linux_path(linked_parent / "postgres-secret")
    hard = tmp_path / "hard"; os.link(profile["secret_file"], hard)
    with pytest.raises(Error): protection.verify_linux_path(hard)
    hard.unlink()
    fifo = tmp_path / "fifo"; os.mkfifo(fifo, 0o600)
    with pytest.raises(Error): protection.verify_linux_path(fifo)
    tmp_path.chmod(0o777)
    with pytest.raises(Error): protection.verify_linux_path(profile["secret_file"])


def test_wrong_owner_and_unverifiable_acl_fail_closed(profile, monkeypatch):
    original = Path.lstat
    def wrong_owner(path):
        info = original(path)
        if str(path) == profile["secret_file"]:
            return SimpleNamespace(st_mode=info.st_mode, st_uid=os.geteuid()+100, st_nlink=1)
        return info
    monkeypatch.setattr(Path, "lstat", wrong_owner)
    with pytest.raises(Error): protection.verify_linux_path(profile["secret_file"])
    monkeypatch.setattr(Path, "lstat", original)
    monkeypatch.setattr(os, "listxattr", lambda _p: ["system.posix_acl_access"])
    with pytest.raises(Error): protection.verify_linux_path(profile["secret_file"])


def test_platform_and_missing_path_fail_closed(profile, monkeypatch):
    with pytest.raises(Error): protection.verify_linux_path("/nonexistent/cloud004-credential")
    monkeypatch.setattr(protection.sys, "platform", "darwin")
    with pytest.raises(Error): protection.verify_linux_path(profile["secret_file"])


@pytest.mark.parametrize("field,value", [
    ("database", "medinexus_cloud"), ("host_port", 15432), ("server_port", 15432),
    ("owner_role", "postgres"), ("test_role", "postgres"), ("system_id", ""),
    ("server_version_num", 170007), ("container_name", "medinexus-cloud-db"),
    ("container_id", "short"), ("volume_name", "cloud-data"),
    ("data_directory", "/var/lib/postgresql/../cloud"),
    ("server_address", "0.0.0.0"), ("network_id", ""),
])
def test_profile_rejects_unapproved_targets(profile, field, value):
    changed = {**profile, field: value}
    with pytest.raises(Error): linux.validate_profile(changed)


def test_profile_requires_explicit_evidence(profile, tmp_path, monkeypatch):
    values = environment(tmp_path, profile)
    assert linux.load_profile(values) == profile
    for change in [{"HMS_LINUX_DISPOSABLE_APPROVED": ""},
                   {"HMS_LINUX_DISPOSABLE_PROFILE_FILE": ""},
                   {"HMS_DISPOSABLE_LAB_PROFILE": "anything"}]:
        with pytest.raises(Error): linux.load_profile({**values, **change})
    assert linux.load_profile({}) is None


@pytest.mark.parametrize("change", ["id", "image", "public_port", "network", "shared_volume", "secret", "extra_mount", "password", "stopped"])
def test_container_isolation_rejects_mismatches(profile, monkeypatch, change):
    target = container(profile)
    if change == "id": target["Id"] = "d" * 64
    if change == "image": target["Image"] = "sha256:" + "e" * 64
    if change == "public_port": target["HostConfig"]["PortBindings"]["5432/tcp"][0]["HostIp"] = "0.0.0.0"
    if change == "network": target["NetworkSettings"]["Networks"][profile["network_name"]]["NetworkID"] = "e" * 64
    if change == "shared_volume": target["Mounts"][0]["Source"] = "/synthetic/cloud-volume"
    if change == "secret": target["Mounts"][1]["RW"] = True
    if change == "extra_mount": target["Mounts"].append(copy.deepcopy(target["Mounts"][0]))
    if change == "password": target["Config"]["Env"].append("POSTGRES_PASSWORD=synthetic")
    if change == "stopped": target["State"]["Running"] = False
    mock_docker(monkeypatch, profile, target)
    with pytest.raises(Error): linux.verify_container(profile)


def test_target_optins_and_application_database_rejected_before_engine(profile, tmp_path, monkeypatch):
    mock_docker(monkeypatch, profile)
    values = environment(tmp_path, profile)
    assert harness.require_target(values).port == 25432
    for change in [{"HMS_DISPOSABLE_LAB_TESTS": "0"}, {"HMS_QA010B_CLEANUP": ""},
                   {"HMS_DATABASE_URL": "must-not-be-used"}, {"PGOPTIONS": "untrusted"},
                   {"HMS_DISPOSABLE_LAB_DATABASE_URL": "postgresql+psycopg://postgres@127.0.0.1:15432/medinexus_cloud"}]:
        with pytest.raises(Error):
            fixture.execute("cleanup", tmp_path, "00000000-0000-4000-8000-000000000000",
                            environ={**values, **change}, engine_factory=lambda *_a, **_k: pytest.fail("engine created"))


class Result:
    def __init__(self, value): self.value = value
    def one(self): return self.value
    def all(self): return self.value
    def scalar_one(self): return self.value


class Database:
    def __init__(self, p):
        self.p = p
        self.identity = (p["database"], p["test_role"], p["server_address"], 5432, "180007", p["system_id"])
        self.directory = p["data_directory"]
        self.owner = p["owner_role"]
        self.roles = [(linux.OWNER_ROLE, False, False, False, False, False, 0),
                      (linux.TEST_ROLE, False, False, False, False, False, 0)]
        self.helper = [(linux.ADMIN_ROLE, True, ["search_path=pg_catalog"],
                        "SELECT pg_catalog.current_setting('data_directory')", 0, "sql", linux.ADMIN_ROLE, 0, False, False)]
        self.queries = []
    def execute(self, statement):
        sql = str(statement); self.queries.append(sql)
        if "pg_control_system" in sql: return Result(self.identity)
        if "SELECT db002_identity" in sql: return Result(self.directory)
        if "pg_database" in sql: return Result(self.owner)
        if "pg_roles r" in sql: return Result(self.roles)
        if "pg_proc p" in sql: return Result(self.helper)
        if "has_schema_privilege" in sql: return Result(False)
        if "current_schema" in sql: return Result("public")
        if "alembic_version" in sql: return SimpleNamespace(scalars=lambda: Result([harness.EXPECTED_HEAD]))
        pytest.fail("unexpected SQL")


def test_connected_linux_identity_and_schema(profile, tmp_path, monkeypatch):
    mock_docker(monkeypatch, profile)
    url = harness.require_target(environment(tmp_path, profile))
    db = Database(profile)
    harness.verify_identity(db, url, profile["system_id"], target=profile)
    for index, value in [(0, "medinexus_cloud"), (2, "172.25.0.3"), (3, 15432), (4, "180006"), (5, "9"*19)]:
        bad = Database(profile); identity = list(bad.identity); identity[index] = value; bad.identity = tuple(identity)
        with pytest.raises(Error): harness.verify_identity(bad, url, profile["system_id"], target=profile)
        assert not any("alembic_version" in q for q in bad.queries)
    for field, value in [("directory", profile["data_directory"].upper()), ("owner", "postgres"), ("roles", []), ("helper", [])]:
        bad = Database(profile); setattr(bad, field, value)
        with pytest.raises(Error): harness.verify_identity(bad, url, profile["system_id"], target=profile)


def test_linux_manifest_binds_cleanup_to_full_profile(profile, tmp_path):
    manifest = fixture.new_manifest(profile="appointments", target=profile)
    path = fixture.manifest_path(tmp_path, manifest["run_id"])
    fixture.save_manifest(path, manifest, create=True, target=profile)
    assert path.stat().st_mode & 0o777 == 0o600
    assert fixture.load_manifest(path, tmp_path, target=profile) == manifest
    with pytest.raises(Error): fixture.load_manifest(path, tmp_path, target={**profile, "container_id": "f"*64})
    with pytest.raises(Error): fixture.validate_manifest(manifest)
    assert fixture.new_manifest()["system_id"] == fixture.SYSTEM_ID


def test_windows_acl_logic_preserved_and_unsupported_fails(monkeypatch):
    fixture.validate_acl_output("C:/private OPERATOR:(F)", "C:/private", "OPERATOR")
    with pytest.raises(Error): fixture.validate_acl_output("C:/private Everyone:(F)", "C:/private", "OPERATOR")
    monkeypatch.setattr(fixture.sys, "platform", "darwin")
    with pytest.raises(Error): fixture.verify_artifact_acl(Path("/unsupported"))


def test_phase_authorization_memory_and_no_automatic_followup(monkeypatch, tmp_path, profile):
    kwargs = dict(authorize="provision", approval_file=tmp_path/"approval.json",
                  passfile=tmp_path/"test.pgpass", artifact_dir=tmp_path, upload_root=tmp_path)
    environment(tmp_path, profile)
    monkeypatch.setattr(runner, "available_memory_mib", lambda: 100)
    with pytest.raises(Error): runner.run_phase("provision", **kwargs)
    with pytest.raises(Error): runner.run_phase("cleanup", **kwargs)
    monkeypatch.setattr(runner, "available_memory_mib", lambda: 4096)
    calls = []
    def uncertain(*args, **kw):
        calls.append(args[0])
        assert "HMS_DATABASE_URL" not in os.environ and "PGPASSWORD" not in os.environ
        assert os.environ["HMS_QA010B_PROVISION"] == "1"
        assert "HMS_QA010B_CLEANUP" not in os.environ
        raise RuntimeError("synthetic uncertain commit")
    monkeypatch.setattr(runner.fixture, "execute", uncertain)
    monkeypatch.setenv("HMS_DATABASE_URL", "must-not-leak")
    monkeypatch.setenv("PGPASSWORD", "must-not-leak")
    with pytest.raises(RuntimeError): runner.run_phase("provision", **kwargs)
    assert calls == ["provision"]
    assert os.environ["PGPASSWORD"] == "must-not-leak"


def test_cli_errors_are_redacted_without_retries(monkeypatch, capsys):
    monkeypatch.setattr(runner, "run_phase", lambda *_a, **_k: (_ for _ in ()).throw(RuntimeError("synthetic-sentinel-secret")))
    args = ["provision", "--authorize", "provision", "--approval-file", "/private/a", "--passfile", "/private/p",
            "--artifact-dir", "/private/artifacts", "--upload-root", "/tmp/medinexus-db002-uploads-unit"]
    assert runner.main(args) == 1
    output = capsys.readouterr()
    assert "synthetic-sentinel-secret" not in output.err + output.out
    assert json.loads(output.err)["retry_safe"] is False


def test_cli_parser_does_not_echo_unknown_credentials(capsys):
    with pytest.raises(SystemExit) as error:
        runner.main(["--synthetic-sentinel-secret"])
    assert error.value.code == 2
    assert "synthetic-sentinel-secret" not in capsys.readouterr().err


@pytest.mark.parametrize("stage", ["success", "rows_failure", "commit_uncertain"])
def test_linux_fixture_provision_and_uncertain_commit_safe_stop(profile, tmp_path, monkeypatch, stage):
    from test_qa010b_browser_fixture import FakeEngine, FakeTransaction
    mock_docker(monkeypatch, profile)
    values = environment(tmp_path, profile)
    engine = FakeEngine(); calls = []
    monkeypatch.setattr(fixture, "read_only_snapshot", lambda *_a, **kw: calls.append(("independent", kw["target"])) or {})
    monkeypatch.setattr(fixture, "guard_connection", lambda *_a, **kw: calls.append(("identity", kw["target"])))
    monkeypatch.setattr(fixture, "lock_application_tables", lambda _c: calls.append(("lock", profile)))
    monkeypatch.setattr(fixture, "_all_counts", lambda _c: {})
    def insert(*_a):
        calls.append(("insert", profile))
        if stage == "rows_failure": raise RuntimeError("synthetic rows failure")
    monkeypatch.setattr(fixture, "provision_rows", insert)
    if stage == "commit_uncertain":
        class Uncertain(FakeTransaction):
            def __exit__(self, kind, value, trace):
                super().__exit__(kind, value, trace)
                raise RuntimeError("synthetic lost commit acknowledgment")
        engine.connection.transaction = Uncertain()
    run_id = fixture.new_manifest(profile="appointments", target=profile)["run_id"]
    kwargs = dict(profile="appointments", environ=values, engine_factory=lambda *_a, **_k: engine,
                  passwords=("synthetic-a", "synthetic-b", "synthetic-c", "synthetic-d"))
    if stage == "success": fixture.execute("provision", tmp_path, run_id, **kwargs)
    else:
        with pytest.raises(RuntimeError): fixture.execute("provision", tmp_path, run_id, **kwargs)
    manifest = fixture.load_manifest(fixture.manifest_path(tmp_path, run_id), tmp_path, target=profile)
    assert manifest["state"] == ("committed" if stage == "success" else "prepared")
    assert [name for name, _ in calls] == ["independent", "identity", "lock", "insert"]
    assert all(p == profile for _, p in calls) and engine.disposed


def test_linux_cleanup_rejects_changed_container_before_engine(profile, tmp_path, monkeypatch):
    mock_docker(monkeypatch, profile)
    values = environment(tmp_path, profile)
    manifest = fixture.new_manifest(profile="appointments", target=profile)
    path = fixture.manifest_path(tmp_path, manifest["run_id"])
    fixture.save_manifest(path, manifest, create=True, target=profile)
    data = json.loads(path.read_text()); data["linux_target"]["container_id"] = "f" * 64
    path.write_text(json.dumps(data))
    with pytest.raises(Error):
        fixture.execute("cleanup", tmp_path, manifest["run_id"], profile="appointments", environ=values,
                        engine_factory=lambda *_a, **_k: pytest.fail("engine created"))


def test_linux_owned_cleanup_refuses_foreign_rows(profile):
    from test_qa010b_browser_fixture import appointment_rows, RowsConnection
    manifest = fixture.new_manifest(profile="appointments", target=profile)
    rows = appointment_rows(manifest)
    row = list(rows["appointments"][0]); row[1] = 999; rows["appointments"][0] = tuple(row)
    connection = RowsConnection(rows)
    with pytest.raises(Error): fixture.owned_snapshot(connection, manifest, require_fixtures=True)
    assert not connection.deletes


def test_windows_acl_dispatch_with_mocked_windows_tools(monkeypatch):
    path = Path("/synthetic/private")
    calls = []
    def command(args, **_kw):
        calls.append(args[0])
        return SimpleNamespace(returncode=0, stdout="operator" if args[0] == "whoami" else str(path)+" operator:(F)")
    with monkeypatch.context() as context:
        context.setattr(fixture.sys, "platform", "win32")
        context.setattr(fixture.os, "name", "nt")
        context.setattr(fixture.subprocess, "run", command)
        fixture.verify_artifact_acl(path)
    assert calls == ["icacls", "whoami"]


def test_linux_verifier_uses_same_guards_and_disposes(profile, tmp_path, monkeypatch):
    import db003_verify as verifier
    from scripts import linux_fresh_bootstrap as fresh
    mock_docker(monkeypatch, profile)
    values = environment(tmp_path, profile)
    monkeypatch.setattr(os, "environ", values)
    calls = []
    def verify(mode, role):
        calls.append((mode, role))
        return {"rows": 0}
    monkeypatch.setattr(fresh, "verify_linux", verify)
    result = verifier.verify("installed", linux.TEST_ROLE)
    assert result["rows"] == 0 and calls == [("installed", linux.TEST_ROLE)]
    verifier.verify("installed", linux.ADMIN_ROLE)
    verifier.verify("empty", linux.OWNER_ROLE)
    assert calls[-2:] == [("installed", linux.ADMIN_ROLE), ("empty", linux.OWNER_ROLE)]


def test_untrusted_helper_is_never_invoked(profile, tmp_path, monkeypatch):
    mock_docker(monkeypatch, profile)
    url = harness.require_target(environment(tmp_path, profile))
    db = Database(profile); db.helper = []
    with pytest.raises(Error): harness.verify_identity(db, url, profile["system_id"], target=profile)
    assert "SELECT db002_identity.data_directory()" not in db.queries


def test_memory_gate_honors_cgroup_ancestor_limits(monkeypatch):
    values = {
        "/proc/meminfo": "MemAvailable: 8388608 kB\n",
        "/proc/self/cgroup": "0::/child\n",
        "/sys/fs/cgroup/child/memory.max": str(700 * 1024**2),
        "/sys/fs/cgroup/child/memory.current": str(500 * 1024**2),
        "/sys/fs/cgroup/memory.max": str(4096 * 1024**2),
        "/sys/fs/cgroup/memory.current": str(1024 * 1024**2),
    }
    original = Path.is_dir
    monkeypatch.setattr(Path, "is_dir", lambda p: True if str(p) == "/sys/fs/cgroup/child" else original(p))
    monkeypatch.setattr(Path, "read_text", lambda p, **_k: values[str(p)])
    assert runner.available_memory_mib() == 200
    values["/proc/self/cgroup"] = "0::/../../unverifiable\n"
    with pytest.raises(Error): runner.available_memory_mib()


def test_docker_inspection_is_local_bounded_and_redacted(monkeypatch):
    def inspect(args, **kw):
        assert args[:4] == ["docker", "--host", "unix:///var/run/docker.sock", "inspect"]
        assert kw["timeout"] == 10 and kw["env"] == {"PATH": os.defpath}
        return SimpleNamespace(returncode=1, stdout="synthetic-private-daemon-error", stderr="synthetic-private-error")
    monkeypatch.setattr(linux.subprocess, "run", inspect)
    with pytest.raises(Error) as error: linux.inspect_container("a" * 64)
    assert "synthetic-private" not in str(error.value)


def test_explicit_credentials_pinned_and_inherited_pgoptions_rejected(profile, tmp_path, monkeypatch):
    values = environment(tmp_path, profile)
    args = linux.connection_args(values)
    assert args == {"connect_timeout": 5, "passfile": values["PGPASSFILE"], "options": ""}
    monkeypatch.setenv("PGOPTIONS", "synthetic-untrusted-options")
    with pytest.raises(Error): linux.connection_args(values)


@pytest.mark.parametrize("change", [
    {"Driver": "external"}, {"Scope": "global"},
    {"Options": {"type": "none", "o": "bind", "device": "/synthetic/cloud-volume"}},
    {"Mountpoint": "/synthetic/other"}, {"Name": "cloud-data"},
])
def test_volume_driver_aliases_are_rejected(profile, monkeypatch, change):
    mock_docker(monkeypatch, profile)
    volume = linux.inspect_volume(profile["volume_name"])
    monkeypatch.setattr(linux, "inspect_volume", lambda _name: {**volume, **change})
    with pytest.raises(Error): linux.verify_container(profile)


@pytest.mark.parametrize("source", ["/synthetic", "/synthetic/disposable-volume/child", "/synthetic/../cloud-volume"])
def test_application_storage_overlap_or_ambiguous_paths_rejected(profile, monkeypatch, source):
    app = {"Id": "d"*64, "Mounts": [{"Source": source, "Name": "cloud-data"}]}
    mock_docker(monkeypatch, profile, app=app)
    with pytest.raises(Error): linux.verify_container(profile)
