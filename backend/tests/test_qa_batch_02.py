"""Isolated emergency and doctor workflow guards; no database connection."""
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from src.models import EmergencyRequest, Doctor, User, Notification, AuditLog
from src.routers import emergency_router as emergency, appointments_router as appointments


def actor(role, user_id=7):
    return SimpleNamespace(role=role, user_id=user_id)


class Query:
    def __init__(self, rows=None):
        self.rows = rows or []
        self.filters = []
    def filter(self, *conditions): self.filters.extend(conditions); return self
    def join(self, *_args): return self
    def order_by(self, *_args): return self
    def limit(self, *_args): return self
    def with_for_update(self): return self
    def populate_existing(self): return self
    def first(self): return self.rows[0] if self.rows else None
    def all(self): return self.rows


class DB:
    def __init__(self, emergency_rows=None, doctor_rows=None, user_rows=None, fail_commit=False):
        self.queries = {
            EmergencyRequest: Query(emergency_rows), Doctor: Query(doctor_rows), User: Query(user_rows),
        }
        self.added = []
        self.commits = 0
        self.rollbacks = 0
        self.fail_commit = fail_commit
    def query(self, model): return self.queries[model]
    def add(self, row): self.added.append(row)
    def flush(self):
        for row in self.added:
            if isinstance(row, EmergencyRequest): row.id = 41
    def commit(self):
        if self.fail_commit: raise RuntimeError("synthetic commit failure")
        self.commits += 1
    def rollback(self): self.rollbacks += 1


def request(status="REQUESTED", assigned_doctor_id=None):
    return SimpleNamespace(id=41, patient_id=7, status=status, assigned_doctor_id=assigned_doctor_id,
                           severity="HIGH", symptoms="Synthetic symptom", location="Synthetic location",
                           created_at=datetime(2026, 12, 9), resolved_at=None)


def test_patient_submission_stages_request_notification_and_audit_in_one_commit():
    db = DB(doctor_rows=[SimpleNamespace(user_id=11)], user_rows=[SimpleNamespace(mobile_no="123", full_name="Synthetic")])
    result = emergency.trigger_emergency(
        emergency.EmergencyCreate(severity="HIGH", symptoms="Synthetic symptom"), db=db,
        current_user=actor("patient"), _limiter=None)
    assert result == {"message": "Emergency request submitted for review.", "emergency_id": 41, "status": "REQUESTED"}
    assert db.commits == 1
    assert any(isinstance(row, Notification) for row in db.added)
    assert any(isinstance(row, AuditLog) and row.details["emergency_id"] == 41 for row in db.added)


def test_emergency_submission_denies_staff_and_invalid_missing_symptoms():
    db = DB()
    with pytest.raises(HTTPException) as exc:
        emergency.trigger_emergency(emergency.EmergencyCreate(severity="HIGH", symptoms="Synthetic"),
                                    db=db, current_user=actor("doctor"), _limiter=None)
    assert exc.value.status_code == 403
    with pytest.raises(HTTPException) as exc:
        emergency.trigger_emergency(emergency.EmergencyCreate(severity="HIGH", symptoms=" "),
                                    db=db, current_user=actor("patient"), _limiter=None)
    assert exc.value.status_code == 422
    assert db.commits == 0


def test_emergency_queue_and_patient_history_are_role_and_owner_scoped():
    db = DB(emergency_rows=[request(assigned_doctor_id=12)], doctor_rows=[SimpleNamespace(id=12, user_id=12, status="Active")])
    with pytest.raises(HTTPException) as exc:
        emergency.get_emergency_queue(db=db, current_user=actor("patient"))
    assert exc.value.status_code == 403
    with pytest.raises(HTTPException) as exc:
        emergency.get_my_emergencies(db=db, current_user=actor("doctor"))
    assert exc.value.status_code == 403
    emergency.get_my_emergencies(db=db, current_user=actor("patient"))
    assert any("emergency_requests.patient_id" in str(condition) for condition in db.queries[EmergencyRequest].filters)
    emergency.get_emergency_queue(db=db, current_user=actor("doctor", 12))
    assert any("emergency_requests.assigned_doctor_id" in str(condition) for condition in db.queries[EmergencyRequest].filters)


def test_emergency_status_rejects_stale_terminal_and_wrong_assignment():
    db = DB(emergency_rows=[request(status="RESOLVED")])
    with pytest.raises(HTTPException) as exc:
        emergency.update_emergency_status(41, emergency.EmergencyStatusUpdate(status="ACKNOWLEDGED"),
                                          db=db, current_user=actor("emergency_doctor"))
    assert exc.value.status_code == 409 and db.commits == 0
    db = DB(emergency_rows=[request(status="ASSIGNED", assigned_doctor_id=15)],
            doctor_rows=[SimpleNamespace(id=12, status="Active")])
    with pytest.raises(HTTPException) as exc:
        emergency.update_emergency_status(41, emergency.EmergencyStatusUpdate(status="IN_REVIEW"),
                                          db=db, current_user=actor("doctor", 12))
    assert exc.value.status_code == 403 and db.commits == 0


def test_emergency_status_update_rolls_back_late_failure():
    req = request()
    db = DB(emergency_rows=[req], fail_commit=True)
    with pytest.raises(RuntimeError, match="synthetic commit failure"):
        emergency.update_emergency_status(41, emergency.EmergencyStatusUpdate(status="ACKNOWLEDGED"),
                                          db=db, current_user=actor("emergency_doctor"))
    assert db.rollbacks == 1 and db.commits == 0


def test_direct_doctor_completion_requires_encounter(monkeypatch):
    app = SimpleNamespace(id=31, patient_id=7, doctor_id=22, status="CONFIRMED")
    class AppointmentDB(DB):
        def query(self, model):
            if model is appointments.Appointment: return Query([app])
            return Query([SimpleNamespace(id=22, status="Active")])
    db = AppointmentDB()
    monkeypatch.setattr(appointments, "refuse_linked_appointment_change", lambda *_: pytest.fail("completion must stop before direct mutation"))
    with pytest.raises(HTTPException) as exc:
        appointments.update_appointment_status(31, appointments.AppointmentStatusUpdate(status="COMPLETED"),
                                               db=db, current_user=actor("doctor", 12))
    assert exc.value.status_code == 409 and app.status == "CONFIRMED" and db.commits == 0
