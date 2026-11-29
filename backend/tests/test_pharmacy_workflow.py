"""Source-only pharmacy workflow tests; these tests never open a database session."""

from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import pharmacy_service as service
from src.clinical_order_models import (
    ClinicalOrder,
    MedicationOrderDetail,
    PharmacyDispenseEvent,
    PharmacyDispenseRecord,
    PharmacyDispenseWorkflow,
    PharmacyStaffAssignment,
)
from src.models import AuditLog, Base, Department, Doctor, Notification, User
from src.schemas.pharmacy import PharmacyTransition


NOW = datetime(2026, 10, 16, tzinfo=timezone.utc)


def denied(call, status):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == status


def actor():
    return service.PharmacyActor(user_id=80, assignment_id=90, department_id=44, assignment_role="PHARMACY_STAFF")


def prescription(status="SIGNED"):
    return SimpleNamespace(
        id=51, patient_id=22, encounter_id=33, requested_by_user_id=11,
        requested_by_doctor_id=7, destination_department_id=44,
        order_type="MEDICATION", priority="ROUTINE", status=status,
        signed_at=NOW, created_at=NOW,
    )


def medication():
    return SimpleNamespace(
        medication_identifier_system="LOCAL", medication_identifier="AMOX500",
        medication_display_name="Amoxicillin 500 mg capsule", dose=Decimal("500"),
        dose_unit="mg", route="oral", frequency="three times daily",
        duration_value=5, duration_unit="DAYS", quantity=Decimal("15"),
        quantity_unit="capsules", start_date=date(2026, 10, 16),
        instructions="Take after food", allergy_warning_snapshot=[{"message": "Review allergy"}],
    )


class Query:
    def __init__(self, value=None, scalar_value=0):
        self.value = value
        self.scalar_value = scalar_value
        self.locked = False

    def join(self, *_args, **_kwargs): return self
    def outerjoin(self, *_args, **_kwargs): return self
    def filter(self, *_args): return self
    def order_by(self, *_args): return self
    def offset(self, *_args): return self
    def limit(self, *_args): return self
    def populate_existing(self): return self
    def with_for_update(self):
        self.locked = True
        return self
    def first(self): return self.value
    def all(self): return [] if self.value is None else [self.value]
    def scalar(self): return self.scalar_value


class TransitionDB:
    def __init__(self, order=None, workflow=None, detail=None, prior=0):
        self.order = order or prescription()
        self.workflow = workflow
        self.detail = detail or medication()
        self.prior = prior
        self.added = []
        self.lock_queries = []

    def query(self, model):
        if model is ClinicalOrder:
            query = Query(self.order)
        elif model is MedicationOrderDetail:
            query = Query(self.detail)
        elif model is PharmacyDispenseWorkflow:
            query = Query(self.workflow)
        elif model in {PharmacyDispenseEvent, PharmacyDispenseRecord}:
            query = Query(None)
        else:
            query = Query(None, self.prior)
        self.lock_queries.append(query)
        return query

    def add(self, row):
        self.added.append(row)
        if isinstance(row, PharmacyDispenseWorkflow):
            row.id = 61
            self.workflow = row
        if isinstance(row, PharmacyDispenseEvent):
            row.id = 71

    def flush(self): pass


def test_pharmacy_contract_is_separate_and_in_combined_schema():
    from src.schema_registry import current_metadata
    assert PharmacyStaffAssignment.__table__.metadata is not Base.metadata
    assert "pharmacy_staff_assignments" not in Base.metadata.tables
    assert {"order_id", "status", "version", "pharmacy_department_id"} <= set(
        PharmacyDispenseWorkflow.__table__.columns.keys()
    )
    assert {"workflow_id", "sequence", "actor_user_id", "actor_assignment_id"} <= set(
        PharmacyDispenseEvent.__table__.columns.keys()
    )
    assert "administered_at" not in PharmacyDispenseRecord.__table__.columns
    root = Path(__file__).resolve().parents[1]
    assert "pharmacy_staff_assignments" in current_metadata().tables


def test_transition_schema_rejects_forged_attribution_and_requires_reasons_and_dispense_fields():
    with pytest.raises(ValidationError):
        PharmacyTransition(expected_version=0, status="REJECTED")
    with pytest.raises(ValidationError):
        PharmacyTransition(expected_version=0, status="COMPLETED", quantity=15, quantity_unit="capsules")
    with pytest.raises(ValidationError):
        PharmacyTransition(expected_version=0, status="ACCEPTED", actor_user_id=999)
    with pytest.raises(ValidationError):
        PharmacyTransition(expected_version=0, status="ACCEPTED", medication_identifier="FAKE")


def test_missing_or_uninspectable_storage_fails_closed(monkeypatch):
    monkeypatch.setattr("src.medication_order_service.require_medication_schema", lambda _db: None)
    monkeypatch.setattr(service, "inspect", lambda _bind: SimpleNamespace(has_table=lambda *_a, **_k: False))
    denied(lambda: service.require_pharmacy_schema(SimpleNamespace(get_bind=lambda: object())), 503)
    monkeypatch.setattr(service, "inspect", lambda _bind: (_ for _ in ()).throw(RuntimeError("catalog unavailable")))
    denied(lambda: service.require_pharmacy_schema(SimpleNamespace(get_bind=lambda: object())), 503)


class ActorDB:
    def __init__(self, role="department_admin", password_hash="hash", assignment=True):
        self.user = SimpleNamespace(id=80, role=role, password_hash=password_hash)
        self.assignment = SimpleNamespace(id=90, department_id=44, assignment_role="PHARMACY_STAFF") if assignment else None

    def get(self, model, _key):
        return self.user if model is User else None

    def query(self, _model):
        return Query(self.assignment)


@pytest.mark.parametrize("role", ["patient", "doctor", "emergency_doctor", "admin", "hospital_admin"])
def test_only_explicitly_assigned_pharmacy_department_accounts_are_accepted(role):
    denied(lambda: service.actor_for(ActorDB(role=role), SimpleNamespace(user_id=80)), 403)
    denied(lambda: service.actor_for(ActorDB(assignment=False), SimpleNamespace(user_id=80)), 403)
    assert service.actor_for(ActorDB(), SimpleNamespace(user_id=80)) == actor()


def test_unsupported_pharmacy_assignment_role_fails_closed():
    db = ActorDB()
    db.assignment.assignment_role = "DEPARTMENT_ADMIN"
    denied(lambda: service.actor_for(db, SimpleNamespace(user_id=80)), 403)


def test_review_transition_uses_locked_rows_server_actor_and_metadata_only_audit(monkeypatch):
    db = TransitionDB()
    result = service.transition(db, actor(), 51, PharmacyTransition(expected_version=0, status="ACCEPTED"))
    assert result is db.order
    workflow = next(row for row in db.added if isinstance(row, PharmacyDispenseWorkflow))
    event = next(row for row in db.added if isinstance(row, PharmacyDispenseEvent))
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert (workflow.status, workflow.version, workflow.pharmacy_department_id) == ("ACCEPTED", 1, 44)
    assert (event.actor_user_id, event.actor_assignment_id, event.sequence) == (80, 90, 1)
    assert "Amoxicillin" not in str(audit.details) and "Take after food" not in str(audit.details)
    assert any(query.locked for query in db.lock_queries)


def test_clarification_notification_contains_no_clinical_narrative():
    db = TransitionDB()
    service.transition(db, actor(), 51, PharmacyTransition(
        expected_version=0, status="CLARIFICATION_REQUESTED", reason="Dose needs confirmation",
    ))
    note = next(row for row in db.added if isinstance(row, Notification))
    assert note.user_id == 11
    assert "Dose needs confirmation" not in note.message


def test_unsigned_cancelled_stale_invalid_and_wrong_department_workflows_fail():
    denied(lambda: service.transition(
        TransitionDB(order=prescription("CANCELLED")), actor(), 51,
        PharmacyTransition(expected_version=0, status="ACCEPTED"),
    ), 409)
    workflow = SimpleNamespace(id=61, status="ACCEPTED", version=2, pharmacy_department_id=44, last_reason=None)
    denied(lambda: service.transition(
        TransitionDB(workflow=workflow), actor(), 51,
        PharmacyTransition(expected_version=1, status="IN_PROGRESS"),
    ), 409)
    denied(lambda: service.transition(
        TransitionDB(workflow=workflow), actor(), 51,
        PharmacyTransition(expected_version=2, status="COMPLETED", quantity=15,
                           quantity_unit="capsules", stock_item_identifier="STOCK-1"),
    ), 409)
    wrong = SimpleNamespace(id=61, status="ACCEPTED", version=2, pharmacy_department_id=99, last_reason=None)
    denied(lambda: service.transition(
        TransitionDB(workflow=wrong), actor(), 51,
        PharmacyTransition(expected_version=2, status="IN_PROGRESS"),
    ), 409)


def test_inventory_unavailability_prevents_start_or_dispensing(monkeypatch):
    workflow = SimpleNamespace(id=61, status="ACCEPTED", version=1, pharmacy_department_id=44, last_reason=None)
    db = TransitionDB(workflow=workflow)
    denied(lambda: service.transition(
        db, actor(), 51, PharmacyTransition(expected_version=1, status="IN_PROGRESS")
    ), 503)
    assert service.allowed_actions("ACCEPTED") == []


def test_each_inventory_backed_transition_records_a_server_transaction(monkeypatch):
    class Gateway:
        def __init__(self): self.dispenses = 0
        def is_configured(self): return True
        def verify_available(self, **kwargs):
            assert kwargs["department_id"] == 44 and kwargs["quantity"] == Decimal("15")
        def dispense(self, **kwargs):
            self.dispenses += 1
            return {"transaction_reference": f"INV-{self.dispenses}"}

    gateway = Gateway()
    monkeypatch.setattr(service, "inventory_gateway", gateway)
    workflow = SimpleNamespace(id=61, status="ACCEPTED", version=1, pharmacy_department_id=44, last_reason=None)
    service.transition(TransitionDB(workflow=workflow), actor(), 51, PharmacyTransition(
        expected_version=1, status="IN_PROGRESS",
    ))
    assert (workflow.status, workflow.version) == ("IN_PROGRESS", 2)

    partial_db = TransitionDB(workflow=workflow, prior=0)
    service.transition(partial_db, actor(), 51, PharmacyTransition(
        expected_version=2, status="PARTIALLY_DISPENSED", quantity=5,
        quantity_unit="capsules", stock_item_identifier="BATCH-1",
    ))
    partial = next(row for row in partial_db.added if isinstance(row, PharmacyDispenseRecord))
    assert partial.inventory_transaction_reference == "INV-1"
    assert (workflow.status, workflow.version) == ("PARTIALLY_DISPENSED", 3)

    complete_db = TransitionDB(workflow=workflow, prior=5)
    service.transition(complete_db, actor(), 51, PharmacyTransition(
        expected_version=3, status="COMPLETED", quantity=10,
        quantity_unit="capsules", stock_item_identifier="BATCH-2",
    ))
    complete = next(row for row in complete_db.added if isinstance(row, PharmacyDispenseRecord))
    assert complete.inventory_transaction_reference == "INV-2"
    assert (workflow.status, workflow.version) == ("COMPLETED", 4)


@pytest.mark.parametrize("source,target", [
    ("CLARIFICATION_REQUESTED", "ACCEPTED"),
    ("CLARIFICATION_REQUESTED", "REJECTED"),
])
def test_clarification_can_only_be_resolved_by_acceptance_or_reasoned_rejection(source, target):
    workflow = SimpleNamespace(id=61, status=source, version=1, pharmacy_department_id=44, last_reason="clarify")
    data = PharmacyTransition(
        expected_version=1, status=target,
        reason="Prescriber response remains unsafe" if target == "REJECTED" else None,
    )
    service.transition(TransitionDB(workflow=workflow), actor(), 51, data)
    assert workflow.status == target and workflow.version == 2


def test_router_rolls_back_when_inventory_or_transition_service_fails(monkeypatch):
    from src.routers import pharmacy_router

    class DB:
        committed = False
        rolled_back = False
        def commit(self): self.committed = True
        def rollback(self): self.rolled_back = True

    db = DB()
    monkeypatch.setattr(service, "transition", lambda *_args: (_ for _ in ()).throw(HTTPException(503, "Inventory unavailable")))
    denied(lambda: pharmacy_router.transition(
        51, PharmacyTransition(expected_version=1, status="IN_PROGRESS"), db=db, actor=actor(),
    ), 503)
    assert db.rolled_back is True and db.committed is False


def test_inventory_reference_must_come_from_confirmed_server_adapter(monkeypatch):
    class BadGateway:
        def is_configured(self): return True
        def dispense(self, **_kwargs): return {}

    workflow = SimpleNamespace(id=61, status="IN_PROGRESS", version=2, pharmacy_department_id=44, last_reason=None)
    monkeypatch.setattr(service, "inventory_gateway", BadGateway())
    denied(lambda: service.transition(
        TransitionDB(workflow=workflow), actor(), 51,
        PharmacyTransition(expected_version=2, status="COMPLETED", quantity=15,
                           quantity_unit="capsules", stock_item_identifier="STOCK-1"),
    ), 503)


def test_projection_does_not_expose_internal_allergy_review_or_shared_order_events():
    db = TransitionDB()
    db.get = lambda model, key: (
        SimpleNamespace(id=22, mrn="HMS-00000022", full_name="Patient One") if model is User and key == 22
        else SimpleNamespace(id=7, user_id=11) if model is Doctor
        else SimpleNamespace(id=11, full_name="Doctor One") if model is User
        else None
    )
    result = service.projection(db, actor(), db.order)
    assert "allergy_review_id" not in result["medication"]
    assert result["allergy_warnings"] == [{"message": "Review allergy"}]
    assert "clinical_indication" not in result and "requested_by_user_id" not in result


def test_pharmacy_routes_are_registered_once_and_storage_gated():
    from src.api import app
    from src.routers.pharmacy_router import pharmacy_actor, router

    routes = {(method, route.path): route for route in router.routes for method in route.methods if method in {"GET", "POST"}}
    assert set(routes) == {
        ("GET", "/pharmacy/prescriptions"),
        ("GET", "/pharmacy/prescriptions/{order_id}"),
        ("POST", "/pharmacy/prescriptions/{order_id}/transitions"),
    }
    assert all(pharmacy_actor in {dep.call for dep in route.dependant.dependencies} for route in routes.values())
    assert len([route for route in app.routes if getattr(route, "original_router", None) is router]) == 1
