"""Source-only patient-scope regressions; no SessionLocal or database URL."""
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from src.models import Appointment, Doctor, Encounter, MedicalReport, User
from src.patient_access import PatientAccess, patient_read_access, require_clinical_history
from src.routers.doctors_router import get_patient_clinical_summary
from src.routers.medical_reports_router import get_patient_reports_for_doctor
from src.routers.medical_history_router import patient_history
from src.routers import medical_history_router
from src.routers.communication_router import get_conversation_with_patient


class Query:
    def __init__(self, db, kind):
        self.db, self.kind, self.conditions = db, kind, []

    def filter(self, *conditions):
        self.conditions.extend(conditions)
        self.db.filters.append((self.kind, conditions))
        return self

    def order_by(self, *_args):
        return self

    def first(self):
        return self.db.rows.get(self.kind)

    def all(self):
        return self.db.lists.get(self.kind, [])


class ReadOnlyDB:
    def __init__(self, role='doctor', active_visit=False, appointment=False, active_doctor=True, allow_reports=False):
        self.actor = SimpleNamespace(id=11, role=role, password_hash='hash')
        self.patient = SimpleNamespace(id=22, role='patient', full_name='Patient Example', mrn='HMS-00000022',
                                       email='private@example.test', mobile_no='8888888888', blood_group='A+',
                                       profile_data={'clinical': {'allergies': 'private'}}, created_at=None)
        self.filters = []
        self.allow_reports = allow_reports
        self.rows = {
            Doctor: SimpleNamespace(id=33, user_id=11, status='Active') if active_doctor else None,
            Encounter: SimpleNamespace(id=44) if active_visit else None,
            Appointment: SimpleNamespace(id=55) if appointment else None,
            User: self.patient,
        }
        self.lists = {Appointment: []}

    def get(self, model, id_):
        if model is User and id_ == self.actor.id:
            return self.actor
        return None

    def query(self, model):
        kind = getattr(model, 'class_', model)
        if kind is MedicalReport and not self.allow_reports:
            raise AssertionError('Protected report content queried before authorization')
        return Query(self, kind)


def token(role='doctor'):
    return SimpleNamespace(user_id=11, role=role)


def assert_not_found(action):
    with pytest.raises(HTTPException) as error:
        action()
    assert error.value.status_code == 404


def test_active_assigned_visit_grants_clinical_history():
    db = ReadOnlyDB(active_visit=True)
    assert patient_read_access(db, token(), 22) == PatientAccess.CLINICAL
    assert require_clinical_history(db, token(), 22) == PatientAccess.CLINICAL
    encounter_filter = next(conditions for kind, conditions in db.filters if kind is Encounter)
    sql = ' '.join(map(str, encounter_filter))
    assert 'encounters.patient_id' in sql and 'encounters.doctor_id' in sql and 'encounters.status' in sql


def test_confirmed_appointment_grants_only_preparation():
    db = ReadOnlyDB(appointment=True)
    db.lists[Appointment] = [SimpleNamespace(id=55, appointment_date=datetime(2026, 11, 1),
        time_slot='10:00', status='CONFIRMED', reason='Preparation question', notes='Private doctor note')]
    assert patient_read_access(db, token(), 22) == PatientAccess.PREPARATION
    assert_not_found(lambda: require_clinical_history(db, token(), 22))
    chart = get_patient_clinical_summary(22, db=db, current_user=token())
    assert chart['access_scope'] == 'preparation'
    assert chart['mrn'] == db.patient.mrn
    assert chart['email'] is None and chart['mobile_no'] is None
    assert chart['blood_group'] is None and chart['profile_data'] == {}
    assert chart['appointments'][0]['reason'] == 'Preparation question'
    assert chart['appointments'][0]['notes'] is None
    assert_not_found(lambda: get_patient_reports_for_doctor(22, db=db, current_user=token()))
    assert_not_found(lambda: patient_history(22, 25, None, None, None, db, token()))
    assert_not_found(lambda: get_conversation_with_patient(22, db=db, current_user=token()))


@pytest.mark.parametrize('role', ['admin', 'hospital_admin', 'department_admin', 'doctor', 'emergency_doctor'])
def test_unrelated_or_nonclinical_account_cannot_enumerate_patient(role):
    db = ReadOnlyDB(role=role)
    assert_not_found(lambda: patient_read_access(db, token(role), 22))
    assert_not_found(lambda: get_patient_clinical_summary(22, db=db, current_user=token(role)))
    assert_not_found(lambda: get_patient_reports_for_doctor(22, db=db, current_user=token(role)))
    assert_not_found(lambda: patient_history(22, 25, None, None, None, db, token(role)))
    assert_not_found(lambda: get_conversation_with_patient(22, db=db, current_user=token(role)))


def test_inactive_clinician_is_denied_even_with_apparent_visit():
    db = ReadOnlyDB(active_visit=True, active_doctor=False)
    assert_not_found(lambda: patient_read_access(db, token(), 22))


def test_active_clinician_retains_chart_and_report_access(monkeypatch):
    db = ReadOnlyDB(active_visit=True, allow_reports=True)
    chart = get_patient_clinical_summary(22, db=db, current_user=token())
    assert chart['access_scope'] == 'clinical'
    assert chart['profile_data'] == db.patient.profile_data
    assert chart['email'] == db.patient.email
    assert get_patient_reports_for_doctor(22, db=db, current_user=token()) == []
    assert get_conversation_with_patient(22, db=db, current_user=token()) == []
    seen = []
    monkeypatch.setattr(medical_history_router, '_read', lambda _db, _actor, patient_id, patient_view,
                        *_args: seen.append((patient_id, patient_view)) or {'items': [], 'next_cursor': None})
    assert patient_history(22, 25, None, None, None, db, token())['items'] == []
    assert seen == [(22, False)]
    report_filter = next(conditions for kind, conditions in db.filters if kind is MedicalReport)
    assert 'medical_reports.patient_id' in ' '.join(map(str, report_filter))


def test_patient_access_is_self_only_and_staff_created_record_has_no_portal_access():
    db = ReadOnlyDB(role='patient')
    assert patient_read_access(db, token('patient'), 11) == PatientAccess.SELF
    assert_not_found(lambda: patient_read_access(db, token('patient'), 22))
    db.actor.password_hash = None
    with pytest.raises(HTTPException) as error:
        patient_read_access(db, token('patient'), 11)
    assert error.value.status_code == 401


def test_stale_token_role_does_not_authorize_chart():
    db = ReadOnlyDB(role='patient', active_visit=True)
    with pytest.raises(HTTPException) as error:
        patient_read_access(db, token('doctor'), 22)
    assert error.value.status_code == 401
