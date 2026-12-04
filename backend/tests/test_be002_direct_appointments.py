"""Offline direct appointment route checks with synthetic session records."""

from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from src.auth import get_current_user
from src.database import get_db
from src.models import Appointment, AuditLog, Doctor, Notification, User
from src import appointment_service as scheduling
from src.routers import appointments_router as routes


def _actor(role="patient", user_id=22):
    return SimpleNamespace(role=role, user_id=user_id)


def _row(status="REQUESTED", patient_id=22):
    return SimpleNamespace(id=18, patient_id=patient_id, doctor_id=7,
                           appointment_date=datetime(2099, 12, 1, 10, 30),
                           time_slot="10:30 AM", status=status)


def _cancel_db(row):
    db = MagicMock()

    def query(model):
        result = MagicMock()
        if model is Appointment:
            result.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = row
            result.filter.return_value.first.return_value = row
        elif model is Doctor:
            result.filter.return_value.first.return_value = SimpleNamespace(user_id=11)
        elif model is User:
            result.filter.return_value.first.return_value = SimpleNamespace(full_name="Synthetic Patient")
        else:
            raise AssertionError(model)
        return result

    db.query.side_effect = query
    return db


def test_direct_routes_require_patient_role():
    db = MagicMock()
    for invoke in (
        lambda: routes.cancel_appointment(18, db=db, current_user=_actor("doctor")),
        lambda: routes.reschedule_appointment(18, routes.AppointmentReschedule(
            appointment_date="2099-12-01", time_slot="11:00 AM"), db=db,
            current_user=_actor("admin")),
    ):
        with pytest.raises(HTTPException) as error:
            invoke()
        assert error.value.status_code == 403
    db.query.assert_not_called()
    db.commit.assert_not_called()


def test_direct_http_routes_reject_unauthenticated_requests():
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[get_db] = lambda: MagicMock()
    def unauthenticated():
        raise HTTPException(status_code=401, detail="Could not validate credentials")
    app.dependency_overrides[get_current_user] = unauthenticated
    client = TestClient(app)
    assert client.post("/appointments/18/cancel").status_code == 401
    assert client.post("/appointments/18/reschedule", json={
        "appointment_date": "2099-12-01", "time_slot": "11:00 AM"}).status_code == 401


@pytest.mark.parametrize("row", [None, _row(patient_id=99)])
def test_cancel_missing_or_foreign_appointment_is_private(monkeypatch, row):
    from src.clinical_chat import clinical_actions
    monkeypatch.setattr(clinical_actions, "refuse_linked_appointment_change", lambda *_: None)
    db = _cancel_db(row)
    with pytest.raises(HTTPException) as error:
        routes.cancel_appointment(18, db=db, current_user=_actor())
    assert error.value.status_code == 404
    assert error.value.detail["code"] == "NOT_FOUND"
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_cancel_commits_one_notification_and_audit(monkeypatch):
    from src.clinical_chat import clinical_actions
    monkeypatch.setattr(clinical_actions, "refuse_linked_appointment_change", lambda *_: None)
    row = _row()
    db = _cancel_db(row)
    result = routes.cancel_appointment(18, db=db, current_user=_actor())
    assert result["status"] == "CANCELLED"
    assert result["id"] == 18
    notifications = [call.args[0] for call in db.add.call_args_list if isinstance(call.args[0], Notification)]
    audits = [call.args[0] for call in db.add.call_args_list if isinstance(call.args[0], AuditLog)]
    assert len(notifications) == len(audits) == 1
    assert notifications[0].user_id == 11
    assert audits[0].user_id == 22
    db.commit.assert_called_once_with()

    with pytest.raises(HTTPException) as repeated:
        routes.cancel_appointment(18, db=db, current_user=_actor())
    assert repeated.value.detail["code"] == "INVALID_STATE"
    assert len([c for c in db.add.call_args_list if isinstance(c.args[0], Notification)]) == 1
    assert db.commit.call_count == 1


def test_cancel_notification_failure_rolls_back(monkeypatch):
    from src.clinical_chat import clinical_actions
    monkeypatch.setattr(clinical_actions, "refuse_linked_appointment_change", lambda *_: None)
    db = _cancel_db(_row())
    db.add.side_effect = RuntimeError("synthetic notification write failure")
    with pytest.raises(RuntimeError):
        routes.cancel_appointment(18, db=db, current_user=_actor())
    db.rollback.assert_called_once_with()
    db.commit.assert_not_called()


def test_cancel_linked_visit_rejected_without_side_effects(monkeypatch):
    from src.clinical_chat import clinical_actions
    def linked(*_):
        raise HTTPException(status_code=409, detail="This appointment has a visit")
    monkeypatch.setattr(clinical_actions, "refuse_linked_appointment_change", linked)
    db = _cancel_db(_row())
    with pytest.raises(HTTPException) as error:
        routes.cancel_appointment(18, db=db, current_user=_actor())
    assert error.value.detail["code"] == "VISIT_WORKFLOW_REQUIRED"
    db.add.assert_not_called()
    db.commit.assert_not_called()


@pytest.mark.parametrize("code,status", [
    ("INVALID_DATE", 400), ("INVALID_SLOT", 400), ("PAST_SLOT", 400),
    ("DOCTOR_UNAVAILABLE", 409), ("SLOT_UNAVAILABLE", 409),
    ("UNCHANGED_SLOT", 409), ("INVALID_STATE", 409), ("NOT_AUTHORIZED", 404),
])
def test_reschedule_maps_service_errors_and_rolls_back(monkeypatch, code, status):
    from src.appointment_service import SchedulingError
    def fail(*_args, **_kwargs):
        raise SchedulingError(403 if code == "NOT_AUTHORIZED" else status, code, "Synthetic rejection")
    monkeypatch.setattr(routes, "reschedule", fail)
    db = MagicMock()
    with pytest.raises(HTTPException) as error:
        routes.reschedule_appointment(18, routes.AppointmentReschedule(
            appointment_date="2099-12-01", time_slot="11:00 AM"), db=db,
            current_user=_actor())
    assert error.value.status_code == status
    assert error.value.detail["code"] == ("NOT_FOUND" if code == "NOT_AUTHORIZED" else code)
    db.commit.assert_not_called()
    db.rollback.assert_called_once_with()


def test_reschedule_commits_authoritative_state(monkeypatch):
    row = _row("CONFIRMED")
    def move(db, *, patient_id, appointment_id, target_date, slot):
        assert patient_id == 22 and appointment_id == 18
        row.appointment_date = datetime(2099, 12, 1, 11)
        row.time_slot = slot
        row.status = "REQUESTED"
        return row
    monkeypatch.setattr(routes, "reschedule", move)
    db = MagicMock()
    result = routes.reschedule_appointment(18, routes.AppointmentReschedule(
        appointment_date="2099-12-01", time_slot="11:00 AM"), db=db,
        current_user=_actor())
    assert result == {"id": 18, "doctor_id": 7,
                      "appointment_date": "2099-12-01 11:00", "time_slot": "11:00 AM",
                      "status": "REQUESTED"}
    db.commit.assert_called_once_with()


def test_actual_reschedule_service_preserves_identity_and_parties(monkeypatch):
    from src import encounter_service
    monkeypatch.setattr(encounter_service, "refuse_linked_appointment_change", lambda *_: None)
    row = _row("CONFIRMED")
    row.doctor = SimpleNamespace(user_id=11)
    db = MagicMock()
    db.execute.return_value.scalar_one_or_none.return_value = True
    def query(model):
        result = MagicMock()
        if model is Appointment:
            result.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = row
            result.filter.return_value.all.return_value = []
            result.filter.return_value.filter.return_value.all.return_value = []
        elif model is User:
            result.filter.return_value.first.return_value = SimpleNamespace(id=22, role="patient")
        elif model is Doctor:
            result.filter.return_value.first.return_value = SimpleNamespace(
                id=7, user_id=11, department_id=3, status="Active",
                availability={"days": ["Tuesday"]})
        else:
            raise AssertionError(model)
        return result
    db.query.side_effect = query
    result = scheduling.reschedule(db, patient_id=22, appointment_id=18,
                                   target_date="2099-12-01", slot="11:00 AM",
                                   hospital_timezone="Asia/Kolkata")
    assert result is row
    assert (row.id, row.patient_id, row.doctor_id, row.status) == (18, 22, 7, "REQUESTED")
    assert row.appointment_date == datetime(2099, 12, 1, 11)
    rows = [call.args[0] for call in db.add.call_args_list]
    assert next(item for item in rows if isinstance(item, Notification)).user_id == 11
    assert next(item for item in rows if isinstance(item, AuditLog)).user_id == 22
    db.commit.assert_not_called()


def test_direct_reschedule_unexpected_failure_rolls_back(monkeypatch):
    def fail(*_args, **_kwargs):
        raise RuntimeError("synthetic notification persistence failure")
    monkeypatch.setattr(routes, "reschedule", fail)
    db = MagicMock()
    with pytest.raises(RuntimeError):
        routes.reschedule_appointment(18, routes.AppointmentReschedule(
            appointment_date="2099-12-01", time_slot="11:00 AM"), db=db,
            current_user=_actor())
    db.rollback.assert_called_once_with()
    db.commit.assert_not_called()


def test_actual_reschedule_service_blocks_linked_visit_before_mutation(monkeypatch):
    from src import encounter_service
    row = _row("REQUESTED")
    def linked(*_):
        raise HTTPException(status_code=409, detail="This appointment has a visit")
    monkeypatch.setattr(encounter_service, "refuse_linked_appointment_change", linked)
    db = MagicMock()
    db.execute.return_value.scalar_one_or_none.return_value = True
    db.query.return_value.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = row
    with pytest.raises(HTTPException) as error:
        scheduling.reschedule(db, patient_id=22, appointment_id=18,
                              target_date="2099-12-01", slot="11:00 AM",
                              hospital_timezone="Asia/Kolkata")
    assert error.value.status_code == 409
    assert (row.status, row.time_slot) == ("REQUESTED", "10:30 AM")
    db.add.assert_not_called()


def test_patient_list_exposes_server_derived_eligibility():
    from src.encounter_models import Encounter
    rows = [_row(), _row("COMPLETED")]
    rows[1].id = 19
    for row in rows:
        row.department_id = 3
        row.reason = None
        row.notes = None
    db = MagicMock()
    encounter_checks = iter([None, (1,)])
    def query(model):
        result = MagicMock()
        if model is Appointment:
            result.filter.return_value.order_by.return_value.all.return_value = rows
        elif model is Doctor:
            result.filter.return_value.first.return_value = SimpleNamespace(user_id=11, specialization="General")
        elif model is User:
            result.filter.return_value.first.return_value = SimpleNamespace(full_name="Synthetic Doctor")
        elif model is Encounter.id:
            result.filter.return_value.first.return_value = next(encounter_checks)
        else:
            from src.models import Department
            if model is Department:
                result.filter.return_value.first.return_value = SimpleNamespace(name="General")
            else:
                raise AssertionError(model)
        return result
    db.query.side_effect = query
    result = routes.get_patient_appointments(db=db, current_user=_actor())
    assert result[0]["doctor_id"] == 7
    assert result[0]["id"] == 18
    assert result[0]["doctor_name"] == "Synthetic Doctor"
    assert result[0]["appointment_date"] == "2099-12-01 10:30"
    assert result[0]["time_slot"] == "10:30 AM"
    assert result[0]["status"] == "REQUESTED"
    assert result[0]["can_cancel"] is True
    assert result[0]["can_reschedule"] is True
    assert result[0]["eligibility_reason"] is None
    assert result[1]["can_cancel"] is False
    assert result[1]["can_reschedule"] is False
    assert result[1]["eligibility_reason"] == "VISIT_WORKFLOW_REQUIRED"


def test_patient_list_http_serializes_owned_doctor_id_for_availability(monkeypatch):
    monkeypatch.setenv("HMS_HOSPITAL_TIMEZONE", "Asia/Kolkata")
    from src.clinical_chat import clinical_actions
    from src.encounter_models import Encounter
    from src.models import Department

    owned = _row(patient_id=22)
    foreign = _row(patient_id=99)
    foreign.id, foreign.doctor_id = 90, 44
    for row in (owned, foreign):
        row.department_id, row.reason, row.notes = 3, "Synthetic reason", None
    db = MagicMock()

    def query(model):
        result = MagicMock()
        if model is Appointment:
            def filter_owned(clause):
                assert str(clause.compile(compile_kwargs={"literal_binds": True})) == "appointments.patient_id = 22"
                result.order_by.return_value.all.return_value = [owned]
                return result
            result.filter.side_effect = filter_owned
        elif model is Doctor:
            result.filter.return_value.first.return_value = SimpleNamespace(user_id=11, specialization="General")
        elif model is User:
            result.filter.return_value.first.return_value = SimpleNamespace(full_name="Synthetic Doctor")
        elif model is Department:
            result.filter.return_value.first.return_value = SimpleNamespace(name="General")
        elif model is Encounter.id:
            result.filter.return_value.first.return_value = None
        else:
            raise AssertionError(model)
        return result
    db.query.side_effect = query
    received_doctor_ids = []
    def availability(_db, doctor_id, _date):
        received_doctor_ids.append(doctor_id)
        return {"doctor_id": doctor_id, "available_slots": ["11:00 AM"]}
    monkeypatch.setattr(clinical_actions, "check_appointment_availability", availability)

    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: _actor()
    client = TestClient(app)
    listed = client.get("/appointments/my")
    assert listed.status_code == 200
    rows = listed.json()
    assert len(rows) == 1
    assert rows[0]["id"] == 18 and rows[0]["doctor_id"] == owned.doctor_id
    assert rows[0]["can_cancel"] is True and rows[0]["can_reschedule"] is True
    assert rows[0]["eligibility_reason"] is None
    available = client.get(f"/appointments/doctor/{rows[0]['doctor_id']}/availability",
                           params={"date_str": "2099-12-01"})
    assert available.status_code == 200
    assert available.json()["doctor_id"] == 7
    assert received_doctor_ids == [7]
    assert all(row["id"] != foreign.id for row in rows)


@pytest.mark.parametrize("doctor_id", [None, 0, 7])
def test_patient_list_does_not_invent_missing_doctor_identifier(doctor_id):
    from src.encounter_models import Encounter
    from src.models import Department
    row = _row()
    row.doctor_id = doctor_id
    row.department_id, row.reason, row.notes = 3, None, None
    db = MagicMock()
    def query(model):
        result = MagicMock()
        if model is Appointment:
            result.filter.return_value.order_by.return_value.all.return_value = [row]
        elif model is Doctor:
            result.filter.return_value.first.return_value = None
        elif model is Department:
            result.filter.return_value.first.return_value = None
        elif model is Encounter.id:
            result.filter.return_value.first.return_value = None
        else:
            raise AssertionError(model)
        return result
    db.query.side_effect = query
    listed = routes.get_patient_appointments(db=db, current_user=_actor())
    assert listed[0]["doctor_id"] == doctor_id
    assert listed[0]["doctor_name"] == "Doctor"
    assert listed[0]["specialization"] == ""
