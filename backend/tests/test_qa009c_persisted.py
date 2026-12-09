"""Opt-in QA-009C persisted patient-chat proof on the exact disposable target."""

import json
import os
import sys
from contextlib import ExitStack, contextmanager
from datetime import date, timedelta
from uuid import uuid4
from unittest.mock import patch
from threading import Event, Thread, Lock, Barrier
from time import monotonic

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import (require_target, verify_identity, verify_schema_layout,
                                    verify_required_objects, verify_operation_objects,
                                    read_only_snapshot, require_empty_rows)
from src.schema_registry import current_metadata
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.models import User, Doctor, Department
from src.database import get_db
from src.auth import create_access_token
from src.routers.clinical_chat_router import router
from src.clinical_chat import orchestration as chat
from src.clinical_chat.intent_service import IntentResult
from src.appointment_service import book, SchedulingError
from src.clinical_chat import idempotency
from src.schemas.clinical_chat import PatientWriteMessage


pytestmark = pytest.mark.skipif(os.environ.get("HMS_QA009C_PERSISTED") != "1",
                                reason="QA-009C persisted writes require explicit opt-in")
TABLES = tuple(current_metadata().tables)


def _checked(engine, *, read_only=False):
    conn = engine.connect()
    tx = conn.begin()
    try:
        if read_only:
            conn.execute(text("SET TRANSACTION READ ONLY"))
        verify_identity(conn, engine.url, persisted_system_id(target := persisted_target()), target=target)
        verify_schema_layout(conn, current_metadata())
        verify_required_objects(conn)
        verify_operation_objects(conn)
        return conn, tx
    except Exception:
        tx.rollback()
        conn.close()
        raise


def _counts(engine):
    conn, tx = _checked(engine, read_only=True)
    try:
        names = ("clinical_conversations", "clinical_messages", "clinical_events",
                 "appointments", "notifications", "audit_logs", "clinical_chat_operations")
        return {name: conn.execute(text(f'SELECT count(*) FROM public."{name}"')).scalar_one()
                for name in names}
    finally:
        tx.rollback()
        conn.close()


def _classification(_message):
    return {"urgency": "NORMAL", "category": "GENERAL", "evidence_codes": [],
            "emergency_notice": None, "confidence": 0.9,
            "model_rule_version": "qa009c", "human_review_required": False}


def _intent(action, response="QA009C synthetic response"):
    return IntentResult(intent="APPOINTMENT", confidence=1.0, is_ambiguous=False,
                        response_text=response, action_result=action)


@contextmanager
def _patched_chat(intent):
    with ExitStack() as stack:
        stack.enter_context(patch.object(chat.classifier, "classify", _classification))
        stack.enter_context(patch.object(chat.clinical_router, "route_conversation",
                                         return_value=(None, None, "qa009c")))
        stack.enter_context(patch.object(chat.intent_service, "process_intent_structured",
                                         side_effect=intent))
        llm = stack.enter_context(patch.object(chat.llm_service, "generate_patient_reply",
                                               side_effect=AssertionError("external LLM call")))
        yield llm


def _conversation(lab):
    response = lab["client"].post("/clinical-chat/conversations", json={},
                                  headers=lab["headers"](key=str(uuid4())))
    assert response.status_code == 200
    return response.json()["id"]


@pytest.fixture
def lab(monkeypatch):
    url = require_target()
    linux_target = persisted_target()
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(linux_target),
                           pool_size=5, max_overflow=0)
    before = read_only_snapshot(engine, url, TABLES, persisted_system_id(linux_target), target=linux_target)
    require_empty_rows(before)
    marker = uuid4().hex
    base = 1_500_000_000 + uuid4().int % 200_000_000
    patient, other, clinician, department, doctor = (base + n for n in range(5))
    target = date.today() + timedelta(days=21)
    while target.weekday() >= 5:
        target += timedelta(days=1)
    conn, tx = _checked(engine)
    try:
        with Session(bind=conn, join_transaction_mode="control_fully") as db:
            db.add_all([
                User(id=patient, full_name="QA009C Synthetic Patient", role="patient",
                     email=f"qa009c-{marker}@example.test", mobile_no="7000000001", password_hash="synthetic-only"),
                User(id=other, full_name="QA009C Synthetic Other", role="patient",
                     email=f"qa009c-other-{marker}@example.test", mobile_no="7000000002", password_hash="synthetic-only"),
                User(id=clinician, full_name="QA009C Synthetic Clinician", role="doctor",
                     email=f"qa009c-doctor-{marker}@example.test", mobile_no="8000000001", password_hash="synthetic-only"),
                Department(id=department, name="QA009C-" + marker, code="C" + marker[:12]),
            ])
            db.flush()
            db.add(Doctor(id=doctor, user_id=clinician, department_id=department,
                          specialization="QA009C", qualification="QA009C", status="Active",
                          availability={"days": "all"}))
            db.commit()
        assert not tx.is_active
    finally:
        if tx.is_active:
            tx.rollback()
        conn.close()

    def db_override():
        conn, tx = _checked(engine)
        tx.rollback()  # The request owns its transaction on this verified connection.
        try:
            with Session(bind=conn) as db:
                yield db
        finally:
            conn.close()

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = db_override
    client = TestClient(app)
    actors = {
        patient: f"qa009c-{marker}@example.test",
        other: f"qa009c-other-{marker}@example.test",
        clinician: f"qa009c-doctor-{marker}@example.test",
    }

    def headers(user_id=patient, *, key=None):
        role = "doctor" if user_id == clinician else "patient"
        token = create_access_token({"sub": actors[user_id], "user_id": user_id, "role": role})
        result = {"Authorization": "Bearer " + token}
        if key:
            result["Idempotency-Key"] = key
        return result

    try:
        yield dict(engine=engine, client=client, patient=patient, other=other,
                   clinician=clinician, department=department, doctor=doctor,
                   target=target, headers=headers, marker=marker)
    finally:
        client.close()
        conn, tx = _checked(engine)
        try:
            # Operation FKs are RESTRICT; delete only this fixture's identities first.
            conn.execute(text("DELETE FROM clinical_chat_operations WHERE actor_user_id IN (:p,:o)"),
                         {"p": patient, "o": other})
            conn.execute(text("DELETE FROM clinical_conversations WHERE patient_id IN (:p,:o)"),
                         {"p": patient, "o": other})
            conn.execute(text("DELETE FROM appointments WHERE patient_id IN (:p,:o)"),
                         {"p": patient, "o": other})
            conn.execute(text("DELETE FROM notifications WHERE user_id IN (:p,:o,:d)"),
                         {"p": patient, "o": other, "d": clinician})
            conn.execute(text("DELETE FROM audit_logs WHERE user_id IN (:p,:o,:d)"),
                         {"p": patient, "o": other, "d": clinician})
            conn.execute(text("DELETE FROM doctors WHERE id=:id"), {"id": doctor})
            conn.execute(text("DELETE FROM departments WHERE id=:id"), {"id": department})
            conn.execute(text("DELETE FROM users WHERE id IN (:p,:o,:d)"),
                         {"p": patient, "o": other, "d": clinician})
            tx.commit()
        except Exception:
            tx.rollback()
            raise
        finally:
            conn.close()
            engine.dispose()
        # A new exact-target connection confirms that cleanup did not leave rows.
        verify_engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(linux_target))
        try:
            require_empty_rows(read_only_snapshot(verify_engine, url, TABLES, persisted_system_id(linux_target), target=linux_target))
        finally:
            verify_engine.dispose()


def test_keyed_initial_creation_replays_committed_snapshot(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    request = {"title": "QA009C synthetic consultation"}
    first = client.post("/clinical-chat/conversations", json=request, headers=headers(key=key))
    assert first.status_code == 200, first.status_code
    assert first.headers["Idempotency-Replayed"] == "false"
    assert first.headers["Cache-Control"] == "no-store"
    assert len(first.json()["messages"]) == 1
    after = _counts(engine)
    assert after["clinical_conversations"] == 1
    assert after["clinical_messages"] == 1
    assert after["clinical_chat_operations"] == 1
    assert after["clinical_events"] >= 1
    assert after["audit_logs"] == 0
    conn, tx = _checked(engine, read_only=True)
    try:
        row = conn.execute(text("SELECT actor_user_id,operation_type,key::text,hmac_key_version,"
                                "canonicalization_version,response_schema_version,response_json "
                                "FROM clinical_chat_operations WHERE key=:key"), {"key": key}).one()
        assert row[:6] == (lab["patient"], "conversation_create", key, 1, 1, 1)
        assert row[6]["id"] == first.json()["id"]
        assert row[6] == first.json()
        assert "password_hash" not in json.dumps(row[6])
        assert "Authorization" not in json.dumps(row[6])
    finally:
        tx.rollback()
        conn.close()
    replay = client.post("/clinical-chat/conversations", json=request, headers=headers(key=key))
    assert replay.status_code == 200
    assert replay.headers["Idempotency-Replayed"] == "true"
    assert replay.json() == first.json()
    assert _counts(engine) == after


def test_changed_conversation_path_with_committed_message_key_rejected(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    first_id, second_id = _conversation(lab), _conversation(lab)
    key = str(uuid4())
    payload = {"message": "QA009C synthetic path mismatch"}
    with _patched_chat(lambda **_kwargs: _intent({"success": False, "error": "SYNTHETIC"})):
        first = client.post(f"/clinical-chat/conversations/{first_id}/messages", json=payload,
                            headers=headers(key=key))
        assert first.status_code == 200
        after = _counts(engine)
        changed = client.post(f"/clinical-chat/conversations/{second_id}/messages", json=payload,
                              headers=headers(key=key))
        assert changed.status_code == 409
        assert changed.json()["detail"]["code"] == "IDEMPOTENCY_KEY_REUSED"
        assert _counts(engine) == after


def test_keyed_booking_replay_mismatch_and_reconciliation(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversation_id = _conversation(lab)
    key = str(uuid4())
    calls = []

    def booking(**kwargs):
        calls.append(True)
        appointment = book(kwargs["db"], patient_id=lab["patient"], doctor_id=lab["doctor"],
                           target_date=lab["target"], slot="10:00 AM",
                           department_id=lab["department"], hospital_timezone="Asia/Kolkata")
        return _intent({"success": True, "appointment_id": appointment.id})

    path = f"/clinical-chat/conversations/{conversation_id}/messages"
    payload = {"message": "QA009C synthetic appointment request"}
    with _patched_chat(booking) as llm:
        first = client.post(path, json=payload, headers=headers(key=key))
        assert first.status_code == 200, first.status_code
        assert first.headers["Idempotency-Replayed"] == "false"
        assert first.json()["action_result"]["success"] is True
        after = _counts(engine)
        assert after["appointments"] == 1
        assert after["clinical_messages"] == 3
        assert after["clinical_chat_operations"] == 2
        replay = client.post(path, json=payload, headers=headers(key=key))
        assert replay.status_code == 200 and replay.json() == first.json()
        assert replay.headers["Idempotency-Replayed"] == "true"
        assert len(calls) == 1 and llm.call_count == 0
        assert _counts(engine) == after
        mismatch = client.post(path, json={"message": payload["message"] + " changed"},
                               headers=headers(key=key))
        assert mismatch.status_code == 409
        assert mismatch.json()["detail"]["code"] == "IDEMPOTENCY_KEY_REUSED"
        assert _counts(engine) == after
    completed = client.get(f"/clinical-chat/operations/patient_message/{key}", headers=headers())
    assert completed.status_code == 200
    assert completed.headers["Cache-Control"] == "no-store"
    assert completed.json()["response"] == first.json()
    assert completed.json()["response_status"] == 200
    assert client.get(f"/clinical-chat/operations/patient_message/{key}",
                      headers=headers(lab["other"])).status_code == 404
    assert _counts(engine) == after


def test_actor_scope_reconciliation_and_replay_authorization(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    first = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert first.status_code == 200
    second = client.post("/clinical-chat/conversations", json={},
                         headers=headers(lab["other"], key=key))
    assert second.status_code == 200 and second.json()["id"] != first.json()["id"]
    assert _counts(engine)["clinical_chat_operations"] == 2
    wrong_path = client.post(f'/clinical-chat/conversations/{second.json()["id"]}/messages',
                             json={"message": "QA009C synthetic"}, headers=headers(key=key))
    assert wrong_path.status_code == 403
    assert client.get(f"/clinical-chat/operations/conversation_create/{key}",
                      headers=headers()).json()["response"] == first.json()
    assert client.get(f"/clinical-chat/operations/conversation_create/{key}",
                      headers=headers(lab["other"])).json()["response"] == second.json()
    missing = client.get(f"/clinical-chat/operations/patient_message/{uuid4()}",
                         headers=headers())
    assert missing.status_code == 404 and missing.json()["detail"]["code"] == "NO_COMMITTED_RESULT"
    for operation_type, invalid_key, expected in (("invalid", key, "INVALID_OPERATION_TYPE"),
                                                   ("patient_message", "not-a-key", "INVALID_IDEMPOTENCY_KEY")):
        result = client.get(f"/clinical-chat/operations/{operation_type}/{invalid_key}", headers=headers())
        assert result.status_code == 400 and result.json()["detail"]["code"] == expected
        assert result.headers["Cache-Control"] == "no-store"
    before = _counts(engine)
    conn, tx = _checked(engine)
    try:
        conn.execute(text("UPDATE users SET role='doctor' WHERE id=:id"), {"id": lab["patient"]})
        tx.commit()
    finally:
        if tx.is_active:
            tx.rollback()
        conn.close()
    try:
        assert client.post("/clinical-chat/conversations", json={}, headers=headers(key=key)).status_code == 403
        assert client.get(f"/clinical-chat/operations/conversation_create/{key}",
                          headers=headers()).status_code == 403
        assert _counts(engine) == before
    finally:
        conn, tx = _checked(engine)
        try:
            conn.execute(text("UPDATE users SET role='patient' WHERE id=:id"), {"id": lab["patient"]})
            tx.commit()
        finally:
            if tx.is_active:
                tx.rollback()
            conn.close()


def test_hmac_rotation_missing_key_and_snapshot_version_fail_closed(lab, monkeypatch):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    first = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert first.status_code == 200
    before = _counts(engine)
    keys = json.loads(os.environ["HMS_CHAT_HMAC_KEYS_JSON"])
    monkeypatch.setenv("HMS_CHAT_HMAC_ACTIVE_VERSION", "2")
    assert client.post("/clinical-chat/conversations", json={}, headers=headers(key=key)).json() == first.json()
    monkeypatch.setenv("HMS_CHAT_HMAC_KEYS_JSON", json.dumps({"2": keys["2"]}))
    missing = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert missing.status_code == 503
    assert missing.json()["detail"]["code"] == "IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE"
    monkeypatch.setenv("HMS_CHAT_HMAC_KEYS_JSON", json.dumps(keys))
    conn, tx = _checked(engine)
    try:
        conn.execute(text("UPDATE clinical_chat_operations SET response_schema_version=99 "
                          "WHERE actor_user_id=:id AND key=:key"), {"id": lab["patient"], "key": key})
        tx.commit()
    finally:
        if tx.is_active:
            tx.rollback()
        conn.close()
    unavailable = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert unavailable.status_code == 503
    assert unavailable.json()["detail"]["code"] == "UNSUPPORTED_RESPONSE_SCHEMA"
    monkeypatch.delenv("HMS_CHAT_HMAC_KEYS_JSON")
    bad = client.post("/clinical-chat/conversations", json={}, headers=headers(key=str(uuid4())))
    assert bad.status_code == 503 and bad.json()["detail"]["code"] == "IDEMPOTENCY_CONFIG_UNAVAILABLE"
    assert _counts(engine) == before


def test_held_advisory_lock_bounds_wait_and_reconciliation(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    lock = idempotency.lock_id(lab["patient"], "conversation_create", idempotency.parse_key(key))
    conn, tx = _checked(engine)
    try:
        conn.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": lock})
        before = _counts(engine)
        pending = client.get(f"/clinical-chat/operations/conversation_create/{key}", headers=headers())
        assert pending.status_code == 202 and pending.headers["Retry-After"] == "2"
        start = monotonic()
        blocked = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
        elapsed = monotonic() - start
        assert blocked.status_code == 409 and blocked.json()["detail"]["code"] == "OPERATION_IN_PROGRESS"
        assert blocked.headers["Retry-After"] == "2" and 1.5 <= elapsed < 8
        assert _counts(engine) == before
    finally:
        tx.rollback()
        conn.close()
    success = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert success.status_code == 200
    assert client.get(f"/clinical-chat/operations/conversation_create/{key}",
                      headers=headers()).json()["response"] == success.json()


@pytest.mark.parametrize("kind", ["conversation_create", "patient_message"])
def test_overlapping_same_key_requests_serialize_and_replay(lab, kind):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    path = "/clinical-chat/conversations"
    payload = {"title": "QA009C overlapping synthetic creation"}
    if kind == "patient_message":
        path = f"/clinical-chat/conversations/{_conversation(lab)}/messages"
        payload = {"message": "QA009C overlapping synthetic message"}
    entered, duplicate_at_lock, release = Event(), Event(), Event()
    results = {}
    original_acquire = idempotency._acquire_lock
    original_stage = chat.orchestrator.stage_conversation
    acquire_count = [0]
    count_lock = Lock()

    def observed_acquire(*args, **kwargs):
        with count_lock:
            acquire_count[0] += 1
            if acquire_count[0] == 2:
                duplicate_at_lock.set()
        return original_acquire(*args, **kwargs)

    def paused_stage(*args, **kwargs):
        entered.set()
        assert release.wait(8), "synthetic overlap release timed out"
        return original_stage(*args, **kwargs)

    def paused_intent(**_kwargs):
        entered.set()
        assert release.wait(8), "synthetic overlap release timed out"
        return _intent({"success": False, "error": "QA009C_SYNTHETIC_REJECTION"})

    def worker(name):
        try:
            results[name] = client.post(path, json=payload, headers=headers(key=key))
        except BaseException as exc:
            results[name] = exc

    with ExitStack() as stack:
        stack.enter_context(patch.object(idempotency, "_acquire_lock", observed_acquire))
        if kind == "conversation_create":
            stack.enter_context(patch.object(chat.orchestrator, "stage_conversation", paused_stage))
        else:
            stack.enter_context(_patched_chat(paused_intent))
        first = Thread(target=worker, args=("first",), name="qa009c-first")
        second = Thread(target=worker, args=("second",), name="qa009c-duplicate")
        try:
            first.start()
            assert entered.wait(8), "first request did not enter workflow"
            second.start()
            assert duplicate_at_lock.wait(8), "duplicate did not reach actual advisory lock"
        finally:
            release.set()
            first.join(12)
            if second.ident is not None:
                second.join(12)
        assert not first.is_alive() and not second.is_alive()
    assert all(not isinstance(value, BaseException) for value in results.values()), results
    assert results["first"].status_code == results["second"].status_code == 200
    assert results["first"].json() == results["second"].json()
    assert {results["first"].headers["Idempotency-Replayed"],
            results["second"].headers["Idempotency-Replayed"]} == {"false", "true"}
    assert client.post(path, json=payload, headers=headers(key=key)).json() == results["first"].json()
    counts = _counts(engine)
    assert counts["clinical_chat_operations"] == (1 if kind == "conversation_create" else 2)
    assert counts["clinical_messages"] == (1 if kind == "conversation_create" else 3)


def test_precommit_snapshot_failure_rolls_back_booking_then_retries(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversation_id = _conversation(lab)
    path = f"/clinical-chat/conversations/{conversation_id}/messages"
    payload = {"message": "QA009C synthetic rollback appointment"}
    key = str(uuid4())
    before = _counts(engine)
    calls = []

    def booking(**kwargs):
        calls.append(True)
        appointment = book(kwargs["db"], patient_id=lab["patient"], doctor_id=lab["doctor"],
                           target_date=lab["target"], slot="10:00 AM",
                           department_id=lab["department"], hospital_timezone="Asia/Kolkata")
        return _intent({"success": True, "appointment_id": appointment.id})

    original_validate = idempotency.validated_snapshot
    fault = {"once": True}

    def fail_once(*args):
        if fault["once"]:
            fault["once"] = False
            raise RuntimeError("QA009C synthetic precommit snapshot fault")
        return original_validate(*args)

    with _patched_chat(booking):
        with patch.object(idempotency, "validated_snapshot", fail_once):
            with pytest.raises(RuntimeError, match="synthetic precommit"):
                client.post(path, json=payload, headers=headers(key=key))
        assert _counts(engine) == before
        success = client.post(path, json=payload, headers=headers(key=key))
    assert success.status_code == 200 and len(calls) == 2
    after = _counts(engine)
    assert after["appointments"] == 1 and after["clinical_chat_operations"] == 2
    assert after["clinical_messages"] == 3


def test_postcommit_acknowledgment_fault_replays_committed_creation(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    real_commit = Session.commit
    fault = {"once": True}

    def committed_then_fault(session):
        real_commit(session)
        if fault["once"]:
            fault["once"] = False
            raise RuntimeError("QA009C synthetic lost acknowledgment after COMMIT")

    with patch.object(Session, "commit", committed_then_fault):
        with pytest.raises(RuntimeError, match="after COMMIT"):
            client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    after = _counts(engine)
    assert after["clinical_conversations"] == after["clinical_chat_operations"] == 1
    assert after["clinical_messages"] == 1
    replay = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert replay.status_code == 200 and replay.headers["Idempotency-Replayed"] == "true"
    assert client.get(f"/clinical-chat/operations/conversation_create/{key}",
                      headers=headers()).json()["response"] == replay.json()
    assert _counts(engine) == after


def test_postcommit_acknowledgment_fault_replays_committed_message(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversation_id = _conversation(lab)
    key = str(uuid4())
    path = f"/clinical-chat/conversations/{conversation_id}/messages"
    payload = {"message": "QA009C synthetic uncertain acknowledgment"}
    calls = []

    def booking(**kwargs):
        calls.append(True)
        appointment = book(kwargs["db"], patient_id=lab["patient"], doctor_id=lab["doctor"],
                           target_date=lab["target"], slot="10:00 AM",
                           department_id=lab["department"], hospital_timezone="Asia/Kolkata")
        return _intent({"success": True, "appointment_id": appointment.id})

    real_commit = Session.commit
    fault = {"once": True}

    def committed_then_fault(session):
        real_commit(session)
        if fault["once"]:
            fault["once"] = False
            raise RuntimeError("QA009C synthetic lost acknowledgment after COMMIT")

    with _patched_chat(booking) as llm:
        with patch.object(Session, "commit", committed_then_fault):
            with pytest.raises(RuntimeError, match="after COMMIT"):
                client.post(path, json=payload, headers=headers(key=key))
        after = _counts(engine)
        assert after["appointments"] == 1 and after["clinical_messages"] == 3
        assert after["clinical_chat_operations"] == 2
        replay = client.post(path, json=payload, headers=headers(key=key))
        assert replay.status_code == 200 and replay.headers["Idempotency-Replayed"] == "true"
        assert replay.json()["action_result"]["success"] is True
        assert len(calls) == 1 and llm.call_count == 0
    assert client.get(f"/clinical-chat/operations/patient_message/{key}",
                      headers=headers()).json()["response"] == replay.json()
    assert _counts(engine) == after


def test_expected_slot_rejection_is_committed_and_replayed(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversation_id = _conversation(lab)
    path = f"/clinical-chat/conversations/{conversation_id}/messages"
    payload = {"message": "QA009C synthetic unavailable slot"}
    key = str(uuid4())
    calls = []

    def reject(**kwargs):
        calls.append(True)
        return _intent({"success": False, "error": "SLOT_UNAVAILABLE"},
                       response="QA009C synthetic slot unavailable")

    with _patched_chat(reject):
        first = client.post(path, json=payload, headers=headers(key=key))
        assert first.status_code == 200 and first.json()["action_result"]["success"] is False
        after = _counts(engine)
        assert after["appointments"] == 0 and after["clinical_chat_operations"] == 2
        replay = client.post(path, json=payload, headers=headers(key=key))
        assert replay.status_code == 200 and replay.json() == first.json()
        assert replay.headers["Idempotency-Replayed"] == "true"
        assert len(calls) == 1 and _counts(engine) == after


def test_different_keys_compete_for_one_appointment_slot(lab):
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversations = {actor: client.post("/clinical-chat/conversations", json={},
                                      headers=headers(actor, key=str(uuid4()))).json()["id"]
                     for actor in (lab["patient"], lab["other"])}
    keys = {actor: str(uuid4()) for actor in conversations}
    gate = Barrier(2, timeout=8)
    calls = []
    results = {}

    def competing_booking(**kwargs):
        gate.wait()
        actor = kwargs["patient_id"]
        calls.append(actor)
        try:
            appointment = book(kwargs["db"], patient_id=actor, doctor_id=lab["doctor"],
                               target_date=lab["target"], slot="10:00 AM",
                               department_id=lab["department"], hospital_timezone="Asia/Kolkata")
            return _intent({"success": True, "appointment_id": appointment.id})
        except SchedulingError as exc:
            return _intent({"success": False, "error": exc.code})

    def worker(actor):
        path = f'/clinical-chat/conversations/{conversations[actor]}/messages'
        try:
            results[actor] = client.post(path, json={"message": "QA009C competing slot"},
                                         headers=headers(actor, key=keys[actor]))
        except BaseException as exc:
            results[actor] = exc

    with _patched_chat(competing_booking):
        workers = [Thread(target=worker, args=(actor,)) for actor in conversations]
        for worker_thread in workers:
            worker_thread.start()
        for worker_thread in workers:
            worker_thread.join(15)
        assert all(not worker_thread.is_alive() for worker_thread in workers)
        assert all(not isinstance(result, BaseException) for result in results.values()), results
        assert all(result.status_code == 200 for result in results.values())
        assert sorted(result.json()["action_result"]["success"] for result in results.values()) == [False, True]
        assert len(calls) == 2
        after = _counts(engine)
        assert after["appointments"] == 1 and after["clinical_chat_operations"] == 4
        for actor in conversations:
            path = f'/clinical-chat/conversations/{conversations[actor]}/messages'
            replay = client.post(path, json={"message": "QA009C competing slot"},
                                 headers=headers(actor, key=keys[actor]))
            assert replay.status_code == 200 and replay.json() == results[actor].json()
            assert replay.headers["Idempotency-Replayed"] == "true"
        assert _counts(engine) == after and len(calls) == 2


def test_operation_row_constraint_failure_rolls_back_booking_then_same_key_retries(lab):
    """QA-009D.2 opt-in: PostgreSQL must reject the actual operation INSERT."""
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversation_id = _conversation(lab)
    path = f"/clinical-chat/conversations/{conversation_id}/messages"
    payload = {"message": "QA009D synthetic operation insertion fault"}
    key = str(uuid4())
    before = _counts(engine)
    calls = []

    def booking(**kwargs):
        calls.append(True)
        appointment = book(kwargs["db"], patient_id=lab["patient"], doctor_id=lab["doctor"],
                           target_date=lab["target"], slot="10:00 AM",
                           department_id=lab["department"], hospital_timezone="Asia/Kolkata")
        return _intent({"success": True, "appointment_id": appointment.id})

    with _patched_chat(booking) as llm:
        with patch.object(idempotency, "request_digest", return_value=b"x"):
            with pytest.raises(IntegrityError) as error:
                client.post(path, json=payload, headers=headers(key=key))
        assert error.value.orig.diag.constraint_name == "ck_clinical_chat_operation_hmac_length"
        assert len(calls) == 1
        assert _counts(engine) == before  # Independent connection sees no partial clinical effects.
        retry = client.post(path, json=payload, headers=headers(key=key))
        assert retry.status_code == 200 and retry.headers["Idempotency-Replayed"] == "false"
        assert len(calls) == 2 and llm.call_count == 0
        after = _counts(engine)
        assert after["appointments"] == before["appointments"] + 1
        assert after["clinical_messages"] == before["clinical_messages"] + 2
        assert after["notifications"] == before["notifications"] + 1
        assert after["audit_logs"] == before["audit_logs"] + 1
        assert after["clinical_chat_operations"] == before["clinical_chat_operations"] + 1
        replay = client.post(path, json=payload, headers=headers(key=key))
        assert replay.status_code == 200 and replay.headers["Idempotency-Replayed"] == "true"
        assert replay.json() == retry.json() and len(calls) == 2
        assert _counts(engine) == after


def test_equivalent_create_representations_replay_without_new_rows(lab):
    """QA-009D.2 opt-in: defaults and JSON field order share one logical request."""
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    key = str(uuid4())
    first = client.post("/clinical-chat/conversations", json={}, headers=headers(key=key))
    assert first.status_code == 200 and first.headers["Idempotency-Replayed"] == "false"
    after = _counts(engine)
    explicit = client.post("/clinical-chat/conversations",
                           json={"title": "Clinical Consultation", "initial_message": None},
                           headers=headers(key=key))
    reordered = client.post("/clinical-chat/conversations",
                            content='{"initial_message":null,"title":"Clinical Consultation"}',
                            headers={**headers(key=key), "Content-Type": "application/json"})
    assert explicit.status_code == reordered.status_code == 200
    assert explicit.json() == reordered.json() == first.json()
    assert explicit.headers["Idempotency-Replayed"] == reordered.headers["Idempotency-Replayed"] == "true"
    assert _counts(engine) == after


def test_stored_patient_message_snapshot_has_only_declared_fields(lab):
    """QA-009D.2 opt-in: inspect the committed patient message snapshot."""
    client, headers, engine = lab["client"], lab["headers"], lab["engine"]
    conversation_id = _conversation(lab)
    key = str(uuid4())
    path = f"/clinical-chat/conversations/{conversation_id}/messages"
    payload = {"message": "QA009D synthetic patient-safe response"}
    with _patched_chat(lambda **_kwargs: _intent({"success": False, "error": "SLOT_UNAVAILABLE"},
                                                response="QA009D synthetic slot unavailable")) as llm:
        first = client.post(path, json=payload, headers=headers(key=key))
        assert first.status_code == 200
        conn, tx = _checked(engine, read_only=True)
        try:
            snapshot = conn.execute(text("SELECT response_json FROM clinical_chat_operations "
                                         "WHERE actor_user_id=:actor AND operation_type='patient_message' "
                                         "AND key=:key"), {"actor": lab["patient"], "key": key}).scalar_one()
        finally:
            tx.rollback()
            conn.close()
        assert snapshot == first.json()
        assert set(snapshot) == set(idempotency.PatientMessageWriteResponse.model_fields)
        assert set(snapshot["patient_message"]) == set(PatientWriteMessage.model_fields)
        assert set(snapshot["assistant_message"]) == set(PatientWriteMessage.model_fields)
        assert snapshot["assistant_message"]["body"] == "QA009D synthetic slot unavailable"
        assert snapshot["action_result"] == {"success": False, "error": "SLOT_UNAVAILABLE"}
        serialized = json.dumps(snapshot)
        for forbidden in ("password_hash", "Authorization", "provider_payload", "hmac_secret",
                          "ai_analyses", "clinical_alerts", "_sa_instance_state"):
            assert forbidden not in serialized
        replay = client.post(path, json=payload, headers=headers(key=key))
        reconciled = client.get(f"/clinical-chat/operations/patient_message/{key}", headers=headers())
        assert replay.status_code == reconciled.status_code == 200
        assert replay.json() == reconciled.json()["response"] == snapshot
        assert replay.headers["Cache-Control"] == reconciled.headers["Cache-Control"] == "no-store"
        assert llm.call_count == 0
