"""One opt-in emergency workflow proof on the approved disposable Linux target."""
import os
import sys
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import require_target, read_only_snapshot, require_empty_rows, verify_identity
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.schema_registry import current_metadata
from src.models import User, Doctor
from src.routers import emergency_router as emergency


pytestmark = pytest.mark.skipif(os.environ.get("HMS_QA_BATCH_02_PERSISTED") != "1",
                                reason="Exact disposable QA-BATCH-02 opt-in required")
TABLES = tuple(current_metadata().tables)


def _read(engine, url, target, statement, params=None):
    with engine.connect() as conn:
        with conn.begin():
            conn.execute(text("SET TRANSACTION READ ONLY"))
            verify_identity(conn, url, persisted_system_id(target), target=target)
            return conn.execute(text(statement), params or {}).all()


def test_emergency_submission_authorization_transition_rollback_and_cleanup():
    target = persisted_target()
    assert target is not None
    url = require_target(target=target)
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
    require_empty_rows(read_only_snapshot(engine, url, TABLES, persisted_system_id(target), target=target))
    marker = uuid4().hex
    base = 1_500_000_000 + uuid4().int % 200_000_000
    patient_id, other_id, doctor_user_id, doctor_id = (base + index for index in range(4))
    emails = [f"qa02-{marker}@example.test", f"qa02-other-{marker}@example.test",
              f"qa02-doctor-{marker}@example.test"]
    request_id = None
    patient = SimpleNamespace(role="patient", user_id=patient_id)
    other = SimpleNamespace(role="patient", user_id=other_id)
    clinician = SimpleNamespace(role="emergency_doctor", user_id=doctor_user_id)
    try:
        with Session(engine) as db:
            db.add_all([
                User(id=patient_id, email=emails[0], mobile_no="7000000001", full_name="Synthetic Patient", role="patient", password_hash="synthetic-only"),
                User(id=other_id, email=emails[1], mobile_no="7000000002", full_name="Synthetic Other", role="patient", password_hash="synthetic-only"),
                User(id=doctor_user_id, email=emails[2], mobile_no="7000000003", full_name="Synthetic Emergency Doctor", role="emergency_doctor", password_hash="synthetic-only"),
            ])
            db.flush()
            db.add(Doctor(id=doctor_id, user_id=doctor_user_id, specialization="Synthetic", qualification="Synthetic", status="Active"))
            db.commit()
        with Session(engine) as db:
            created = emergency.trigger_emergency(
                emergency.EmergencyCreate(severity="HIGH", symptoms="Synthetic symptom", location="Synthetic location"),
                db=db, current_user=patient, _limiter=None)
            request_id = created["emergency_id"]
        assert _read(engine, url, target, "SELECT status, patient_id FROM emergency_requests WHERE id=:id", {"id": request_id}) == [("REQUESTED", patient_id)]
        with Session(engine) as db:
            assert [row["id"] for row in emergency.get_my_emergencies(db=db, current_user=patient)] == [request_id]
            assert emergency.get_my_emergencies(db=db, current_user=other) == []
            assert [row["id"] for row in emergency.get_emergency_queue(db=db, current_user=clinician)] == [request_id]
            assert [row["id"] for row in emergency.get_emergency_clinicians(db=db, current_user=clinician)] == [doctor_id]
        for status, doctor in (("ACKNOWLEDGED", None), ("ASSIGNED", doctor_id)):
            with Session(engine) as db:
                emergency.update_emergency_status(request_id,
                    emergency.EmergencyStatusUpdate(status=status, doctor_id=doctor), db=db, current_user=clinician)
        assert _read(engine, url, target, "SELECT status, assigned_doctor_id FROM emergency_requests WHERE id=:id", {"id": request_id}) == [("ASSIGNED", doctor_id)]
        with Session(engine) as db:
            def fail_late():
                db.flush()
                raise RuntimeError("synthetic late status failure")
            with patch.object(db, "commit", side_effect=fail_late):
                with pytest.raises(RuntimeError, match="synthetic late status failure"):
                    emergency.update_emergency_status(request_id,
                        emergency.EmergencyStatusUpdate(status="IN_REVIEW"), db=db, current_user=clinician)
        assert _read(engine, url, target, "SELECT status FROM emergency_requests WHERE id=:id", {"id": request_id}) == [("ASSIGNED",)]
        for status in ("IN_REVIEW", "IN_TREATMENT", "RESOLVED"):
            with Session(engine) as db:
                emergency.update_emergency_status(request_id,
                    emergency.EmergencyStatusUpdate(status=status), db=db, current_user=clinician)
        assert _read(engine, url, target, "SELECT status FROM emergency_requests WHERE id=:id", {"id": request_id}) == [("RESOLVED",)]
    finally:
        with engine.begin() as conn:
            verify_identity(conn, url, persisted_system_id(target), target=target)
            if request_id is not None:
                conn.execute(text("DELETE FROM emergency_requests WHERE id=:id AND patient_id=:patient"),
                             {"id": request_id, "patient": patient_id})
            conn.execute(text("DELETE FROM notifications WHERE user_id IN (:p,:o,:d)"),
                         {"p": patient_id, "o": other_id, "d": doctor_user_id})
            conn.execute(text("DELETE FROM audit_logs WHERE user_id IN (:p,:o,:d)"),
                         {"p": patient_id, "o": other_id, "d": doctor_user_id})
            conn.execute(text("DELETE FROM doctors WHERE id=:id"), {"id": doctor_id})
            conn.execute(text("DELETE FROM users WHERE id IN (:p,:o,:d)"),
                         {"p": patient_id, "o": other_id, "d": doctor_user_id})
        engine.dispose()
        verifier = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
        try:
            require_empty_rows(read_only_snapshot(verifier, url, TABLES, persisted_system_id(target), target=target))
        finally:
            verifier.dispose()
