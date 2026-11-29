"""HTTP and service regression paths, contained in a verified outer transaction.

Existing sequence counters can advance (PostgreSQL nextval is nontransactional).
No existing row is modified; every seeded row and new table is rolled back.
"""
from datetime import datetime, timezone, timedelta, date
from types import SimpleNamespace

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from test_encounter_migration_postgres import connection, migration
from src import encounter_service as service
from src.auth import TokenData, get_current_user
from src.database import get_db
from src.models import (
    User, Doctor, Department, Appointment, MedicalReport, PatientReport,
    ClinicalConversation, ClinicalMessage, MedicalRecord, EncounterNote,
)
from src.routers import encounters_router, appointments_router
from src.clinical_chat.clinical_actions import cancel_patient_appointment, reschedule_patient_appointment


@pytest.fixture
def setup(connection):
    transaction = connection.begin()
    db = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    roles = ['hospital_admin', 'doctor', 'emergency_doctor', 'patient', 'department_admin', 'admin', 'user']
    users = {}
    # IDs are explicit and checked; do not use or overwrite any existing fixture.
    for index, role in enumerate(roles):
        uid = 2000000000 + index
        assert db.get(User, uid) is None, 'Reserved synthetic user ID already exists; stopping'
        user = User(id=uid, role=role, full_name='Phase 2B synthetic ' + role,
            email=f'phase2b-{role}@example.test', mobile_no=str(8800000000 + index),
            password_hash='synthetic-credential', profile_data={'allergies': 'Legacy unverified text'})
        db.add(user)
        users[role] = user
    department = Department(id=2000000000, name='Phase 2B synthetic department', code='P2BTEST')
    db.add(department)
    db.flush()
    doctors = []
    for index, role in enumerate(('doctor', 'emergency_doctor')):
        doctor = Doctor(id=2000000100 + index, user_id=users[role].id, department_id=department.id,
            specialization='General', qualification='Test', status='Active')
        db.add(doctor)
        doctors.append(doctor)
    db.flush()
    appointment = Appointment(id=2000000000, patient_id=users['patient'].id, doctor_id=doctors[0].id,
        department_id=department.id, appointment_date=datetime(2026, 1, 1, 9), time_slot='09:00 AM', status='CONFIRMED')
    report = MedicalReport(id=2000000000, patient_id=users['patient'].id, report_title='Synthetic report')
    legacy_report = PatientReport(id=2000000000, user_id=users['patient'].id)
    conversation = ClinicalConversation(id=2000000000, patient_id=users['patient'].id, assigned_doctor_id=doctors[0].id)
    db.add_all([appointment, report, legacy_report, conversation])
    db.flush()
    db.add(ClinicalMessage(id=2000000000, conversation_id=conversation.id, sender_type='patient', sender_user_id=users['patient'].id, body='Synthetic message'))
    db.add(MedicalRecord(id=2000000000, patient_id=users['patient'].id, allergies='Unverified historical allergy'))
    db.flush()
    for user in users.values():
        db.refresh(user)
    preserved = {role: (u.id, u.mrn, u.profile_data.copy(), u.password_hash) for role, u in users.items()}
    # Existing users/reports/appointments/chat precede the actual migration.
    with Operations.context(MigrationContext.configure(connection)):
        migration.upgrade()
    for role, user in users.items():
        db.refresh(user)
        assert (user.id, user.mrn, user.profile_data, user.password_hash) == preserved[role]
    assert db.get(MedicalReport, report.id).patient_id == users['patient'].id
    assert db.get(PatientReport, legacy_report.id).user_id == users['patient'].id
    assert db.get(ClinicalMessage, 2000000000).conversation_id == conversation.id
    assert db.get(Appointment, appointment.id).doctor_id == doctors[0].id
    db.commit()  # Releases only the savepoint, never the enclosing transaction.
    app = FastAPI()
    app.include_router(encounters_router.router)
    app.include_router(appointments_router.router)
    current = {'role': 'hospital_admin'}

    def token():
        user = users[current['role']]
        return TokenData(user_id=user.id, email=user.email, role=user.role)

    app.dependency_overrides[get_current_user] = token
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    state = SimpleNamespace(db=db, client=client, users=users, doctors=doctors, current=current, appointment=appointment)
    yield state
    client.close()
    db.close()
    transaction.rollback()


def create(state, appointment=True, key='test-request-1'):
    payload = {'patient_id': state.users['patient'].id, 'creation_key': key}
    if appointment:
        payload['appointment_id'] = state.appointment.id
    else:
        payload['doctor_id'] = state.doctors[0].id
    response = state.client.post('/encounters', json=payload)
    assert response.status_code == 201, response.text
    return response.json(), payload


def action(state, encounter, suffix, **data):
    return state.client.post(f'/encounters/{encounter["id"]}/{suffix}', json={'expected_version': encounter['version'], **data})


def started(state):
    encounter, _ = create(state)
    state.current['role'] = 'doctor'
    response = action(state, encounter, 'transitions', status='IN_PROGRESS')
    assert response.status_code == 200, response.text
    return response.json()


def completed(state):
    encounter = started(state)
    response = action(state, encounter, 'notes', subjective='Private history', assessment='Assessment', plan='Plan', patient_summary='Patient-facing summary')
    assert response.status_code == 200, response.text
    encounter = response.json()
    response = action(state, encounter, 'allergy-review', outcome='UNKNOWN')
    assert response.status_code == 200, response.text
    encounter = response.json()
    response = action(state, encounter, 'transitions', status='COMPLETED')
    assert response.status_code == 200, response.text
    return response.json()


def test_successful_completion_preserves_links_and_signs_note(setup):
    encounter = completed(setup)
    assert encounter['status'] == 'COMPLETED'
    assert encounter['notes'][0]['signed_at']
    assert setup.db.get(Appointment, setup.appointment.id).status == 'COMPLETED'
    assert setup.db.get(ClinicalMessage, 2000000000).body == 'Synthetic message'
    assert setup.db.get(MedicalReport, 2000000000).patient_id == setup.users['patient'].id
    assert setup.db.get(User, setup.users['patient'].id).mrn == setup.users['patient'].mrn


def test_idempotent_checkin_and_duplicate_appointment(setup):
    encounter, payload = create(setup)
    response = setup.client.post('/encounters', json=payload)
    assert response.status_code == 201 and response.json()['id'] == encounter['id']
    assert setup.client.post('/encounters', json={**payload, 'chief_complaint': 'Different'}).status_code == 409
    assert setup.client.post('/encounters', json={**payload, 'creation_key': 'another-request'}).status_code == 409


@pytest.mark.parametrize('role', ['hospital_admin', 'admin', 'patient', 'user', 'department_admin', 'emergency_doctor'])
def test_nonassigned_actor_cannot_start_or_write_note(setup, role):
    encounter, _ = create(setup)
    setup.current['role'] = role
    assert action(setup, encounter, 'transitions', status='IN_PROGRESS').status_code == 403
    assert action(setup, encounter, 'notes', assessment='Forged').status_code == 403


def test_real_account_role_and_active_doctor_are_rechecked(setup):
    encounter, _ = create(setup)
    setup.current['role'] = 'doctor'
    setup.doctors[0].status = 'Inactive'
    setup.db.flush()
    assert action(setup, encounter, 'transitions', status='IN_PROGRESS').status_code == 403


def test_stale_version_and_terminal_transitions(setup):
    encounter = completed(setup)
    assert action(setup, encounter, 'transitions', status='IN_PROGRESS').status_code == 409
    assert action(setup, {**encounter, 'version': 1}, 'addenda', reason='Correction', patient_summary='Added').status_code == 409
    assert action(setup, encounter, 'notes', assessment='Overwrite').status_code == 409
    original = setup.db.query(EncounterNote).filter(EncounterNote.encounter_id == encounter['id']).first()
    response = action(setup, encounter, 'addenda', reason='Clarification', patient_summary='Added summary')
    assert response.status_code == 200, response.text
    assert len(response.json()['notes']) == 2
    assert original.subjective == 'Private history' and original.signed_at


def test_allergy_uncertainty_and_changes_require_new_review(setup):
    encounter = started(setup)
    response = setup.client.get(f'/encounters/{encounter["id"]}/allergies')
    assert response.status_code == 200
    assert response.json()['current_records'] == [] and len(response.json()['legacy_unverified']) == 2
    encounter = action(setup, encounter, 'notes', assessment='Assessment', plan='Plan', patient_summary='Summary').json()
    assert action(setup, encounter, 'transitions', status='COMPLETED').status_code == 409
    encounter = action(setup, encounter, 'allergy-review', outcome='NO_KNOWN').json()
    encounter = action(setup, encounter, 'allergies', substance='Penicillin', reaction='Rash').json()
    assert action(setup, encounter, 'transitions', status='COMPLETED').status_code == 409
    assert action(setup, encounter, 'allergy-review', outcome='NO_KNOWN').status_code == 409
    encounter = action(setup, encounter, 'allergy-review', outcome='RECORDED').json()
    assert action(setup, encounter, 'transitions', status='COMPLETED').status_code == 200


def test_patient_and_admin_responses_do_not_leak_clinical_notes(setup):
    encounter = completed(setup)
    setup.current['role'] = 'patient'
    response = setup.client.get(f'/encounters/{encounter["id"]}')
    assert response.status_code == 200
    assert response.json()['summaries'][0]['patient_summary'] == 'Patient-facing summary'
    assert 'Private history' not in response.text and 'notes' not in response.json()
    setup.current['role'] = 'hospital_admin'
    response = setup.client.get(f'/encounters/{encounter["id"]}')
    assert response.status_code == 200 and 'notes' not in response.json() and 'summaries' not in response.json()
    assert setup.client.get(f'/encounters/{encounter["id"]}/allergies').status_code == 403
    setup.current['role'] = 'user'
    assert setup.client.get(f'/encounters/{encounter["id"]}').status_code == 404
    assert setup.client.get('/encounters').json()['items'] == []


def test_linked_appointment_router_and_chatbot_cannot_bypass_visit(setup):
    encounter, _ = create(setup)
    setup.current['role'] = 'patient'
    response = setup.client.put(f'/appointments/{setup.appointment.id}/status', json={'status': 'CANCELLED'})
    assert response.status_code == 409, response.text
    assert cancel_patient_appointment(setup.db, setup.users['patient'].id, setup.appointment.id)['error'] == 'VISIT_WORKFLOW_REQUIRED'
    assert reschedule_patient_appointment(setup.db, setup.users['patient'].id, setup.appointment.id, date(2026, 1, 2), '09:00 AM')['error'] == 'VISIT_WORKFLOW_REQUIRED'
    assert setup.db.get(Appointment, setup.appointment.id).status == 'CONFIRMED'
    setup.current['role'] = 'hospital_admin'
    response = action(setup, encounter, 'transitions', status='CANCELLED', reason='Patient left before consultation')
    assert response.status_code == 200
    assert setup.db.get(Appointment, setup.appointment.id).status == 'CANCELLED'


def test_unlinked_appointment_cancellation_remains_available(setup):
    result = cancel_patient_appointment(setup.db, setup.users['patient'].id, setup.appointment.id)
    assert result['success'] and setup.db.get(Appointment, setup.appointment.id).status == 'CANCELLED'


def test_unlinked_appointment_rescheduling_remains_available(setup):
    # Friday, within the default Monday-Friday availability.
    result = reschedule_patient_appointment(setup.db, setup.users['patient'].id,
        setup.appointment.id, date(2026, 1, 2), '10:00 AM')
    assert result['success'], result
    appointment = setup.db.get(Appointment, setup.appointment.id)
    assert appointment.status == 'REQUESTED' and appointment.time_slot == '10:00 AM'


def test_encounter_list_access_is_audited_without_clinical_text(setup):
    encounter, _ = create(setup)
    response = setup.client.get('/encounters')
    assert response.status_code == 200 and response.json()['total'] == 1
    from src.models import AuditLog
    log = setup.db.query(AuditLog).filter(AuditLog.action == 'Encounter list viewed').one()
    assert log.user_id == setup.users['hospital_admin'].id
    assert log.details == {'patient_id': None, 'status': None, 'result_count': 1}


def test_vitals_and_diagnosis_corrections_preserve_original(setup):
    encounter = started(setup)
    response = action(setup, encounter, 'vitals', measured_at=(datetime.now(timezone.utc)-timedelta(minutes=1)).isoformat(), pulse_bpm=80)
    assert response.status_code == 200, response.text
    encounter = response.json()
    first = encounter['vitals'][0]['id']
    response = action(setup, encounter, 'vitals', previous_id=first, reason='Transcription correction', measured_at=(datetime.now(timezone.utc)-timedelta(minutes=1)).isoformat(), pulse_bpm=82)
    assert response.status_code == 200
    encounter = response.json()
    assert len(encounter['vitals']) == 2 and float(encounter['vitals'][0]['pulse_bpm']) == 80
    response = action(setup, encounter, 'diagnoses', description='Provisional finding', is_primary=True)
    assert response.status_code == 200
    encounter = response.json()
    assert action(setup, encounter, 'diagnoses', description='Another primary', is_primary=True).status_code == 409
    response = action(setup, encounter, 'diagnoses', previous_id=encounter['diagnoses'][0]['id'], reason='Confirmed after review', description='Confirmed finding', status='CONFIRMED', is_primary=True)
    assert response.status_code == 200 and len(response.json()['diagnoses']) == 2


def test_cancellation_requires_reason_and_clinician_after_start(setup):
    encounter = started(setup)
    setup.current['role'] = 'hospital_admin'
    assert action(setup, encounter, 'transitions', status='CANCELLED', reason='Admin reason').status_code == 403
    setup.current['role'] = 'doctor'
    assert action(setup, encounter, 'transitions', status='CANCELLED').status_code == 422
    response = action(setup, encounter, 'transitions', status='CANCELLED', reason='Patient left')
    assert response.status_code == 200 and response.json()['status'] == 'CANCELLED'
    assert action(setup, response.json(), 'transitions', status='IN_PROGRESS').status_code == 409


def test_clinician_can_create_only_own_confirmed_appointment(setup):
    setup.current['role'] = 'emergency_doctor'
    payload = {'patient_id': setup.users['patient'].id, 'appointment_id': setup.appointment.id, 'creation_key': 'own-appt-test'}
    assert setup.client.post('/encounters', json=payload).status_code == 403
    setup.current['role'] = 'doctor'
    assert setup.client.post('/encounters', json={k: v for k, v in payload.items() if k != 'appointment_id'}).status_code == 403
    setup.appointment.status = 'REQUESTED'
    setup.db.commit()
    assert setup.client.post('/encounters', json=payload).status_code == 409
    setup.appointment.status = 'CONFIRMED'
    setup.db.commit()
    assert setup.client.post('/encounters', json=payload).status_code == 201


def test_completed_history_requires_a_current_treatment_relationship(setup):
    encounter = completed(setup)
    setup.current['role'] = 'emergency_doctor'
    assert setup.client.get(f'/encounters/{encounter["id"]}').status_code == 404
    setup.current['role'] = 'hospital_admin'
    response = setup.client.post('/encounters', json={'patient_id': setup.users['patient'].id,
        'doctor_id': setup.doctors[1].id, 'creation_key': 'second-visit-test'})
    assert response.status_code == 201
    setup.current['role'] = 'emergency_doctor'
    response = setup.client.get(f'/encounters/{encounter["id"]}')
    assert response.status_code == 200 and response.json()['notes']
    assert action(setup, encounter, 'addenda', reason='Unauthorized change', patient_summary='Wrong author').status_code == 403


def test_assignment_cannot_change_after_start_or_disagree_with_appointment(setup):
    encounter, _ = create(setup)
    response = setup.client.put(f'/encounters/{encounter["id"]}/assignment', json={'expected_version': encounter['version'], 'doctor_id': setup.doctors[1].id})
    assert response.status_code == 409
    setup.current['role'] = 'doctor'
    encounter = action(setup, encounter, 'transitions', status='IN_PROGRESS').json()
    setup.current['role'] = 'hospital_admin'
    response = setup.client.put(f'/encounters/{encounter["id"]}/assignment', json={'expected_version': encounter['version'], 'doctor_id': setup.doctors[0].id})
    assert response.status_code == 409
