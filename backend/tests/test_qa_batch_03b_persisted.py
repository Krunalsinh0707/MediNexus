"""Opt-in native report proof inside an outer rollback-only disposable transaction."""

import asyncio
import os
import sys
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi import HTTPException, UploadFile
from reportlab.pdfgen import canvas
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from starlette.datastructures import Headers

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import require_target, read_only_snapshot, require_empty_rows, verify_identity
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.schema_registry import current_metadata
from src.models import User, Doctor, MedicalReport, ReportReviewRequest
from src.routers import medical_reports_router as reports


pytestmark = pytest.mark.skipif(os.environ.get("HMS_QA_BATCH_03B_PERSISTED") != "1",
                                reason="Exact disposable QA-BATCH-03B opt-in required")
TABLES = tuple(current_metadata().tables)


def _synthetic_pdf():
    output = BytesIO()
    document = canvas.Canvas(output)
    document.drawString(70, 700, "Glucose: 112")
    document.save()
    output.seek(0)
    return UploadFile(filename="synthetic-report.pdf", file=output,
                      headers=Headers({"content-type": "application/pdf"}))


def test_native_extraction_correction_guards_and_rollback(tmp_path, monkeypatch):
    target = persisted_target()
    assert target is not None
    url = require_target(target=target)
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
    require_empty_rows(read_only_snapshot(engine, url, TABLES, persisted_system_id(target), target=target))
    marker = uuid4().hex
    base = 1_500_000_000 + uuid4().int % 200_000_000
    patient_id, other_id, doctor_user_id, doctor_id = (base + index for index in range(4))
    monkeypatch.setenv("HMS_UPLOAD_ROOT", str(tmp_path))
    patient = SimpleNamespace(user_id=patient_id, role="patient")
    other = SimpleNamespace(user_id=other_id, role="patient")
    clinician = SimpleNamespace(user_id=doctor_user_id, role="doctor")
    report_id = None
    with engine.connect() as connection:
        verify_identity(connection, url, persisted_system_id(target), target=target)
        connection.rollback()
        outer = connection.begin()
        try:
            with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                db.add_all([
                    User(id=patient_id, email=f"qa03b-p-{marker}@example.test", mobile_no="7000000001",
                         full_name="Synthetic Patient", role="patient", password_hash="synthetic-only"),
                    User(id=other_id, email=f"qa03b-o-{marker}@example.test", mobile_no="7000000002",
                         full_name="Synthetic Other", role="patient", password_hash="synthetic-only"),
                    User(id=doctor_user_id, email=f"qa03b-d-{marker}@example.test", mobile_no="7000000003",
                         full_name="Synthetic Clinician", role="doctor", password_hash="synthetic-only"),
                ])
                db.flush()
                db.add(Doctor(id=doctor_id, user_id=doctor_user_id, specialization="Synthetic",
                              qualification="Synthetic", status="Active"))
                db.commit()

                result = asyncio.run(reports.upload_existing_report(
                    file=_synthetic_pdf(), report_title="Synthetic glucose report", db=db,
                    current_user=patient, _limiter=None))
                report_id = result["report_id"]
                assert result["extraction_status"] == "SUCCESS"
                assert result["validation_status"] == "NEEDS_REVIEW"
                assert result["extracted_parameters"] == {"Glucose": 112.0}
                assert reports.download_original_report(report_id, db, patient).body.startswith(b"%PDF-")
                with pytest.raises(HTTPException) as denied:
                    reports.download_original_report(report_id, db, other)
                assert denied.value.status_code == 404

                db.add(ReportReviewRequest(report_id=report_id, patient_id=patient_id,
                                           doctor_id=doctor_id, status="PENDING"))
                db.commit()
                assert reports.download_original_report(report_id, db, clinician).body.startswith(b"%PDF-")
                signed = reports.review_report(report_id, reports.DoctorReviewCreate(
                    review_status="MODIFIED", clinical_notes="Synthetic clinician review",
                    corrected_parameters={"Glucose": 110.0}), db=db, current_user=clinician)
                assert signed["revision_number"] == 2
                assert reports.download_original_report(report_id, db, clinician).body.startswith(b"%PDF-")
                rows = db.execute(text("SELECT r.revision_number, r.corrected_parameters, "
                                       "e.confidence_score, e.validation_status::text "
                                       "FROM medical_review_revisions r "
                                       "JOIN doctor_reviews d ON d.id=r.original_review_id "
                                       "JOIN report_extractions e ON e.report_id=d.report_id "
                                       "WHERE d.report_id=:id"), {"id": report_id}).all()
                assert rows == [(2, {"Glucose": 110.0}, None, "NEEDS_REVIEW")]
                with pytest.raises(HTTPException) as duplicate:
                    reports.review_report(report_id, reports.DoctorReviewCreate(
                        review_status="APPROVED"), db=db, current_user=clinician)
                # The completed assignment no longer grants review access.
                assert duplicate.value.status_code == 404
                revision_id = db.execute(text("SELECT id FROM medical_review_revisions WHERE report_id=:id"),
                                         {"id": report_id}).scalar_one()
                with pytest.raises(Exception):
                    with db.begin_nested():
                        db.execute(text("UPDATE medical_review_revisions SET clinical_notes='changed' WHERE id=:id"),
                                   {"id": revision_id})
                assert db.execute(text("SELECT clinical_notes FROM medical_review_revisions WHERE id=:id"),
                                  {"id": revision_id}).scalar_one() == "Synthetic clinician review"
                db.rollback()
                with pytest.raises(HTTPException) as stale:
                    reports.amend_report_review(report_id, reports.DoctorReviewAmendment(
                        expected_revision_number=1, review_status="MODIFIED", clinical_notes="Stale",
                        final_assessment=None, corrected_parameters=None,
                        amendment_reason="Synthetic stale revision"), db=db, current_user=clinician)
                assert stale.value.status_code == 409

                second = MedicalReport(patient_id=patient_id, report_title="Synthetic rollback report",
                                       report_type="Synthetic", report_source="existing_upload", status="UPLOADED")
                db.add(second)
                db.flush()
                second_id = second.id
                db.add(ReportReviewRequest(report_id=second_id, patient_id=patient_id,
                                           doctor_id=doctor_id, status="PENDING"))
                db.commit()
                def fail_late():
                    db.flush()
                    raise RuntimeError("synthetic late review failure")
                with patch.object(db, "commit", side_effect=fail_late):
                    with pytest.raises(RuntimeError, match="synthetic late review failure"):
                        reports.review_report(second_id, reports.DoctorReviewCreate(
                            review_status="MODIFIED", corrected_parameters={"Glucose": 100.0}),
                            db=db, current_user=clinician)
                assert db.execute(text("SELECT count(*) FROM doctor_reviews WHERE report_id=:id"),
                                  {"id": second_id}).scalar_one() == 0
                assert db.execute(text("SELECT status::text FROM medical_reports WHERE id=:id"),
                                  {"id": second_id}).scalar_one() == "UPLOADED"
                assert reports.export_medical_report_pdf(report_id, db, patient).body.startswith(b"%PDF-")
                assert db.execute(text("SELECT count(*) FROM audit_logs WHERE user_id=:id"),
                                  {"id": doctor_user_id}).scalar_one() == 1
        finally:
            outer.rollback()
            report_directory = tmp_path / "reports"
            if report_directory.exists():
                for path in report_directory.glob("*"):
                    path.unlink()
                report_directory.rmdir()
    engine.dispose()
    verifier = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
    try:
        require_empty_rows(read_only_snapshot(verifier, url, TABLES, persisted_system_id(target), target=target))
    finally:
        verifier.dispose()
