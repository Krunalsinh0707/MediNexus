"""Source-only Phase 2D guards; never opens SessionLocal or PostgreSQL."""
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from src.clinical_chat import access_policy
from src.models import AuditLog, DoctorReview, MedicalReport
from src.clinical_chat.clinical_actions import create_report_review_request
from src.routers import clinical_chat_router as chat
from src.routers import appointments_router as appointments
from src.routers.appointments_router import APPOINTMENT_TRANSITIONS


def actor(role="doctor", user_id=7):
    return SimpleNamespace(role=role, user_id=user_id)


class Query:
    def __init__(self, row):
        self.row = row

    def filter(self, *_args):
        return self

    def with_for_update(self):
        return self

    def populate_existing(self):
        return self

    def first(self):
        return self.row


class DB:
    def __init__(self, conversation):
        self.conversation = conversation
        self.added = []

    def query(self, _model):
        return Query(self.conversation)

    def add(self, value):
        self.added.append(value)

    def commit(self):
        pass

    def rollback(self):
        pass


def denied(call, code):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == code


def conversation(**kwargs):
    values = dict(id=9, status="AWAITING_DOCTOR", assigned_doctor_id=23,
                  urgency="MODERATE", escalation_status="NONE", department_id=4)
    values.update(kwargs)
    return SimpleNamespace(**values)


def test_department_reader_cannot_reply_or_resolve_someone_elses_conversation(monkeypatch):
    monkeypatch.setattr(access_policy, "get_doctor_profile", lambda *_: SimpleNamespace(id=55, user=actor()))
    monkeypatch.setattr(access_policy, "can_doctor_access_conversation", lambda *_: (True, "Department team"))
    db = DB(None)
    conv = conversation()
    assert not access_policy.can_doctor_modify_conversation(db, conv, actor(), "reply")
    assert not access_policy.can_doctor_modify_conversation(db, conv, actor(), "resolve")


def test_unassigned_team_can_claim_but_cannot_reply_before_assignment(monkeypatch):
    monkeypatch.setattr(access_policy, "get_doctor_profile", lambda *_: SimpleNamespace(id=55, user=actor()))
    monkeypatch.setattr(access_policy, "can_doctor_access_conversation", lambda *_: (True, "Department team"))
    conv = conversation(assigned_doctor_id=None)
    assert access_policy.can_doctor_modify_conversation(DB(None), conv, actor(), "assign")
    assert not access_policy.can_doctor_modify_conversation(DB(None), conv, actor(), "reply")


def test_inactive_clinician_cannot_modify_even_when_assigned(monkeypatch):
    monkeypatch.setattr(access_policy, "get_doctor_profile", lambda *_: None)
    assert not access_policy.can_doctor_modify_conversation(DB(None), conversation(), actor(), "reply")


def test_chat_doctor_profile_query_requires_active_credentialed_clinician():
    class CaptureQuery(Query):
        def join(self, *_args):
            return self

        def filter(self, *conditions):
            self.conditions = conditions
            return self

    class CaptureDB:
        def query(self, _model):
            self.statement = CaptureQuery(None)
            return self.statement

    db = CaptureDB()
    assert access_policy.get_doctor_profile(db, 7) is None
    predicates = " ".join(str(c) for c in db.statement.conditions)
    assert "doctors.status" in predicates and "users.password_hash" in predicates
    assert "users.role" in predicates


def test_reply_orchestration_has_no_missing_clinician_fallback():
    from src.clinical_chat.orchestration import orchestrator
    denied(lambda: orchestrator.process_doctor_reply(DB(None), conversation(), 7, "Advice"), 403)


def test_resolved_chat_refuses_patient_and_clinician_messages(monkeypatch):
    conv = conversation(status="RESOLVED")
    for role in ("patient", "doctor"):
        denied(lambda: chat.post_conversation_message(9, chat.SendMessageRequest(message="Hello"),
                                                      db=DB(conv), current_user=actor(role)), 409)


def test_alert_acknowledgement_requires_pending_state(monkeypatch):
    monkeypatch.setattr(chat, "can_doctor_modify_conversation", lambda *_: True)
    denied(lambda: chat.acknowledge_alert(9, chat.AcknowledgeAlertRequest(),
                                           db=DB(conversation()), current_user=actor()), 409)


def test_escalation_rejects_equal_or_lower_urgency(monkeypatch):
    monkeypatch.setattr(chat, "can_doctor_modify_conversation", lambda *_: True)
    for urgency in ("MODERATE", "NORMAL"):
        denied(lambda: chat.escalate_conversation(9, chat.EscalateConversationRequest(
            urgency=urgency, reason="Needs review"), db=DB(conversation()), current_user=actor()), 409)


def test_escalation_audit_excludes_clinical_reason(monkeypatch):
    monkeypatch.setattr(chat, "can_doctor_modify_conversation", lambda *_: True)
    monkeypatch.setattr(chat.orchestrator, "escalate_conversation", lambda **kwargs: kwargs["conversation"])
    db = DB(conversation())
    chat.escalate_conversation(9, chat.EscalateConversationRequest(
        urgency="HIGH_PRIORITY", reason="Sensitive clinical narrative"), db=db, current_user=actor())
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert audit.action == "clinical_chat_escalated"
    assert "Sensitive clinical narrative" not in str(audit.details)


def test_resolve_requires_response_and_acknowledged_alert(monkeypatch):
    monkeypatch.setattr(chat, "can_doctor_modify_conversation", lambda *_: True)
    for conv in (conversation(), conversation(status="ESCALATED", escalation_status="PENDING_ACK")):
        denied(lambda: chat.resolve_conversation(9, chat.ResolveConversationRequest(),
                                                 db=DB(conv), current_user=actor()), 409)


def test_department_only_assignment_is_rejected_before_orchestration(monkeypatch):
    monkeypatch.setattr(chat, "can_doctor_modify_conversation", lambda *_: True)
    denied(lambda: chat.assign_conversation(9, chat.AssignDoctorRequest(department_id=4),
                                             db=DB(conversation()), current_user=actor()), 400)


def test_appointment_statuses_are_monotonic_and_terminal():
    assert APPOINTMENT_TRANSITIONS["REQUESTED"] == {"CONFIRMED", "REJECTED", "CANCELLED"}
    assert APPOINTMENT_TRANSITIONS["CONFIRMED"] == {"CANCELLED", "COMPLETED", "NO_SHOW"}
    assert all(state not in APPOINTMENT_TRANSITIONS for state in ("REJECTED", "CANCELLED", "COMPLETED", "NO_SHOW"))


def test_terminal_appointment_cannot_be_reopened_without_a_write(monkeypatch):
    monkeypatch.setattr(appointments, "refuse_linked_appointment_change", lambda *_: None)
    appointment = SimpleNamespace(id=12, status="CANCELLED", patient_id=7, doctor_id=23)
    class AppointmentDB(DB):
        def __init__(self):
            super().__init__(appointment)
            self.added = []
            self.commits = 0

        def add(self, value):
            self.added.append(value)

        def commit(self):
            self.commits += 1

    db = AppointmentDB()
    denied(lambda: appointments.update_appointment_status(
        12, appointments.AppointmentStatusUpdate(status="CONFIRMED"),
        db=db, current_user=actor("patient")), 400)
    denied(lambda: appointments.update_appointment_status(
        12, appointments.AppointmentStatusUpdate(status="CANCELLED"),
        db=db, current_user=actor("patient")), 409)
    assert appointment.status == "CANCELLED" and db.added == [] and db.commits == 0


def test_department_admin_cannot_change_global_chat_routing():
    denied(lambda: chat.create_routing_rule(chat.RoutingRuleCreateRequest(
        category_or_indicator="urgent", department_id=4), db=DB(None), current_user=actor("department_admin")), 403)
    denied(lambda: chat.list_doctor_memberships(db=DB(None), current_user=actor("doctor")), 403)


def test_signed_report_cannot_be_submitted_for_overwriting_review():
    class ReportDB:
        def __init__(self):
            self.writes = 0

        def query(self, model):
            key = getattr(model, "class_", model)
            row = (SimpleNamespace(id=5, patient_id=7) if key is MedicalReport
                   else SimpleNamespace(id=8) if key is DoctorReview else None)
            return Query(row)

        def add(self, _row):
            self.writes += 1

        def commit(self):
            self.writes += 1

    db = ReportDB()
    result = create_report_review_request(db, patient_id=7, report_id=5, doctor_id=23)
    assert result["error"] == "ALREADY_REVIEWED" and db.writes == 0
