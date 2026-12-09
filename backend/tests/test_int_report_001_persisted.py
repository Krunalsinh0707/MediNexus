"""Guarded committed synthetic report proof with scoped cleanup."""

import asyncio
import os
import sys
from io import BytesIO
from uuid import uuid4
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from starlette.datastructures import Headers

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import require_target, read_only_snapshot, require_empty_rows, verify_identity
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.schema_registry import current_metadata
from src.models import User, Doctor, ReportReviewRequest
from src.routers import medical_reports_router as reports


pytestmark = pytest.mark.skipif(os.environ.get('INT_REPORT_001_PERSISTED') != '1',
                                reason='Exact approved disposable target opt-in required')
TABLES = tuple(current_metadata().tables)


def _synthetic_pdf():
    stream = BytesIO()
    pdf = canvas.Canvas(stream)
    pdf.drawString(70, 700, 'Glucose: 112')
    pdf.save()
    stream.seek(0)
    return UploadFile(filename='int-report-synthetic.pdf', file=stream,
                      headers=Headers({'content-type': 'application/pdf'}))


def test_committed_upload_and_uncorrected_review_are_independently_visible(tmp_path, monkeypatch):
    target = persisted_target()
    assert target is not None
    url = require_target(target=target)
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
    require_empty_rows(read_only_snapshot(engine, url, TABLES, persisted_system_id(target), target=target))
    token = uuid4().hex
    base = 1_500_000_000 + uuid4().int % 200_000_000
    patient_id, other_id, doctor_user_id, doctor_id = (base + i for i in range(4))
    patient = SimpleNamespace(user_id=patient_id, role='patient')
    other = SimpleNamespace(user_id=other_id, role='patient')
    clinician = SimpleNamespace(user_id=doctor_user_id, role='doctor')
    monkeypatch.setenv('HMS_UPLOAD_ROOT', str(tmp_path))
    report_id = None
    try:
        with Session(engine) as db:
            db.add_all([
                User(id=patient_id, email=f'int-report-p-{token}@example.test', mobile_no='7100000001',
                     full_name='Synthetic Patient', role='patient', password_hash='synthetic-only'),
                User(id=other_id, email=f'int-report-o-{token}@example.test', mobile_no='7100000002',
                     full_name='Synthetic Other', role='patient', password_hash='synthetic-only'),
                User(id=doctor_user_id, email=f'int-report-d-{token}@example.test', mobile_no='7100000003',
                     full_name='Synthetic Clinician', role='doctor', password_hash='synthetic-only'),
            ])
            db.flush()
            db.add(Doctor(id=doctor_id, user_id=doctor_user_id, specialization='Synthetic',
                          qualification='Synthetic', status='Active'))
            db.commit()
            result = asyncio.run(reports.upload_existing_report(
                file=_synthetic_pdf(), report_title='Synthetic integration report', db=db,
                current_user=patient, _limiter=None))
            report_id = result['report_id']
            assert result['extraction_status'] == 'SUCCESS'
            assert result['extracted_parameters'] == {'Glucose': 112.0}

        with engine.connect() as independent:
            verify_identity(independent, url, persisted_system_id(target), target=target)
            visible = independent.execute(text(
                'SELECT r.patient_id, e.extracted_json, e.confidence_score '
                'FROM medical_reports r JOIN report_extractions e ON e.report_id=r.id WHERE r.id=:id'),
                {'id': report_id}).one()
            assert visible == (patient_id, {'Glucose': 112.0}, None)
            independent.rollback()

        app = FastAPI()
        app.include_router(reports.router)
        actor = {'current': patient}
        def database_session():
            with Session(engine) as session:
                yield session
        app.dependency_overrides[reports.get_db] = database_session
        app.dependency_overrides[reports.get_current_user] = lambda: actor['current']
        with TestClient(app) as client:
            my = client.get('/medical-reports/my')
            assert my.status_code == 200
            assert any(item['id'] == report_id and item['extraction_status'] == 'SUCCESS'
                       for item in my.json())
            original = client.get(f'/medical-reports/{report_id}/file')
            assert original.status_code == 200 and original.content.startswith(b'%PDF-')
            assert original.headers['content-type'].startswith('application/pdf')
            assert 'no-store' in original.headers['cache-control']
            generated = client.get(f'/medical-reports/{report_id}/pdf')
            assert generated.status_code == 200 and generated.content.startswith(b'%PDF-')
            actor['current'] = other
            assert client.get(f'/medical-reports/{report_id}/file').status_code == 404
            assert client.get(f'/medical-reports/{report_id}/pdf').status_code == 404
            actor['current'] = patient

        with Session(engine) as db:
            assert reports.download_original_report(report_id, db, patient).body.startswith(b'%PDF-')
            with pytest.raises(HTTPException) as denied:
                reports.download_original_report(report_id, db, other)
            assert denied.value.status_code == 404
            assert reports.export_medical_report_pdf(report_id, db, patient).body.startswith(b'%PDF-')
            db.add(ReportReviewRequest(report_id=report_id, patient_id=patient_id,
                                       doctor_id=doctor_id, status='PENDING'))
            db.commit()
            assert reports.download_original_report(report_id, db, clinician).body.startswith(b'%PDF-')
            signed = reports.review_report(report_id, reports.DoctorReviewCreate(
                review_status='APPROVED', clinical_notes='Synthetic verified review'), db, clinician)
            assert signed['revision_number'] == 1

        with engine.connect() as independent:
            verify_identity(independent, url, persisted_system_id(target), target=target)
            assert independent.execute(text('SELECT count(*) FROM doctor_reviews WHERE report_id=:id'),
                                       {'id': report_id}).scalar_one() == 1
            assert independent.execute(text('SELECT count(*) FROM audit_logs WHERE user_id=:id'),
                                       {'id': doctor_user_id}).scalar_one() == 1
            independent.rollback()
    finally:
        # Scoped cleanup is possible only while no immutable amendment revision was committed.
        with Session(engine) as db:
            if report_id is not None:
                for table, column in (
                    ('audit_logs', 'user_id'), ('notifications', 'user_id'),
                    ('report_review_requests', 'report_id'), ('doctor_reviews', 'report_id'),
                    ('report_extractions', 'report_id'), ('medical_reports', 'id'),
                ):
                    ids = [doctor_user_id] if table == 'audit_logs' else [patient_id] if table == 'notifications' else [report_id]
                    for value in ids:
                        db.execute(text(f'DELETE FROM {table} WHERE {column}=:id'), {'id': value})
            db.execute(text('DELETE FROM doctors WHERE id=:id'), {'id': doctor_id})
            for value in (patient_id, other_id, doctor_user_id):
                db.execute(text('DELETE FROM users WHERE id=:id'), {'id': value})
            db.commit()
        for path in (tmp_path / 'reports').glob('*') if (tmp_path / 'reports').exists() else ():
            path.unlink()
        engine.dispose()
    verifier = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
    try:
        require_empty_rows(read_only_snapshot(verifier, url, TABLES, persisted_system_id(target), target=target))
    finally:
        verifier.dispose()
