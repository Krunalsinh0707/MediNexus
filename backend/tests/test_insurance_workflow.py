"""Source-only insurance checks; fake sessions never connect to PostgreSQL."""
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import insurance_service as service
from src.billing_models import BillingInvoice, BillingCharge, BillingPayment
from src.schemas.billing import ReversePayment, CancelInvoice
from src.insurance_models import (InsuranceBase, InsurancePolicy, InsuranceClaim,
    InsuranceClaimLine, InsuranceClaimLineAmendment, InsuranceClaimEvent, InsuranceRemittance)
from src.models import Base
from src.routers import insurance_router
from src.schemas.insurance import (PolicyCreate, ClaimCreate, ClaimLineInput,
    ClaimCorrection, ClaimTransition, ManualReconciliation, EligibilityRecord, ExpectedVersion)


class Q:
    def __init__(self, rows): self.rows = rows
    def filter(self, *args): return self
    def with_for_update(self): return self
    def order_by(self, *args): return self
    def offset(self, *args): return self
    def limit(self, *args): return self
    def first(self): return self.rows[0] if self.rows else None
    def all(self): return self.rows


class DB:
    def __init__(self, rows=None): self.rows = rows or {}; self.added = []; self.rollback_called = False
    def query(self, model): return Q(self.rows.get(model, []))
    def add(self, row):
        self.added.append(row)
        if isinstance(row, (InsurancePolicy, InsuranceClaim, InsuranceRemittance, InsuranceClaimLine)):
            row.id = 100 + len(self.added)
    def flush(self): pass
    def commit(self): pass
    def rollback(self): self.rollback_called = True
    def get_bind(self): return object()


def actor(manager=False):
    return service.billing.Actor(91, "department_admin", {5: "BILLING_MANAGER" if manager else "BILLING_STAFF"})


def patient_actor(id=22): return service.billing.Actor(id, "patient", {})


def policy(**overrides):
    data = dict(id=7, patient_id=22, department_id=5, insurer_code="KNOWN", insurer_name="Known Insurer",
        plan_code="PLAN", member_last4="1234", policyholder_relationship="SELF",
        status="VERIFIED", version=1,
        coverage_start=date(2020, 1, 1), coverage_end=None, released_at=None,
        last_checked_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
        last_check_method="MANUAL_STAFF_ENTRY")
    data.update(overrides)
    return NS(**data)


def invoice(**overrides):
    data = dict(id=8, patient_id=22, department_id=5, encounter_id=3,
        status="ISSUED", released_at=datetime.now(timezone.utc),
        issued_at=datetime(2026, 1, 2, tzinfo=timezone.utc), currency="INR")
    data.update(overrides)
    return NS(**data)


def claim(**overrides):
    data = dict(id=9, claim_number="CLM-9", invoice_id=8, policy_id=7,
        patient_id=22, department_id=5, encounter_id=3, currency="INR",
        requested_total=Decimal("100.00"), approved_amount=None, denied_amount=None,
        patient_responsibility=None, status="DRAFT", version=1,
        insurer_reference=None, decision_source=None, decision_reason=None,
        created_at=datetime(2026, 1, 1, tzinfo=timezone.utc), submitted_at=None, released_at=None)
    data.update(overrides)
    return NS(**data)


def denied(call, code):
    with pytest.raises(HTTPException) as exc: call()
    assert exc.value.status_code == code


def transition(db, row, target, version=1, **kw):
    return service.transition_claim(db, actor(manager=True), row,
        ClaimTransition(expected_version=version, to_status=target, **kw))


def test_missing_insurance_storage_fails_closed(monkeypatch):
    from src.schema_registry import current_metadata
    assert InsurancePolicy.__table__.metadata is InsuranceBase.metadata
    assert "insurance_policies" not in Base.metadata.tables
    assert "insurance_policies" in current_metadata().tables
    monkeypatch.setattr(service.billing, "require_schema", lambda db: None)
    monkeypatch.setattr(service, "inspect", lambda bind: NS(get_table_names=lambda **kw: []))
    denied(lambda: service.require_schema(DB()), 503)
    monkeypatch.setattr(service, "inspect", lambda bind: (_ for _ in ()).throw(RuntimeError("catalog")))
    denied(lambda: service.require_schema(DB()), 503)


def test_encryption_key_required_and_identifier_never_echoed(monkeypatch):
    monkeypatch.delenv("HMS_INSURANCE_FIELD_KEY", raising=False)
    denied(lambda: service.secure_identifier("ABC-1234"), 503)
    from cryptography.fernet import Fernet
    monkeypatch.setenv("HMS_INSURANCE_FIELD_KEY", Fernet.generate_key().decode())
    encrypted, digest, tail = service.secure_identifier("ABC-1234")
    assert b"ABC-1234" not in encrypted and len(digest) == 64 and tail == "1234"
    row = policy(member_identifier_ciphertext=encrypted, member_identifier_digest=digest)
    result = service.policy_projection(DB(), actor(), row)
    assert result["member_identifier_masked"].endswith("1234")
    assert "member_identifier_ciphertext" not in result and "member_identifier_digest" not in result


def test_patient_privacy_and_department_scope():
    db = DB({InsurancePolicy: [policy()], InsuranceClaim: [claim()]})
    denied(lambda: service.policy_for(db, patient_actor(), 7), 404)
    denied(lambda: service.claim_for(db, patient_actor(), 9), 404)
    db.rows[InsurancePolicy] = [policy(released_at="released")]
    db.rows[InsuranceClaim] = [claim(released_at="released")]
    denied(lambda: service.policy_for(db, patient_actor(23), 7), 404)
    denied(lambda: service.claim_for(db, patient_actor(23), 9), 404)
    assert service.policy_for(db, patient_actor(), 7).id == 7
    assert service.claim_for(db, patient_actor(), 9).id == 9
    denied(lambda: service.policy_for(db, service.billing.Actor(91, "department_admin", {6: "BILLING_STAFF"}), 7), 403)


def test_strict_claim_amounts_and_no_forged_actor():
    with pytest.raises(ValidationError):
        ClaimCreate(invoice_id=8, policy_id=7, creation_key="request1",
            lines=[ClaimLineInput(charge_id=3, requested_amount="5", review_reference="manual"),
                   ClaimLineInput(charge_id=3, requested_amount="5", review_reference="manual")])
    with pytest.raises(ValidationError):
        ClaimTransition(expected_version=1, to_status="APPROVED", insurer_reference="REF-1")
    with pytest.raises(ValidationError):
        PolicyCreate(patient_id=22, department_id=5, insurer_code="ACME", insurer_name="Acme",
            plan_code="BASIC", member_identifier="ABCD1234", policyholder_relationship="SELF",
            coverage_start=date(2026, 2, 1), coverage_end=date(2026, 1, 1),
            created_by_user_id=999)


def test_claim_invoice_policy_relationships_and_amount_ceiling(monkeypatch):
    monkeypatch.setattr(service.billing, "amounts", lambda db, row: ([], [], [], [],
        Decimal("100"), Decimal(0), Decimal("100"), Decimal(0)))
    data = ClaimCreate(invoice_id=8, policy_id=7, creation_key="request1",
        lines=[ClaimLineInput(charge_id=3, requested_amount="100", review_reference="manual-review")])
    rows = {BillingInvoice: [invoice()], InsurancePolicy: [policy(patient_id=23)],
            BillingCharge: [NS(id=3, invoice_id=8, line_total=Decimal("100"))]}
    denied(lambda: service.create_claim(DB(rows), actor(), data), 422)
    rows[InsurancePolicy] = [policy()]
    rows[BillingCharge] = []
    denied(lambda: service.create_claim(DB(rows), actor(), data), 422)
    rows[BillingCharge] = [NS(id=3, invoice_id=8, line_total=Decimal("90"))]
    denied(lambda: service.create_claim(DB(rows), actor(), data), 422)


def test_valid_claim_creation_and_duplicate_submission_key(monkeypatch):
    monkeypatch.setattr(service.billing, "amounts", lambda db, row: ([], [], [], [],
        Decimal("100"), Decimal(0), Decimal("100"), Decimal(0)))
    data = ClaimCreate(invoice_id=8, policy_id=7, creation_key="request1",
        lines=[ClaimLineInput(charge_id=3, requested_amount="80", review_reference="manual-review")])
    db = DB({BillingInvoice: [invoice()], InsurancePolicy: [policy()],
             BillingCharge: [NS(id=3, invoice_id=8, line_total=Decimal("100"))]})
    row = service.create_claim(db, actor(), data)
    assert row.requested_total == Decimal("80.00")
    assert row.created_by_user_id == 91 and row.encounter_id == 3
    assert next(x for x in db.added if isinstance(x, InsuranceClaimLine)).charge_id == 3
    db.rows[InsuranceClaim] = [row]
    assert service.create_claim(db, actor(), data) is row
    changed = ClaimCreate(invoice_id=8, policy_id=7, creation_key="request1",
        lines=[ClaimLineInput(charge_id=3, requested_amount="70", review_reference="manual-review")])
    denied(lambda: service.create_claim(db, actor(), changed), 409)


def test_claim_correction_preserves_prior_line_and_denial(monkeypatch):
    monkeypatch.setattr(service.billing, "amounts", lambda db, row: ([], [], [], [],
        Decimal("100"), Decimal(0), Decimal("100"), Decimal(0)))
    row = claim(status="DENIED", approved_amount=Decimal(0), denied_amount=Decimal("100"),
                decision_source="MANUAL_STAFF_ENTRY", decision_reason="Prior denial")
    line = NS(charge_id=3, requested_amount=Decimal("100"), billed_amount=Decimal("100"),
              review_reference="review-1")
    db = DB({BillingInvoice: [invoice()], InsuranceClaimLine: [line]})
    body = ClaimCorrection(expected_version=1, reason="Corrected manual line review",
        lines=[ClaimLineInput(charge_id=3, requested_amount="80", review_reference="review-2")])
    service.correct_claim(db, actor(), row, body)
    amendment = next(x for x in db.added if isinstance(x, InsuranceClaimLineAmendment))
    assert (amendment.from_amount, amendment.to_amount) == (Decimal("100"), Decimal("80"))
    assert amendment.from_review_reference == "review-1" and amendment.to_review_reference == "review-2"
    assert row.status == "DRAFT" and row.requested_total == Decimal("80") and row.version == 2
    assert row.decision_source is None
    assert next(x for x in db.added if isinstance(x, InsuranceClaimEvent)).action == "CORRECTED"
    denied(lambda: service.correct_claim(db, actor(), row, body), 409)


def test_correction_rejects_unlinked_line_or_unissued_invoice(monkeypatch):
    monkeypatch.setattr(service.billing, "amounts", lambda db, row: ([], [], [], [],
        Decimal("100"), Decimal(0), Decimal("100"), Decimal(0)))
    row = claim()
    db = DB({BillingInvoice: [invoice()], InsuranceClaimLine: [NS(
        charge_id=3, requested_amount=Decimal("100"), billed_amount=Decimal("100"),
        review_reference="review-1")]})
    wrong = ClaimCorrection(expected_version=1, reason="Correct source",
        lines=[ClaimLineInput(charge_id=4, requested_amount="70", review_reference="review-2")])
    denied(lambda: service.correct_claim(db, actor(), row, wrong), 422)
    db.rows[BillingInvoice] = [invoice(status="CANCELLED")]
    denied(lambda: service.correct_claim(db, actor(), row, wrong), 409)


def test_invalid_transitions_stale_and_unproven_adjudication():
    row = claim()
    db = DB({BillingInvoice: [invoice()]})
    denied(lambda: transition(db, row, "APPROVED", source_reference="evidence",
        approved_amount="100", denied_amount="0"), 409)
    denied(lambda: transition(db, row, "READY_FOR_REVIEW", version=2), 409)
    transition(db, row, "READY_FOR_REVIEW")
    assert row.status == "READY_FOR_REVIEW" and row.version == 2
    denied(lambda: transition(db, row, "SUBMITTED", version=2), 422)
    transition(db, row, "SUBMITTED", version=2, source_reference="manual-submit")
    assert row.status == "SUBMITTED" and row.decision_source is None
    denied(lambda: transition(db, row, "UNDER_REVIEW", version=3), 422)
    transition(db, row, "UNDER_REVIEW", version=3, source_reference="call-log")
    denied(lambda: transition(db, row, "PARTIALLY_APPROVED", version=4,
        source_reference="advice", approved_amount="70", denied_amount="20", reason="Partial denial"), 422)
    transition(db, row, "PARTIALLY_APPROVED", version=4,
        source_reference="advice", approved_amount="70", denied_amount="30", reason="Partial denial")
    assert row.status == "PARTIALLY_APPROVED" and row.approved_amount == Decimal("70")
    assert row.decision_source == "MANUAL_STAFF_ENTRY" and row.insurer_reference is None


def test_manual_eligibility_only_and_no_coverage_guarantee():
    row = policy()
    db = DB()
    denied(lambda: service.record_eligibility(db, actor(), row,
        EligibilityRecord(expected_version=1, status="VERIFIED", method="EXTERNAL_VERIFIED",
                          source_reference="api-123")), 503)
    service.record_eligibility(db, actor(), row,
        EligibilityRecord(expected_version=1, status="VERIFIED", method="MANUAL_STAFF_ENTRY",
                          source_reference="call-123"))
    assert row.last_check_method == "MANUAL_STAFF_ENTRY" and row.version == 2
    result = service.policy_projection(db, actor(), row)
    assert result["real_time_eligibility"] == "INTEGRATION_UNAVAILABLE"
    assert result["benefits_status"] == "UNAVAILABLE_WITHOUT_TRUSTED_SOURCE"


def test_repeated_release_does_not_append_duplicate_events():
    db = DB()
    released = datetime.now(timezone.utc)
    policy_row = policy(released_at=released)
    claim_row = claim(status='SUBMITTED', released_at=released)
    denied(lambda: service.release_policy(db, actor(manager=True), policy_row,
        ExpectedVersion(expected_version=1)), 409)
    denied(lambda: service.release_claim(db, actor(manager=True), claim_row,
        ExpectedVersion(expected_version=1)), 409)
    assert policy_row.version == claim_row.version == 1
    assert policy_row.released_at == claim_row.released_at == released
    assert not db.added
    assert 'release' not in service.policy_projection(db, actor(manager=True), policy_row)['allowed_actions']
    assert 'release' not in service.claim_projection(db, actor(manager=True), claim_row)['allowed_actions']


def test_remittance_reuses_real_manual_billing_payment_without_double_counting():
    row = claim(status="APPROVED", approved_amount=Decimal("70.00"))
    payment = NS(id=4, invoice_id=8, amount=Decimal("70.00"), currency="INR",
                 status="MANUALLY_RECORDED", recorded_at=datetime(2026, 1, 3, tzinfo=timezone.utc))
    db = DB({BillingInvoice: [invoice()], BillingPayment: [payment]})
    data = ManualReconciliation(expected_version=1, billing_payment_id=4,
        source_reference="advice-123", insurer_origin_confirmed=True)
    denied(lambda: service.reconcile_remittance(db, actor(), row, data), 403)
    service.reconcile_remittance(db, actor(manager=True), row, data)
    assert row.status == "PAID" and row.version == 2
    remittance = next(x for x in db.added if isinstance(x, InsuranceRemittance))
    assert remittance.billing_payment_id == 4 and remittance.amount == Decimal("70.00")
    assert all(not isinstance(x, BillingPayment) for x in db.added)
    db.rows[InsuranceRemittance] = [remittance]
    denied(lambda: service.reconcile_remittance(db, actor(manager=True), row,
        ManualReconciliation(expected_version=2, billing_payment_id=4,
            source_reference="advice-123", insurer_origin_confirmed=True)), 409)


def test_remittance_rejects_wrong_invoice_and_overpayment():
    row = claim(status="APPROVED", approved_amount=Decimal("70.00"))
    db = DB({BillingInvoice: [invoice()], BillingPayment: [NS(id=4, invoice_id=99, amount=Decimal("70"),
                                 currency="INR", status="MANUALLY_RECORDED",
                                 recorded_at=datetime(2026, 1, 3, tzinfo=timezone.utc))]})
    data = ManualReconciliation(expected_version=1, billing_payment_id=4,
        source_reference="advice-123", insurer_origin_confirmed=True)
    denied(lambda: service.reconcile_remittance(db, actor(manager=True), row, data), 422)
    db.rows[BillingPayment] = [NS(id=4, invoice_id=8, amount=Decimal("80"),
                                  currency="INR", status="MANUALLY_RECORDED",
                                  recorded_at=datetime(2026, 1, 3, tzinfo=timezone.utc))]
    denied(lambda: service.reconcile_remittance(db, actor(manager=True), row, data), 409)
    db.rows[BillingPayment][0].amount = Decimal("20")
    db.rows[BillingPayment][0].recorded_at = datetime(2025, 12, 31, tzinfo=timezone.utc)
    denied(lambda: service.reconcile_remittance(db, actor(manager=True), row, data), 422)


def test_reconciled_billing_payment_cannot_be_reversed(monkeypatch):
    monkeypatch.setattr(service.billing, "inspect", lambda bind: NS(
        get_table_names=lambda **kw: ["insurance_remittances"]))
    row = invoice(version=1)
    db = DB({BillingPayment: [NS(id=4, invoice_id=8, status="MANUALLY_RECORDED")],
             InsuranceRemittance: [NS(billing_payment_id=4)]})
    denied(lambda: service.billing.reverse_payment(db, actor(manager=True), row, 4,
        ReversePayment(expected_version=1, reason="Correction")), 409)
    assert row.version == 1


def test_invoice_with_active_claim_cannot_be_cancelled(monkeypatch):
    monkeypatch.setattr(service.billing, "inspect", lambda bind: NS(
        get_table_names=lambda **kw: ["insurance_claims"]))
    row = invoice(version=1)
    db = DB({InsuranceClaim: [claim(status="SUBMITTED")]})
    denied(lambda: service.billing.cancel(db, actor(manager=True), row,
        CancelInvoice(expected_version=1, reason="Correction")), 409)
    assert row.status == "ISSUED"


def test_routes_and_transaction_rollback(monkeypatch):
    paths = {r.path for r in insurance_router.router.routes}
    assert {"/insurance/policies", "/insurance/claims", "/insurance/claims/{claim_id}/transitions",
            "/insurance/claims/{claim_id}/remittances"}.issubset(paths)
    db = DB()
    denied(lambda: insurance_router.save(db, lambda: (_ for _ in ()).throw(HTTPException(409, "stale"))), 409)
    assert db.rollback_called
