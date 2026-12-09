import asyncio
from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers

from src.routers import medical_reports_router
from src.security.file_security import sanitize_filename, validate_uploaded_file


def upload(filename, content, content_type):
    return UploadFile(
        filename=filename,
        file=BytesIO(content),
        headers=Headers({"content-type": content_type}),
    )


@pytest.mark.parametrize(
    ("filename", "content_type", "content"),
    [
        ("report.pdf", "application/pdf", b"%PDF-1.7\nsynthetic"),
        ("scan.png", "image/png", b"\x89PNG\r\n\x1a\nsynthetic"),
        ("scan.jpg", "image/jpeg", b"\xff\xd8\xffsynthetic"),
    ],
)
def test_validate_uploaded_file_returns_validated_bytes(filename, content_type, content):
    candidate = upload(filename, content, content_type)

    assert asyncio.run(validate_uploaded_file(candidate)) == content
    assert candidate.file.tell() == 0


@pytest.mark.parametrize(
    ("filename", "content_type", "content", "expected_status"),
    [
        ("report.exe", "application/octet-stream", b"MZ", 400),
        ("report.pdf", "application/pdf", b"not-a-pdf", 400),
        ("report.pdf", "text/plain", b"%PDF-1.7", 400),
        ("report.pdf", "application/pdf", b"%PDF-" + b"x" * 20, 413),
    ],
)
def test_validate_uploaded_file_rejects_unsafe_inputs(
    filename, content_type, content, expected_status
):
    candidate = upload(filename, content, content_type)
    limit = 10 if expected_status == 413 else 1024

    with pytest.raises(HTTPException) as exc:
        asyncio.run(validate_uploaded_file(candidate, max_size_bytes=limit))

    assert exc.value.status_code == expected_status
    assert candidate.file.tell() == 0


def test_sanitize_filename_is_opaque_and_keeps_only_safe_prefix_and_extension():
    safe_name = sanitize_filename("../../patient report.PDF", prefix="user_7/../")

    assert safe_name.startswith("user_7____")
    assert safe_name.endswith(".pdf")
    assert "patient" not in safe_name
    assert "/" not in safe_name and "\\" not in safe_name


class FakeQuery:
    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return None


class FailingCommitSession:
    def __init__(self):
        self.added = []
        self.rollback_called = False

    def add(self, value):
        self.added.append(value)

    def flush(self):
        self.added[0].id = 41

    def query(self, *args, **kwargs):
        return FakeQuery()

    def commit(self):
        raise RuntimeError("synthetic commit failure")

    def rollback(self):
        self.rollback_called = True


def test_report_upload_removes_file_and_rolls_back_when_database_commit_fails(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("HMS_UPLOAD_ROOT", str(tmp_path))
    monkeypatch.setattr(medical_reports_router, "run_bounded_extraction", lambda path: {
        "status": "UNREADABLE", "source": "NONE", "text": "", "parameters": {},
    })
    monkeypatch.setattr(medical_reports_router, "detect_department", lambda data, text: "general")
    db = FailingCommitSession()
    candidate = upload("report.pdf", "".join([]).encode() + b"%PDF-1.7\nsynthetic", "application/pdf")

    with pytest.raises(RuntimeError, match="synthetic commit failure"):
        asyncio.run(
            medical_reports_router.upload_existing_report(
                file=candidate,
                report_title="Synthetic",
                db=db,
                current_user=SimpleNamespace(user_id=7, role="patient"),
                _limiter=None,
            )
        )

    assert db.rollback_called is True
    assert not list(tmp_path.rglob("*.*"))
