"""Source-only clinical order tests; no engine, SessionLocal, or database URL."""

from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql

from src import clinical_order_service as service
from src.clinical_order_models import ClinicalOrder, ClinicalOrderEvent
from src.models import AuditLog, Base, Department, Encounter, Notification, User
from src.schemas.clinical_orders import ClinicalOrderCreate, ClinicalOrderTransition


NOW = datetime(2026, 10, 15, tzinfo=timezone.utc)


def actor(role="doctor", doctor_id=7, user_id=11):
    return service.encounter_service.Actor(user_id=user_id, role=role, doctor_id=doctor_id)


def create_payload(patient_id=22, encounter_id=33):
    return ClinicalOrderCreate(
        patient_id=patient_id,
        encounter_id=encounter_id,
        destination_department_id=44,
        order_type="LAB",
        priority="URGENT",
        order_code="CBC",
        display_name="Complete blood count",
        clinical_indication="Synthetic test indication",
    )


class CreateQuery:
    def __init__(self, value):
        self.value = value

    def filter(self, *args):
        return self

    def with_for_update(self):
        return self

    def populate_existing(self):
        return self

    def first(self):
        return self.value


class CreateDB:
    def __init__(self, encounter=None, patient=None, department=None):
        self.encounter = encounter or SimpleNamespace(id=33, patient_id=22, doctor_id=7, status="IN_PROGRESS")
        self.patient = patient or SimpleNamespace(id=22, role="patient", mrn="HMS-00000022")
        self.department = department or SimpleNamespace(id=44)
        self.added = []

    def query(self, model):
        assert model is Encounter
        return CreateQuery(self.encounter)

    def get(self, model, key):
        if model is User:
            return self.patient if key == self.patient.id else None
        if model is Department:
            return self.department if self.department and key == self.department.id else None
        return None

    def add(self, row):
        self.added.append(row)
        if isinstance(row, ClinicalOrder):
            row.id = 51

    def flush(self):
        pass


class TransitionDB:
    def __init__(self, order):
        self.order = order
        self.added = []
        self.encounter = SimpleNamespace(
            id=order.encounter_id,
            patient_id=order.patient_id,
            doctor_id=order.requested_by_doctor_id,
            status="IN_PROGRESS",
        )

    def get(self, model, key):
        if model is Encounter and key == self.encounter.id:
            return self.encounter
        return None

    def add(self, row):
        self.added.append(row)

    def flush(self):
        pass


def denied(call, status):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == status


def test_order_contract_has_explicit_lifecycle_and_append_only_history_shape():
    assert service.ALLOWED_TRANSITIONS == {
        "DRAFT": {"SIGNED", "CANCELLED"},
        "SIGNED": {"ACCEPTED", "CANCELLED"},
        "ACCEPTED": {"IN_PROGRESS", "CANCELLED"},
        "IN_PROGRESS": {"COMPLETED", "CANCELLED"},
        "COMPLETED": set(),
        "CANCELLED": set(),
    }
    assert {fk.target_fullname for fk in ClinicalOrder.__table__.foreign_keys} >= {
        "users.id", "encounters.id", "doctors.id", "departments.id"
    }
    assert any(index.unique and set(index.columns.keys()) == {"order_id", "sequence"}
               for index in ClinicalOrderEvent.__table__.indexes) is False
    assert any(set(constraint.columns.keys()) == {"order_id", "sequence"}
               for constraint in ClinicalOrderEvent.__table__.constraints
               if constraint.__class__.__name__ == "UniqueConstraint")


def test_valid_creation_uses_server_actor_and_preserves_metadata_only_audit(monkeypatch):
    db = CreateDB()
    monkeypatch.setattr(service.encounter_service, "assigned_clinician", lambda *_: None)
    order = service.create_order(db, actor(), create_payload())

    assert order.id == 51 and order.status == "DRAFT" and order.version == 1
    assert order.patient_id == 22 and order.encounter_id == 33
    assert order.requested_by_user_id == 11 and order.requested_by_doctor_id == 7
    event = next(row for row in db.added if isinstance(row, ClinicalOrderEvent))
    assert (event.sequence, event.from_status, event.to_status, event.actor_user_id) == (1, None, "DRAFT", 11)
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert "Synthetic test indication" not in str(audit.details)
    assert "Complete blood count" not in str(audit.details)


@pytest.mark.parametrize("role", ["patient", "admin", "hospital_admin", "department_admin"])
def test_creation_rejects_non_clinical_actors_and_patient_encounter_mismatch(monkeypatch, role):
    denied(lambda: service.create_order(CreateDB(), actor(role, None, 22), create_payload()), 403)
    db = CreateDB(encounter=SimpleNamespace(id=33, patient_id=99, doctor_id=7, status="IN_PROGRESS"))
    denied(lambda: service.create_order(db, actor(), create_payload()), 422)
    db = CreateDB(encounter=SimpleNamespace(id=33, patient_id=22, doctor_id=8, status="IN_PROGRESS"))
    monkeypatch.setattr(
        service.encounter_service,
        "assigned_clinician",
        lambda *_: (_ for _ in ()).throw(HTTPException(403, "not assigned")),
    )
    denied(lambda: service.create_order(db, actor(), create_payload()), 403)


def test_creation_requires_in_progress_visit_registered_patient_and_department(monkeypatch):
    monkeypatch.setattr(service.encounter_service, "assigned_clinician", lambda *_: None)
    db = CreateDB(encounter=SimpleNamespace(id=33, patient_id=22, doctor_id=7, status="COMPLETED"))
    denied(lambda: service.create_order(db, actor(), create_payload()), 409)
    db = CreateDB(patient=SimpleNamespace(id=22, role="patient", mrn=None))
    denied(lambda: service.create_order(db, actor(), create_payload()), 422)
    db = CreateDB(department=None)
    db.department = None
    denied(lambda: service.create_order(db, actor(), create_payload()), 422)


def make_order(status="DRAFT", version=1):
    return SimpleNamespace(
        id=51, patient_id=22, encounter_id=33,
        requested_by_user_id=11, requested_by_doctor_id=7,
        destination_department_id=44, order_type="LAB", priority="URGENT",
        order_code="CBC", display_name="Complete blood count",
        clinical_indication="private", status=status, version=version,
        cancellation_reason=None, signed_at=None, accepted_at=None,
        started_at=None, completed_at=None, cancelled_at=None,
        created_at=NOW, updated_at=NOW,
    )


def test_all_forward_transitions_preserve_versioned_history(monkeypatch):
    order = make_order()
    order.order_type = "OTHER"
    db = TransitionDB(order)
    monkeypatch.setattr(service, "readable", lambda *_args, **_kwargs: order)
    monkeypatch.setattr(service, "department_ids", lambda *_: {44})
    monkeypatch.setattr(service, "recipient_user_ids", lambda *_: set())
    monkeypatch.setattr(service.encounter_service, "assigned_clinician", lambda *_: None)

    for expected, target in enumerate(("SIGNED", "ACCEPTED", "IN_PROGRESS", "COMPLETED"), start=1):
        service.transition_order(
            db, actor(), order.id,
            ClinicalOrderTransition(expected_version=expected, status=target),
        )

    assert order.status == "COMPLETED" and order.version == 5
    assert all((order.signed_at, order.accepted_at, order.started_at, order.completed_at))
    events = [row for row in db.added if isinstance(row, ClinicalOrderEvent)]
    assert [(row.sequence, row.to_status) for row in events] == [
        (2, "SIGNED"), (3, "ACCEPTED"), (4, "IN_PROGRESS"), (5, "COMPLETED")
    ]
    assert any(isinstance(row, Notification) and row.user_id == order.patient_id for row in db.added)


@pytest.mark.parametrize("source,requester,handler", [
    ("DRAFT", True, False), ("SIGNED", True, False),
    ("ACCEPTED", False, True), ("IN_PROGRESS", False, True),
])
def test_cancellation_requires_reason_and_authorized_requester_or_handler(
    monkeypatch, source, requester, handler
):
    order = make_order(source, 3)
    db = TransitionDB(order)
    current = actor(doctor_id=7 if requester else 8, user_id=11 if requester else 12)
    monkeypatch.setattr(service, "readable", lambda *_args, **_kwargs: order)
    monkeypatch.setattr(service, "department_ids", lambda *_: {44} if handler else set())
    result = service.transition_order(
        db, current, order.id,
        ClinicalOrderTransition(expected_version=3, status="CANCELLED", reason="Clinical plan changed"),
    )
    assert result.status == "CANCELLED" and result.cancellation_reason == "Clinical plan changed"
    event = next(row for row in db.added if isinstance(row, ClinicalOrderEvent))
    assert event.reason == "Clinical plan changed" and event.actor_user_id == current.user_id


def test_invalid_transition_stale_write_and_unauthorized_sign_or_handling_are_denied(monkeypatch):
    order = make_order("DRAFT", 2)
    order.order_type = "OTHER"
    db = TransitionDB(order)
    monkeypatch.setattr(service, "readable", lambda *_args, **_kwargs: order)
    monkeypatch.setattr(service, "department_ids", lambda *_: set())
    denied(lambda: service.transition_order(
        db, actor(), order.id, ClinicalOrderTransition(expected_version=1, status="SIGNED")
    ), 409)
    denied(lambda: service.transition_order(
        db, actor(doctor_id=8), order.id, ClinicalOrderTransition(expected_version=2, status="SIGNED")
    ), 403)
    order.status, order.version = "SIGNED", 3
    denied(lambda: service.transition_order(
        db, actor(doctor_id=8), order.id, ClinicalOrderTransition(expected_version=3, status="ACCEPTED")
    ), 403)
    order.status = "COMPLETED"
    denied(lambda: service.transition_order(
        db, actor(), order.id, ClinicalOrderTransition(expected_version=3, status="CANCELLED", reason="x")
    ), 409)


def test_administrators_cannot_sign_transition_or_cancel_as_clinicians(monkeypatch):
    order = make_order("DRAFT", 1)
    db = TransitionDB(order)
    monkeypatch.setattr(service, "readable", lambda *_args, **_kwargs: order)
    denied(lambda: service.transition_order(
        db, actor("hospital_admin", None, 90), order.id,
        ClinicalOrderTransition(expected_version=1, status="SIGNED"),
    ), 403)
    denied(lambda: service.transition_order(
        db, actor("admin", None, 91), order.id,
        ClinicalOrderTransition(expected_version=1, status="CANCELLED", reason="Administrative request"),
    ), 403)


def test_transition_schema_requires_cancellation_reason_and_rejects_client_attribution():
    with pytest.raises(ValidationError):
        ClinicalOrderTransition(expected_version=1, status="CANCELLED")
    with pytest.raises(ValidationError):
        ClinicalOrderTransition(expected_version=1, status="SIGNED", reason="not allowed")
    with pytest.raises(ValidationError):
        ClinicalOrderCreate(**create_payload().model_dump(), requested_by_doctor_id=999)
    with pytest.raises(ValidationError):
        ClinicalOrderTransition(expected_version=1, status="SIGNED", actor_user_id=999)
    with pytest.raises(ValidationError):
        ClinicalOrderTransition(expected_version=1, status="ACCEPTED", destination_department_id=999)


def test_patient_filter_cannot_cross_patient_boundary():
    db = MagicMock()
    patient = actor("patient", None, 22)
    denied(lambda: service.readable_query(db, patient, patient_id=23), 404)


class CaptureQuery:
    def __init__(self):
        self.filters = []

    def filter(self, *conditions):
        self.filters.extend(conditions)
        return self


class CaptureDB:
    def __init__(self):
        self.query_result = CaptureQuery()

    def query(self, _model):
        return self.query_result


def rendered_filters(query):
    return " ".join(str(condition.compile(dialect=postgresql.dialect())) for condition in query.filters)


def test_unsigned_cancelled_drafts_stay_hidden_from_patients_and_destination_teams(monkeypatch):
    patient_db = CaptureDB()
    service.readable_query(patient_db, actor("patient", None, 22))
    assert "clinical_orders.signed_at IS NOT NULL" in rendered_filters(patient_db.query_result)

    clinician_db = CaptureDB()
    monkeypatch.setattr(service, "department_ids", lambda *_: {44})
    service.readable_query(clinician_db, actor(doctor_id=8, user_id=12))
    sql = rendered_filters(clinician_db.query_result)
    assert "clinical_orders.signed_at IS NOT NULL" in sql
    assert "clinical_orders.requested_by_doctor_id" in sql


def test_patient_projection_hides_internal_narrative_and_event_attribution():
    order = make_order("CANCELLED", 2)
    order.cancellation_reason = "Internal clinical rationale"
    result = service.projection(TransitionDB(order), actor("patient", None, 22), order)
    assert result["clinical_indication"] is None
    assert result["cancellation_reason"] is None
    assert result["events"] == []


def test_missing_storage_tables_fail_closed(monkeypatch):
    inspector = SimpleNamespace(has_table=lambda *_args, **_kwargs: False)
    monkeypatch.setattr(service, "inspect", lambda _bind: inspector)
    db = SimpleNamespace(get_bind=lambda: object())
    denied(lambda: service.require_order_schema(db), 503)


def test_storage_catalog_inspection_errors_fail_closed(monkeypatch):
    monkeypatch.setattr(service, "inspect", lambda _bind: (_ for _ in ()).throw(RuntimeError("catalog unavailable")))
    denied(lambda: service.require_order_schema(SimpleNamespace(get_bind=lambda: object())), 503)


def test_transition_read_path_requests_row_lock_and_refreshes_stale_identity_map_state(monkeypatch):
    order = make_order("SIGNED", 2)

    class LockedQuery:
        locked = False
        refreshed = False

        def filter(self, *_conditions):
            return self

        def with_for_update(self):
            self.locked = True
            return self

        def populate_existing(self):
            self.refreshed = True
            return self

        def first(self):
            return order

    query = LockedQuery()
    db = SimpleNamespace(query=lambda _model: query)
    monkeypatch.setattr(service, "readable_query", lambda *_args, **_kwargs: query)
    assert service.readable(db, actor(), order.id, lock=True) is order
    assert query.locked is True and query.refreshed is True


def test_order_tables_use_dedicated_registry_and_combined_schema():
    from src.schema_registry import current_metadata
    root = Path(__file__).resolve().parents[1]
    models_source = (root / "src/models.py").read_text(encoding="utf-8")
    assert "clinical_order_models" not in models_source
    assert ClinicalOrder.__table__.metadata is not Base.metadata
    assert "clinical_orders" not in Base.metadata.tables
    assert "clinical_orders" in current_metadata().tables


def test_allowed_actions_are_derived_from_server_side_relationships(monkeypatch):
    order = make_order("DRAFT", 1)
    order.order_type = "OTHER"
    monkeypatch.setattr(service, "department_ids", lambda *_: set())
    assert service.allowed_actions(TransitionDB(order), actor(), order) == ["SIGNED", "CANCELLED"]
    order.status = "SIGNED"
    assert service.allowed_actions(TransitionDB(order), actor(doctor_id=8), order) == []
    monkeypatch.setattr(service, "department_ids", lambda *_: {44})
    assert service.allowed_actions(TransitionDB(order), actor(doctor_id=8), order) == ["ACCEPTED", "CANCELLED"]


@pytest.mark.parametrize("order_type", ["LAB", "IMAGING", "MEDICATION"])
def test_specialist_orders_cannot_use_generic_fulfillment(monkeypatch, order_type):
    order = make_order("SIGNED", 2)
    order.order_type = order_type
    order.signed_at = NOW
    db = TransitionDB(order)
    monkeypatch.setattr(service, "readable", lambda *_args, **_kwargs: order)
    monkeypatch.setattr(service, "department_ids", lambda *_: {44})
    monkeypatch.setattr(service, "specialist_workflow_started", lambda *_: False)
    denied(lambda: service.transition_order(db, actor(doctor_id=8), order.id,
        ClinicalOrderTransition(expected_version=2, status="ACCEPTED")), 409)
    assert service.allowed_actions(db, actor(doctor_id=8), order) == ["CANCELLED"]
    assert order.status == "SIGNED" and order.version == 2
    assert not any(isinstance(row, ClinicalOrderEvent) for row in db.added)


@pytest.mark.parametrize("order_type", ["LAB", "IMAGING", "MEDICATION"])
def test_started_department_work_blocks_parent_cancellation_and_action(monkeypatch, order_type):
    order = make_order("SIGNED", 2)
    order.order_type = order_type
    order.signed_at = NOW
    db = TransitionDB(order)
    monkeypatch.setattr(service, "readable", lambda *_args, **_kwargs: order)
    monkeypatch.setattr(service, "department_ids", lambda *_: {44})
    monkeypatch.setattr(service, "specialist_workflow_started", lambda *_: True)
    assert service.allowed_actions(db, actor(), order) == []
    denied(lambda: service.transition_order(db, actor(), order.id,
        ClinicalOrderTransition(expected_version=2, status="CANCELLED", reason="Plan changed")), 409)
    assert order.status == "SIGNED" and order.cancelled_at is None
    assert not db.added


def test_department_work_check_fails_closed_when_catalog_is_unavailable(monkeypatch):
    order = make_order("SIGNED", 2)
    order.signed_at = NOW
    db = SimpleNamespace(get_bind=lambda: object())
    monkeypatch.setattr(service, "inspect", lambda _bind: (_ for _ in ()).throw(RuntimeError("catalog unavailable")))
    denied(lambda: service.specialist_workflow_started(db, order), 503)
    monkeypatch.setattr(service, "inspect", lambda _bind: SimpleNamespace(has_table=lambda *args, **kwargs: False))
    assert service.specialist_workflow_started(db, order) is False
    class WorkflowQuery:
        def filter(self, *_args): return self
        def first(self): return (1,)
    db.query = lambda _column: WorkflowQuery()
    monkeypatch.setattr(service, "inspect", lambda _bind: SimpleNamespace(has_table=lambda *args, **kwargs: True))
    assert service.specialist_workflow_started(db, order) is True


def test_sign_action_is_not_advertised_when_linked_encounter_is_no_longer_signable(monkeypatch):
    order = make_order("DRAFT", 1)
    db = TransitionDB(order)
    monkeypatch.setattr(service, "department_ids", lambda *_: set())
    db.encounter.status = "COMPLETED"
    assert service.allowed_actions(db, actor(), order) == ["CANCELLED"]
    db.encounter.status = "IN_PROGRESS"
    db.encounter.doctor_id = 99
    assert service.allowed_actions(db, actor(), order) == ["CANCELLED"]


def test_all_four_order_routes_are_registered_with_storage_gated_actor_dependency():
    from src.api import app
    from src.routers.clinical_orders_router import order_actor, router

    routes = {
        (method, route.path): route
        for route in router.routes
        for method in route.methods
        if method in {"GET", "POST"}
    }
    expected = {
        ("POST", "/clinical-orders"),
        ("GET", "/clinical-orders"),
        ("GET", "/clinical-orders/{order_id}"),
        ("POST", "/clinical-orders/{order_id}/transitions"),
    }
    assert set(routes) == expected
    for route in routes.values():
        assert order_actor in {dependency.call for dependency in route.dependant.dependencies}
    included = [
        route for route in app.routes
        if getattr(route, "original_router", None) is router
    ]
    assert len(included) == 1
