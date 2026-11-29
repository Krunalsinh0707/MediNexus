"""Source-only appointment authorization and validation checks for Phase 4D."""

from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from src.models import Appointment, Notification
from src.routers import appointments_router as appointments


def _data(**changes):
    values = {
        "doctor_id": 7,
        "department_id": 3,
        "appointment_date": "2026-12-01T10:00:00+00:00",
        "time_slot": "10:00",
        "reason": "Synthetic integration preparation",
    }
    values.update(changes)
    return appointments.AppointmentCreate(**values)


def _locked_appointment_db(row):
    db = MagicMock()
    db.query.return_value.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value = row
    return db


def test_booking_rejects_missing_doctor_before_any_write():
    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = None

    with pytest.raises(HTTPException) as error:
        appointments.book_appointment(
            _data(), db=db,
            current_user=SimpleNamespace(user_id=22, role="patient"),
            _limiter=None,
        )

    assert error.value.status_code == 404
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_booking_rejects_doctor_department_mismatch_before_write():
    doctor_query = MagicMock()
    doctor_query.filter.return_value.first.return_value = SimpleNamespace(
        id=7, user_id=11, department_id=2
    )
    department_query = MagicMock()
    department_query.filter.return_value.first.return_value = SimpleNamespace(id=3)
    db = MagicMock()
    db.query.side_effect = [doctor_query, department_query]

    with pytest.raises(HTTPException) as error:
        appointments.book_appointment(
            _data(), db=db,
            current_user=SimpleNamespace(user_id=22, role="patient"),
            _limiter=None,
        )

    assert error.value.status_code == 400
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_booking_derives_patient_and_notification_targets_server_side():
    doctor_query = MagicMock()
    doctor_query.filter.return_value.first.return_value = SimpleNamespace(
        id=7, user_id=11, department_id=3
    )
    department_query = MagicMock()
    department_query.filter.return_value.first.return_value = SimpleNamespace(id=3)
    db = MagicMock()
    db.query.side_effect = [doctor_query, department_query]

    result = appointments.book_appointment(
        _data(), db=db,
        current_user=SimpleNamespace(user_id=22, role="patient"),
        _limiter=None,
    )

    rows = [call.args[0] for call in db.add.call_args_list]
    appointment = next(row for row in rows if isinstance(row, Appointment))
    notification = next(row for row in rows if isinstance(row, Notification))
    assert appointment.patient_id == 22
    assert appointment.doctor_id == 7
    assert appointment.department_id == 3
    assert appointment.status == "REQUESTED"
    assert notification.user_id == 11
    assert result["message"] == "Appointment requested successfully"
    db.commit.assert_called_once()


def test_status_change_rejects_invalid_status_and_cross_patient_access():
    db = MagicMock()
    with pytest.raises(HTTPException) as invalid:
        appointments.update_appointment_status(
            5, appointments.AppointmentStatusUpdate(status="UNKNOWN"),
            db=db, current_user=SimpleNamespace(user_id=22, role="patient"),
        )
    assert invalid.value.status_code == 400
    db.query.assert_not_called()

    row = SimpleNamespace(id=5, patient_id=99, doctor_id=7, status="REQUESTED")
    db = _locked_appointment_db(row)
    with pytest.raises(HTTPException) as denied:
        appointments.update_appointment_status(
            5, appointments.AppointmentStatusUpdate(status="CANCELLED"),
            db=db, current_user=SimpleNamespace(user_id=22, role="patient"),
        )
    assert denied.value.status_code == 403
    db.commit.assert_not_called()


def test_status_change_rejects_disallowed_transition(monkeypatch):
    row = SimpleNamespace(id=5, patient_id=22, doctor_id=7, status="CONFIRMED")
    db = _locked_appointment_db(row)
    monkeypatch.setattr(appointments, "refuse_linked_appointment_change", lambda *_: None)

    with pytest.raises(HTTPException) as conflict:
        appointments.update_appointment_status(
            5, appointments.AppointmentStatusUpdate(status="REJECTED"),
            db=db, current_user=SimpleNamespace(user_id=1, role="admin"),
        )

    assert conflict.value.status_code == 409
    assert row.status == "CONFIRMED"
    db.commit.assert_not_called()
