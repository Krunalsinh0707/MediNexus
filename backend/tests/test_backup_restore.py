import json
from pathlib import Path

import pytest
from sqlalchemy.engine import make_url

from scripts import backup_restore


TEST_URL = make_url("postgresql+psycopg://test_role:secret@localhost:5432/hms_restore_test")


def test_postgres_credentials_are_passed_in_environment_not_command(monkeypatch):
    captured = {}
    monkeypatch.setattr(backup_restore.shutil, "which", lambda name: f"C:/pgsql/{name}.exe")

    def fake_run(command, **kwargs):
        captured.update(command=command, kwargs=kwargs)
        return type("Result", (), {"returncode": 0, "stdout": "", "stderr": ""})()

    monkeypatch.setattr(backup_restore.subprocess, "run", fake_run)
    backup_restore.run_postgres_tool(["pg_dump", "--format=custom"], TEST_URL)

    assert "secret" not in " ".join(captured["command"])
    assert captured["kwargs"]["env"]["PGPASSWORD"] == "secret"
    assert captured["kwargs"]["env"]["PGDATABASE"] == "hms_restore_test"


def test_backup_manifest_covers_database_dump_and_uploaded_files(tmp_path, monkeypatch):
    upload_root = tmp_path / "uploads"
    (upload_root / "reports").mkdir(parents=True)
    (upload_root / "reports" / "synthetic.pdf").write_bytes(b"%PDF-synthetic")
    backup_root = tmp_path / "backups"
    monkeypatch.setattr(
        backup_restore,
        "database_fingerprint",
        lambda _url: {
            "database": "hms_backup_source",
            "role": "test_role",
            "server_version_num": 150000,
            "alembic_revisions": ["a8b9c0d1e2f3"],
        },
    )

    def fake_tool(arguments, _url):
        Path(arguments[arguments.index("--file") + 1]).write_bytes(b"synthetic custom dump")

    monkeypatch.setattr(backup_restore, "run_postgres_tool", fake_tool)
    destination = backup_restore.create_backup(TEST_URL, upload_root, backup_root, 2)
    manifest = backup_restore.verify_backup(destination)

    assert manifest["database"]["alembic_revisions"] == ["a8b9c0d1e2f3"]
    assert manifest["uploads"] == [{
        "path": "reports/synthetic.pdf",
        "size": 14,
        "sha256": backup_restore.sha256_file(upload_root / "reports" / "synthetic.pdf"),
    }]
    assert not list(backup_root.glob(".incomplete-*"))


def test_backup_checksum_tampering_is_rejected(tmp_path, monkeypatch):
    upload_root = tmp_path / "uploads"
    upload_root.mkdir()
    monkeypatch.setattr(
        backup_restore,
        "database_fingerprint",
        lambda _url: {"database": "source", "role": "role", "server_version_num": 150000,
                      "alembic_revisions": ["a8b9c0d1e2f3"]},
    )
    monkeypatch.setattr(
        backup_restore,
        "run_postgres_tool",
        lambda args, _url: Path(args[args.index("--file") + 1]).write_bytes(b"dump"),
    )
    destination = backup_restore.create_backup(TEST_URL, upload_root, tmp_path / "backups", 1)
    (destination / backup_restore.DUMP_NAME).write_bytes(b"tampered")

    with pytest.raises(backup_restore.RecoveryError, match="checksum failed"):
        backup_restore.verify_backup(destination)


def test_restore_refuses_protected_database_before_connecting(monkeypatch):
    monkeypatch.setattr(
        backup_restore, "create_engine", lambda *_a, **_k: pytest.fail("must not connect")
    )
    protected = make_url("postgresql+psycopg://role@localhost/health_analyzer")

    with pytest.raises(backup_restore.RecoveryError, match="protected restore target"):
        backup_restore.assert_restore_target(protected)


def test_restore_verifies_archive_before_database_or_file_changes(tmp_path, monkeypatch):
    backup_dir = tmp_path / "invalid"
    backup_dir.mkdir()
    (backup_dir / backup_restore.MANIFEST_NAME).write_text(
        json.dumps({"format_version": 1, "artifacts": {}}), encoding="utf-8"
    )
    monkeypatch.setattr(
        backup_restore, "assert_restore_target", lambda _url: pytest.fail("must not connect")
    )
    target = tmp_path / "restored"

    with pytest.raises(backup_restore.RecoveryError, match="checksum failed"):
        backup_restore.restore_backup(backup_dir, TEST_URL, target)
    assert not target.exists()


def test_restore_requires_empty_upload_target_before_pg_restore(tmp_path, monkeypatch):
    backup_dir = tmp_path / "backup"
    backup_dir.mkdir()
    (backup_dir / backup_restore.DUMP_NAME).write_bytes(b"dump")
    import tarfile
    with tarfile.open(backup_dir / backup_restore.UPLOAD_ARCHIVE_NAME, "w:gz"):
        pass
    manifest = {
        "format_version": 1,
        "backup_id": "synthetic",
        "database": {"alembic_revisions": ["a8b9c0d1e2f3"]},
        "uploads": [],
        "artifacts": {
            backup_restore.DUMP_NAME: {"sha256": backup_restore.sha256_file(backup_dir / backup_restore.DUMP_NAME)},
            backup_restore.UPLOAD_ARCHIVE_NAME: {"sha256": backup_restore.sha256_file(backup_dir / backup_restore.UPLOAD_ARCHIVE_NAME)},
        },
    }
    (backup_dir / backup_restore.MANIFEST_NAME).write_text(json.dumps(manifest), encoding="utf-8")
    target = tmp_path / "target"
    target.mkdir()
    (target / "existing.txt").write_text("valuable", encoding="utf-8")
    monkeypatch.setattr(
        backup_restore,
        "assert_restore_target",
        lambda _url: {"database": "hms_restore_test", "role": "role", "server_version_num": 150000},
    )
    monkeypatch.setattr(
        backup_restore, "run_postgres_tool", lambda *_a: pytest.fail("must not restore")
    )

    with pytest.raises(backup_restore.RecoveryError, match="absent or an empty directory"):
        backup_restore.restore_backup(backup_dir, TEST_URL, target)
    assert (target / "existing.txt").read_text(encoding="utf-8") == "valuable"


def test_restore_moves_verified_files_only_after_transactional_pg_restore(tmp_path, monkeypatch):
    upload_root = tmp_path / "source-uploads"
    upload_root.mkdir()
    (upload_root / "report.pdf").write_bytes(b"%PDF-restored")
    backup_root = tmp_path / "backups"
    fingerprints = [
        {"database": "source", "role": "role", "server_version_num": 150000,
         "alembic_revisions": ["a8b9c0d1e2f3"]},
        {"database": "hms_restore_test", "role": "role", "server_version_num": 150000,
         "alembic_revisions": ["a8b9c0d1e2f3"]},
    ]
    monkeypatch.setattr(backup_restore, "database_fingerprint", lambda _url: fingerprints.pop(0))

    calls = []
    def fake_tool(args, _url):
        calls.append(args[0])
        if args[0] == "pg_dump":
            Path(args[args.index("--file") + 1]).write_bytes(b"dump")

    monkeypatch.setattr(backup_restore, "run_postgres_tool", fake_tool)
    backup_dir = backup_restore.create_backup(TEST_URL, upload_root, backup_root, 1)
    monkeypatch.setattr(
        backup_restore,
        "assert_restore_target",
        lambda _url: {"database": "hms_restore_test", "role": "role", "server_version_num": 150000},
    )
    target = tmp_path / "restored-uploads"

    result = backup_restore.restore_backup(backup_dir, TEST_URL, target)

    assert calls == ["pg_dump", "pg_restore"]
    assert (target / "report.pdf").read_bytes() == b"%PDF-restored"
    assert result["database"]["alembic_revisions"] == ["a8b9c0d1e2f3"]
