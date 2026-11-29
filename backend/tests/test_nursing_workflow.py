"""Nursing source-only regression coverage; all DB interactions are fake."""
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import nursing_service as service
from src.clinical_order_models import ClinicalOrder, MedicationOrderDetail, PharmacyDispenseRecord, PharmacyDispenseWorkflow
from src.inpatient_models import InpatientAdmission, InpatientStaffAssignment, InpatientBase
from src.models import AuditLog, Base, Encounter, EncounterVitals, User
from src.nursing_models import NursingCarePlan, NursingNote, NursingObservation, NursingTask, NursingWorkflowEvent
from src.routers import nursing_router
from src.schemas.nursing import NoteWrite, ObservationWrite, PlanWrite, TaskWrite, Transition


NOW = datetime(2026, 10, 15, tzinfo=timezone.utc)


class Q:
    def __init__(self, value=None): self.value = value
    def filter(self, *args): return self
    def order_by(self, *args): return self
    def with_for_update(self): return self
    def populate_existing(self): return self
    def first(self): return self.value
    def all(self): return [self.value] if self.value else []
    def count(self): return 1 if self.value else 0


class DB:
    def __init__(self, rows=None): self.rows = rows or {}; self.added = []; self.rolled_back = False
    def query(self, model): return Q(self.rows.get(model))
    def get(self, model, key): return self.rows.get((model, key), self.rows.get(model))
    def add(self, row):
        self.added.append(row)
        if hasattr(row, 'id') and row.id is None: row.id = len(self.added) + 100
    def flush(self): pass
    def rollback(self): self.rolled_back = True
    def commit(self): pass


def denied(call, status):
    with pytest.raises(HTTPException) as exc: call()
    assert exc.value.status_code == status


def actor(wards=(5,)): return service.NurseActor(91, frozenset(wards))


def admission(status='ACTIVE', ward=5):
    return NS(id=70, patient_id=22, source_encounter_id=33, ward_id=ward, status=status)


def linked_db(status='ACTIVE'):
    return DB({InpatientAdmission: admission(status), Encounter: NS(id=33, patient_id=22),
               User: NS(id=22, mrn='HMS-000022', full_name='Patient')})


def observation(**overrides):
    return ObservationWrite(**{**{'measured_at': NOW, 'pulse_bpm': 80}, **overrides})


def test_missing_nursing_schema_is_gated(monkeypatch):
    from src.schema_registry import current_metadata
    assert NursingObservation.__table__.metadata is InpatientBase.metadata
    assert NursingObservation.__tablename__ not in Base.metadata.tables
    assert "nursing_observations" in current_metadata().tables
    monkeypatch.setattr(service.inpatient_service, 'require_schema', lambda db: None)
    monkeypatch.setattr(service, 'inspect', lambda bind: NS(has_table=lambda *args, **kwargs: False))
    denied(lambda: service.require_schema(NS(get_bind=lambda: object())), 503)
    monkeypatch.setattr(service, 'inspect', lambda bind: (_ for _ in ()).throw(RuntimeError('catalog error')))
    denied(lambda: service.require_schema(NS(get_bind=lambda: object())), 503)


@pytest.mark.parametrize('role', ['patient', 'doctor', 'admin', 'hospital_admin'])
def test_non_nurses_cannot_use_assignment(role):
    db = DB({User: NS(id=91, role=role, password_hash='hash'),
             InpatientStaffAssignment: NS(ward_id=5, role='NURSE')})
    denied(lambda: service.actor_for(db, NS(user_id=91)), 403)


def test_unassigned_department_account_and_cross_ward_access_denied():
    db = DB({User: NS(id=91, role='department_admin', password_hash='hash')})
    denied(lambda: service.actor_for(db, NS(user_id=91)), 403)
    db.rows[InpatientStaffAssignment] = NS(ward_id=5, role='NURSE')
    assert service.actor_for(db, NS(user_id=91)).ward_ids == frozenset({5})
    denied(lambda: service.admission_for(linked_db(), actor(wards=(6,)), 70), 404)
    wrong = linked_db()
    wrong.rows[Encounter].patient_id = 23
    denied(lambda: service.admission_for(wrong, actor(), 70), 409)


def test_observation_contract_rejects_invalid_values_and_forged_identity():
    with pytest.raises(ValidationError): observation(pulse_bpm=80, recorded_by_user_id=1)
    with pytest.raises(ValidationError): ObservationWrite(measured_at=NOW, spo2_percent=101)
    with pytest.raises(ValidationError): ObservationWrite(measured_at=NOW, systolic_mmhg=110)
    with pytest.raises(ValidationError): observation(previous_id=10)
    with pytest.raises(ValidationError): observation(measured_at=datetime(2099, 1, 1, tzinfo=timezone.utc))


def test_observation_correction_is_append_only_and_link_checked():
    db = linked_db()
    data = observation()
    row = service.record_observation(db, actor(), 70, data)
    assert row.patient_id == 22 and row.encounter_id == 33 and row.recorded_by_user_id == 91
    assert any(isinstance(item, AuditLog) and 'pulse_bpm' not in str(item.details) for item in db.added)
    previous = NS(id=11, admission_id=70, patient_id=22, encounter_id=33)
    db.rows[NursingObservation] = previous
    corrected = service.record_observation(db, actor(), 70,
        ObservationWrite(measured_at=NOW, pulse_bpm=82, previous_id=11, correction_reason='Transcription correction'))
    assert corrected.previous_id == 11 and previous.id == 11
    db.rows[NursingObservation.id] = NS(id=12)
    denied(lambda: service.record_observation(db, actor(), 70,
        ObservationWrite(measured_at=NOW, pulse_bpm=84, previous_id=11, correction_reason='Again')), 409)
    previous.patient_id = 23
    denied(lambda: service.record_observation(db, actor(), 70,
        ObservationWrite(measured_at=NOW, pulse_bpm=84, previous_id=11, correction_reason='Wrong')), 404)


def test_observation_flags_are_warnings_not_diagnoses():
    flags = service.warning_flags(NS(spo2_percent=88, temperature_c=38.5, pulse_bpm=130,
        respiratory_rate_per_min=35, systolic_mmhg=185))
    assert len(flags) == 5 and all('verify' in value.lower() for value in flags)
    assert service.warning_flags(NS(spo2_percent=98, pulse_bpm=80)) == []


def test_final_notes_are_immutable_by_api_and_attributed():
    db = linked_db()
    note = service.add_note(db, actor(), 70, NoteWrite(kind='HANDOVER', content='Follow observation schedule'))
    assert note.author_user_id == 91 and note.encounter_id == 33 and note.kind == 'HANDOVER'
    assert not any('Follow observation' in str(item.details) for item in db.added if isinstance(item, AuditLog))
    denied(lambda: service.add_note(linked_db('DISCHARGED'), actor(), 70,
                                    NoteWrite(kind='ASSESSMENT', content='Late note')), 409)


def test_plan_task_lifecycle_and_stale_version(monkeypatch):
    db = linked_db()
    plan = service.add_plan(db, actor(), 70, PlanWrite(goal='Mobilize safely', intervention='Assist standing'))
    assert plan.status == 'DRAFT' and plan.created_by_user_id == 91
    db.rows[NursingCarePlan] = plan
    service.transition_plan(db, actor(), 70, plan.id, Transition(expected_version=1, status='ACTIVE'))
    assert plan.status == 'ACTIVE' and plan.version == 2
    denied(lambda: service.transition_plan(db, actor(), 70, plan.id,
        Transition(expected_version=1, status='COMPLETED')), 409)
    task = service.add_task(db, actor(), 70, plan.id, TaskWrite(description='Assist to chair'))
    assert task.status == 'PENDING' and task.created_by_user_id == 91
    assert (task.patient_id, task.encounter_id) == (22, 33)
    db.rows[NursingTask] = task
    db.rows[NursingTask.id] = task
    denied(lambda: service.transition_plan(db, actor(), 70, plan.id,
        Transition(expected_version=2, status='COMPLETED')), 409)
    service.transition_task(db, actor(), 70, task.id, Transition(expected_version=1, status='DONE'))
    assert task.completed_by_user_id == 91 and task.completed_at and task.version == 2
    denied(lambda: service.transition_task(db, actor(), 70, task.id,
        Transition(expected_version=2, status='IN_PROGRESS')), 409)
    db.rows[NursingTask.id] = None
    service.transition_plan(db, actor(), 70, plan.id, Transition(expected_version=2, status='COMPLETED'))
    assert plan.status == 'COMPLETED' and plan.finalized_at
    denied(lambda: service.add_task(db, actor(), 70, plan.id, TaskWrite(description='Late')), 409)
    assert all((item.patient_id, item.encounter_id) == (22, 33)
        for item in db.added if isinstance(item, NursingWorkflowEvent))


def test_optional_orders_report_unavailable_without_fabricating_medications(monkeypatch):
    monkeypatch.setattr(service, 'inspect', lambda bind: NS(has_table=lambda *args, **kwargs: False))
    assert service.order_context(NS(get_bind=lambda: object()), admission()) == {
        'orders_available': False, 'medication_details_available': False,
        'pharmacy_available': False, 'administration_available': False, 'orders': []}


def test_medication_projection_keeps_prescribing_pharmacy_and_administration_separate(monkeypatch):
    monkeypatch.setattr(service, 'inspect', lambda bind: NS(has_table=lambda *args, **kwargs: True))
    order = NS(id=10, order_type='MEDICATION', display_name='Example prescription',
        status='SIGNED', priority='ROUTINE', signed_at=NOW, created_at=NOW)
    detail = NS(medication_identifier='LOCAL-1', medication_display_name='Example prescription',
        dose=1, dose_unit='tablet', route='oral', frequency='daily')
    db = DB({ClinicalOrder: order, MedicationOrderDetail: detail,
        PharmacyDispenseWorkflow: NS(id=12, status='COMPLETED'), PharmacyDispenseRecord: NS(id=13)})
    db.get_bind = lambda: object()
    view = service.order_context(db, admission())
    assert view['orders_available'] and view['pharmacy_available']
    assert view['orders'][0]['prescription_status'] == 'SIGNED'
    assert view['orders'][0]['pharmacy_status'] == 'COMPLETED'
    assert view['orders'][0]['dispense_record_count'] == 1
    assert view['orders'][0]['administration_status'] == 'UNAVAILABLE'


def test_workspace_merges_vital_history_in_time_order_with_provenance(monkeypatch):
    earlier = NS(id=1, previous_id=None, measured_at=datetime(2026, 10, 10, tzinfo=timezone.utc),
        recorded_at=NOW, recorded_by_user_id=91, correction_reason=None,
        admission_id=70, patient_id=22, encounter_id=33)
    later = NS(id=2, previous_id=None, measured_at=NOW, recorded_at=NOW, encounter_id=33,
        recorded_by_user_id=12, reason=None)
    for row in (earlier, later):
        for name in service.MEASUREMENTS: setattr(row, name, None)
    earlier.pulse_bpm = 80; later.pulse_bpm = 82
    db = DB({NursingObservation: earlier, EncounterVitals: later})
    monkeypatch.setattr(service, 'admission_for', lambda *args: admission())
    monkeypatch.setattr(service, 'census_item', lambda *args: {'admission_id': 70})
    monkeypatch.setattr(service, 'order_context', lambda *args: {})
    rows = service.workspace(db, actor(), 70)['observations']
    assert [row['source'] for row in rows] == ['CLINICIAN', 'NURSING']


@pytest.mark.parametrize('record_type', [NursingObservation, NursingNote, NursingCarePlan, NursingTask, NursingWorkflowEvent])
def test_workspace_rejects_mismatched_patient_record_links(monkeypatch, record_type):
    row = NS(id=1, admission_id=70, patient_id=99, encounter_id=33)
    db = DB({record_type: row})
    monkeypatch.setattr(service, 'admission_for', lambda *args: admission())
    monkeypatch.setattr(service, 'census_item', lambda *args: {'admission_id': 70})
    denied(lambda: service.workspace(db, actor(), 70), 409)


def test_workspace_rejects_task_or_history_linked_to_another_plan(monkeypatch):
    monkeypatch.setattr(service, 'admission_for', lambda *args: admission())
    monkeypatch.setattr(service, 'census_item', lambda *args: {'admission_id': 70})
    task = NS(id=9, admission_id=70, patient_id=22, encounter_id=33, plan_id=999)
    denied(lambda: service.workspace(DB({NursingTask: task}), actor(), 70), 409)
    event = NS(id=10, admission_id=70, patient_id=22, encounter_id=33, plan_id=999, task_id=None)
    denied(lambda: service.workspace(DB({NursingWorkflowEvent: event}), actor(), 70), 409)


def test_routes_are_registered_and_mutation_failure_rolls_back():
    from src.api import app
    expected = {('/nursing/census', 'GET'), ('/nursing/admissions/{admission_id}', 'GET'),
                ('/nursing/admissions/{admission_id}/observations', 'POST'),
                ('/nursing/admissions/{admission_id}/tasks/{task_id}/transitions', 'POST')}
    actual = {(route.path, method) for route in nursing_router.router.routes for method in route.methods}
    assert expected <= actual
    assert any(getattr(row, 'original_router', None) is nursing_router.router for row in app.routes)
    db = DB()
    denied(lambda: nursing_router.mutate(db, actor(), 70,
        lambda *_: (_ for _ in ()).throw(HTTPException(409, 'stale'))), 409)
    assert db.rolled_back
