"""Source-only medication prescribing tests; never opens a database session."""

from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import clinical_order_service as orders
from src import medication_order_service as medications
from src.clinical_order_models import ClinicalOrder, MedicationOrderDetail
from src.models import AuditLog, Base, Department, Encounter, EncounterAllergyReview
from src.schemas.clinical_orders import ClinicalOrderCreate, ClinicalOrderTransition
from src.schemas.medication_orders import MedicationOrderCreate


NOW = datetime(2026, 10, 16, tzinfo=timezone.utc)


def actor(role="doctor", doctor_id=7, user_id=11):
    return orders.encounter_service.Actor(user_id=user_id, role=role, doctor_id=doctor_id)


def payload(**overrides):
    values = {
        "patient_id": 22,
        "encounter_id": 33,
        "priority": "ROUTINE",
        "medication_identifier_system": "LOCAL",
        "medication_identifier": "AMOX500",
        "medication_display_name": "Amoxicillin 500 mg capsule",
        "dose": "500",
        "dose_unit": "mg",
        "route": "oral",
        "frequency": "three times daily",
        "duration_value": 5,
        "duration_unit": "DAYS",
        "quantity": "15",
        "quantity_unit": "capsules",
        "start_date": date(2026, 10, 16),
        "instructions": "Take after food.",
        "allergy_review_acknowledged": True,
    }
    values.update(overrides)
    return MedicationOrderCreate(**values)


def denied(call, status):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == status


def order(status="DRAFT", version=1):
    return SimpleNamespace(
        id=51, patient_id=22, encounter_id=33,
        requested_by_user_id=11, requested_by_doctor_id=7,
        destination_department_id=44, order_type="MEDICATION", priority="ROUTINE",
        order_code="AMOX500", display_name="Amoxicillin 500 mg capsule",
        clinical_indication=None, status=status, version=version,
        cancellation_reason=None, signed_at=NOW if status != "DRAFT" else None,
        accepted_at=None, started_at=None, completed_at=None, cancelled_at=None,
        created_at=NOW, updated_at=NOW,
    )


def test_contract_requires_complete_duration_acknowledgement_and_rejects_attribution():
    assert payload().dose == Decimal("500")
    with pytest.raises(ValidationError):
        payload(duration_unit=None)
    with pytest.raises(ValidationError):
        payload(allergy_review_acknowledged=False)
    with pytest.raises(ValidationError):
        MedicationOrderCreate(**payload().model_dump(), prescribing_doctor_id=999)
    with pytest.raises(ValidationError):
        payload(quantity=0)


def test_structured_detail_is_separate_from_dispensing_and_main_bootstrap_metadata():
    columns = set(MedicationOrderDetail.__table__.columns.keys())
    assert {
        "order_id", "medication_identifier", "medication_display_name", "dose", "dose_unit",
        "route", "frequency", "duration_value", "duration_unit", "quantity", "quantity_unit",
        "start_date", "instructions", "allergy_review_id", "allergy_warning_snapshot",
    } <= columns
    assert "dispensed_at" not in columns and "administered_at" not in columns
    assert MedicationOrderDetail.__table__.metadata is not Base.metadata
    assert "medication_order_details" not in Base.metadata.tables
    root = Path(__file__).resolve().parents[1]
    from src.schema_registry import current_metadata
    assert "medication_order_details" in current_metadata().tables


def test_generic_order_endpoint_cannot_create_unstructured_medication_order():
    data = ClinicalOrderCreate(
        patient_id=22, encounter_id=33, destination_department_id=44,
        order_type="MEDICATION", display_name="Unstructured prescription",
    )
    denied(lambda: orders.create_order(SimpleNamespace(), actor(), data), 422)


def test_allergy_warnings_are_explicit_about_exact_text_and_limited_decision_support():
    context = {
        "current_records": [
            {"substance": "Amoxicillin 500 mg capsule", "severity": "SEVERE", "status": "ACTIVE"},
            {"substance": "Peanuts", "severity": "UNKNOWN", "status": "ACTIVE"},
            {"substance": "Latex", "severity": "MILD", "status": "INACTIVE"},
        ],
        "legacy_unverified": ["Possible penicillin sensitivity"],
    }
    warnings = medications.allergy_warnings(context, "AMOX500", "Amoxicillin 500 mg capsule")
    assert [item["match"] for item in warnings] == [
        "EXACT_TEXT_MATCH", "REVIEW_RECORDED_ALLERGY", "REVIEW_LEGACY_TEXT"
    ]
    assert "No comprehensive" in warnings[1]["message"]
    assert warnings[2]["source"] == "legacy_unverified"


class Query:
    def __init__(self, value):
        self.value = value

    def filter(self, *_conditions):
        return self

    def order_by(self, *_columns):
        return self

    def first(self):
        return self.value


class CreationDB:
    def __init__(self, review_snapshot=None):
        self.department = SimpleNamespace(id=44, code="PHARM")
        self.review = SimpleNamespace(id=70, snapshot=[] if review_snapshot is None else review_snapshot)
        self.encounter = SimpleNamespace(id=33, patient_id=22, doctor_id=7, status="IN_PROGRESS")
        self.added = []

    def query(self, model):
        if model is Department:
            return Query(self.department)
        if model is EncounterAllergyReview:
            return Query(self.review)
        raise AssertionError(model)

    def get(self, model, key):
        return self.encounter if model is Encounter and key == 33 else None

    def add(self, value):
        self.added.append(value)
        if isinstance(value, MedicationOrderDetail):
            value.id = 80

    def flush(self):
        pass


def test_creation_derives_pharmacy_and_clinician_relationships_server_side(monkeypatch):
    db = CreationDB()
    created = order()
    captured = {}

    def create(_db, current_actor, data, allow_medication=False):
        captured.update(actor=current_actor, data=data, allow=allow_medication)
        return created

    monkeypatch.setattr(orders, "create_order", create)
    monkeypatch.setattr(orders.encounter_service, "allergy_context", lambda *_: {
        "current_records": [], "legacy_unverified": []
    })
    result = medications.create_medication_order(db, actor(), payload())
    assert result is created
    assert captured["actor"].user_id == 11 and captured["allow"] is True
    assert captured["data"].destination_department_id == 44
    assert captured["data"].order_type == "MEDICATION"
    detail = next(value for value in db.added if isinstance(value, MedicationOrderDetail))
    assert detail.order_id == 51 and detail.allergy_review_id == 70
    audit = next(value for value in db.added if isinstance(value, AuditLog))
    assert "Amoxicillin" not in str(audit.details) and "Take after food" not in str(audit.details)


@pytest.mark.parametrize("role", ["patient", "admin", "hospital_admin", "department_admin"])
def test_non_clinicians_cannot_prescribe_even_when_pharmacy_is_configured(role):
    denied(lambda: medications.create_medication_order(CreationDB(), actor(role, None, 22), payload()), 403)


def test_service_rejects_bypassed_allergy_acknowledgement_before_creating_an_order():
    unsafe = SimpleNamespace(**{**payload().model_dump(), "allergy_review_acknowledged": False})
    denied(lambda: medications.create_medication_order(CreationDB(), actor(), unsafe), 422)


def test_prescribing_requires_a_current_matching_allergy_review(monkeypatch):
    db = CreationDB(review_snapshot=[{"substance": "old"}])
    monkeypatch.setattr(orders, "create_order", lambda *_args, **_kwargs: order())
    monkeypatch.setattr(orders.encounter_service, "allergy_context", lambda *_: {
        "current_records": [{"substance": "new"}], "legacy_unverified": []
    })
    denied(lambda: medications.create_medication_order(db, actor(), payload()), 409)


def test_medication_lifecycle_cannot_claim_dispensing_or_administration(monkeypatch):
    current = order("SIGNED", 2)
    db = SimpleNamespace(get=lambda *_: None, add=lambda *_: None, flush=lambda: None)
    monkeypatch.setattr(orders, "readable", lambda *_args, **_kwargs: current)
    monkeypatch.setattr(orders, "department_ids", lambda *_: {44})
    monkeypatch.setattr(orders, "specialist_workflow_started", lambda *_: False)
    denied(lambda: orders.transition_order(
        db, actor(doctor_id=8, user_id=12), current.id,
        ClinicalOrderTransition(expected_version=2, status="ACCEPTED"),
    ), 409)
    assert orders.allowed_actions(db, actor(), current) == ["CANCELLED"]


def test_medication_transition_endpoint_cannot_mutate_another_order_type(monkeypatch):
    current = order("DRAFT", 1)
    current.order_type = "LAB"
    monkeypatch.setattr(orders, "readable", lambda *_args, **_kwargs: current)
    denied(lambda: orders.transition_order(
        SimpleNamespace(), actor(), current.id,
        ClinicalOrderTransition(expected_version=1, status="SIGNED"),
        required_order_type="MEDICATION",
    ), 404)


def test_patient_medication_projection_hides_allergy_review_and_warning_snapshot(monkeypatch):
    current = order("SIGNED", 2)
    detail = SimpleNamespace(
        id=80, order_id=51, medication_identifier_system="LOCAL", medication_identifier="AMOX500",
        medication_display_name="Amoxicillin 500 mg capsule", dose=Decimal("500"), dose_unit="mg",
        route="oral", frequency="three times daily", duration_value=5, duration_unit="DAYS",
        quantity=Decimal("15"), quantity_unit="capsules", start_date=date(2026, 10, 16),
        instructions="Take after food.", allergy_review_id=70,
        allergy_warning_snapshot=[{"source": "clinician_recorded"}], allergy_acknowledged_at=NOW,
    )
    db = SimpleNamespace(query=lambda _model: Query(detail))
    monkeypatch.setattr(orders, "projection", lambda *_: {"id": 51, "events": []})
    result = medications.projection(db, actor("patient", None, 22), current)
    assert result["medication"]["allergy_review_id"] is None
    assert result["medication"]["allergy_warnings"] == []
    assert result["medication"]["instructions"] == "Take after food."


def test_medication_storage_and_routes_are_fail_closed_and_registered(monkeypatch):
    from src.api import app
    from src.routers.medication_orders_router import medication_actor, router

    monkeypatch.setattr(orders, "require_order_schema", lambda _db: None)
    monkeypatch.setattr(medications, "inspect", lambda _bind: SimpleNamespace(has_table=lambda *_a, **_k: False))
    denied(lambda: medications.require_medication_schema(SimpleNamespace(get_bind=lambda: object())), 503)

    route_keys = {
        (method, route.path)
        for route in router.routes
        for method in route.methods
        if method in {"GET", "POST"}
    }
    assert route_keys == {
        ("POST", "/medication-orders"),
        ("GET", "/medication-orders"),
        ("GET", "/medication-orders/{order_id}"),
        ("POST", "/medication-orders/{order_id}/transitions"),
    }
    assert all(medication_actor in {item.call for item in route.dependant.dependencies} for route in router.routes)
    assert len([item for item in app.routes if getattr(item, "original_router", None) is router]) == 1
