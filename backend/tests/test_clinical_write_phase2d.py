"""Stage 1 source-only authorization tests; no SessionLocal or PostgreSQL connection."""
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import postgresql

from src.clinical_write_access import active_clinician, require_report_creation, require_report_review
from src.models import (
    Appointment, AuditLog, ClinicalConversation, ClinicalEvent, Department, Doctor, DoctorReview,
    Encounter, MedicalReport, PatientDoctorMessage, ReportReviewRequest, User,
)
from src.routers.clinical_chat_router import delete_patient_conversation, get_my_conversations
from src.routers.communication_router import MessageSend, send_message
from src.routers.medical_reports_router import (
    DoctorReviewCreate, HospitalReportCreate, create_hospital_report,
    get_reports_pending_review, request_report_review, review_report,
)


def token(role="doctor", user_id=11):
    return SimpleNamespace(role=role, user_id=user_id)


class Query:
    def __init__(self, db, model):
        self.db, self.model = db, getattr(model, "class_", model)

    def filter(self, *conditions):
        self.db.filters.append((self.model, conditions))
        return self

    def order_by(self, *_args):
        return self

    def with_for_update(self):
        return self

    def populate_existing(self):
        return self

    def first(self):
        row = self.db.rows.get(self.model)
        if self.model is Doctor and row is not None and row.status != "Active":
            return None
        return row

    def all(self):
        return []


class FakeDB:
    def __init__(self, role="doctor", doctor=True, visit=False, assignment=False):
        self.actor = SimpleNamespace(id=11, role=role, password_hash="hash")
        self.doctor = SimpleNamespace(id=33, user_id=11, status="Active", department_id=5,
                                      user=SimpleNamespace(full_name="Clinician"))
        self.patient = SimpleNamespace(id=22, role="patient", password_hash=None)
        self.rows = {
            User: self.patient,
            Doctor: self.doctor if doctor else None,
            Department: SimpleNamespace(id=5),
            Encounter: SimpleNamespace(id=44, patient_id=22, doctor_id=33, department_id=5) if visit else None,
            ReportReviewRequest: SimpleNamespace(id=55) if assignment else None,
            MedicalReport: SimpleNamespace(id=66, patient_id=22, report_title="Report", doctor_id=None),
            Appointment: None,
            ClinicalConversation: None,
            ClinicalEvent: None,
        }
        self.filters, self.added = [], []
        self.commits = self.deletes = 0

    def get(self, model, id_):
        if model is User and id_ == self.actor.id:
            return self.actor
        if model is User and id_ == self.patient.id:
            return self.patient
        if model is User and id_ == getattr(getattr(self, "get_doctor_user", None), "id", None):
            return self.get_doctor_user
        return None

    def query(self, model):
        return Query(self, model)

    def add(self, row):
        self.added.append(row)

    def commit(self):
        self.commits += 1

    def flush(self):
        for row in self.added:
            if isinstance(row, MedicalReport) and row.id is None:
                row.id = 66

    def rollback(self):
        self.rollbacks = getattr(self, "rollbacks", 0) + 1

    def delete(self, _row):
        self.deletes += 1

    def refresh(self, row):
        if isinstance(row, MedicalReport):
            row.id = 66


def denied(action, status):
    with pytest.raises(HTTPException) as exc:
        action()
    assert exc.value.status_code == status


@pytest.mark.parametrize("role", ["admin", "hospital_admin", "patient", "department_admin"])
def test_nonclinicians_cannot_sign_reports_or_view_review_queue(role):
    db = FakeDB(role=role)
    denied(lambda: active_clinician(db, token(role)), 403)
    denied(lambda: get_reports_pending_review(db=db, current_user=token(role)), 403)
    assert db.commits == 0


def test_missing_and_inactive_doctor_profiles_are_denied_before_report_content():
    for profile in (None, SimpleNamespace(id=33, user_id=11, status="Inactive", department_id=5)):
        db = FakeDB()
        db.rows[Doctor] = profile
        denied(lambda: require_report_creation(db, token(), 22, 5), 403)
        denied(lambda: get_reports_pending_review(db=db, current_user=token()), 403)
        assert not any(model is MedicalReport for model, _ in db.filters)


def test_unrelated_patient_cannot_receive_clinician_report_or_review():
    db = FakeDB()
    denied(lambda: require_report_creation(db, token(), 22, 5), 404)
    denied(lambda: require_report_review(db, token(), db.rows[MedicalReport]), 404)
    denied(lambda: review_report(66, DoctorReviewCreate(review_status="APPROVED"), db=db, current_user=token()), 404)
    assert db.commits == 0 and db.added == []
    report_scope = " ".join(str(c) for model, conditions in db.filters if model is ReportReviewRequest for c in conditions)
    assert "report_review_requests.patient_id" in report_scope
    assert "report_review_requests.doctor_id" in report_scope


def test_report_creation_requires_matching_active_visit_department():
    db = FakeDB(visit=True)
    assert require_report_creation(db, token(), 22, 5).id == 33
    denied(lambda: require_report_creation(db, token(), 22, 9), 422)
    assert require_report_review(db, token(), db.rows[MedicalReport]).id == 33


def test_new_hospital_report_uses_authenticated_clinician_id_only():
    db = FakeDB(visit=True)
    result = create_hospital_report(HospitalReportCreate(patient_id=22, department_id=5,
        report_title="Summary", report_type="Clinical", findings="Recorded", parameters={}),
        db=db, current_user=token())
    assert result["report_id"] == 66
    review = next(row for row in db.added if isinstance(row, DoctorReview))
    assert review.doctor_id == 33 and review.report_id == 66
    assert db.commits == 1
    assert any(row.action == "hospital_report_created" and "findings" not in row.details
               for row in db.added if isinstance(row, AuditLog))


def test_hospital_report_commit_failure_rolls_back_report_and_review_unit():
    db = FakeDB(visit=True)
    def fail_commit():
        raise RuntimeError("injected commit failure")
    db.commit = fail_commit
    with pytest.raises(RuntimeError, match="injected commit failure"):
        create_hospital_report(HospitalReportCreate(patient_id=22, department_id=5,
            report_title="Summary", report_type="Clinical", findings="Recorded", parameters={}),
            db=db, current_user=token())
    assert db.rollbacks == 1
    assert any(isinstance(row, DoctorReview) for row in db.added)


def test_assigned_review_is_allowed_but_existing_review_is_not_overwritten():
    db = FakeDB(assignment=True)
    review_report(66, DoctorReviewCreate(review_status="APPROVED"), db=db, current_user=token())
    assert next(row for row in db.added if isinstance(row, DoctorReview)).doctor_id == 33
    assert any(row.action == "medical_report_reviewed" and "clinical_notes" not in row.details
               for row in db.added if isinstance(row, AuditLog))
    db = FakeDB(assignment=True)
    db.rows[DoctorReview] = SimpleNamespace(id=2, doctor_id=91, clinical_notes="Original")
    denied(lambda: review_report(66, DoctorReviewCreate(review_status="MODIFIED"), db=db,
                                 current_user=token()), 409)
    assert db.rows[DoctorReview].clinical_notes == "Original" and db.commits == 0


def test_invalid_review_status_is_rejected_before_report_mutation():
    db = FakeDB(assignment=True)
    denied(lambda: review_report(66, DoctorReviewCreate(review_status="UNKNOWN"),
                                 db=db, current_user=token()), 422)
    assert db.commits == 0 and db.added == []


def test_admin_cannot_request_patient_report_review():
    db = FakeDB(role="admin")
    denied(lambda: request_report_review(66, db=db, current_user=token("admin")), 403)
    assert db.commits == 0


def test_queue_is_scoped_to_exact_pending_assignment():
    db = FakeDB(assignment=True)
    assert get_reports_pending_review(db=db, current_user=token()) == []
    report_scope = " ".join(str(c) for model, conditions in db.filters if model is MedicalReport for c in conditions)
    assert "report_review_requests.doctor_id" in report_scope
    assert "report_review_requests.patient_id" in report_scope
    assert "report_review_requests.status" in report_scope


def test_message_rejects_admin_and_unrelated_clinician_before_write():
    db = FakeDB(role="admin")
    denied(lambda: send_message(MessageSend(doctor_id=33, patient_id=22, message="Hello"), db=db,
                                current_user=token("admin"), _limiter=None), 403)
    db = FakeDB()
    db.rows[Doctor] = SimpleNamespace(id=33, user_id=99, status="Active", department_id=5)
    db.get_doctor_user = SimpleNamespace(id=99, role="doctor", password_hash="hash")
    denied(lambda: send_message(MessageSend(doctor_id=33, patient_id=22, message="Hello"), db=db,
                                current_user=token(), _limiter=None), 403)
    assert db.commits == 0


def test_message_rejects_wrong_appointment_owner_and_no_relationship():
    db = FakeDB(visit=True)
    db.rows[Appointment] = SimpleNamespace(id=99, patient_id=88, doctor_id=33, status="CONFIRMED")
    denied(lambda: send_message(MessageSend(doctor_id=33, patient_id=22, appointment_id=99, message="Hello"),
                                db=db, current_user=token(), _limiter=None), 404)
    db.rows[Appointment] = None
    db.rows[Encounter] = None
    denied(lambda: send_message(MessageSend(doctor_id=33, patient_id=22, message="Hello"),
                                db=db, current_user=token(), _limiter=None), 404)
    assert not any(isinstance(row, PatientDoctorMessage) for row in db.added)


def test_patient_cannot_spoof_patient_id_or_message_unrelated_doctor():
    db = FakeDB(role="patient")
    db.actor.id = 11
    db.rows[Doctor] = SimpleNamespace(id=33, user_id=77, status="Active", department_id=5)
    db.get_doctor_user = SimpleNamespace(id=77, role="doctor", password_hash="hash")
    denied(lambda: send_message(MessageSend(doctor_id=33, patient_id=22, message="Hello"),
                                db=db, current_user=token("patient"), _limiter=None), 403)
    assert db.commits == 0


def test_patient_message_with_matching_confirmed_appointment_is_preserved():
    db = FakeDB(role="patient")
    db.rows[Doctor] = SimpleNamespace(id=33, user_id=77, status="Active", department_id=5)
    db.get_doctor_user = SimpleNamespace(id=77, role="doctor", password_hash="hash")
    db.rows[Appointment] = SimpleNamespace(id=99, patient_id=11, doctor_id=33, status="CONFIRMED")
    assert send_message(MessageSend(doctor_id=33, appointment_id=99, message="Appointment question"),
                        db=db, current_user=token("patient"), _limiter=None)["message"] == "Message sent successfully"
    message = next(row for row in db.added if isinstance(row, PatientDoctorMessage))
    assert (message.patient_id, message.doctor_id, message.appointment_id, message.sender_id) == (11, 33, 99, 11)


def test_active_conversation_cannot_be_hidden_or_deleted():
    db = FakeDB(role="patient")
    db.rows[ClinicalConversation] = SimpleNamespace(id=77, patient_id=11, status="OPEN")
    denied(lambda: delete_patient_conversation(77, db=db, current_user=token("patient")), 409)
    assert db.deletes == 0 and db.commits == 0


def test_resolved_conversation_hide_appends_event_without_deleting_history():
    db = FakeDB(role="patient")
    db.rows[ClinicalConversation] = SimpleNamespace(id=77, patient_id=11, status="RESOLVED")
    result = delete_patient_conversation(77, db=db, current_user=token("patient"))
    assert result["hidden"] is True and db.deletes == 0 and db.commits == 1
    assert len(db.added) == 1 and isinstance(db.added[0], ClinicalEvent)
    assert db.added[0].event_type == "PATIENT_HIDDEN" and db.added[0].actor_user_id == 11
    db.rows[ClinicalEvent] = SimpleNamespace(id=88)
    delete_patient_conversation(77, db=db, current_user=token("patient"))
    assert len(db.added) == 1 and db.commits == 1


def test_admin_cannot_hide_patient_conversation():
    db = FakeDB(role="admin")
    db.rows[ClinicalConversation] = SimpleNamespace(id=77, patient_id=22, status="RESOLVED")
    denied(lambda: delete_patient_conversation(77, db=db, current_user=token("admin")), 403)
    assert db.deletes == 0


def test_patient_history_list_excludes_hidden_resolved_conversations():
    db = FakeDB(role="patient")
    assert get_my_conversations(db=db, current_user=token("patient")) == []
    scope = " ".join(str(c.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
                     for model, conditions in db.filters if model is ClinicalConversation for c in conditions)
    assert "PATIENT_HIDDEN" in scope and "clinical_events.actor_user_id" in scope
