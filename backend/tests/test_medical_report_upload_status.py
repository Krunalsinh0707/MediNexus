import asyncio
import inspect
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace

from fastapi import UploadFile
from starlette.datastructures import Headers

from src.models import MedicalReport, ReportExtraction
from src.routers import medical_reports_router


class Query:
    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return None


class Session:
    def __init__(self):
        self.added = []
        self.commits = 0

    def add(self, value):
        self.added.append(value)

    def flush(self):
        self.added[0].id = 73

    def query(self, *args, **kwargs):
        return Query()

    def commit(self):
        self.commits += 1

    def refresh(self, value):
        pass

    def rollback(self):
        raise AssertionError("successful upload must not roll back")


def pdf_upload():
    return UploadFile(
        filename="synthetic.pdf",
        file=BytesIO(b"%PDF-1.7\nsynthetic"),
        headers=Headers({"content-type": "application/pdf"}),
    )


def run_upload(tmp_path, monkeypatch, extracted):
    monkeypatch.setenv("HMS_UPLOAD_ROOT", str(tmp_path))
    monkeypatch.setattr(
        medical_reports_router, "run_bounded_extraction", lambda _path: {
            "status": "SUCCESS" if extracted else "UNREADABLE", "source": "PDF_TEXT",
            "text": "Synthetic report", "parameters": extracted,
        }
    )
    monkeypatch.setattr(
        medical_reports_router, "detect_department", lambda _data, _text: "general"
    )
    db = Session()
    response = asyncio.run(
        medical_reports_router.upload_existing_report(
            file=pdf_upload(),
            report_title="Synthetic",
            db=db,
            current_user=SimpleNamespace(user_id=12, role="patient"),
            _limiter=None,
        )
    )
    report = next(row for row in db.added if isinstance(row, MedicalReport))
    return db, report, response


def test_successful_extraction_uses_supported_ocr_extracted_status(tmp_path, monkeypatch):
    db, report, response = run_upload(tmp_path, monkeypatch, {"hemoglobin": 13.2})

    assert db.commits == 1
    assert report.status == "OCR_EXTRACTED"
    assert report.file_path.startswith("reports/")
    assert not Path(report.file_path).is_absolute()
    assert response["report_id"] == 73
    extraction = next(row for row in db.added if isinstance(row, ReportExtraction))
    assert extraction.confidence_score is None
    assert extraction.validation_status == "NEEDS_REVIEW"


def test_failed_or_empty_extraction_stays_uploaded_for_manual_review(tmp_path, monkeypatch):
    db, report, _response = run_upload(tmp_path, monkeypatch, {})

    assert db.commits == 1
    assert report.status == "UPLOADED"


def test_upload_and_review_queue_only_use_declared_database_enum_labels():
    labels = set(MedicalReport.__table__.c.status.type.enums)
    assert labels == {
        "UPLOADED",
        "OCR_EXTRACTED",
        "VALIDATED",
        "AI_PRE_ANALYZED",
        "DOCTOR_REVIEWED",
        "FINALIZED",
    }
    source = inspect.getsource(medical_reports_router)
    assert "READY_FOR_REVIEW" not in source
