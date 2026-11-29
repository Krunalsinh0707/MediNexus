"""Pure and mocked scheduling checks; no engine or application startup."""

from datetime import date, datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from sqlalchemy.exc import IntegrityError

from src import appointment_service as scheduling
from src.models import Appointment, AuditLog, Doctor, Notification, User


def test_fixed_half_hour_slots_and_boundaries():
    assert len(scheduling.SLOT_LABELS) == 16
    assert scheduling.SLOT_LABELS[0] == "09:00 AM"
    assert scheduling.SLOT_LABELS[-1] == "04:30 PM"
    assert "05:00 PM" not in scheduling.SLOT_LABELS
    assert "09:15 AM" not in scheduling.SLOT_LABELS


@pytest.mark.parametrize("value", [None, "", "2026-02-30", "2026/12/01", "2026-12-01T10:00:00"])
def test_invalid_date_rejected(value):
    with pytest.raises(scheduling.SchedulingError) as error:
        scheduling.parse_appointment_date(value)
    assert error.value.code == "INVALID_DATE"


def test_same_day_and_timezone_boundary():
    now = datetime.fromisoformat("2026-12-01T03:45:00+00:00")  # 09:15 IST
    with pytest.raises(scheduling.SchedulingError) as error:
        scheduling.validate_slot(date(2026, 12, 1), "09:00 AM",
                                 hospital_timezone="Asia/Kolkata", now=now)
    assert error.value.code == "PAST_SLOT"
    assert scheduling.validate_slot(date(2026, 12, 1), "09:30 AM",
                                    hospital_timezone="Asia/Kolkata", now=now) == datetime(2026, 12, 1, 9, 30)
    with pytest.raises(scheduling.SchedulingError):
        scheduling.validate_slot(date(2026, 12, 1), "05:00 PM",
                                 hospital_timezone="Asia/Kolkata", now=now)


def _booking_db(*, active=None, patient_role="patient", appointment=None):
    patient = SimpleNamespace(id=22, role=patient_role)
    doctor = SimpleNamespace(id=7, status="Active", availability={"days": ["Tuesday"]},
                             department_id=3, user_id=11, user=SimpleNamespace(full_name="Test Doctor"))
    db = MagicMock()
    db.execute.return_value.scalar_one_or_none.return_value = True
    def query(model):
        result = MagicMock()
        if model is User:
            result.filter.return_value.first.return_value = patient
        elif model is Doctor:
            result.filter.return_value.first.return_value = doctor
        elif model is Appointment:
            result.filter.return_value.all.return_value = active or []
            # Rescheduling adds an exclusion filter for the appointment being moved.
            result.filter.return_value.filter.return_value.all.return_value = active or []
            result.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = appointment
        else:
            raise AssertionError(f"Unexpected model: {model}")
        return result
    db.query.side_effect = query
    return db


def test_booking_uses_selected_slot_and_one_session_for_records():
    db = _booking_db()
    row = scheduling.book(db, patient_id=22, doctor_id=7, target_date="2099-12-01",
                          slot="10:30 AM", department_id=3, hospital_timezone="Asia/Kolkata")
    # Use an actual Tuesday for the doctor's mocked workday.
    assert row.appointment_date == datetime(2099, 12, 1, 10, 30)
    assert row.time_slot == "10:30 AM"
    assert {type(call.args[0]) for call in db.add.call_args_list} == {Appointment, Notification, AuditLog}
    db.commit.assert_not_called()


def test_duplicate_slot_and_wrong_patient_role_write_nothing():
    claimed = SimpleNamespace(appointment_date=datetime(2099, 12, 1, 10, 30))
    for db in (_booking_db(active=[claimed]), _booking_db(patient_role="admin")):
        with pytest.raises(scheduling.SchedulingError):
            scheduling.book(db, patient_id=22, doctor_id=7, target_date="2099-12-01",
                            slot="10:30 AM", hospital_timezone="Asia/Kolkata")
        db.add.assert_not_called()
        db.commit.assert_not_called()


def test_missing_index_fails_before_booking_write():
    db = _booking_db()
    db.execute.return_value.scalar_one_or_none.return_value = None
    with pytest.raises(scheduling.SchedulingError) as error:
        scheduling.book(db, patient_id=22, doctor_id=7, target_date="2099-12-01",
                        slot="10:30 AM", hospital_timezone="Asia/Kolkata")
    assert error.value.code == "SCHEDULING_NOT_READY"
    db.add.assert_not_called()


def test_availability_uses_same_canonical_slot_as_booking():
    db = _booking_db(active=[SimpleNamespace(appointment_date=datetime(2099, 12, 1, 10, 30))])
    result = scheduling.availability(db, 7, date(2099, 12, 1), hospital_timezone="Asia/Kolkata")
    assert result["timezone"] == "Asia/Kolkata"
    assert result["slots"] == list(scheduling.SLOT_LABELS)
    assert "10:30 AM" in result["unavailable_slots"]
    assert "10:30 AM" not in result["available_slots"]
    assert "10:00 AM" in result["available_slots"]
    assert result["booked_slots_count"] == 1
    db.commit.assert_not_called()


def test_reschedule_conflict_preserves_original_in_mock(monkeypatch):
    import src.encounter_service as encounters
    monkeypatch.setattr(encounters, "refuse_linked_appointment_change", lambda *_: None)
    original = SimpleNamespace(id=18, patient_id=22, doctor_id=7, status="CONFIRMED",
                               appointment_date=datetime(2099, 12, 1, 9, 0), time_slot="09:00 AM")
    claimed = SimpleNamespace(appointment_date=datetime(2099, 12, 1, 10, 30))
    db = _booking_db(active=[claimed], appointment=original)
    with pytest.raises(scheduling.SchedulingError) as error:
        scheduling.reschedule(db, patient_id=22, appointment_id=18,
                              target_date="2099-12-01", slot="10:30 AM",
                              hospital_timezone="Asia/Kolkata")
    assert error.value.status_code == 409
    assert (original.appointment_date, original.time_slot, original.status) == (
        datetime(2099, 12, 1, 9, 0), "09:00 AM", "CONFIRMED")
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_unique_index_race_maps_to_conflict_without_commit():
    db = _booking_db()
    original = SimpleNamespace(sqlstate="23505", diag=SimpleNamespace(constraint_name=scheduling.SLOT_INDEX))
    db.flush.side_effect = IntegrityError("mock insert", {}, original)
    with pytest.raises(scheduling.SchedulingError) as error:
        scheduling.book(db, patient_id=22, doctor_id=7, target_date="2099-12-01",
                        slot="10:30 AM", hospital_timezone="Asia/Kolkata")
    assert error.value.status_code == 409
    db.commit.assert_not_called()


@pytest.mark.parametrize("failure_point", ["during_intent", "after_booking"])
def test_chat_booking_error_rolls_back_without_commit(monkeypatch, failure_point):
    from src.clinical_chat import orchestration as chat
    from src.clinical_chat.intent_service import IntentResult

    db = MagicMock()
    db.query.return_value.filter.return_value.order_by.return_value.limit.return_value.all.return_value = []
    conversation = SimpleNamespace(
        id=5, title="Existing consultation", urgency="NORMAL", department_id=None,
        assigned_doctor_id=None, status="OPEN", escalation_status="NONE",
        workflow_state=None, updated_at=None,
    )
    monkeypatch.setattr(chat.classifier, "classify", lambda _message: {
        "urgency": "NORMAL", "category": "GENERAL", "evidence_codes": [],
        "emergency_notice": None, "confidence": 1.0,
        "model_rule_version": "test", "human_review_required": False,
    })
    monkeypatch.setattr(chat.clinical_router, "route_conversation", lambda **_kwargs: (None, None, "test"))

    def fake_intent(**kwargs):
        assert kwargs["db"] is db
        with db.begin_nested():
            db.add(Appointment(patient_id=22, doctor_id=7, appointment_date=datetime(2099, 12, 1, 10, 30),
                               time_slot="10:30 AM", status="REQUESTED"))
            db.flush()
            db.add(Notification(user_id=11, title="Booking", message="Synthetic booking", type="APPOINTMENT"))
            db.add(AuditLog(user_id=22, action="appointment_requested", details={"appointment_id": 99}))
            db.flush()
        if failure_point == "during_intent":
            raise RuntimeError("synthetic failure after booking flush")
        return IntentResult(
            intent="BOOK_APPOINTMENT", confidence=1.0, is_ambiguous=False,
            response_text="Synthetic booking complete", action_result={"success": True},
        )

    def fake_audit(**kwargs):
        if failure_point == "after_booking" and kwargs["event_type"] == "INTENT_BOOK_APPOINTMENT":
            raise RuntimeError("synthetic failure after booking result")

    monkeypatch.setattr(chat.intent_service, "process_intent_structured", fake_intent)
    monkeypatch.setattr(chat.audit_service, "log_event", fake_audit)
    with pytest.raises(RuntimeError, match="synthetic failure after booking"):
        chat.orchestrator.process_patient_message(db, conversation, 22, "Book this slot")

    assert {type(call.args[0]) for call in db.add.call_args_list} >= {Appointment, Notification, AuditLog}
    db.rollback.assert_called_once_with()
    db.commit.assert_not_called()


def _cancellation_db(status="REQUESTED"):
    app = SimpleNamespace(id=18, patient_id=22, doctor_id=7, status=status,
                          appointment_date=datetime(2099, 12, 1, 10, 30), time_slot="10:30 AM")
    db = MagicMock()
    app_query = MagicMock()
    app_query.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = app
    db.query.side_effect = lambda model: (
        app_query if model is Appointment else
        _cancellation_party_query(model) if model in (Doctor, User) else
        MagicMock()
    )
    return db, app, app_query


def _cancellation_party_query(model):
    query = MagicMock()
    query.filter.return_value.first.return_value = (
        SimpleNamespace(user_id=11) if model is Doctor else SimpleNamespace(full_name="Synthetic Patient")
    )
    return query


@pytest.mark.parametrize("status", ["REQUESTED", "CONFIRMED"])
def test_chat_cancellation_is_pending_until_request_commit(monkeypatch, status):
    from src.clinical_chat import clinical_actions as actions

    monkeypatch.setattr(actions, "refuse_linked_appointment_change", lambda *_: None)
    db, app, _ = _cancellation_db(status)
    result = actions.cancel_patient_appointment(db, 22, app.id)

    assert result["success"] is True
    assert app.status == "CANCELLED"
    assert any(isinstance(call.args[0], Notification) for call in db.add.call_args_list)
    db.commit.assert_not_called()
    db.rollback.assert_not_called()


@pytest.mark.parametrize("status", ["NO_SHOW", "COMPLETED", "REJECTED", "CANCELLED"])
def test_chat_cancellation_rejects_invalid_status_without_write(monkeypatch, status):
    from src.clinical_chat import clinical_actions as actions

    monkeypatch.setattr(actions, "refuse_linked_appointment_change",
                        lambda *_: pytest.fail("Encounter check must follow status validation"))
    db, app, _ = _cancellation_db(status)
    result = actions.cancel_patient_appointment(db, 22, app.id)

    assert result["success"] is False
    assert result["error"] == "INVALID_STATE"
    assert app.status == status
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_chat_cancellation_rechecks_status_under_lock_after_listing(monkeypatch):
    from src.clinical_chat import clinical_actions as actions
    from src.clinical_chat import intent_service as intents

    db, app, app_query = _cancellation_db("NO_SHOW")
    monkeypatch.setattr(actions, "refuse_linked_appointment_change",
                        lambda *_: pytest.fail("Stale status must be rejected"))
    monkeypatch.setattr(intents, "list_patient_appointments", lambda *_: {
        "success": True, "appointments": [{"id": app.id, "status": "REQUESTED"}],
    })
    result = intents.intent_service._handle_appointment_cancel_intent(db, 22, None)

    assert result.action_result["error"] == "INVALID_STATE"
    assert result.response_text == result.action_result["message"]
    assert "successfully cancelled" not in result.response_text
    app_query.filter.return_value.with_for_update.assert_called_once_with()
    app_query.filter.return_value.with_for_update.return_value.populate_existing.assert_called_once_with()
    db.commit.assert_not_called()


def test_chat_cancellation_confirmation_reports_failure(monkeypatch):
    from src.clinical_chat import intent_service as intents

    state = {"workflow_type": "CANCEL_APPOINTMENT", "step": "AWAITING_CONFIRMATION",
             "entity_ids": {"appointment_id": 18}}
    conversation = SimpleNamespace(workflow_state=state)
    failure = {"success": False, "error": "INVALID_STATE",
               "message": "This appointment cannot be cancelled from its current status."}
    monkeypatch.setattr(intents, "cancel_patient_appointment", lambda *_: failure)

    result = intents.intent_service._handle_active_workflow(
        MagicMock(), 22, "yes", "yes", conversation)

    assert result.action_result is failure
    assert result.response_text == failure["message"]
    assert result.workflow_state is state
    assert conversation.workflow_state is state


def test_chat_cancellation_later_audit_failure_rolls_back(monkeypatch):
    from src.clinical_chat import clinical_actions as actions
    from src.clinical_chat import orchestration as chat
    from src.clinical_chat.intent_service import IntentResult

    db, app, _ = _cancellation_db()
    monkeypatch.setattr(actions, "refuse_linked_appointment_change", lambda *_: None)
    conversation = SimpleNamespace(id=5, title="Existing consultation", urgency="NORMAL",
                                   department_id=None, assigned_doctor_id=None, status="OPEN",
                                   escalation_status="NONE", workflow_state=None, updated_at=None)
    monkeypatch.setattr(chat.classifier, "classify", lambda _: {
        "urgency": "NORMAL", "category": "GENERAL", "evidence_codes": [],
        "emergency_notice": None, "confidence": 1.0, "model_rule_version": "test",
        "human_review_required": False,
    })
    monkeypatch.setattr(chat.clinical_router, "route_conversation",
                        lambda **_: (None, None, "test"))

    def cancel_intent(**kwargs):
        assert kwargs["db"] is db
        action = actions.cancel_patient_appointment(db, 22, app.id)
        assert action["success"] is True
        return IntentResult(intent="CANCEL_APPOINTMENT", confidence=1.0,
                            is_ambiguous=False, response_text=action["message"],
                            action_result=action)

    def fail_later(**kwargs):
        if kwargs["event_type"] == "INTENT_CANCEL_APPOINTMENT":
            raise RuntimeError("synthetic later audit failure")

    monkeypatch.setattr(chat.intent_service, "process_intent_structured", cancel_intent)
    monkeypatch.setattr(chat.audit_service, "log_event", fail_later)
    with pytest.raises(RuntimeError, match="synthetic later audit failure"):
        chat.orchestrator.process_patient_message(db, conversation, 22, "Cancel my appointment")

    db.rollback.assert_called_once_with()
    db.commit.assert_not_called()


def test_chat_action_unexpected_failure_does_not_own_caller_transaction(monkeypatch):
    from src.clinical_chat import clinical_actions as actions

    db, app, _ = _cancellation_db()
    monkeypatch.setattr(actions, "refuse_linked_appointment_change", lambda *_: None)
    original_query = db.query.side_effect
    calls = 0
    def fail_after_status_change(model):
        nonlocal calls
        calls += 1
        if calls > 1:
            raise RuntimeError("synthetic notification lookup failure")
        return original_query(model)
    db.query.side_effect = fail_after_status_change
    with pytest.raises(RuntimeError, match="notification lookup failure"):
        actions.cancel_patient_appointment(db, 22, app.id)
    assert app.status == "CANCELLED"  # Pending in the caller's session until its rollback.
    db.commit.assert_not_called()
    db.rollback.assert_not_called()


def test_chat_booking_flush_failure_propagates_without_nested_rollback(monkeypatch):
    from src.clinical_chat import clinical_actions as actions

    db = MagicMock()
    monkeypatch.setattr(actions, "book_slot", lambda *_args, **_kwargs: (_ for _ in ()).throw(
        RuntimeError("synthetic booking flush failure")))
    with pytest.raises(RuntimeError, match="booking flush failure"):
        actions.create_appointment_request(db, 22, 7, date(2099, 12, 1), "10:30 AM")
    db.commit.assert_not_called()
    db.rollback.assert_not_called()


def test_chat_report_review_action_flushes_without_committing_caller_work():
    from src.clinical_chat import clinical_actions as actions
    from src.models import MedicalReport, DoctorReview, ReportReviewRequest

    report = SimpleNamespace(id=8, patient_id=22, doctor_id=7, department_id=3,
                             report_title="Synthetic report")
    doctor = SimpleNamespace(id=7, user_id=11, department_id=3,
                             user=SimpleNamespace(full_name="Test Doctor"))
    db = MagicMock()
    def query(model):
        result = MagicMock()
        if model is MedicalReport:
            result.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = report
        elif model is Doctor:
            result.join.return_value.filter.return_value.first.return_value = doctor
        elif model is User:
            result.filter.return_value.first.return_value = SimpleNamespace(full_name="Synthetic Patient")
        elif model is DoctorReview.id or model is ReportReviewRequest:
            result.filter.return_value.first.return_value = None
        else:
            raise AssertionError(model)
        return result
    db.query.side_effect = query
    result = actions.create_report_review_request(db, 22, 8)
    assert result["success"] is True
    assert any(isinstance(call.args[0], Notification) for call in db.add.call_args_list)
    db.flush.assert_called_once_with()
    db.commit.assert_not_called()
    db.rollback.assert_not_called()


@pytest.mark.parametrize("failure", [None, "patient_flush", "assistant_flush", "commit"])
def test_chat_message_owner_commits_or_rolls_back_entire_request(monkeypatch, failure):
    from src.clinical_chat import orchestration as chat
    from src.clinical_chat.intent_service import IntentResult

    db = MagicMock()
    db.query.return_value.filter.return_value.order_by.return_value.limit.return_value.all.return_value = []
    conversation = SimpleNamespace(id=5, title="Existing consultation", urgency="NORMAL",
                                   department_id=None, assigned_doctor_id=None, status="OPEN",
                                   escalation_status="NONE", workflow_state=None, updated_at=None)
    monkeypatch.setattr(chat.classifier, "classify", lambda _: {
        "urgency": "NORMAL", "category": "GENERAL", "evidence_codes": [],
        "emergency_notice": None, "confidence": 1.0, "model_rule_version": "test",
        "human_review_required": False,
    })
    monkeypatch.setattr(chat.clinical_router, "route_conversation",
                        lambda **_: (None, None, "test"))
    monkeypatch.setattr(chat.audit_service, "log_event", lambda **_: None)
    monkeypatch.setattr(chat.intent_service, "process_intent_structured", lambda **_: IntentResult(
        intent="CANCEL_APPOINTMENT", confidence=1.0, is_ambiguous=False,
        response_text="This appointment cannot be cancelled from its current status.",
        action_result={"success": False, "error": "INVALID_STATE"},
    ))
    if failure in {"patient_flush", "assistant_flush"}:
        db.flush.side_effect = [RuntimeError("synthetic flush failure")] if failure == "patient_flush" else [
            None, None, RuntimeError("synthetic flush failure")]
    elif failure == "commit":
        db.commit.side_effect = RuntimeError("synthetic commit failure")

    if failure:
        with pytest.raises(RuntimeError):
            chat.orchestrator.process_patient_message(db, conversation, 22, "Cancel appointment")
        db.rollback.assert_called_once_with()
        assert db.commit.call_count == (1 if failure == "commit" else 0)
    else:
        result = chat.orchestrator.process_patient_message(db, conversation, 22, "Cancel appointment")
        assert "cannot be cancelled" in result["assistant_message"]["body"]
        db.commit.assert_called_once_with()
        db.rollback.assert_not_called()


def test_new_conversation_with_initial_message_has_one_commit(monkeypatch):
    from src.clinical_chat import orchestration as chat

    db = MagicMock()
    monkeypatch.setattr(chat.audit_service, "log_event", lambda **_: None)
    seen = []
    monkeypatch.setattr(chat.orchestrator, "_process_patient_message",
                        lambda *args, **kwargs: seen.append(kwargs["message_text"]))
    chat.orchestrator.create_conversation(db, 22, initial_message="Book appointment")
    assert seen == ["Book appointment"]
    db.commit.assert_called_once_with()
    db.rollback.assert_not_called()
