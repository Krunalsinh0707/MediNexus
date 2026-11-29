from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock
import ast

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import encounter_service as service
from src.schemas.encounters import VitalsWrite, DiagnosisWrite, NoteWrite, AllergyWrite


@pytest.mark.parametrize("role", ["admin", "hospital_admin", "department_admin", "patient", "user"])
def test_only_assigned_clinician_can_write_clinical_content(role):
    with pytest.raises(HTTPException) as error:
        service.assigned_clinician(service.Actor(1, role, 10), SimpleNamespace(doctor_id=10))
    assert error.value.status_code == 403


@pytest.mark.parametrize("role", ["doctor", "emergency_doctor"])
def test_clinician_requires_assignment(role):
    service.assigned_clinician(service.Actor(1, role, 10), SimpleNamespace(doctor_id=10))
    with pytest.raises(HTTPException):
        service.assigned_clinician(service.Actor(1, role, 10), SimpleNamespace(doctor_id=11))


@pytest.mark.parametrize("role,password", [(None, "hash"), ("patient", None), ("doctor", "")])
def test_account_eligibility_cannot_fall_back_to_token_role(role, password):
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=1, role=role, password_hash=password)
    with pytest.raises(HTTPException) as error:
        service.actor_for(db, SimpleNamespace(user_id=1, role="doctor"))
    assert error.value.status_code == 401


def test_inactive_doctor_and_department_admin_are_denied():
    db = MagicMock()
    db.get.return_value = SimpleNamespace(id=1, role="doctor", password_hash="hash")
    db.query.return_value.filter.return_value.first.return_value = None
    with pytest.raises(HTTPException) as error:
        service.actor_for(db, SimpleNamespace(user_id=1))
    assert error.value.status_code == 403
    db.get.return_value.role = "department_admin"
    with pytest.raises(HTTPException):
        service.actor_for(db, SimpleNamespace(user_id=1))


def test_stale_versions_fail_instead_of_overwriting():
    with pytest.raises(HTTPException) as error:
        service.version_matches(SimpleNamespace(version=4), 3)
    assert error.value.status_code == 409


@pytest.mark.parametrize("fields", [{}, {"spo2_percent": 101}, {"pulse_bpm": -1}, {"weight_kg": "NaN"}, {"temperature_c": "Infinity"}])
def test_vitals_require_real_finite_measurements(fields):
    with pytest.raises(ValidationError):
        VitalsWrite(expected_version=1, measured_at=datetime.now(timezone.utc), **fields)


def test_vitals_require_timezone_and_corrections_require_reason():
    with pytest.raises(ValidationError):
        VitalsWrite(expected_version=1, measured_at="2026-01-01T12:00:00", pulse_bpm=80)
    with pytest.raises(ValidationError):
        AllergyWrite(expected_version=1, previous_id=2, substance="Penicillin")
    with pytest.raises(ValidationError):
        DiagnosisWrite(expected_version=1, description="Finding", code="X")


def test_server_owned_note_fields_cannot_be_forged():
    with pytest.raises(ValidationError):
        NoteWrite(expected_version=1, author_doctor_id=55, signed_at="2026-01-01")


def test_audit_details_never_contain_clinical_text():
    db = MagicMock()
    service.audit(db, service.Actor(1, "doctor", 7), SimpleNamespace(id=1, patient_id=2, version=3, status="IN_PROGRESS", doctor_id=7, department_id=8, appointment_id=9, chief_complaint="private"), "note revision saved")
    assert db.add.call_args.args[0].details == {"encounter_id": 1, "patient_id": 2, "version": 3, "status": "IN_PROGRESS", "doctor_id": 7, "department_id": 8, "appointment_id": 9}


def test_api_import_has_no_schema_creation_or_seeding_calls():
    root = Path(__file__).resolve().parents[1]
    module = ast.parse((root / "src/api.py").read_text(encoding="utf-8"))
    for statement in module.body:
        if isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
            call = ast.unparse(statement.value.func)
            assert call not in {"init_db", "create_default_admin", "Base.metadata.create_all"}
    source = (root / "src/database.py").read_text(encoding="utf-8")
    assert "create_all" not in source
