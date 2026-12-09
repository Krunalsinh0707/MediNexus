"""Synthetic, source-only report extraction and authorization regressions."""

import asyncio
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace

import pdfplumber
import pytest
from fastapi import HTTPException, UploadFile
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas
from starlette.datastructures import Headers

from src.models import AuditLog, DoctorReview, MedicalReport, MedicalReviewRevision, ReportExtraction
from src.report_extraction import (DocumentLimitError, OCRUnavailable, extract_document,
                                   extraction_status, parameters_from_text, run_bounded_extraction)
from src.routers import cbc_router, medical_reports_router as reports


def _image(path, value="Glucose: 112"):
    image = Image.new("RGB", (1200, 300), "white")
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 64)
    ImageDraw.Draw(image).text((60, 60), value, font=font, fill="black")
    image.save(path)


def _pdf(path, image=None, pages=1):
    document = canvas.Canvas(str(path))
    for index in range(pages):
        if image:
            document.drawImage(str(image), 50, 550, width=500, height=125)
        else:
            document.drawString(70, 700, "Glucose: 112" if index == 0 else "Synthetic page")
        document.showPage()
    document.save()


def test_real_png_jpeg_text_pdf_and_scanned_pdf_extraction(tmp_path):
    png, jpeg, text_pdf, scan_pdf = [tmp_path / name for name in
                                      ("scan.png", "scan.jpg", "text.pdf", "scan.pdf")]
    _image(png)
    _image(jpeg)
    _pdf(text_pdf)
    _pdf(scan_pdf, image=png)
    for path, expected in ((png, "IMAGE_OCR"), (jpeg, "IMAGE_OCR"),
                           (text_pdf, "PDF_TEXT"), (scan_pdf, "PDF_OCR")):
        result = run_bounded_extraction(path)
        assert result["status"] == "SUCCESS"
        assert result["source"] == expected
        assert result["parameters"] == {"Glucose": 112.0}
        assert "unit" not in result and "range" not in result


def test_unreadable_partial_unavailable_and_limits(tmp_path, monkeypatch):
    white = tmp_path / "white.png"
    Image.new("RGB", (400, 200), "white").save(white)
    assert extract_document(white)["status"] == "UNREADABLE"
    malformed = tmp_path / "malformed.pdf"
    malformed.write_bytes(b"%PDF-not-a-real-document")
    assert extract_document(malformed)["status"] == "UNREADABLE"
    partial = tmp_path / "partial.pdf"
    _pdf(partial)
    monkeypatch.setattr("src.report_extraction.parameters_from_text", lambda _: {})
    assert extract_document(partial)["status"] == "PARTIAL"
    monkeypatch.setattr("src.report_extraction.MAX_IMAGE_PIXELS", 100)
    with pytest.raises(DocumentLimitError):
        extract_document(white)
    monkeypatch.setattr("src.report_extraction.MAX_PDF_PAGES", 1)
    overlong = tmp_path / "overlong.pdf"
    _pdf(overlong, pages=2)
    with pytest.raises(DocumentLimitError):
        extract_document(overlong)


def test_truncated_ocr_is_marked_partial(tmp_path, monkeypatch):
    image = tmp_path / "synthetic.png"
    _image(image)
    monkeypatch.setattr("src.report_extraction._ocr_image", lambda _: "Glucose: 112\n" + "x" * 16_100)
    result = extract_document(image)
    assert result["status"] == "PARTIAL"
    assert result["parameters"] == {"Glucose": 112.0}
    assert len(result["text"]) == 16_000


def test_missing_ocr_and_worker_timeout_are_unavailable(tmp_path, monkeypatch):
    image = tmp_path / "scan.png"
    _image(image)
    def unavailable(_):
        raise OCRUnavailable()
    monkeypatch.setattr("src.report_extraction._ocr_image", unavailable)
    assert extract_document(image)["status"] == "UNAVAILABLE"
    import subprocess
    def timeout(*_args, **_kwargs):
        raise subprocess.TimeoutExpired("worker", 1)
    monkeypatch.setattr("src.report_extraction.subprocess.run", timeout)
    assert run_bounded_extraction(image)["status"] == "UNAVAILABLE"


def test_text_pdf_remains_readable_without_pdf_renderer(tmp_path, monkeypatch):
    import builtins
    original_import = builtins.__import__
    def missing_renderer(name, *args, **kwargs):
        if name == "pypdfium2":
            raise ImportError("synthetic renderer unavailable")
        return original_import(name, *args, **kwargs)
    text_pdf, scanned_pdf, image = (tmp_path / name for name in ("text.pdf", "scan.pdf", "scan.png"))
    _image(image)
    _pdf(text_pdf)
    _pdf(scanned_pdf, image=image)
    with monkeypatch.context() as patch:
        patch.setattr(builtins, "__import__", missing_renderer)
        assert extract_document(text_pdf)["status"] == "SUCCESS"
        assert extract_document(scanned_pdf)["status"] == "UNAVAILABLE"


def test_extraction_record_preserves_status_without_fabricated_confidence():
    assert parameters_from_text("BP: 120/80") == {}
    ext = SimpleNamespace(ocr_raw_text=reports.extraction_record("PARTIAL", "PDF_TEXT", "Synthetic"),
                          extracted_json={"Glucose": 112.0}, validation_status="NEEDS_REVIEW")
    assert extraction_status(ext) == ("PARTIAL", "PDF_TEXT")
    assert reports._extraction_fields(ext)["extracted_parameters"] == {"Glucose": 112.0}
    assert reports._extraction_fields(None)["extraction_status"] == "NOT_APPLICABLE"


def test_original_download_authorization_containment_and_headers(tmp_path, monkeypatch):
    monkeypatch.setenv("HMS_UPLOAD_ROOT", str(tmp_path))
    stored = tmp_path / "reports"
    stored.mkdir()
    (stored / "document.pdf").write_bytes(b"%PDF-1.7\nsynthetic")
    report = SimpleNamespace(id=8, patient_id=12, file_path="reports/document.pdf",
                             original_filename="synthetic.pdf")
    class DB:
        def get(self, model, key):
            return report if model is MedicalReport and key == 8 else None
    db = DB()
    def allow(_db, actor, patient_id):
        if actor.user_id != patient_id:
            raise HTTPException(404, "Patient record not found")
    monkeypatch.setattr(reports, "require_clinical_history", allow)
    actor = SimpleNamespace(user_id=12, role="patient")
    response = reports.download_original_report(8, db, actor)
    assert response.body.startswith(b"%PDF-")
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in response.headers["cache-control"]
    assert "synthetic.pdf" in response.headers["content-disposition"]
    with pytest.raises(HTTPException) as denied:
        reports.download_original_report(8, db, SimpleNamespace(user_id=13, role="patient"))
    assert denied.value.status_code == 404
    report.file_path = "reports/../outside.pdf"
    with pytest.raises(HTTPException) as traversal:
        reports.download_original_report(8, db, actor)
    assert traversal.value.status_code == 404
    report.file_path = "reports/missing.pdf"
    with pytest.raises(HTTPException) as missing:
        reports.download_original_report(8, db, actor)
    assert missing.value.status_code == 404
    (stored / "link.pdf").symlink_to(stored / "document.pdf")
    report.file_path = "reports/link.pdf"
    with pytest.raises(HTTPException) as link:
        reports.download_original_report(8, db, actor)
    assert link.value.status_code == 404


def test_pdf_export_marks_unverified_and_signed_sources(monkeypatch):
    report = SimpleNamespace(id=8, patient_id=12, report_title="Synthetic report", report_type="CBC",
                             report_source="existing_upload", status="FINALIZED")
    extraction = SimpleNamespace(ocr_raw_text=reports.extraction_record("SUCCESS", "IMAGE_OCR", "Glucose 112"),
                                 extracted_json={"Glucose": 112.0}, validation_status="NEEDS_REVIEW")
    class Query:
        def filter(self, *_): return self
        def first(self): return extraction
    class DB:
        def query(self, model): return Query()
        def get(self, model, key): return SimpleNamespace(full_name="Synthetic Patient")
    monkeypatch.setattr(reports, "_authorized_report", lambda *_: report)
    monkeypatch.setattr(reports, "_review_fields", lambda *_: {
        "review_status": "MODIFIED", "revision_number": 2, "clinical_notes": "Clinician note",
        "final_assessment": "Reviewed", "corrected_parameters": {"Glucose": 110.0}})
    response = reports.export_medical_report_pdf(8, DB(), SimpleNamespace(user_id=12))
    assert response.body.startswith(b"%PDF-")
    assert "no-store" in response.headers["cache-control"]
    with pdfplumber.open(BytesIO(response.body)) as pdf:
        text = "\n".join(page.extract_text() or "" for page in pdf.pages)
    assert "Unverified document extraction" in text
    assert "Clinician-corrected parameters" in text
    assert "Clinician note" in text
    assert "confidence" not in text.lower() and "probability" not in text.lower()


class _ReviewQuery:
    def __init__(self, db, model): self.db, self.model = db, model
    def filter(self, *_): return self
    def with_for_update(self): self.db.locked = True; return self
    def populate_existing(self): return self
    def first(self): return self.db.report if self.model is MedicalReport else None
    def all(self): return []


class _ReviewDB:
    def __init__(self):
        self.report = SimpleNamespace(id=8, patient_id=12, report_title="Synthetic", status="UPLOADED", doctor_id=None)
        self.added = []; self.locked = False; self.commits = 0; self.rollbacks = 0; self.fail = False
    def query(self, model): return _ReviewQuery(self, model)
    def add(self, value): self.added.append(value)
    def flush(self):
        for row in self.added:
            if isinstance(row, DoctorReview): row.id = 44
    def commit(self):
        if self.fail: raise RuntimeError("late synthetic failure")
        self.commits += 1
    def rollback(self): self.rollbacks += 1


def test_initial_corrections_are_signed_append_only_and_atomic(monkeypatch):
    doctor = SimpleNamespace(id=4, user=SimpleNamespace(full_name="Synthetic Clinician"))
    monkeypatch.setattr(reports, "active_clinician", lambda *_: doctor)
    monkeypatch.setattr(reports, "require_report_review", lambda *_: None)
    payload = reports.DoctorReviewCreate(review_status="MODIFIED", clinical_notes="Reviewed",
                                         corrected_parameters={"Glucose": 110.0})
    db = _ReviewDB()
    response = reports.review_report(8, payload, db, SimpleNamespace(user_id=22, role="doctor"))
    revision = next(row for row in db.added if isinstance(row, MedicalReviewRevision))
    original = next(row for row in db.added if isinstance(row, DoctorReview))
    assert response["revision_number"] == 2 and db.commits == 1 and db.locked
    assert revision.original_review_id == original.id == 44 and revision.revision_number == 2
    assert revision.corrected_parameters == {"Glucose": 110.0}
    assert revision.previous_revision_id is None and original.clinical_notes == "Reviewed"
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert "Glucose" not in str(audit.details)
    failed = _ReviewDB(); failed.fail = True
    with pytest.raises(RuntimeError, match="late synthetic failure"):
        reports.review_report(8, payload, failed, SimpleNamespace(user_id=22, role="doctor"))
    assert failed.rollbacks == 1 and failed.commits == 0


def _upload(name="synthetic.pdf", content=b"%PDF-1.7\nsynthetic"):
    return UploadFile(filename=name, file=BytesIO(content),
                      headers=Headers({"content-type": "application/pdf"}))


def test_cbc_temp_cleanup_on_success_failure_and_invalid_upload(tmp_path, monkeypatch):
    monkeypatch.setenv("HMS_UPLOAD_ROOT", str(tmp_path))
    monkeypatch.setattr(cbc_router, "extract_cbc_from_file", lambda _: {"Hemoglobin": {"value": 13.0}})
    result = asyncio.run(cbc_router.upload_cbc_report(_upload(), SimpleNamespace(user_id=12), None))
    assert result["interpretation"] is None and result["validation_status"] == "NEEDS_REVIEW"
    assert not list(tmp_path.iterdir())
    def fail(_): raise RuntimeError("synthetic extraction failure")
    monkeypatch.setattr(cbc_router, "extract_cbc_from_file", fail)
    with pytest.raises(RuntimeError, match="synthetic extraction failure"):
        asyncio.run(cbc_router.upload_cbc_report(_upload(), SimpleNamespace(user_id=12), None))
    assert not list(tmp_path.iterdir())
    with pytest.raises(HTTPException) as invalid:
        asyncio.run(cbc_router.upload_cbc_report(_upload(content=b"invalid"), SimpleNamespace(user_id=12), None))
    assert invalid.value.status_code == 400
    assert not list(tmp_path.iterdir())
    original_write = Path.write_bytes
    def fail_after_partial_write(path, content):
        original_write(path, content[:8])
        raise RuntimeError("synthetic storage failure")
    with monkeypatch.context() as patch:
        patch.setattr(Path, "write_bytes", fail_after_partial_write)
        with pytest.raises(RuntimeError, match="synthetic storage failure"):
            asyncio.run(cbc_router.upload_cbc_report(_upload(), SimpleNamespace(user_id=12), None))
    assert not list(tmp_path.iterdir())
