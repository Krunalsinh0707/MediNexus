"""Opt-in persisted QA-009 proof on the exact disposable PostgreSQL target."""

from datetime import date, timedelta
from concurrent.futures import ThreadPoolExecutor
from threading import Event
import os
import sys
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import (require_target, verify_identity,
                                    verify_required_objects, verify_schema_layout)
from src.schema_registry import current_metadata
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.models import (User, Doctor, Department, Appointment, Notification, AuditLog,
                        ClinicalConversation, ClinicalMessage, ClinicalEvent)
from src.appointment_service import book, SchedulingError
from src.clinical_chat import orchestration as chat
from src.clinical_chat import clinical_actions as actions
from src.clinical_chat.intent_service import IntentResult


pytestmark = pytest.mark.skipif(os.environ.get("HMS_QA009_PERSISTED") != "1",
                                reason="QA-009 persisted writes need explicit opt-in")


def _checked_connection(engine, *, read_only=False):
    connection = engine.connect()
    transaction = connection.begin()
    try:
        if read_only:
            connection.execute(text("SET TRANSACTION READ ONLY"))
        verify_identity(connection, engine.url, persisted_system_id(target := persisted_target()), target=target)
        verify_schema_layout(connection, current_metadata())
        verify_required_objects(connection)
        return connection, transaction
    except Exception:
        transaction.rollback()
        connection.close()
        raise


def _counts(engine, marker):
    connection, transaction = _checked_connection(engine, read_only=True)
    try:
        return dict(connection.execute(text(
            "SELECT 'appointment' AS kind, count(*) FROM appointments a JOIN users u "
            "ON u.id=a.patient_id WHERE u.email=:email UNION ALL "
            "SELECT 'message',count(*) FROM clinical_messages m JOIN clinical_conversations c "
            "ON c.id=m.conversation_id JOIN users u ON u.id=c.patient_id WHERE u.email=:email UNION ALL "
            "SELECT 'event',count(*) FROM clinical_events e JOIN clinical_conversations c "
            "ON c.id=e.conversation_id JOIN users u ON u.id=c.patient_id WHERE u.email=:email UNION ALL "
            "SELECT 'notification',count(*) FROM notifications n JOIN users u ON u.id=n.user_id "
            "WHERE u.email=('doctor-' || :email) UNION ALL "
            "SELECT 'audit',count(*) FROM audit_logs a JOIN users u ON u.id=a.user_id "
            "WHERE u.email=:email"
        ), {"email": marker}).all())
    finally:
        transaction.rollback()
        connection.close()


@pytest.fixture(scope="module")
def lab():
    url = require_target()
    linux_target = persisted_target()
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(linux_target))
    marker = "qa009-" + uuid4().hex + "@example.test"
    base = 1_400_000_000 + uuid4().int % 300_000_000
    patient_id, clinician_id, department_id, doctor_id = base, base+1, base+2, base+3
    target = date.today() + timedelta(days=21)
    while target.weekday() >= 5:
        target += timedelta(days=1)
    connection, transaction = _checked_connection(engine)
    try:
        with Session(bind=connection) as db:
            db.add_all([
                User(id=patient_id, full_name="QA009 Synthetic Patient", role="patient",
                     email=marker, mobile_no="7000000001", password_hash="qa009-only"),
                User(id=clinician_id, full_name="QA009 Synthetic Doctor", role="doctor",
                     email="doctor-"+marker, mobile_no="8000000001", password_hash="qa009-only"),
                Department(id=department_id, name="QA009-"+marker, code="Q"+uuid4().hex[:12]),
            ])
            db.flush()
            db.add(Doctor(id=doctor_id, user_id=clinician_id, department_id=department_id,
                          specialization="QA009", qualification="QA009", status="Active",
                          availability={"days": "all"}))
            db.flush()
        transaction.commit()
    except Exception:
        transaction.rollback()
        engine.dispose()
        raise
    finally:
        connection.close()
    try:
        yield engine, marker, patient_id, clinician_id, department_id, doctor_id, target
    finally:
        connection, transaction = _checked_connection(engine)
        try:
            # Every predicate is scoped to this run's exact synthetic identifiers.
            connection.execute(text("DELETE FROM clinical_conversations WHERE patient_id=:p"), {"p": patient_id})
            connection.execute(text("DELETE FROM appointments WHERE patient_id=:p"), {"p": patient_id})
            connection.execute(text("DELETE FROM notifications WHERE user_id=:d"), {"d": clinician_id})
            connection.execute(text("DELETE FROM audit_logs WHERE user_id=:p"), {"p": patient_id})
            connection.execute(text("DELETE FROM doctors WHERE id=:d"), {"d": doctor_id})
            connection.execute(text("DELETE FROM departments WHERE id=:d"), {"d": department_id})
            connection.execute(text("DELETE FROM users WHERE id IN (:p,:d)"), {"p": patient_id,"d": clinician_id})
            transaction.commit()
        except Exception:
            transaction.rollback()
            raise
        finally:
            connection.close()
            engine.dispose()


def _classification(_message):
    return {"urgency": "NORMAL", "category": "GENERAL", "evidence_codes": [],
            "emergency_notice": None, "confidence": 0.9,
            "model_rule_version": "qa009", "human_review_required": False}


def _intent(action, response="QA009 safe response"):
    return IntentResult(intent="APPOINTMENT", confidence=1.0, is_ambiguous=False,
                        response_text=response, action_result=action)


def _chat_patches(intent):
    return (patch.object(chat.classifier, "classify", _classification),
            patch.object(chat.clinical_router, "route_conversation",
                         return_value=(None, None, "qa009")),
            patch.object(chat.intent_service, "process_intent_structured", side_effect=intent),
            patch.object(chat.llm_service, "generate_patient_reply",
                         side_effect=AssertionError("external LLM path")))


def _send(engine, patient_id, conversation_id, message, intent):
    connection, transaction = _checked_connection(engine)
    try:
        with Session(bind=connection, join_transaction_mode="control_fully") as db:
            conversation = db.get(ClinicalConversation, conversation_id)
            patches = _chat_patches(intent)
            with patches[0], patches[1], patches[2], patches[3]:
                result = chat.ClinicalChatOrchestrator().process_patient_message(
                    db, conversation, patient_id, message)
        # Orchestrator owns commit; this outer transaction must be inactive.
        assert not transaction.is_active
        return result
    finally:
        if transaction.is_active:
            transaction.rollback()
        connection.close()


def test_persisted_chat_booking_rejection_and_transition(lab):
    engine, marker, patient, clinician, department, doctor, target = lab
    connection, transaction = _checked_connection(engine)
    try:
        with Session(bind=connection, join_transaction_mode="control_fully") as db:
            with patch.object(chat.classifier, "classify", _classification), \
                 patch.object(chat.clinical_router, "route_conversation", return_value=(None,None,"qa009")), \
                 patch.object(chat.intent_service, "process_intent_structured",
                              return_value=_intent({"success":True})), \
                 patch.object(chat.llm_service, "generate_patient_reply", side_effect=AssertionError):
                conv = chat.ClinicalChatOrchestrator().create_conversation(
                    db, patient, initial_message="QA009 initial message")
                conversation_id = conv.id
        assert not transaction.is_active
    finally:
        if transaction.is_active: transaction.rollback()
        connection.close()
    before = _counts(engine, marker)
    assert before["message"] == 2  # one incoming and one assistant

    def booking(**kwargs):
        db = kwargs["db"]
        appt = book(db, patient_id=patient, doctor_id=doctor, target_date=target,
                    slot="10:00 AM", department_id=department)
        return _intent({"success":True,"appointment_id":appt.id})

    result = _send(engine, patient, conversation_id, "QA009 book", booking)
    assert result["action_result"]["success"]
    after = _counts(engine, marker)
    assert after["appointment"] == 1
    assert after["message"] == 4
    assert after["event"] == before["event"]+3
    assert after["notification"] == before["notification"]+1
    assert after["audit"] == before["audit"]+1

    def rejected(**kwargs):
        try:
            book(kwargs["db"], patient_id=patient, doctor_id=doctor, target_date=target,
                 slot="10:00 AM", department_id=department)
        except SchedulingError as exc:
            return _intent({"success":False,"error":exc.code}, "Slot unavailable")
        raise AssertionError("Duplicate booking unexpectedly succeeded")
    rejected_result = _send(engine, patient, conversation_id, "QA009 reject", rejected)
    assert rejected_result["action_result"]["success"] is False
    assert _counts(engine, marker)["appointment"] == 1

    connection, transaction = _checked_connection(engine)
    try:
        with Session(bind=connection) as db:
            app = db.query(Appointment).filter_by(patient_id=patient).one()
            app_id = app.id
        transaction.rollback()
    finally: connection.close()

    def rescheduling(**kwargs):
        outcome = actions.reschedule_patient_appointment(kwargs["db"], patient, app_id,
                                                          target, "10:30 AM")
        return _intent(outcome)
    assert _send(engine, patient, conversation_id, "QA009 reschedule", rescheduling)["action_result"]["success"]
    def cancelling(**kwargs):
        return _intent(actions.cancel_patient_appointment(kwargs["db"], patient, app_id))
    assert _send(engine, patient, conversation_id, "QA009 cancel", cancelling)["action_result"]["success"]
    connection, transaction = _checked_connection(engine, read_only=True)
    try:
        app = connection.execute(text("SELECT status,time_slot FROM appointments WHERE id=:a"),{"a":app_id}).one()
        assert app == ("CANCELLED","10:30 AM")
        assert connection.execute(text("SELECT count(*) FROM notifications WHERE user_id=:u"),{"u":clinician}).scalar_one() >= 2
        assert connection.execute(text("SELECT count(*) FROM audit_logs WHERE user_id=:u"),{"u":patient}).scalar_one() >= 2
    finally:
        transaction.rollback(); connection.close()


def test_precommit_failures_leave_no_partial_chat_or_appointment(lab):
    engine, marker, patient, _clinician, department, doctor, target = lab
    connection, transaction = _checked_connection(engine)
    try:
        with Session(bind=connection, join_transaction_mode="control_fully") as db:
            conv = ClinicalConversation(patient_id=patient, title="QA009 rollback",
                                        status="OPEN", urgency="NORMAL", escalation_status="NONE")
            db.add(conv)
            db.commit()
            conversation_id = conv.id
    finally:
        if transaction.is_active: transaction.rollback()
        connection.close()

    for stage in ("action", "notification", "audit", "assistant", "commit"):
        before = _counts(engine, marker)

        def intent(**kwargs):
            if stage == "action":
                raise RuntimeError("qa009 action fault")
            db = kwargs["db"]
            book(db, patient_id=patient, doctor_id=doctor, target_date=target,
                 slot="11:00 AM", department_id=department)
            return _intent({"success":True})

        def fail_flush(session, _ctx, _instances):
            if stage == "notification" and any(isinstance(row, Notification) for row in session.new):
                raise RuntimeError("qa009 notification fault")
            if stage == "assistant" and any(isinstance(row, ClinicalMessage) and row.sender_type == "assistant"
                                            for row in session.new):
                raise RuntimeError("qa009 assistant fault")

        original_audit = chat.audit_service.log_event

        def audit_failure(**kwargs):
            if stage == "audit" and kwargs.get("event_type") == "URGENCY_CLASSIFIED":
                raise RuntimeError("qa009 audit fault")
            return original_audit(**kwargs)

        original_commit = Session.commit

        def commit_failure(session):
            if stage == "commit":
                raise RuntimeError("qa009 precommit fault")
            return original_commit(session)

        event.listen(Session, "before_flush", fail_flush)
        try:
            with patch.object(chat.audit_service, "log_event", side_effect=audit_failure), \
                 patch.object(Session, "commit", commit_failure):
                with pytest.raises(RuntimeError, match="qa009"):
                    _send(engine, patient, conversation_id, "QA009 fail " + stage, intent)
        finally:
            event.remove(Session, "before_flush", fail_flush)
        assert _counts(engine, marker) == before, stage


def test_competing_bookings_use_database_unique_guard(lab):
    engine, marker, patient, _clinician, department, doctor, target = lab
    target += timedelta(days=2)
    first_connection, first_transaction = _checked_connection(engine)
    at_insert, release_insert = Event(), Event()

    def competing_booking():
        connection, transaction = _checked_connection(engine)

        def hold_insert(_connection, _cursor, statement, _parameters, _context, _many):
            if statement.lower().lstrip().startswith("insert into appointments"):
                at_insert.set()
                if not release_insert.wait(10):
                    raise RuntimeError("QA009 concurrency release timed out")

        event.listen(connection, "before_cursor_execute", hold_insert)
        try:
            with Session(bind=connection, join_transaction_mode="control_fully") as db:
                try:
                    book(db, patient_id=patient, doctor_id=doctor, target_date=target,
                         slot="09:00 AM", department_id=department)
                    db.commit()
                    return "unexpected success"
                except SchedulingError as exc:
                    db.rollback()
                    return exc.code
        finally:
            event.remove(connection, "before_cursor_execute", hold_insert)
            if transaction.is_active: transaction.rollback()
            connection.close()

    try:
        with Session(bind=first_connection, join_transaction_mode="control_fully") as first:
            book(first, patient_id=patient, doctor_id=doctor, target_date=target,
                 slot="09:00 AM", department_id=department)
            with ThreadPoolExecutor(max_workers=1) as executor:
                future = executor.submit(competing_booking)
                assert at_insert.wait(10), "Competing transaction did not reach INSERT"
                first.commit()
                release_insert.set()
                assert future.result(timeout=10) == "SLOT_UNAVAILABLE"
    finally:
        release_insert.set()
        if first_transaction.is_active: first_transaction.rollback()
        first_connection.close()

    connection, transaction = _checked_connection(engine, read_only=True)
    try:
        rows = connection.execute(text(
            "SELECT id,status FROM appointments WHERE patient_id=:p AND doctor_id=:d "
            "AND appointment_date::date=:day AND time_slot='09:00 AM'"
        ), {"p":patient,"d":doctor,"day":target}).all()
        assert len(rows) == 1 and rows[0][1] == "REQUESTED"
    finally:
        transaction.rollback(); connection.close()


def test_successful_commit_with_lost_acknowledgment_is_uncertain_to_caller(lab):
    engine, marker, patient, clinician, department, doctor, target = lab
    target += timedelta(days=3)
    connection, transaction = _checked_connection(engine)
    try:
        with Session(bind=connection, join_transaction_mode="control_fully") as db:
            conv = ClinicalConversation(patient_id=patient, title="QA009 ambiguous commit",
                                        status="OPEN", urgency="NORMAL", escalation_status="NONE")
            db.add(conv)
            db.commit()
            conversation_id = conv.id
    finally:
        if transaction.is_active: transaction.rollback()
        connection.close()

    before = _counts(engine, marker)
    action_calls = []
    commit_calls = []

    def booking(**kwargs):
        action_calls.append(True)
        appt = book(kwargs["db"], patient_id=patient, doctor_id=doctor,
                    target_date=target, slot="11:30 AM", department_id=department)
        return _intent({"success": True, "appointment_id": appt.id},
                       "QA009 appointment request recorded")

    real_commit = Session.commit

    def committed_but_unacknowledged(session):
        real_commit(session)  # Executes the actual PostgreSQL COMMIT.
        commit_calls.append(True)
        raise RuntimeError("qa009 simulated lost commit acknowledgment")

    with patch.object(Session, "commit", committed_but_unacknowledged):
        with pytest.raises(RuntimeError, match="lost commit acknowledgment"):
            _send(engine, patient, conversation_id, "QA009 ambiguous booking", booking)

    # Orchestrator called rollback after the exception, but the committed rows remain.
    assert len(action_calls) == len(commit_calls) == 1
    after = _counts(engine, marker)
    assert after["appointment"] == before["appointment"] + 1
    assert after["message"] == before["message"] + 2
    assert after["event"] == before["event"] + 3
    assert after["notification"] == before["notification"] + 1
    assert after["audit"] == before["audit"] + 1
    connection, transaction = _checked_connection(engine, read_only=True)
    try:
        row = connection.execute(text(
            "SELECT status,time_slot FROM appointments WHERE patient_id=:p "
            "AND doctor_id=:d AND appointment_date::date=:day"
        ), {"p": patient, "d": doctor, "day": target}).one()
        assert row == ("REQUESTED", "11:30 AM")
        messages = connection.execute(text(
            "SELECT sender_type,body FROM clinical_messages WHERE conversation_id=:c "
            "ORDER BY id"
        ), {"c": conversation_id}).all()
        assert messages == [("patient", "QA009 ambiguous booking"),
                            ("assistant", "QA009 appointment request recorded")]
    finally:
        transaction.rollback(); connection.close()
