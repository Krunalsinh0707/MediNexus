"""INT-001A.1: opt-in, destructive only on the exact empty disposable lab."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from datetime import date, datetime, timedelta
from threading import Event
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4
import os
import sys

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import (require_target, read_only_snapshot,
                                    require_empty_rows, verify_identity,
                                    verify_operation_objects, verify_required_objects,
                                    verify_schema_layout)
from integration_harness import IntegrationSafetyError
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.schema_registry import current_metadata
from src.models import Appointment, AuditLog, Department, Doctor, Notification, User
from src.encounter_models import Encounter
from src.appointment_service import book, SchedulingError
from src.auth import create_access_token
from src.database import get_db
from src.routers import appointments_router as routes


pytestmark = pytest.mark.skipif(os.environ.get("HMS_INT001A_PERSISTED") != "1",
                                reason="INT-001A persisted writes require explicit opt-in")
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
        role = conn.execute(text(
            "SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls "
            "FROM pg_catalog.pg_roles WHERE rolname=current_user"
        )).one()
        if tuple(role) != (True, False, False, False, False, False):
            raise IntegrationSafetyError("Disposable role privileges differ")
        memberships = conn.execute(text(
            "SELECT count(*) FROM pg_catalog.pg_auth_members WHERE member="
            "(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user)"
        )).scalar_one()
        if memberships:
            raise IntegrationSafetyError("Disposable role has unexpected memberships")
        for table in ("users", "doctors", "departments", "appointments", "encounters",
                      "notifications", "audit_logs"):
            grants = conn.execute(text(
                "SELECT has_table_privilege(current_user, :table, 'SELECT'), "
                "has_table_privilege(current_user, :table, 'INSERT'), "
                "has_table_privilege(current_user, :table, 'UPDATE'), "
                "has_table_privilege(current_user, :table, 'DELETE')"
            ), {"table": "public." + table}).one()
            if not all(grants):
                raise IntegrationSafetyError("Disposable fixture table grants differ")
        for table in ("appointments", "encounters", "notifications", "audit_logs"):
            sequence = conn.execute(text(
                "SELECT pg_get_serial_sequence(:table, 'id')"
            ), {"table": "public." + table}).scalar_one()
            if not sequence or not all(conn.execute(text(
                "SELECT has_sequence_privilege(current_user, :sequence, 'USAGE'), "
                "has_sequence_privilege(current_user, :sequence, 'SELECT')"
            ), {"sequence": sequence}).one()):
                raise IntegrationSafetyError("Disposable fixture sequence grants differ")
        if conn.execute(text(
            "SELECT has_schema_privilege(current_user, 'public', 'CREATE')"
        )).scalar_one():
            raise IntegrationSafetyError("Disposable role may create schema objects")
        return conn, tx
    except Exception:
        tx.rollback()
        conn.close()
        raise


def _run(lab, operation):
    conn, tx = _checked(lab["engine"])
    try:
        with Session(bind=conn, join_transaction_mode="control_fully") as db:
            return operation(db)
    finally:
        if tx.is_active:
            tx.rollback()
        conn.close()


def _inspect(lab, operation):
    conn, tx = _checked(lab["engine"], read_only=True)
    try:
        with Session(bind=conn) as db:
            return operation(db)
    finally:
        tx.rollback()
        conn.close()


def _actor(lab, other=False):
    return SimpleNamespace(user_id=lab["other" if other else "patient"], role="patient")


def _day(offset=0):
    target = date.today() + timedelta(days=30 + offset)
    while target.weekday() >= 5:
        target += timedelta(days=1)
    return target


def _book(lab, slot, *, day=None, other=False):
    day = day or lab["day"]
    def operation(db):
        row = book(db, patient_id=lab["other" if other else "patient"],
                   doctor_id=lab["doctor"], department_id=lab["department"],
                   target_date=day, slot=slot, reason="INT001A synthetic")
        db.commit()
        return row.id
    return _run(lab, operation)


def _state(lab, appointment_id):
    def inspect(db):
        row = db.get(Appointment, appointment_id)
        return (row.patient_id, row.doctor_id, row.appointment_date,
                row.time_slot, row.status) if row else None
    return _inspect(lab, inspect)


def _effects(lab):
    def inspect(db):
        return (db.query(Notification).filter(Notification.user_id == lab["clinician"]).count(),
                db.query(AuditLog).filter(AuditLog.user_id.in_((lab["patient"], lab["other"]))).count())
    return _inspect(lab, inspect)


def _effect_names(lab):
    return _inspect(lab, lambda db: (
        [row.title for row in db.query(Notification).filter(
            Notification.user_id == lab["clinician"]).all()],
        [row.action for row in db.query(AuditLog).filter(
            AuditLog.user_id.in_((lab["patient"], lab["other"]))).all()]))


def _cancel(lab, appointment_id, *, other=False):
    return _run(lab, lambda db: routes.cancel_appointment(
        appointment_id, db=db, current_user=_actor(lab, other)))


def _move(lab, appointment_id, slot, *, day=None, other=False):
    return _run(lab, lambda db: routes.reschedule_appointment(
        appointment_id, routes.AppointmentReschedule(
            appointment_date=(day or lab["day"]).isoformat(), time_slot=slot),
        db=db, current_user=_actor(lab, other)))


@pytest.fixture
def lab():
    url = require_target()
    target = persisted_target()
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target),
                           pool_size=5, max_overflow=0)
    require_empty_rows(read_only_snapshot(engine, url, TABLES, persisted_system_id(target), target=target))
    base = 1_500_000_000 + uuid4().int % 200_000_000
    patient, other, clinician, department, doctor = (base + i for i in range(5))
    marker = uuid4().hex
    lab = dict(engine=engine, patient=patient, other=other, clinician=clinician,
               department=department, doctor=doctor, day=_day(), marker=marker)
    try:
        def create(db):
            db.add_all([
                User(id=patient, full_name="INT001A Synthetic Patient", role="patient",
                     email=f"int001a-{marker}@example.test", mobile_no="7000000001", password_hash="synthetic-only"),
                User(id=other, full_name="INT001A Synthetic Other", role="patient",
                     email=f"int001a-other-{marker}@example.test", mobile_no="7000000002", password_hash="synthetic-only"),
                User(id=clinician, full_name="INT001A Synthetic Doctor", role="doctor",
                     email=f"int001a-doctor-{marker}@example.test", mobile_no="8000000001", password_hash="synthetic-only"),
                Department(id=department, name="INT001A-" + marker, code="I" + marker[:12]),
            ])
            db.flush()
            db.add(Doctor(id=doctor, user_id=clinician, department_id=department,
                          specialization="INT001A", qualification="INT001A",
                          status="Active", availability={"days": "all"}))
            db.commit()
        _run(lab, create)
        yield lab
    finally:
        conn, tx = _checked(engine)
        try:
            owned = {"p": patient, "o": other, "d": clinician, "doc": doctor, "dept": department}
            conn.execute(text("DELETE FROM encounters WHERE patient_id IN (:p,:o)"), owned)
            conn.execute(text("DELETE FROM appointments WHERE patient_id IN (:p,:o)"), owned)
            conn.execute(text("DELETE FROM notifications WHERE user_id=:d"), owned)
            conn.execute(text("DELETE FROM audit_logs WHERE user_id IN (:p,:o)"), owned)
            conn.execute(text("DELETE FROM doctors WHERE id=:doc"), owned)
            conn.execute(text("DELETE FROM departments WHERE id=:dept"), owned)
            conn.execute(text("DELETE FROM users WHERE id IN (:p,:o,:d)"), owned)
            tx.commit()
        except Exception:
            tx.rollback()
            raise
        finally:
            conn.close()
            engine.dispose()
        check = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
        try:
            require_empty_rows(read_only_snapshot(check, url, TABLES, persisted_system_id(target), target=target))
        finally:
            check.dispose()


def test_cancel_ownership_persistence_and_no_duplicate_effects(lab):
    appointment_id = _book(lab, "09:00 AM")
    before = _effects(lab)
    with pytest.raises(HTTPException) as foreign:
        _cancel(lab, appointment_id, other=True)
    with pytest.raises(HTTPException) as missing:
        _cancel(lab, appointment_id + 1_000_000, other=True)
    assert (foreign.value.status_code, foreign.value.detail["code"]) == (404, "NOT_FOUND")
    assert (missing.value.status_code, missing.value.detail["code"]) == (404, "NOT_FOUND")
    assert _effects(lab) == before
    result = _cancel(lab, appointment_id)
    assert result["status"] == "CANCELLED"
    assert _state(lab, appointment_id)[-1] == "CANCELLED"
    assert _effects(lab) == (before[0] + 1, before[1] + 1)
    titles, actions = _effect_names(lab)
    assert titles.count("Appointment Cancelled") == 1
    assert actions.count("appointment_cancelled") == 1
    with pytest.raises(HTTPException) as repeated:
        _cancel(lab, appointment_id)
    assert (repeated.value.status_code, repeated.value.detail["code"]) == (409, "INVALID_STATE")
    assert _effects(lab) == (before[0] + 1, before[1] + 1)


def test_authenticated_http_mutations_use_persisted_session(lab):
    appointment_id = _book(lab, "09:00 AM")
    def db_override():
        conn, tx = _checked(lab["engine"])
        tx.rollback()
        try:
            with Session(bind=conn) as db:
                yield db
        finally:
            conn.close()
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[get_db] = db_override
    def headers(user_id, prefix):
        token = create_access_token({"sub": f"int001a-{prefix}{lab['marker']}@example.test",
                                     "user_id": user_id, "role": "patient"})
        return {"Authorization": "Bearer " + token}
    owner = headers(lab["patient"], "")
    foreign = headers(lab["other"], "other-")
    with TestClient(app) as client:
        response = client.post(f"/appointments/{appointment_id}/reschedule", json={
            "appointment_date": lab["day"].isoformat(), "time_slot": "09:30 AM"},
            headers=foreign)
        assert (response.status_code, response.json()["detail"]["code"]) == (404, "NOT_FOUND")
        response = client.post(f"/appointments/{appointment_id}/reschedule", json={
            "appointment_date": lab["day"].isoformat(), "time_slot": "09:30 AM"},
            headers=owner)
        assert response.status_code == 200 and response.json()["status"] == "REQUESTED"
        listed = client.get("/appointments/my", headers=owner)
        assert listed.status_code == 200
        assert listed.json()[0]["doctor_id"] == lab["doctor"]
        response = client.post(f"/appointments/{appointment_id}/cancel", headers=owner)
        assert response.status_code == 200 and response.json()["status"] == "CANCELLED"
    assert _state(lab, appointment_id)[-1] == "CANCELLED"
    titles, actions = _effect_names(lab)
    assert titles.count("Appointment Cancelled") == 1
    assert actions.count("appointment_cancelled") == 1


def test_reschedule_identity_slot_release_list_and_availability(lab):
    appointment_id = _book(lab, "09:00 AM")
    before = _effects(lab)
    result = _move(lab, appointment_id, "09:30 AM")
    assert result == {"id": appointment_id, "doctor_id": lab["doctor"],
                      "appointment_date": f'{lab["day"]} 09:30',
                      "time_slot": "09:30 AM", "status": "REQUESTED"}
    assert _state(lab, appointment_id) == (lab["patient"], lab["doctor"],
                                           datetime.combine(lab["day"], datetime.min.time()).replace(hour=9, minute=30),
                                           "09:30 AM", "REQUESTED")
    assert _effects(lab) == (before[0] + 1, before[1] + 1)
    titles, actions = _effect_names(lab)
    assert titles.count("Appointment Rescheduled") == 1
    assert actions.count("appointment_rescheduled") == 1
    listed = _inspect(lab, lambda db: routes.get_patient_appointments(db=db, current_user=_actor(lab)))
    row = next(row for row in listed if row["id"] == appointment_id)
    assert row["doctor_id"] == lab["doctor"]
    assert row["can_cancel"] is True and row["can_reschedule"] is True
    available = _inspect(lab, lambda db: routes.get_appointment_availability(
        row["doctor_id"], date_str=lab["day"].isoformat(), db=db, current_user=_actor(lab)))
    assert "09:00 AM" in available["available_slots"]
    assert "09:30 AM" in available["unavailable_slots"]


def test_occupied_target_rejects_without_partial_effects(lab):
    moving = _book(lab, "10:00 AM")
    _book(lab, "10:30 AM", other=True)
    before, effects = _state(lab, moving), _effects(lab)
    with pytest.raises(HTTPException) as conflict:
        _move(lab, moving, "10:30 AM")
    assert (conflict.value.status_code, conflict.value.detail["code"]) == (409, "SLOT_UNAVAILABLE")
    assert _state(lab, moving) == before and _effects(lab) == effects


@pytest.mark.parametrize("status", ["CHECKED_IN", "IN_PROGRESS", "COMPLETED", "CANCELLED"])
def test_linked_encounter_rejects_both_mutations(status, lab):
    appointment_id = _book(lab, "11:00 AM")
    key = uuid4().hex
    def create(db):
        row = Encounter(patient_id=lab["patient"], appointment_id=appointment_id,
                        doctor_id=lab["doctor"] if status in {"IN_PROGRESS", "COMPLETED"} else None,
                        department_id=lab["department"], created_by_user_id=lab["clinician"],
                        creation_key=key, creation_fingerprint=key, status=status,
                        started_at=datetime.now() if status in {"IN_PROGRESS", "COMPLETED"} else None,
                        completed_at=datetime.now() if status == "COMPLETED" else None,
                        cancelled_at=datetime.now() if status == "CANCELLED" else None,
                        cancellation_reason="Synthetic cancellation" if status == "CANCELLED" else None)
        db.add(row)
        db.commit()
        return row.id
    encounter_id = _run(lab, create)
    before, effects = _state(lab, appointment_id), _effects(lab)
    listed = _inspect(lab, lambda db: routes.get_patient_appointments(db=db, current_user=_actor(lab)))
    row = next(row for row in listed if row["id"] == appointment_id)
    assert (row["can_cancel"], row["can_reschedule"], row["eligibility_reason"]) == (
        False, False, "VISIT_WORKFLOW_REQUIRED")
    for attempt in (lambda: _cancel(lab, appointment_id),
                    lambda: _move(lab, appointment_id, "11:30 AM")):
        with pytest.raises(HTTPException) as rejected:
            attempt()
        assert (rejected.value.status_code, rejected.value.detail["code"]) == (409, "VISIT_WORKFLOW_REQUIRED")
    assert _state(lab, appointment_id) == before and _effects(lab) == effects
    assert _inspect(lab, lambda db: (db.get(Encounter, encounter_id).status,
                                    db.get(Encounter, encounter_id).appointment_id)) == (status, appointment_id)


@pytest.mark.parametrize("mutation,stage", [("cancel", "notification"),
                                           ("cancel", "commit"),
                                           ("reschedule", "audit"),
                                           ("reschedule", "commit")])
def test_precommit_failure_rolls_back_appointment_and_effects(lab, mutation, stage):
    appointment_id = _book(lab, "12:00 PM")
    before, effects = _state(lab, appointment_id), _effects(lab)
    def fail_before_commit(_session):
        raise RuntimeError("INT001A precommit fault")
    def fail_flush(session, _context, _instances):
        if stage == "notification" and any(isinstance(row, Notification) for row in session.new):
            raise RuntimeError("INT001A notification fault")
        if stage == "audit" and any(isinstance(row, AuditLog) for row in session.new):
            raise RuntimeError("INT001A audit fault")
    event.listen(Session, "before_flush", fail_flush)
    try:
        context = patch.object(Session, "commit", fail_before_commit) if stage == "commit" else nullcontext()
        with context:
            with pytest.raises(RuntimeError, match="INT001A .* fault"):
                (_cancel(lab, appointment_id) if mutation == "cancel"
                 else _move(lab, appointment_id, "12:30 PM"))
    finally:
        event.remove(Session, "before_flush", fail_flush)
    assert _state(lab, appointment_id) == before and _effects(lab) == effects


def test_committed_mutation_with_simulated_lost_acknowledgment(lab):
    appointment_id = _book(lab, "01:00 PM")
    real_commit = Session.commit
    calls = []
    def committed_then_failed(session):
        real_commit(session)
        calls.append(True)
        raise RuntimeError("INT001A simulated lost acknowledgment")
    with patch.object(Session, "commit", committed_then_failed):
        with pytest.raises(RuntimeError, match="lost acknowledgment"):
            _cancel(lab, appointment_id)
    assert len(calls) == 1
    assert _state(lab, appointment_id)[-1] == "CANCELLED"
    assert _effects(lab) == (2, 2)


@pytest.mark.parametrize("race", ["book_book", "book_move", "move_move", "same_appointment"])
def test_concurrent_slot_and_row_serialization(lab, race):
    # Hold one transaction after its first write; the second uses another connection.
    first = _book(lab, "02:00 PM") if race != "book_book" else None
    second = _book(lab, "02:30 PM", other=True) if race == "move_move" else None
    target_slot = "03:00 PM"
    entered, release = Event(), Event()
    def left():
        conn, tx = _checked(lab["engine"])
        try:
            with Session(bind=conn, join_transaction_mode="control_fully") as db:
                if race == "book_book":
                    book(db, patient_id=lab["patient"], doctor_id=lab["doctor"],
                         target_date=lab["day"], slot=target_slot)
                else:
                    from src.appointment_service import reschedule
                    reschedule(db, patient_id=lab["patient"], appointment_id=first,
                               target_date=lab["day"], slot=target_slot)
                entered.set()
                assert release.wait(10), "INT001A concurrency release timed out"
                db.commit()
        finally:
            if tx.is_active:
                tx.rollback()
            conn.close()
    def right():
        if race in {"book_book", "book_move"}:
            return _book(lab, target_slot, other=True)
        return _move(lab, second if race == "move_move" else first, target_slot,
                     other=race == "move_move")
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            future = pool.submit(left)
            assert entered.wait(10), "First transaction did not reach held write"
            rival = pool.submit(right)
            release.set()
            future.result(timeout=15)
            with pytest.raises((SchedulingError, HTTPException)) as rejected:
                rival.result(timeout=15)
            error = rejected.value
            assert (error.code if isinstance(error, SchedulingError)
                    else error.detail["code"]) in {"SLOT_UNAVAILABLE", "UNCHANGED_SLOT"}
    finally:
        release.set()
    rows = _inspect(lab, lambda db: db.query(Appointment).filter(
        Appointment.doctor_id == lab["doctor"],
        Appointment.appointment_date == datetime.combine(lab["day"], datetime.min.time()).replace(hour=15),
        Appointment.status.in_(("REQUESTED", "CONFIRMED"))).count())
    assert rows == 1
