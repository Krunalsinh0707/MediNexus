"""Source-only signed amendment workflow tests; no SessionLocal or PostgreSQL."""
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.exc import IntegrityError

from src.models import AuditLog, DoctorReview, MedicalReport, MedicalReviewRevision
from src.routers.medical_reports_router import DoctorReviewAmendment, amend_report_review
from src import medical_review_service as service


NOW = datetime(2026, 10, 14, tzinfo=timezone.utc)


def token(role="doctor", user_id=11):
    return SimpleNamespace(role=role, user_id=user_id)


def payload(expected=1, reason="Correct clinical interpretation"):
    return DoctorReviewAmendment(expected_revision_number=expected, review_status="MODIFIED",
                                 clinical_notes="Sensitive amended finding",
                                 final_assessment="Sensitive amended assessment",
                                 corrected_parameters=None,
                                 amendment_reason=reason)


class Query:
    def __init__(self, db, model):
        self.db, self.model = db, model

    def filter(self, *_args):
        return self

    def order_by(self, *_args):
        return self

    def with_for_update(self):
        self.db.locked = True
        return self

    def populate_existing(self):
        return self

    def first(self):
        if self.model is MedicalReviewRevision:
            return self.db.revisions[-1] if self.db.revisions else None
        return self.db.rows.get(self.model)

    def all(self):
        return self.db.revisions if self.model is MedicalReviewRevision else []


class DB:
    def __init__(self, original_doctor_id=33):
        self.original = SimpleNamespace(id=6, report_id=5, doctor_id=original_doctor_id,
                                        review_status="APPROVED", clinical_notes="Original finding",
                                        final_assessment="Original assessment", reviewed_at=NOW)
        self.report = SimpleNamespace(id=5, patient_id=22)
        self.rows = {MedicalReport: self.report, DoctorReview: self.original}
        self.revisions = []
        self.added = []
        self.commits = self.rollbacks = 0
        self.locked = False
        self.fail_commit = None
        self.read_review = False

    def query(self, model):
        if model is DoctorReview:
            self.read_review = True
        return Query(self, model)

    def get(self, model, _id):
        return self.report if model is MedicalReport else None

    def add(self, row):
        self.added.append(row)

    def commit(self):
        if self.fail_commit:
            raise self.fail_commit
        self.commits += 1
        for row in self.added:
            if isinstance(row, MedicalReviewRevision) and row not in self.revisions:
                row.id = 100 + len(self.revisions)
                row.signed_at = NOW
                self.revisions.append(row)

    def refresh(self, _row):
        pass

    def rollback(self):
        self.rollbacks += 1


def permit(monkeypatch, doctor_id=33):
    monkeypatch.setattr(service, "active_clinician", lambda *_: SimpleNamespace(id=doctor_id))


def denied(call, status):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == status


def test_original_reviewer_appends_without_modifying_original_and_audit_is_metadata_only(monkeypatch):
    permit(monkeypatch)
    db = DB()
    response = amend_report_review(5, payload(), db=db, current_user=token())
    assert response["revision_number"] == 2 and response["previous_revision_id"] is None
    assert db.locked and db.commits == 1 and db.rollbacks == 0
    assert db.original.id == 6 and db.original.clinical_notes == "Original finding"
    assert db.original.review_status == "APPROVED" and db.original.doctor_id == 33
    assert db.report.patient_id == 22
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert audit.details["revision_number"] == 2
    assert "Sensitive" not in str(audit.details) and "Correct clinical" not in str(audit.details)


def test_revision_chain_is_ordered_and_stale_concurrent_writer_gets_conflict(monkeypatch):
    permit(monkeypatch)
    db = DB()
    service.append_review_revision(db, token(), 5, payload(1))
    denied(lambda: service.append_review_revision(db, token(), 5, payload(1)), 409)
    assert len(db.revisions) == 1 and db.commits == 1
    result = service.append_review_revision(db, token(), 5, payload(2))
    assert result["revision_number"] == 3 and result["previous_revision_id"] == db.revisions[0].id
    assert [(row.revision_number, row.previous_revision_id) for row in db.revisions] == [(2, None), (3, 100)]


def test_unrelated_clinician_is_denied_and_inactive_clinician_cannot_sign(monkeypatch):
    db = DB(original_doctor_id=44)
    permit(monkeypatch, doctor_id=33)
    def reject(*_args):
        raise HTTPException(404, "No relationship")
    monkeypatch.setattr(service, "require_report_review", reject)
    denied(lambda: service.append_review_revision(db, token(), 5, payload()), 404)
    assert db.added == []
    monkeypatch.setattr(service, "active_clinician", lambda *_: (_ for _ in ()).throw(HTTPException(403, "Inactive")))
    denied(lambda: service.append_review_revision(db, token(), 5, payload()), 403)
    assert db.commits == 0


def test_amendment_requires_reason_and_existing_signed_review(monkeypatch):
    permit(monkeypatch)
    db = DB()
    denied(lambda: service.append_review_revision(db, token(), 5, payload(reason="   ")), 422)
    db.rows[DoctorReview] = None
    denied(lambda: service.append_review_revision(db, token(), 5, payload()), 409)
    assert db.added == [] and db.commits == 0


def test_amendment_snapshot_requires_explicit_clinical_fields():
    with pytest.raises(ValidationError):
        DoctorReviewAmendment(expected_revision_number=1, review_status="MODIFIED",
                              amendment_reason="Clarified")


def test_integrity_race_and_other_failure_roll_back_without_editing_original(monkeypatch):
    permit(monkeypatch)
    db = DB()
    db.fail_commit = IntegrityError("insert", {}, Exception("unique revision conflict"))
    denied(lambda: service.append_review_revision(db, token(), 5, payload()), 409)
    assert db.rollbacks == 1 and db.revisions == [] and db.original.clinical_notes == "Original finding"
    db = DB()
    db.fail_commit = RuntimeError("injected commit failure")
    with pytest.raises(RuntimeError, match="injected commit failure"):
        service.append_review_revision(db, token(), 5, payload())
    assert db.rollbacks == 1 and db.revisions == []


def test_read_denial_happens_before_review_content_and_legacy_projection_is_preserved(monkeypatch):
    db = DB()
    def reject(*_args):
        raise HTTPException(404, "Patient record not found")
    monkeypatch.setattr(service, "require_clinical_history", reject)
    denied(lambda: service.read_review_revisions(db, token("patient", 90), 5), 404)
    assert not db.read_review
    original = service.review_projection(db.original)
    assert original["revision_number"] == 1 and original["clinical_notes"] == "Original finding"


def test_current_read_uses_latest_signed_amendment_without_changing_original(monkeypatch):
    permit(monkeypatch)
    db = DB()
    service.append_review_revision(db, token(), 5, payload())
    shown = service.review_projection(db.original, db.revisions[-1])
    assert shown["revision_number"] == 2
    assert shown["clinical_notes"] == "Sensitive amended finding"
    assert shown["original_review_id"] == db.original.id
    assert db.original.clinical_notes == "Original finding"


def test_revision_history_orders_original_before_amendments(monkeypatch):
    permit(monkeypatch)
    monkeypatch.setattr(service, "require_clinical_history", lambda *_: None)
    db = DB()
    service.append_review_revision(db, token(), 5, payload(1))
    service.append_review_revision(db, token(), 5, payload(2))
    rows = service.read_review_revisions(db, token("patient", 22), 5)
    assert [row["revision_number"] for row in rows] == [1, 2, 3]
    assert rows[0]["clinical_notes"] == "Original finding"
    assert rows[2]["previous_revision_id"] == rows[1]["id"]
