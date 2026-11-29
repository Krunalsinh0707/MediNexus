"""Inventory contract tests use fake sessions and never connect to a database."""
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import inventory_service as service
from src.inventory_models import (InventoryBase, InventoryLocation, InventoryStaffAssignment,
    InventoryItem, InventoryBatch, InventoryMovement, InventoryReservation, InventoryDiscrepancy)
from src.model_base import Base
from src.models import User, AuditLog
from src.routers import inventory_router
from src.schemas.inventory import ItemCreate, Receipt, Movement, CountReport, CountDecision


class Q:
    def __init__(self, rows): self.rows = rows
    def filter(self, *args): return self
    def order_by(self, *args): return self
    def offset(self, *args): return self
    def limit(self, *args): return self
    def join(self, *args): return self
    def with_for_update(self): return self
    def populate_existing(self): return self
    def first(self): return self.rows[0] if self.rows else None
    def all(self): return self.rows


class DB:
    def __init__(self, rows=None): self.rows = rows or {}; self.added = []; self.rolled_back = False
    def query(self, model): return Q(self.rows.get(model, []))
    def get(self, model, key): return next((row for row in self.rows.get(model, []) if row.id == key), None)
    def add(self, row):
        self.added.append(row)
        if not getattr(row, "id", None): row.id = 100 + len(self.added)
    def flush(self): pass
    def commit(self): pass
    def rollback(self): self.rolled_back = True
    def get_bind(self): return object()


def denied(fn, status):
    with pytest.raises(HTTPException) as exc: fn()
    assert exc.value.status_code == status


def fixtures(*, expiry=None, status="AVAILABLE", on_hand="12", reserved="2"):
    location = NS(id=4, department_id=7, is_active=1, name="Central", code="CENTRAL")
    other = NS(id=5, department_id=8, is_active=1, name="Ward", code="WARD")
    item = NS(id=8, code="SUP-8", name="Gauze", category="SUPPLY", unit="pack", is_active=1,
              reorder_level=Decimal("4"))
    batch = NS(id=9, item_id=8, location_id=4, lot_number="LOT-9",
        quantity_received=Decimal("15"), quantity_on_hand=Decimal(on_hand),
        quantity_reserved=Decimal(reserved), status=status, version=1,
        manufactured_on=None, expires_on=expiry or date.today() + timedelta(days=20),
        unit_cost=None, currency=None, supplier_reference=None)
    db = DB({InventoryLocation: [location, other], InventoryItem: [item], InventoryBatch: [batch]})
    actor = service.Actor(22, {4: (7, "INVENTORY_MANAGER")})
    return db, actor, batch


def movement(kind="ISSUE", **kwargs):
    body = dict(expected_version=1, movement_type=kind, quantity="3",
                reason="Approved ward request", reference="WARD-88", request_key="request-0001")
    body.update(kwargs)
    return Movement(**body)


def test_schema_is_separate_and_fails_closed(monkeypatch):
    assert InventoryBatch.__table__.metadata is InventoryBase.metadata
    assert "inventory_batches" not in Base.metadata.tables
    from src.schema_registry import current_metadata
    assert "inventory_batches" in current_metadata().tables
    monkeypatch.setattr(service, "inspect", lambda _: NS(get_table_names=lambda **__: []))
    denied(lambda: service.require_schema(DB()), 503)
    monkeypatch.setattr(service, "inspect", lambda _: (_ for _ in ()).throw(RuntimeError("catalog")))
    denied(lambda: service.require_schema(DB()), 503)
    assert not service.InventoryGatewayContract().is_configured()
    denied(lambda: service.InventoryGatewayContract().dispense(), 503)
    from src import pharmacy_service
    assert not pharmacy_service.inventory_gateway.is_configured()


def test_authorization_requires_live_account_assignment_and_location():
    user = NS(id=22, role="department_admin", password_hash="hash")
    assignment = NS(id=3, user_id=22, location_id=4, assignment_role="INVENTORY_MANAGER", is_active=1)
    db, _, _ = fixtures()
    db.rows.update({User: [user], InventoryStaffAssignment: [assignment]})
    actor = service.actor_for(db, NS(user_id=22))
    assert actor.locations == {4: (7, "INVENTORY_MANAGER")}
    denied(lambda: service.location_for(db, actor, 5), 403)
    user.role = "doctor"
    denied(lambda: service.actor_for(db, NS(user_id=22)), 403)
    user.role = "department_admin"
    assignment.is_active = 0
    db.rows[InventoryStaffAssignment] = []  # fake query does not evaluate SQL predicates
    denied(lambda: service.actor_for(db, NS(user_id=22)), 403)
    assignment.is_active = 1
    assignment.assignment_role = "INVENTORY_STAFF"
    db.rows[InventoryStaffAssignment] = [assignment]
    denied(lambda: service.location_for(db, service.actor_for(db, NS(user_id=22)), 4, manager=True), 403)


def test_quantity_dates_and_client_actor_validation():
    with pytest.raises(ValidationError): movement(quantity="0")
    with pytest.raises(ValidationError): movement(actor_user_id=8)
    with pytest.raises(ValidationError): movement("RESERVE")
    with pytest.raises(ValidationError): movement("TRANSFER")
    with pytest.raises(ValidationError): Receipt(item_id=8, location_id=4, lot_number="A", quantity=1,
        receipt_reference="REF-1", reason="Received", request_key="request-0001",
        manufactured_on=date(2025, 1, 2), expires_on=date(2025, 1, 1))


def test_eligibility_and_stock_report_are_based_on_recorded_batches():
    db, actor, batch = fixtures()
    assert service.quantities(batch)["available"] == Decimal("10")
    report = service.stock_report(db, actor, 4)
    assert report["items"][0]["on_hand"] == Decimal("12")
    assert report["items"][0]["available"] == Decimal("10")
    batch.expires_on = None
    assert service.quantities(batch)["available"] == 0
    denied(lambda: service.apply_movement(db, actor, batch, movement()), 409)
    batch.expires_on = date.today() - timedelta(days=1)
    assert service.stock_report(db, actor, 4)["expiring"]
    batch.status = "QUARANTINED"
    assert service.stock_report(db, actor, 4)["quarantined"]


def test_issue_and_duplicate_or_stale_movement():
    db, actor, batch = fixtures()
    service.apply_movement(db, actor, batch, movement())
    assert batch.quantity_on_hand == 9 and batch.version == 2
    assert any(isinstance(row, InventoryMovement) and row.actor_user_id == 22 for row in db.added)
    assert any(isinstance(row, AuditLog) for row in db.added)
    denied(lambda: service.apply_movement(db, actor, batch, movement()), 409)
    batch.version = 1
    db.rows[InventoryMovement] = [NS(request_key="request-0001")]
    denied(lambda: service.apply_movement(db, actor, batch, movement()), 409)


def test_reservation_release_and_cross_location_transfer():
    db, actor, batch = fixtures(reserved="0")
    data = movement("RESERVE", workflow_type="WARD", workflow_reference="WARD-88")
    service.apply_movement(db, actor, batch, data)
    assert batch.quantity_reserved == 3
    reservation = next(row for row in db.added if isinstance(row, InventoryReservation))
    assert reservation.created_by_user_id == actor.user_id
    denied(lambda: service.apply_movement(db, actor, batch, movement("RELEASE", expected_version=2,
           workflow_type="WARD", workflow_reference="WARD-88")), 409)
    db.rows[InventoryReservation] = [reservation]
    service.apply_movement(db, actor, batch, movement("RELEASE", expected_version=2,
        workflow_type="WARD", workflow_reference="WARD-88", request_key="request-0002"))
    assert batch.quantity_reserved == 0 and reservation.status == "RELEASED"
    denied(lambda: service.apply_movement(db, actor, batch, movement("TRANSFER", expected_version=3,
           destination_location_id=5, request_key="request-0003")), 403)


def test_transfer_creates_attributed_out_and_in_events(monkeypatch):
    db, _, batch = fixtures(reserved="0")
    actor = service.Actor(22, {4: (7, "INVENTORY_STAFF"), 5: (8, "INVENTORY_STAFF")})
    original = db.query
    monkeypatch.setattr(db, "query", lambda model: Q([]) if model is InventoryBatch else original(model))
    service.apply_movement(db, actor, batch, movement("TRANSFER", destination_location_id=5))
    assert batch.quantity_on_hand == 9 and batch.version == 2
    transferred = [row for row in db.added if isinstance(row, InventoryBatch)]
    assert len(transferred) == 1 and transferred[0].location_id == 5
    events = [row for row in db.added if isinstance(row, InventoryMovement)]
    assert {row.movement_type for row in events} == {"TRANSFER_OUT", "TRANSFER_IN"}
    assert all(row.actor_user_id == 22 for row in events)
    assert len({row.request_key for row in events}) == 2


def test_quarantine_requires_manager_and_blocks_issue():
    db, actor, batch = fixtures(reserved="0")
    service.apply_movement(db, actor, batch, movement("QUARANTINE", quantity="12"))
    assert batch.status == "QUARANTINED" and batch.quantity_on_hand == 12
    denied(lambda: service.apply_movement(db, actor, batch,
        movement("ISSUE", expected_version=2, request_key="request-0002")), 409)


def test_adjustment_is_evented_and_reconciliation_requires_manager():
    db, actor, batch = fixtures()
    denied(lambda: service.apply_movement(db, service.Actor(22, {4: (7, "INVENTORY_STAFF")}),
           batch, movement("ADJUST_OUT")), 403)
    service.apply_movement(db, actor, batch, movement("ADJUST_OUT"))
    assert batch.quantity_on_hand == 9
    assert any(isinstance(row, InventoryMovement) and row.movement_type == "ADJUST_OUT" for row in db.added)
    record = service.report_count(db, actor, batch, CountReport(expected_version=2,
        counted_quantity="8", reason="Physical count discrepancy"))
    service.decide_count(db, actor, record, CountDecision(expected_version=2,
        decision="APPROVED", reason="Reviewed physical count", request_key="review-0001"))
    assert batch.quantity_on_hand == 8 and batch.version == 3 and record.status == "APPROVED"
    assert record.review_reason == "Reviewed physical count"
    assert sum(isinstance(row, InventoryMovement) for row in db.added) == 2
    denied(lambda: service.decide_count(db, actor, record, CountDecision(expected_version=3,
        decision="APPROVED", reason="Repeat", request_key="review-0002")), 409)


def test_return_requires_prior_issue_and_cannot_exceed_it(monkeypatch):
    with pytest.raises(ValidationError): movement("RETURN")
    db, actor, batch = fixtures(reserved="0")
    issue = NS(id=44, batch_id=batch.id, movement_type="ISSUE", quantity=Decimal("3"))
    db.rows[InventoryMovement] = [issue]
    original = db.query
    monkeypatch.setattr(db, "query", lambda model: Q([]) if model is InventoryMovement else original(model))
    service.apply_movement(db, actor, batch, movement("RETURN", quantity="2",
        related_movement_id=44))
    assert batch.quantity_on_hand == 14
    batch.version = 1
    returned = NS(id=45, batch_id=batch.id, movement_type="RETURN",
        quantity=Decimal("2"), related_movement_id=44)
    db.rows[InventoryMovement] = [issue, returned]
    calls = iter([[], [returned]])
    monkeypatch.setattr(db, "query", lambda model: Q(next(calls)) if model is InventoryMovement else original(model))
    denied(lambda: service.apply_movement(db, actor, batch, movement("RETURN", quantity="2",
        related_movement_id=44, request_key="return-0002")), 409)


def test_router_rollback_and_no_client_attribution():
    db, actor, batch = fixtures()
    denied(lambda: inventory_router.movement(batch.id, movement("ISSUE", quantity="100"), db, actor), 409)
    assert db.rolled_back
    assert "actor_user_id" not in Movement.model_fields
    assert "quantity_on_hand" not in Receipt.model_fields
    paths = {route.path for route in inventory_router.router.routes}
    assert {"/inventory/items", "/inventory/receipts", "/inventory/batches/{batch_id}/movements",
            "/inventory/reports/stock", "/inventory/discrepancies"}.issubset(paths)


def test_receipt_and_catalog_validate_real_links_and_no_duplicate_lot():
    db, actor, batch = fixtures()
    receipt = Receipt(item_id=8, location_id=4, lot_number="LOT-10", quantity="5",
        receipt_reference="GRN-10", reason="Delivered sealed cartons", request_key="receipt-001")
    db.rows[InventoryBatch] = []  # fake query does not evaluate the lot filter
    row = service.receive(db, actor, receipt)
    assert row.quantity_on_hand == 5
    assert any(isinstance(entry, InventoryMovement) and entry.movement_type == "RECEIPT" for entry in db.added)
    denied(lambda: service.receive(db, actor, Receipt(**{**receipt.model_dump(), "location_id": 5})), 403)
    db.rows[InventoryBatch] = [batch]
    denied(lambda: service.receive(db, actor, receipt), 409)
    data = ItemCreate(code="NEW-2", name="Dressing", category="SUPPLY", unit="pack")
    db.rows[InventoryItem] = []  # fake query does not evaluate catalog-code filter
    item = service.create_item(db, actor, data)
    assert item.created_by_user_id == 22
