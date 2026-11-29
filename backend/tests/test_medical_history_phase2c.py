"""Source-only chronology and IDOR regressions; never opens SessionLocal."""
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import postgresql

from src.medical_history import _cursor_decode, _cursor_encode, _project, _sources, history_page
from src.schemas.medical_history import HistoryPage
from src.models import AIAnalysis, DoctorReview, EncounterNote, MedicalReport, MedicalReviewRevision
from src.routers import medical_history_router as router


NOW = datetime(2026, 10, 14, 12, tzinfo=timezone.utc)


def token(role="patient", user_id=7):
    return SimpleNamespace(role=role, user_id=user_id)


class RejectDB:
    def __init__(self):
        self.commits = 0

    def get(self, *_args):
        return SimpleNamespace(id=7, role="patient", password_hash="hash")

    def add(self, *_args):
        raise AssertionError("Must reject before audit write")

    def commit(self):
        self.commits += 1

    def query(self, *_args):
        raise AssertionError("Must reject before protected query")


def test_patient_cannot_use_clinician_patient_id_endpoint():
    db = RejectDB()
    with pytest.raises(HTTPException) as exc:
        router.patient_history(8, 25, None, None, None, db, token())
    assert exc.value.status_code == 404
    assert db.commits == 0


def test_staff_cannot_use_patient_self_endpoint():
    db = RejectDB()
    db.get = lambda *_args: SimpleNamespace(id=7, role="admin", password_hash="hash")
    with pytest.raises(HTTPException) as exc:
        router.my_history(25, None, None, None, db, token("admin"))
    assert exc.value.status_code == 404
    assert db.commits == 0


def test_patient_self_endpoint_binds_history_to_authenticated_user(monkeypatch):
    db = RejectDB()
    calls = []
    monkeypatch.setattr(router, "_read", lambda _db, _actor, patient_id, patient_view, *_args:
                        calls.append((patient_id, patient_view)) or {"items": [], "next_cursor": None})
    assert router.my_history(25, None, None, None, db, token())["items"] == []
    assert calls == [(7, True)]


def test_history_read_audit_excludes_clinical_content_and_rolls_back_on_failure(monkeypatch):
    class AuditDB:
        def __init__(self):
            self.rows = []
            self.commits = self.rollbacks = 0

        def add(self, row):
            self.rows.append(row)

        def commit(self):
            self.commits += 1

        def rollback(self):
            self.rollbacks += 1

    db = AuditDB()
    monkeypatch.setattr(router, "history_page", lambda *_args: HistoryPage(items=[]))
    router._read(db, token(), 7, True, 25, None, None, None)
    assert db.commits == 1 and db.rollbacks == 0
    assert db.rows[0].details == {"patient_id": 7, "scope": "self", "result_count": 0}
    monkeypatch.setattr(router, "history_page", lambda *_args: (_ for _ in ()).throw(ValueError("read failed")))
    with pytest.raises(ValueError):
        router._read(db, token(), 7, True, 25, None, None, None)
    assert db.rollbacks == 1


def test_every_source_query_is_scoped_by_patient_and_patient_view_excludes_internal_observations():
    for patient_view in (True, False):
        sources = _sources(7, patient_view)
        kinds = [kind for kind, *_ in sources]
        assert len(kinds) == len(set(kinds))
        assert "signed_note" in kinds and "ai_report_assessment" in kinds
        assert ("vitals" in kinds) is not patient_view
        assert ("legacy_record" in kinds) is not patient_view
        for kind, model, timestamp, source, condition in sources:
            sql = str(source.with_only_columns(model.id, timestamp).where(condition).compile(
                dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
            assert " = 7" in sql, kind
            assert "JOIN" in sql if kind in ("signed_note", "report_review", "ai_report_assessment", "vitals", "diagnosis", "allergy_review") else True
    patient_note_sql = str(_sources(7, True)[0][3].where(_sources(7, True)[0][4]).compile(
        dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
    assert "COMPLETED" in patient_note_sql and "signed_at IS NOT NULL" in patient_note_sql
    patient_report = next(source for source in _sources(7, True) if source[0] == "report")
    report_sql = str(patient_report[3].where(patient_report[4]).compile(dialect=postgresql.dialect()))
    assert "EXISTS" in report_sql and "doctor_reviews" in report_sql


def test_cursor_scope_signature_and_filters_are_enforced():
    row = SimpleNamespace(occurred_at=NOW, rank=2, source_id=17)
    cursor = _cursor_encode(7, True, None, None, row)
    assert _cursor_decode(cursor, 7, True, None, None) == (NOW, 2, 17)
    for args in ((8, True, None, None), (7, False, None, None), (7, True, NOW, None)):
        with pytest.raises(HTTPException) as exc:
            _cursor_decode(cursor, *args)
        assert exc.value.status_code == 422
    with pytest.raises(HTTPException):
        _cursor_decode(cursor[:-2] + "XX", 7, True, None, None)


def test_date_validation_refuses_ambiguous_or_inverted_ranges_before_query():
    for after, before in ((datetime(2026, 1, 1), None), (NOW, NOW)):
        with pytest.raises(HTTPException) as exc:
            history_page(RejectDB(), 7, True, after=after, before=before)
        assert exc.value.status_code == 422


class ProjectionDB:
    def __init__(self, report=None):
        self.report = report

    def get(self, model, _id):
        return self.report if model is MedicalReport else None

    def query(self, *_args):
        return self

    def filter(self, *_args):
        return self

    def first(self):
        return None


def test_patient_note_projection_does_not_expose_internal_note_fields():
    note = SimpleNamespace(id=2, patient_summary="Rest and follow up", assessment="Internal finding",
                           subjective="Private complaint", objective="Private exam", plan="Private plan",
                           revision=1, reason=None, encounter_id=4, author_user_id=8, kind="CONSULTATION")
    shown = _project(ProjectionDB(), "signed_note", EncounterNote, note, True)
    assert shown["summary"] == "Rest and follow up"
    assert shown.get("details") is None
    assert "Internal" not in str(shown) and "Private" not in str(shown)
    assert shown["provenance"] == "signed_clinical_finding"


def test_corrected_note_is_marked_without_erasing_earlier_revision():
    class CorrectionDB(ProjectionDB):
        def first(self):
            return (99,)

    note = SimpleNamespace(id=2, patient_summary="Earlier signed summary", assessment="",
                           subjective="", objective="", plan="", revision=1, reason=None,
                           encounter_id=4, author_user_id=8, kind="CONSULTATION")
    shown = _project(CorrectionDB(), "signed_note", EncounterNote, note, True)
    assert shown["corrected"] is True
    assert shown["summary"] == "Earlier signed summary"


def test_ai_is_never_a_confirmed_diagnosis_and_review_provenance_requires_matching_clinician():
    ai = SimpleNamespace(id=3, report_id=4, prediction="High risk", risk_level="HIGH", model_name="model")
    ai_event = _project(ProjectionDB(), "ai_report_assessment", AIAnalysis, ai, True)
    assert ai_event["provenance"] == "ai_generated_assessment"
    assert "diagnosis" not in ai_event["title"].lower()
    submitted = _project(ProjectionDB(), "ai_cbc_assessment", AIAnalysis,
                         SimpleNamespace(id=6, prediction="High risk"), True)
    assert submitted["provenance"] == "client_submitted_unverified"
    review = SimpleNamespace(id=5, report_id=4, doctor_id=9, review_status="APPROVED",
                             final_assessment="Reviewed", clinical_notes="Private")
    unverified = _project(ProjectionDB(SimpleNamespace(doctor_id=10)), "report_review", DoctorReview, review, True)
    assert unverified["provenance"] == "legacy_unverified"
    assert "Private" not in str(unverified)
    verified = _project(ProjectionDB(SimpleNamespace(doctor_id=9)), "report_review", DoctorReview, review, False)
    assert verified["provenance"] == "clinician_reviewed_report"


def test_signed_review_amendment_has_distinct_timeline_source_and_patient_safe_projection():
    assert "report_review_revision" in [kind for kind, *_ in _sources(7, True)]
    row = SimpleNamespace(id=20, report_id=4, author_user_id=9, review_status="MODIFIED",
                          final_assessment="Clinical assessment", clinical_notes="Private detail",
                          amendment_reason="Correction", revision_number=2)
    shown = _project(ProjectionDB(), "report_review_revision", MedicalReviewRevision, row, True)
    assert shown["provenance"] == "signed_clinical_finding" and shown["report_id"] == 4
    assert shown["summary"] is None and "Private detail" not in str(shown)


def test_history_pagination_has_stable_order_and_no_duplicate_source_keys():
    report = SimpleNamespace(id=2, report_title="Uploaded report", report_type="PDF",
                             report_source="existing_upload", doctor_id=None, status="UPLOADED")
    class DB:
        def execute(self, statement):
            sql = str(statement.compile(dialect=postgresql.dialect()))
            assert "ORDER BY history_events.occurred_at DESC, history_events.rank DESC, history_events.source_id DESC" in sql
            return SimpleNamespace(all=lambda: [
                SimpleNamespace(kind="report", source_id=2, occurred_at=NOW, rank=1),
                SimpleNamespace(kind="report", source_id=3, occurred_at=NOW, rank=1),
            ])

        def get(self, model, id_):
            assert model is MedicalReport and id_ == 2
            return report

    page = history_page(DB(), 7, True, limit=1)
    assert [item.id for item in page.items] == ["report:2"]
    assert page.next_cursor is not None
    assert _cursor_decode(page.next_cursor, 7, True, None, None) == (NOW, 1, 2)


def test_missing_source_row_yields_no_invented_clinical_event():
    class DB:
        def execute(self, _statement):
            return SimpleNamespace(all=lambda: [SimpleNamespace(kind="report", source_id=2,
                                                                  occurred_at=NOW, rank=1)])

        def get(self, _model, _id):
            return None

    assert history_page(DB(), 7, True).items == []
