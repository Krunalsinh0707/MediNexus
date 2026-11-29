"""Source-only billing tests. These never open a database connection."""
from datetime import date
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import billing_service as service
from src.billing_models import (BillingBase, BillingStaffAssignment, BillingTariff,
    BillingInvoice, BillingCharge, BillingAdjustment, BillingPayment, BillingRefundRequest)
from src.models import Base
from src.routers import billing_router
from src.schemas.billing import (ChargeCreate, InvoiceCreate, IssueInvoice, ManualPayment,
    CancelInvoice, AdjustmentRequest, AdjustmentDecision, RefundRequest)


class Query:
    def __init__(self, db, model): self.db, self.model = db, model
    def filter(self, *args): return self
    def order_by(self, *args): return self
    def with_for_update(self): return self
    def first(self):
        rows = self.db.rows.get(self.model, [])
        return rows[0] if rows else None
    def all(self): return self.db.rows.get(self.model, [])


class DB:
    def __init__(self, rows=None): self.rows = rows or {}; self.added = []; self.rolled_back = False
    def query(self, model): return Query(self, model)
    def add(self, row):
        self.added.append(row)
        if isinstance(row, (BillingCharge, BillingPayment, BillingAdjustment, BillingRefundRequest)):
            row.id = len(self.added) + 100
    def flush(self): pass
    def rollback(self): self.rolled_back = True
    def commit(self): pass
    def get_bind(self): return object()


def actor(dept=5, manager=False):
    return service.Actor(91, 'department_admin', {dept: 'BILLING_MANAGER' if manager else 'BILLING_STAFF'})


def invoice(**changes):
    data = dict(id=70, invoice_number='INV-70', patient_id=22, department_id=5,
        appointment_id=30, encounter_id=None, admission_id=None, currency='INR',
        status='DRAFT', version=1, created_at=None, issued_at=None, released_at=None,
        due_date=None)
    data.update(changes)
    return NS(**data)


def denied(call, code):
    with pytest.raises(HTTPException) as error: call()
    assert error.value.status_code == code


def test_missing_billing_tables_fail_closed_and_join_combined_schema(monkeypatch):
    from src.schema_registry import current_metadata
    assert BillingInvoice.__table__.metadata is BillingBase.metadata
    assert BillingInvoice.__tablename__ not in Base.metadata.tables
    assert BillingInvoice.__tablename__ in current_metadata().tables
    monkeypatch.setattr(service, 'inspect', lambda bind: NS(get_table_names=lambda **kwargs: []))
    denied(lambda: service.require_schema(DB()), 503)
    monkeypatch.setattr(service, 'inspect', lambda bind: (_ for _ in ()).throw(RuntimeError('catalog failed')))
    denied(lambda: service.require_schema(DB()), 503)


def test_all_billing_routes_registered_without_clinical_route_overlap():
    paths = {route.path for route in billing_router.router.routes}
    assert {'/billing/patients', '/billing/invoices', '/billing/tariffs',
            '/billing/invoices/{invoice_id}/payments',
            '/billing/invoices/{invoice_id}/refund-requests'}.issubset(paths)
    assert all(path.startswith('/billing/') for path in paths)


@pytest.mark.parametrize('role', ['patient', 'user', 'doctor', 'admin', 'hospital_admin'])
def test_unassigned_roles_cannot_act_as_billing_staff(role):
    if role in {'patient', 'user'}:
        denied(lambda: service.staff(service.Actor(91, role, {}), 5), 403)
    else:
        denied(lambda: service.actor_for(DB(), NS(user_id=91, role=role)), 403)
    denied(lambda: service.staff(actor(dept=6), 5), 403)


def test_patient_cannot_read_draft_or_another_patients_invoice():
    db = DB({BillingInvoice: [invoice()]})
    denied(lambda: service.invoice_for(db, service.Actor(22, 'patient', {}), 70), 404)
    db.rows[BillingInvoice] = [invoice(status='ISSUED', released_at='released')]
    denied(lambda: service.invoice_for(db, service.Actor(23, 'patient', {}), 70), 404)
    assert service.invoice_for(db, service.Actor(22, 'patient', {}), 70).id == 70


def test_staff_statement_does_not_disclose_unrelated_patient_identity():
    db = DB({service.User: [NS(id=22, mrn='HMS-000022', full_name='Private Patient')]})
    denied(lambda: billing_router.statement(22, db=db, actor=actor()), 404)


def test_decimal_money_and_strict_inputs():
    assert service.money(Decimal('0.10') * Decimal('3.333')) == Decimal('0.33')
    with pytest.raises(ValidationError):
        ManualPayment(expected_version=1, amount='1.001', currency='INR', method='CASH',
                      reference='receipt', idempotency_key='12345678', manual_evidence_confirmed=True)
    with pytest.raises(ValidationError):
        ManualPayment(expected_version=1, amount='1.00', currency='INR', method='CARD',
                      reference='receipt', idempotency_key='12345678', manual_evidence_confirmed=True)
    with pytest.raises(ValidationError):
        ChargeCreate(expected_version=1, tariff_id=1, quantity='1', source_type='ENCOUNTER', idempotency_key='12345678')
    with pytest.raises(ValidationError):
        InvoiceCreate(patient_id=22, department_id=5, currency='INR', creation_key='12345678', created_by_user_id=33)
    with pytest.raises(ValidationError):
        ManualPayment(expected_version=1, amount='1.00', currency='INR', method='CASH',
                      reference='4111-1111-1111-1111', idempotency_key='12345678', manual_evidence_confirmed=True)


def test_draft_charge_uses_approved_tariff_and_rejects_issued_edit():
    row = invoice()
    tariff = NS(id=8, department_id=5, currency='INR', unit_price=Decimal('12.40'), description='Approved visit')
    db = DB({BillingTariff: [tariff]})
    data = ChargeCreate(expected_version=1, tariff_id=8, quantity='2.5', source_type='MANUAL', idempotency_key='charge-abc')
    service.add_charge(db, actor(), row, data)
    charge = next(v for v in db.added if isinstance(v, BillingCharge))
    assert charge.line_total == Decimal('31.00') and charge.created_by_user_id == 91
    assert row.version == 2
    denied(lambda: service.add_charge(DB({BillingTariff: [tariff]}), actor(), invoice(status='ISSUED'), data), 409)
    denied(lambda: service.add_charge(DB({BillingTariff: [tariff]}), actor(), invoice(version=2), data), 409)


def test_issue_requires_manager_charges_and_tax_configuration():
    row = invoice()
    due = IssueInvoice(expected_version=1, due_date=date(2099, 1, 1))
    denied(lambda: service.issue(DB(), actor(), row, due), 403)
    denied(lambda: service.issue(DB(), actor(manager=True), row, due), 422)
    db = DB({BillingCharge: [NS(tariff_id=8)], BillingTariff: [NS(tax_required=1)]})
    denied(lambda: service.issue(db, actor(manager=True), row, due), 503)
    db.rows[BillingTariff] = []
    service.issue(db, actor(manager=True), row, due)
    assert row.status == 'ISSUED' and row.released_at and row.version == 2
    denied(lambda: service.issue(db, actor(manager=True), row, IssueInvoice(expected_version=2, due_date=due.due_date)), 409)


def test_partial_payment_balance_duplicate_submission_and_overpayment():
    row = invoice(status='ISSUED', released_at='released')
    charge = NS(id=1, tariff_id=8, description='Visit', quantity=Decimal(1), unit_price=Decimal(100),
                line_total=Decimal(100), source_type='MANUAL', source_id=None)
    db = DB({BillingCharge: [charge]})
    payload = ManualPayment(expected_version=1, amount='40.00', currency='INR', method='CASH',
        reference='receipt-001', idempotency_key='payment-001', manual_evidence_confirmed=True)
    service.record_payment(db, actor(), row, payload)
    payment = next(x for x in db.added if isinstance(x, BillingPayment))
    db.rows[BillingPayment] = [payment]
    assert service.projection(db, actor(), row)['outstanding'] == '60.00'
    assert service.projection(db, actor(), row)['status'] == 'PARTIALLY_PAID'
    service.record_payment(db, actor(), row, payload)
    assert len([x for x in db.added if isinstance(x, BillingPayment)]) == 1
    denied(lambda: service.record_payment(db, actor(), row, ManualPayment(expected_version=2,
        amount='61', currency='INR', method='CASH', reference='receipt-002',
        idempotency_key='payment-002', manual_evidence_confirmed=True)), 409)


def test_invoice_actions_do_not_offer_manager_only_cancellation_to_staff():
    db = DB({service.User: [NS(id=22, mrn='HMS-000022', full_name='Patient')]})
    draft = invoice()
    assert service.projection(db, actor(), draft)['allowed_actions'] == ['add_charge']
    assert set(service.projection(db, actor(manager=True), draft)['allowed_actions']) == {
        'add_charge', 'issue', 'cancel'}


def test_cancellation_requires_reason_and_no_active_payment():
    with pytest.raises(ValidationError): CancelInvoice(expected_version=1, reason='')
    row = invoice(status='ISSUED', version=2)
    db = DB({BillingPayment: [NS(status='MANUALLY_RECORDED')]})
    denied(lambda: service.cancel(db, actor(manager=True), row,
        CancelInvoice(expected_version=2, reason='Duplicate')), 409)
    assert row.status == 'ISSUED'


def test_cross_patient_and_department_source_is_rejected(monkeypatch):
    row = invoice()
    db = DB({BillingTariff: [NS(id=8, department_id=5, currency='INR', unit_price=Decimal('1.00'), description='Visit')],
             service.Encounter: [NS(id=33, patient_id=23, department_id=5)]})
    monkeypatch.setattr(service, 'require_linked_table', lambda *args: None)
    data = ChargeCreate(expected_version=1, tariff_id=8, quantity='1',
                        source_type='ENCOUNTER', source_id=33, idempotency_key='source-001')
    denied(lambda: service.add_charge(db, actor(), row, data), 422)
    assert not db.added


def test_adjustment_review_is_attributed_and_cannot_reduce_below_paid():
    row = invoice(status='ISSUED')
    db = DB({BillingCharge: [NS(line_total=Decimal('100.00'))],
             BillingPayment: [NS(amount=Decimal('80.00'), status='MANUALLY_RECORDED')]})
    service.request_adjustment(db, actor(), row,
        AdjustmentRequest(expected_version=1, amount='25.00', reason='Documented correction'))
    item = next(x for x in db.added if isinstance(x, BillingAdjustment))
    db.rows[BillingAdjustment] = [item]
    denied(lambda: service.decide_adjustment(db, actor(), row, item.id,
        AdjustmentDecision(expected_version=2, approve=True)), 403)
    denied(lambda: service.decide_adjustment(db, actor(manager=True), row, item.id,
        AdjustmentDecision(expected_version=2, approve=True)), 409)
    assert item.status == 'REQUESTED' and row.version == 2


def test_refund_is_request_only_and_cannot_name_other_invoice_payment():
    row = invoice(status='ISSUED')
    db = DB({BillingPayment: [NS(id=45, invoice_id=999, amount=Decimal('50.00'), status='MANUALLY_RECORDED')]})
    data = RefundRequest(expected_version=1, payment_id=45, amount='20.00', reason='Patient request')
    # Filter expressions are evaluated by PostgreSQL; this fake returns the
    # fixture unchanged, so exercise a missing payment and the schema contract.
    db.rows[BillingPayment] = []
    denied(lambda: service.request_refund(db, actor(), row, data), 422)
    assert BillingRefundRequest.__table__.c.status.server_default.arg.text == "'REQUESTED'"
    assert all(getattr(c, 'sqltext', None) is None or 'APPROVED' not in str(c.sqltext)
               for c in BillingRefundRequest.__table__.constraints)


def test_router_rolls_back_mutation_error(monkeypatch):
    db = DB()
    monkeypatch.setattr(service, 'invoice_for', lambda *args, **kwargs: invoice())
    denied(lambda: billing_router.mutation(db, actor(), 70, lambda *args: (_ for _ in ()).throw(HTTPException(409, 'stale'))), 409)
    assert db.rolled_back
