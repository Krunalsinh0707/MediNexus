"""One opt-in appointment/encounter rollback proof on PostgreSQL.

Only ``patient_mrn_seq`` may advance. Every other synthetic primary key is
assigned explicitly before INSERT so its backing sequence is not consumed.
"""

from datetime import datetime
import os
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, event, func, select, text

import integration_harness as harness
from src.encounter_models import Encounter
from src.models import Appointment, AuditLog, Department, Doctor, Notification, User
from src.routers import appointments_router as appointments
from src.routers import encounters_router as encounters
from src.schemas.encounters import EncounterCreate, Transition


pytestmark = pytest.mark.skipif(
    os.environ.get("HMS_MEDINEXUS_INTEGRATION_TESTS") != "1",
    reason="real PostgreSQL appointment/encounter proof requires explicit opt-in",
)

AFFECTED_TABLES = (
    "appointments", "audit_logs", "departments", "doctors", "encounters",
    "notifications", "users",
)


def _synthetic_ids():
    base = 1_500_000_000 + uuid4().int % 400_000_000
    return {
        "department": base,
        "patient": base + 1,
        "clinician_user": base + 2,
        "doctor": base + 3,
        "appointment": base + 4,
        "notifications": [base + 5, base + 6],
        "audits": [base + 7, base + 8, base + 9],
        "encounter": base + 10,
    }


def _sequence_state(connection):
    quote = connection.dialect.identifier_preparer.quote
    rows = connection.execute(text(
        "SELECT sequencename, increment_by FROM pg_sequences "
        "WHERE schemaname='public' ORDER BY sequencename"
    )).all()
    result = {}
    for name, increment in rows:
        value, called = connection.execute(text(
            "SELECT last_value, is_called FROM public." + quote(name)
        )).one()
        result[name] = (value, called, increment)
    return result


def _synthetic_matches(connection, ids):
    checks = {
        "users": connection.execute(select(func.count()).select_from(User).where(
            User.id.in_([ids["patient"], ids["clinician_user"]])
        )).scalar_one(),
        "departments": connection.execute(select(func.count()).select_from(Department).where(
            Department.id == ids["department"]
        )).scalar_one(),
        "doctors": connection.execute(select(func.count()).select_from(Doctor).where(
            Doctor.id == ids["doctor"]
        )).scalar_one(),
        "appointments": connection.execute(select(func.count()).select_from(Appointment).where(
            Appointment.id == ids["appointment"]
        )).scalar_one(),
        "notifications": connection.execute(select(func.count()).select_from(Notification).where(
            Notification.id.in_(ids["notifications"])
        )).scalar_one(),
        "audit_logs": connection.execute(select(func.count()).select_from(AuditLog).where(
            AuditLog.id.in_(ids["audits"])
        )).scalar_one(),
        "encounters": connection.execute(select(func.count()).select_from(Encounter).where(
            Encounter.id == ids["encounter"]
        )).scalar_one(),
    }
    return checks


def _read_only_state(url, ids):
    engine = create_engine(url, hide_parameters=True, connect_args={"connect_timeout": 5})
    try:
        with engine.connect() as connection:
            with connection.begin():
                connection.execute(text("SET TRANSACTION READ ONLY"))
                harness.verify_identity(connection, url)
                return {
                    "fingerprints": harness.fingerprint_rows(connection, AFFECTED_TABLES),
                    "matches": _synthetic_matches(connection, ids),
                    "sequences": _sequence_state(connection),
                }
    finally:
        engine.dispose()


def _explicit_generated_ids(ids):
    pools = {
        Appointment: iter([ids["appointment"]]),
        Notification: iter(ids["notifications"]),
        AuditLog: iter(ids["audits"]),
        Encounter: iter([ids["encounter"]]),
    }

    def assign(_session, _flush_context, _instances):
        for row in _session.new:
            pool = pools.get(type(row))
            if pool is not None and row.id is None:
                try:
                    row.id = next(pool)
                except StopIteration as error:
                    raise harness.IntegrationSafetyError(
                        "Workflow created more rows than the reviewed test design"
                    ) from error

    return assign


def test_real_postgresql_appointment_encounter_workflow_rolls_back():
    url = harness.require_target()
    marker, patient_email = harness.synthetic_identity()
    ids = _synthetic_ids()
    before = _read_only_state(url, ids)
    assert not any(before["matches"].values()), "synthetic identifiers unexpectedly exist"
    assert "patient_mrn_seq" in before["sequences"]

    id_assigner = _explicit_generated_ids(ids)
    with harness.orm_rollback_scope() as session:
        event.listen(session, "before_flush", id_assigner)
        try:
            suffix = marker.rsplit("-", 1)[-1]
            patient = User(
                id=ids["patient"], email=patient_email.lower(),
                mobile_no="7" + str(uuid4().int % 1_000_000_000).zfill(9),
                blood_group="O+", password_hash="synthetic-phase4d-hash",
                full_name="Synthetic Phase 4D Patient", role="patient", mrn=None,
                profile_data={"test_marker": marker},
            )
            clinician = User(
                id=ids["clinician_user"], email=("doctor-" + suffix + "@example.test").lower(),
                mobile_no="8" + str(uuid4().int % 1_000_000_000).zfill(9),
                blood_group="O+", password_hash="synthetic-phase4d-hash",
                full_name="Synthetic Phase 4D Clinician", role="doctor", mrn=None,
                profile_data={"test_marker": marker},
            )
            department = Department(
                id=ids["department"], name="Synthetic Department " + suffix,
                code=("IT" + suffix[:20]).upper(), description=marker,
            )
            doctor = Doctor(
                id=ids["doctor"], user_id=ids["clinician_user"],
                department_id=ids["department"], specialization="Synthetic Medicine",
                qualification="Synthetic Test Qualification", license_number=suffix[:32],
                experience_years=1, status="Active",
            )
            session.add_all([department, patient, clinician, doctor])
            session.flush()
            session.refresh(patient, attribute_names=["mrn"])
            assert patient.mrn and patient.mrn.startswith("HMS-")

            patient_token = SimpleNamespace(user_id=patient.id, role="patient")
            booked = appointments.book_appointment(
                appointments.AppointmentCreate(
                    doctor_id=doctor.id, department_id=department.id,
                    appointment_date="2099-01-15T10:00:00+00:00",
                    time_slot="10:00", reason="Synthetic Phase 4D rollback proof",
                ),
                db=session, current_user=patient_token, _limiter=None,
            )
            assert booked["appointment_id"] == ids["appointment"]

            clinician_token = SimpleNamespace(user_id=clinician.id, role="doctor")
            appointments.update_appointment_status(
                ids["appointment"],
                appointments.AppointmentStatusUpdate(status="CONFIRMED"),
                db=session, current_user=clinician_token,
            )
            actor = encounters.service.actor_for(session, clinician_token)
            created = encounters.create(
                EncounterCreate(
                    patient_id=patient.id, appointment_id=ids["appointment"],
                    creation_key="phase4d-" + suffix[:24],
                    chief_complaint="Synthetic rollback validation",
                ),
                db=session, actor=actor,
            )
            assert created["id"] == ids["encounter"]
            assert created["status"] == "CHECKED_IN"
            assert created["version"] == 1

            started = encounters.transition(
                ids["encounter"],
                Transition(status="IN_PROGRESS", expected_version=1),
                db=session, actor=actor,
            )
            assert started["status"] == "IN_PROGRESS"
            assert started["version"] == 2
        finally:
            event.remove(session, "before_flush", id_assigner)

    after = _read_only_state(url, ids)
    assert before["fingerprints"] == after["fingerprints"]
    assert not any(after["matches"].values()), "synthetic application rows survived rollback"

    before_sequences = before["sequences"]
    after_sequences = after["sequences"]
    assert before_sequences.keys() == after_sequences.keys()
    for name in before_sequences.keys() - {"patient_mrn_seq"}:
        assert after_sequences[name] == before_sequences[name], name + " unexpectedly advanced"
    before_value, before_called, increment = before_sequences["patient_mrn_seq"]
    expected_value = before_value if not before_called else before_value + increment
    assert after_sequences["patient_mrn_seq"] == (expected_value, True, increment)

    print(
        "phase4d rollback verified: "
        f"marker={marker} appointment_id={ids['appointment']} encounter_id={ids['encounter']} "
        f"baseline_counts={{{', '.join(f'{name}:{value[0]}' for name, value in before['fingerprints'].items())}}} "
        f"patient_mrn_seq={before_sequences['patient_mrn_seq']}->"
        f"{after_sequences['patient_mrn_seq']}"
    )
