"""Source-only ADT checks; no database connection is opened."""
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import inpatient_service as service
from src.inpatient_models import (InpatientBase, Ward, Room, Bed, InpatientAdmission,
    BedAssignment, BedReservation, InpatientEvent, BedEvent)
from src.models import Base, User, Doctor, Encounter, Department
from src.routers import inpatient_router
from src.schemas.inpatient import (AdmissionDecision, AdmissionRequest, BedStatusRequest, DischargePlanRequest,
    DischargeRequest, TransferRequest)


class Query:
    def __init__(self, value=None, values=None):
        self.value, self.values = value, values or []
    def filter(self, *args): return self
    def join(self, *args): return self
    def order_by(self, *args): return self
    def with_for_update(self): return self
    def populate_existing(self): return self
    def first(self): return self.value
    def all(self): return self.values


class DB:
    def __init__(self, rows=None):
        self.rows = rows or {}
        self.added = []
        self.committed = False
        self.rolled_back = False
    def query(self, model): return Query(self.rows.get(model))
    def get(self, model, key): return self.rows.get((model, key), self.rows.get(model))
    def add(self, row):
        self.added.append(row)
        if isinstance(row, InpatientAdmission): row.id = 70
    def flush(self): pass
    def commit(self): self.committed = True
    def rollback(self): self.rolled_back = True


def denied(call, status):
    with pytest.raises(HTTPException) as exc: call()
    assert exc.value.status_code == status


def actor(ward_ids=(5,), role='department_admin', doctor_id=None):
    return service.Actor(91, role, doctor_id, frozenset(ward_ids))


def admission(status='REQUESTED', version=1, ward=5):
    return NS(id=70, patient_id=22, source_encounter_id=33, ward_id=ward,
              status=status, version=version, decision_reason=None, discharged_at=None)


def bed(id=8, status='AVAILABLE', version=1):
    return NS(id=id, room_id=6, code='B1', version=version,
              maintenance_status=status, maintenance_reason=None)


def test_missing_storage_gate_fails_closed(monkeypatch):
    from src.schema_registry import current_metadata
    assert InpatientBase.metadata is not Base.metadata
    assert all(model.__tablename__ not in Base.metadata.tables for model in (Ward, Room, Bed, InpatientAdmission))
    assert "inpatient_admissions" in current_metadata().tables
    assert any(index.name == 'uq_active_bed_assignment' and index.unique for index in BedAssignment.__table__.indexes)
    assert any(index.name == 'uq_active_bed_reservation' and index.unique for index in BedReservation.__table__.indexes)
    monkeypatch.setattr(service, 'inspect', lambda _: NS(has_table=lambda *args, **kwargs: False))
    denied(lambda: service.require_schema(NS(get_bind=lambda: object())), 503)
    def broken(_): raise RuntimeError('catalog unavailable')
    monkeypatch.setattr(service, 'inspect', broken)
    denied(lambda: service.require_schema(NS(get_bind=lambda: object())), 503)


def test_patient_cannot_act_and_unscoped_admin_cannot_operate_ward():
    db = DB({User: NS(id=91, role='patient', password_hash='x')})
    denied(lambda: service.actor_for(db, NS(user_id=91)), 403)
    db = DB({User: NS(id=91, role='department_admin', password_hash='x')})
    actual = service.actor_for(db, NS(user_id=91))
    assert actual.ward_ids == frozenset()
    denied(lambda: service.require_ward(actual, 5), 403)
    denied(lambda: inpatient_router.rooms(ward_id=5, db=db, actor=actual), 403)


def test_inactive_clinician_cannot_request_and_identity_is_server_derived():
    db = DB({User: NS(id=91, role='doctor', password_hash='x')})
    denied(lambda: service.actor_for(db, NS(user_id=91)), 403)
    with pytest.raises(ValidationError):
        AdmissionRequest(patient_id=22, source_encounter_id=33, ward_id=5, reason='Needed', requested_by_user_id=999)


def test_request_validates_patient_encounter_and_open_admission(monkeypatch):
    visit = NS(id=33, patient_id=22, doctor_id=12, status='IN_PROGRESS')
    patient = NS(id=22, role='patient', mrn='HMS-000022')
    ward = NS(id=5, is_active=1, department_id=4)
    db = DB({Encounter: visit, User: patient, Ward: ward, Department: NS(id=4)})
    data = AdmissionRequest(patient_id=22, source_encounter_id=33, ward_id=5, reason='Needs observation')
    row = service.request_admission(db, actor(role='doctor', doctor_id=12), data)
    assert row.patient_id == 22 and row.requested_by_user_id == 91 and row.status == 'REQUESTED'
    assert any(isinstance(item, InpatientEvent) for item in db.added)
    visit.patient_id = 23
    denied(lambda: service.request_admission(DB({Encounter: visit, User: patient}), actor(role='doctor', doctor_id=12), data), 404)
    visit.patient_id = 22
    denied(lambda: service.request_admission(DB({Encounter: visit, User: patient}), actor(role='doctor', doctor_id=99), data), 403)
    db.rows[InpatientAdmission] = admission()
    denied(lambda: service.request_admission(db, actor(role='doctor', doctor_id=12), data), 409)
    denied(lambda: service.request_admission(db, actor(), data), 403)


def test_stale_and_cross_ward_admission_changes_are_denied():
    row = admission(version=3)
    db = DB({InpatientAdmission: row})
    denied(lambda: service.staff_admission(db, actor(ward_ids=()), 70, 3), 404)
    denied(lambda: service.staff_admission(db, actor(), 70, 2), 409)


def test_admit_reject_and_invalid_transition(monkeypatch):
    row = admission()
    db = DB({InpatientAdmission: row, Ward: NS(id=5, is_active=1, department_id=4), Department: NS(id=4)})
    target = bed()
    monkeypatch.setattr(service, 'bed_for', lambda *args, **kwargs: target)
    monkeypatch.setattr(service, 'available', lambda *args, **kwargs: None)
    service.decide(db, actor(), 70, AdmissionDecision(expected_version=1, decision='ADMIT', bed_id=8))
    assert row.status == 'ACTIVE' and row.version == 2
    assert any(isinstance(item, BedAssignment) for item in db.added)
    assert any(isinstance(item, BedEvent) for item in db.added)
    denied(lambda: service.decide(db, actor(), 70, AdmissionDecision(expected_version=2, decision='ADMIT', bed_id=8)), 409)
    reject = admission()
    reject_db = DB({InpatientAdmission: reject})
    service.decide(reject_db, actor(), 70, AdmissionDecision(expected_version=1, decision='REJECT', reason='No capacity'))
    assert reject.status == 'REJECTED' and reject.decision_reason == 'No capacity'
    with pytest.raises(ValidationError): AdmissionDecision(expected_version=1, decision='REJECT')


def test_bed_conflicts_and_reason_validation(monkeypatch):
    target = bed()
    db = DB({Bed: target, (Room, 6): NS(id=6, ward_id=5)})
    monkeypatch.setattr(service, 'active_assignment', lambda *args, **kwargs: NS(admission_id=70))
    denied(lambda: service.available(db, target), 409)
    denied(lambda: service.bed_status(db, actor(), 8, BedStatusRequest(expected_version=1, status='BLOCKED', reason='Repair')), 409)
    with pytest.raises(ValidationError): BedStatusRequest(expected_version=1, status='BLOCKED')
    monkeypatch.setattr(service, 'active_assignment', lambda *args, **kwargs: None)
    monkeypatch.setattr(service, 'active_reservation', lambda *args, **kwargs: NS(admission_id=71))
    denied(lambda: service.available(db, target, 70), 409)
    monkeypatch.setattr(service, 'active_reservation', lambda *args, **kwargs: None)
    denied(lambda: service.bed_status(db, actor(), 8, BedStatusRequest(expected_version=2, status='BLOCKED', reason='Repair')), 409)


def test_occupancy_is_derived_from_assignment_not_bed_maintenance(monkeypatch):
    target = bed()
    room = NS(id=6, ward_id=5, code='R1')
    monkeypatch.setattr(service, 'active_assignment', lambda *args, **kwargs: NS(admission_id=70))
    monkeypatch.setattr(service, 'active_reservation', lambda *args, **kwargs: None)
    assert service.bed_view(DB(), target, room)['status'] == 'OCCUPIED'
    monkeypatch.setattr(service, 'active_assignment', lambda *args, **kwargs: None)
    monkeypatch.setattr(service, 'active_reservation', lambda *args, **kwargs: NS(admission_id=71))
    assert service.bed_view(DB(), target, room)['status'] == 'RESERVED'


def test_transfer_releases_old_assignment_and_preserves_history(monkeypatch):
    row, old, new = admission(status='ACTIVE'), bed(id=8), bed(id=9)
    current = NS(bed_id=8, released_at=None, released_by_user_id=None, release_reason=None)
    db = DB({InpatientAdmission: row})
    class Beds(Query):
        def filter(self, *args):
            self.value = old if not hasattr(self, 'call_count') else new
            self.call_count = getattr(self, 'call_count', 0) + 1
            return self
    shared = Beds()
    db.query = lambda model: shared if model is Bed else Query(db.rows.get(model))
    monkeypatch.setattr(service, 'active_assignment', lambda *args, **kwargs: current)
    monkeypatch.setattr(service, 'bed_for', lambda *args, **kwargs: new)
    monkeypatch.setattr(service, 'available', lambda *args, **kwargs: None)
    monkeypatch.setattr(service, 'ward_for', lambda *args, **kwargs: NS(id=5))
    service.transfer(db, actor(), 70, TransferRequest(expected_version=1, ward_id=5, bed_id=9, reason='Care level'))
    assert current.released_at and current.release_reason == 'TRANSFER'
    assert old.maintenance_status == 'CLEANING' and new.version == 2
    assert row.version == 2 and any(isinstance(item, InpatientEvent) and item.event_type == 'TRANSFERRED' for item in db.added)
    denied(lambda: service.transfer(DB({InpatientAdmission: admission(status='ACTIVE')}), actor(ward_ids=(6,)), 70,
                                    TransferRequest(expected_version=1, ward_id=5, bed_id=9, reason='Care level')), 404)


def test_discharge_is_operational_and_releases_to_cleaning(monkeypatch):
    row = admission(status='ACTIVE')
    current, target = NS(bed_id=8, released_at=None, released_by_user_id=None, release_reason=None), bed()
    db = DB({InpatientAdmission: row, Bed: target})
    monkeypatch.setattr(service, 'active_assignment', lambda *args, **kwargs: current)
    service.discharge(db, actor(), 70, DischargeRequest(expected_version=1, reason='Care completed'))
    assert row.status == 'DISCHARGED' and row.discharged_at
    assert current.released_at and current.release_reason == 'DISCHARGE'
    assert target.maintenance_status == 'CLEANING'


def test_discharge_plan_is_versioned_and_does_not_mark_discharge():
    row = admission(status='ACTIVE')
    db = DB({InpatientAdmission: row})
    planned = datetime(2026, 10, 20, tzinfo=timezone.utc)
    data = DischargePlanRequest(expected_version=1, planned_at=planned, reason='Tentative logistics')
    service.plan_discharge(db, actor(), 70, data)
    assert row.status == 'ACTIVE' and row.planned_discharge_at == planned and row.version == 2
    assert any(isinstance(item, InpatientEvent) and item.event_type == 'DISCHARGE_PLANNED' for item in db.added)
    denied(lambda: service.plan_discharge(db, actor(), 70, data), 409)
    with pytest.raises(ValidationError):
        DischargePlanRequest(expected_version=1, planned_at=datetime(2026, 10, 20), reason='Tentative')


def test_router_registration_and_failed_mutation_rolls_back():
    from src.api import app
    expected = {('/inpatient/admissions', 'POST'), ('/inpatient/admissions', 'GET'),
                ('/inpatient/beds', 'GET'), ('/inpatient/rooms', 'GET'), ('/inpatient/wards', 'GET'),
                ('/inpatient/admissions/{admission_id}/transfers', 'POST')}
    actual = {(route.path, method) for route in inpatient_router.router.routes for method in getattr(route, 'methods', ())}
    assert expected <= actual
    assert any(getattr(route, 'original_router', None) is inpatient_router.router for route in app.routes)
    db = DB()
    def broken(*args): raise HTTPException(409, 'stale')
    denied(lambda: inpatient_router.mutate(db, actor(), broken), 409)
    assert db.rolled_back and not db.committed
