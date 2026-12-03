"""Synthetic path-only regression tests for runtime upload tracking."""

from pathlib import Path
from types import SimpleNamespace

import pytest

from scripts import check_tracked_uploads


@pytest.mark.parametrize(
    ("paths", "expected"),
    [
        (["backend/src/api.py", "backend/tests/fixtures/synthetic.pdf"], 0),
        (["backend/uploads/report.pdf"], 1),
        (["backend/uploads/reports/nested.pdf"], 1),
        (["backend/uploads/report with spaces.pdf"], 1),
        (["backend/tests/fixtures/approved-synthetic.pdf"], 0),
        (["backend/uploads_archive/report.pdf"], 0),
        ([r"backend\uploads\reports\synthetic.pdf"], 1),
        (["uploads/synthetic.pdf"], 1),
        (["backend/uploads"], 1),
    ],
)
def test_runtime_upload_paths(paths, expected):
    assert sum(check_tracked_uploads.is_runtime_upload(path) for path in paths) == expected


def test_tracked_inventory_uses_nul_delimiters_for_spaces(monkeypatch):
    def fake_run(args, **kwargs):
        assert args[-3:] == ["ls-files", "--cached", "-z"]
        return SimpleNamespace(
            returncode=0,
            stdout=b"backend/uploads/report with spaces.pdf\0backend/tests/fixtures/synthetic.pdf\0",
            stderr=b"",
        )

    monkeypatch.setattr(check_tracked_uploads.subprocess, "run", fake_run)
    assert check_tracked_uploads.tracked_paths(Path("synthetic-repo")) == [
        "backend/uploads/report with spaces.pdf",
        "backend/tests/fixtures/synthetic.pdf",
    ]


def test_main_rejects_prohibited_inventory_without_printing_names(monkeypatch, capsys):
    monkeypatch.setattr(
        check_tracked_uploads,
        "tracked_paths",
        lambda _root: ["backend/uploads/private synthetic.pdf"],
    )
    assert check_tracked_uploads.main(Path("synthetic-repo")) == 1
    output = capsys.readouterr().err
    assert "1 runtime upload file" in output
    assert "private synthetic.pdf" not in output


def test_main_accepts_clean_inventory(monkeypatch, capsys):
    monkeypatch.setattr(
        check_tracked_uploads,
        "tracked_paths",
        lambda _root: ["backend/tests/fixtures/synthetic.pdf"],
    )
    assert check_tracked_uploads.main(Path("synthetic-repo")) == 0
    assert "passed" in capsys.readouterr().out
