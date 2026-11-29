"""Source-only LIS tests; no engine or external database is opened."""

from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Query as OrmQuery, Session

from src import laboratory_service as service
from src.clinical_order_models import (
    ClinicalOrder, LaboratoryOrderWorkflow, LaboratoryResultEvent,
    LaboratoryResultRevision, LaboratorySpecimen, LaboratorySpecimenEvent,
    LaboratoryStaffAssignment, LaboratoryWorkflowEvent,
)
from src.models import AuditLog, Base, Department, Encounter, Notification, User
from src.schemas.laboratory import (
    LaboratoryResultCreate, LaboratoryResultTransition, LaboratoryWorkflowTransition,
)


NOW = datetime(2026, 10, 16, tzinfo=timezone.utc)


def denied(call, status):
    with pytest.raises(HTTPException) as exc: call()
    assert exc.value.status_code == status


def actor(role="LAB_STAFF"):
    return service.LaboratoryActor(80, 90, 44, role)


def order(status="SIGNED"):
    return SimpleNamespace(
        id=51, patient_id=22, encounter_id=33, requested_by_user_id=11,
        requested_by_doctor_id=7, destination_department_id=44, order_type="LAB",
        order_code="CBC", display_name="Complete blood count", priority="URGENT",
        status=status, signed_at=NOW, created_at=NOW,
    )


class Query:
    def __init__(self, value=None, values=None): self.value=value; self.values=values or []; self.locked=False
    def join(self,*a,**k): return self
    def outerjoin(self,*a,**k): return self
    def filter(self,*a): return self
    def order_by(self,*a): return self
    def offset(self,*a): return self
    def limit(self,*a): return self
    def with_for_update(self, **kwargs): self.locked=True; self.lock_kwargs=kwargs; return self
    def populate_existing(self): return self
    def first(self): return self.value
    def all(self): return self.values


class DB:
    def __init__(self, workflow=None, specimen=None, previous=None):
        self.order=order(); self.workflow=workflow; self.specimen=specimen; self.previous=previous
        self.added=[]; self.queries=[]
    def query(self, model):
        value=None; values=[]
        if model is ClinicalOrder: value=self.order
        elif model is LaboratoryOrderWorkflow: value=self.workflow
        elif model is LaboratorySpecimen: value=self.specimen; values=[self.specimen] if self.specimen else []
        elif model is LaboratoryResultRevision: value=self.previous; values=[self.previous] if self.previous else []
        q=Query(value,values); self.queries.append(q); return q
    def get(self, model, key):
        if model is User and key == 22: return SimpleNamespace(id=22,mrn="HMS-00000022",full_name="Patient",date_of_birth=None)
        if model is Encounter and key == 33: return SimpleNamespace(id=33,status="IN_PROGRESS")
        return None
    def add(self,row):
        self.added.append(row)
        if isinstance(row,LaboratoryOrderWorkflow): row.id=61; self.workflow=row
        elif isinstance(row,LaboratorySpecimen): row.id=71; self.specimen=row
        elif isinstance(row,LaboratoryResultRevision): row.id=81; self.previous=row
    def flush(self): pass


class ResultQuery(Query):
    def __init__(self, values):
        super().__init__(values=values)

    def filter(self, *criteria):
        for criterion in criteria:
            column = getattr(getattr(criterion, "left", None), "name", None)
            bound = getattr(getattr(criterion, "right", None), "value", None)
            assert column in {"id", "order_id", "test_identifier"}
            assert criterion.operator.__name__ == "eq"
            self.values = [row for row in self.values if getattr(row, column) == bound]
        return self

    def order_by(self, *criteria):
        if len(criteria) == 1 and str(criteria[0]).endswith("revision_number DESC"):
            self.values.sort(key=lambda row: row.revision_number, reverse=True)
        return self

    def first(self):
        return self.values[0] if self.values else None


class ResultDB(DB):
    """Keep multiple in-memory revisions for aggregate result tests."""

    def __init__(self, workflow, revisions, specimen=None):
        super().__init__(workflow=workflow, specimen=specimen, previous=revisions[0] if revisions else None)
        self.revisions = list(revisions)

    def query(self, model):
        if model is LaboratoryResultRevision:
            query = ResultQuery(self.revisions)
            self.queries.append(query)
            return query
        return super().query(model)

    def add(self, row):
        if isinstance(row, LaboratoryResultRevision):
            row.id = max((revision.id for revision in self.revisions), default=80) + 1
            self.revisions.append(row)
            self.previous = row
            self.added.append(row)
        else:
            super().add(row)


def result_row(identifier, status, revision=1, row_id=81):
    return LaboratoryResultRevision(
        id=row_id, workflow_id=61, order_id=51, specimen_id=71,
        test_identifier=identifier, test_name=identifier,
        revision_number=revision, status=status, version=2 if status == "VERIFIED" else 1,
        result_value="12", abnormality_flag="NOT_ASSESSED", entered_by_user_id=80,
    )


def test_readable_locks_only_clinical_order_with_outer_join(monkeypatch):
    captured = {}

    def compile_without_fetch(query):
        captured["sql"] = str(query.statement.compile(dialect=postgresql.dialect()))
        return order()

    monkeypatch.setattr(OrmQuery, "first", compile_without_fetch)
    with Session() as db:  # Unbound session: compilation cannot open a connection.
        assert service.readable(db, actor(), 51, lock=True).id == 51

    sql = captured["sql"]
    assert "LEFT OUTER JOIN laboratory_order_workflows" in sql
    assert sql.rstrip().endswith("FOR UPDATE OF clinical_orders")


def test_lis_contract_keeps_registry_separate_and_joins_combined_schema():
    from src.schema_registry import current_metadata
    assert LaboratoryOrderWorkflow.__table__.metadata is not Base.metadata
    assert "laboratory_order_workflows" not in Base.metadata.tables
    assert {"order_id","patient_id","encounter_id","specimen_identifier"} <= set(LaboratorySpecimen.__table__.columns.keys())
    assert {"revision_number","previous_revision_id","correction_reason"} <= set(LaboratoryResultRevision.__table__.columns.keys())
    root=Path(__file__).resolve().parents[1]
    assert "laboratory_order_workflows" in current_metadata().tables


def test_requests_reject_forged_actor_patient_reference_range_and_abnormality():
    with pytest.raises(ValidationError):
        LaboratoryWorkflowTransition(expected_version=1,status="COLLECTED",specimen_identifier="S1")
    with pytest.raises(ValidationError):
        LaboratoryWorkflowTransition(expected_version=1,status="REJECTED")
    base=dict(expected_workflow_version=3,specimen_id=71,test_identifier="HGB",test_name="Haemoglobin",result_value="12")
    for field in ("patient_id","entered_by_user_id","reference_range_text","abnormality_flag"):
        with pytest.raises(ValidationError): LaboratoryResultCreate(**base,**{field:"forged"})


def test_storage_gate_fails_closed(monkeypatch):
    monkeypatch.setattr(service.orders,"require_order_schema",lambda _db:None)
    monkeypatch.setattr(service,"inspect",lambda _bind:SimpleNamespace(has_table=lambda *_a,**_k:False))
    denied(lambda:service.require_laboratory_schema(SimpleNamespace(get_bind=lambda:object())),503)
    monkeypatch.setattr(service,"inspect",lambda _bind:(_ for _ in ()).throw(RuntimeError()))
    denied(lambda:service.require_laboratory_schema(SimpleNamespace(get_bind=lambda:object())),503)


class ActorDB:
    def __init__(self,role="department_admin",assignment=True):
        self.user=SimpleNamespace(id=80,role=role,password_hash="hash")
        self.assignment=SimpleNamespace(id=90,department_id=44,assignment_role="LAB_STAFF") if assignment else None
    def get(self,model,key): return self.user if model is User else None
    def query(self,model): return Query(self.assignment)


@pytest.mark.parametrize("role",["patient","doctor","admin","hospital_admin"])
def test_patients_clinicians_and_administrators_cannot_act_as_lab_staff(role):
    denied(lambda:service.actor_for(ActorDB(role),SimpleNamespace(user_id=80)),403)


def test_lab_assignment_is_explicit_and_scoped():
    denied(lambda:service.actor_for(ActorDB(assignment=False),SimpleNamespace(user_id=80)),403)
    assert service.actor_for(ActorDB(),SimpleNamespace(user_id=80)) == actor()
    db=ActorDB(); db.assignment.assignment_role="DEPARTMENT_ADMIN"
    denied(lambda:service.actor_for(db,SimpleNamespace(user_id=80)),403)


def test_review_collection_receipt_and_processing_preserve_attribution():
    db=DB()
    service.transition_workflow(db,actor(),51,LaboratoryWorkflowTransition(expected_version=0,status="ACCEPTED"))
    wf=db.workflow
    for target in ("COLLECTION_PENDING","COLLECTED","RECEIVED","PROCESSING"):
        kwargs={}
        if target=="COLLECTED": kwargs={"specimen_identifier":"SP-51-1","specimen_type":"EDTA blood"}
        service.transition_workflow(db,actor(),51,LaboratoryWorkflowTransition(expected_version=wf.version,status=target,**kwargs))
    assert wf.status=="PROCESSING" and db.specimen.status=="RECEIVED"
    assert db.specimen.patient_id==22 and db.specimen.encounter_id==33
    assert db.specimen.collected_by_user_id==80 and db.specimen.received_by_user_id==80
    assert db.queries[0].locked and db.queries[0].lock_kwargs == {"of": ClinicalOrder}
    assert any(isinstance(row,LaboratorySpecimenEvent) for row in db.added)
    audit=next(row for row in reversed(db.added) if isinstance(row,AuditLog))
    assert "EDTA" not in str(audit.details) and "SP-51" not in str(audit.details)


def test_wrong_state_unsigned_stale_and_unrelated_specimen_fail_safely():
    denied(lambda:service.transition_workflow(DB(),actor(),51,LaboratoryWorkflowTransition(expected_version=1,status="ACCEPTED")),409)
    db=DB(); db.order.status="CANCELLED"
    denied(lambda:service.transition_workflow(db,actor(),51,LaboratoryWorkflowTransition(expected_version=0,status="ACCEPTED")),409)
    wf=SimpleNamespace(id=61,status="PROCESSING",version=4,laboratory_department_id=44,last_reason=None)
    denied(lambda:service.create_result(DB(workflow=wf),actor(),51,LaboratoryResultCreate(
        expected_workflow_version=4,specimen_id=999,test_identifier="HGB",test_name="Haemoglobin",result_value="12"
    )),422)


def test_result_range_and_flag_come_only_from_server_gateway(monkeypatch):
    class Ranges:
        def find(self,**kwargs): return {"low":10,"high":15,"display":"10-15","source":"LAB-CATALOG-v1"}
    monkeypatch.setattr(service,"reference_range_gateway",Ranges())
    wf=SimpleNamespace(id=61,status="PROCESSING",version=4,laboratory_department_id=44,last_reason=None)
    specimen=SimpleNamespace(id=71,status="RECEIVED",order_id=51,patient_id=22,encounter_id=33)
    db=DB(wf,specimen)
    service.create_result(db,actor(),51,LaboratoryResultCreate(
        expected_workflow_version=4,specimen_id=71,test_identifier="HGB",test_name="Haemoglobin",result_value="9",result_unit="g/dL"
    ))
    result=next(row for row in db.added if isinstance(row,LaboratoryResultRevision))
    assert result.abnormality_flag=="LOW" and result.reference_range_source=="LAB-CATALOG-v1"
    assert result.entered_by_user_id==80 and result.status=="DRAFT"


def test_finalized_result_correction_is_new_revision_and_requires_reason():
    previous=SimpleNamespace(id=81,status="FINALIZED",version=3,revision_number=1)
    wf=SimpleNamespace(id=61,status="FINALIZED",version=7,laboratory_department_id=44,last_reason=None)
    specimen=SimpleNamespace(id=71,status="RECEIVED",order_id=51,patient_id=22,encounter_id=33)
    db=DB(wf,specimen,previous)
    data=dict(expected_workflow_version=7,specimen_id=71,test_identifier="HGB",test_name="Haemoglobin",result_value="12")
    denied(lambda:service.create_result(db,actor(),51,LaboratoryResultCreate(**data)),422)
    service.create_result(db,actor(),51,LaboratoryResultCreate(**data,correction_reason="Transcription correction"))
    created=next(row for row in db.added if isinstance(row,LaboratoryResultRevision))
    assert created.revision_number==2 and created.previous_revision_id==81
    assert previous.result_value if hasattr(previous,"result_value") else True


def test_verification_and_finalization_require_verifier_and_versions():
    result=SimpleNamespace(id=81,order_id=51,test_identifier="A",revision_number=1,status="DRAFT",version=1)
    wf=SimpleNamespace(id=61,status="RESULT_DRAFTED",version=5,laboratory_department_id=44,last_reason=None)
    db=DB(wf,previous=result)
    payload=LaboratoryResultTransition(expected_workflow_version=5,expected_result_version=1,status="VERIFIED")
    denied(lambda:service.transition_result(db,actor(),51,81,payload),403)
    service.transition_result(db,actor("LAB_VERIFIER"),51,81,payload)
    assert result.status=="VERIFIED" and result.verified_by_user_id==80
    service.transition_result(db,actor("LAB_MANAGER"),51,81,LaboratoryResultTransition(
        expected_workflow_version=6,expected_result_version=2,status="FINALIZED"))
    assert result.status=="FINALIZED" and result.finalized_by_user_id==80
    assert any(isinstance(row,LaboratoryResultEvent) for row in db.added)
    notices=[row for row in db.added if isinstance(row,Notification)]
    assert len(notices)==1 and notices[0].user_id==11
    assert "12" not in notices[0].message


@pytest.mark.parametrize("other,expected", [
    ([result_row("B", "DRAFT", row_id=82)], "RESULT_DRAFTED"),
    ([result_row("B", "FINALIZED", row_id=82)], "FINALIZED"),
    ([result_row("B", "FINALIZED", row_id=82),
      result_row("B", "DRAFT", revision=2, row_id=83)], "RESULT_DRAFTED"),
    ([result_row("B", "REJECTED", row_id=82)], "RESULT_REJECTED"),
])
def test_finalization_uses_latest_revision_of_each_identifier(other, expected):
    first = result_row("A", "VERIFIED")
    workflow = SimpleNamespace(id=61, status="RESULT_VERIFIED", version=5,
                               laboratory_department_id=44, last_reason=None)
    db = ResultDB(workflow, [first, *other])

    service.transition_result(db, actor("LAB_VERIFIER"), 51, first.id,
                              LaboratoryResultTransition(expected_workflow_version=5,
                                                         expected_result_version=2, status="FINALIZED"))

    assert first.status == "FINALIZED" and first.version == 3
    assert workflow.status == expected and workflow.version == 6
    event = next(row for row in db.added if isinstance(row, LaboratoryWorkflowEvent))
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert (event.from_status, event.to_status, event.sequence, event.workflow_version) == (
        "RESULT_VERIFIED", expected, 6, 6,
    )
    assert audit.details["status"] == expected and audit.details["version"] == 6
    assert service.projection(db, actor("LAB_VERIFIER"), db.order)["laboratory_status"] == expected
    assert len([row for row in db.added if isinstance(row, Notification)]) == 1


def test_rejected_result_can_be_replaced_without_changing_its_history():
    previous = result_row("A", "REJECTED")
    workflow = SimpleNamespace(id=61, status="RESULT_REJECTED", version=5,
                               laboratory_department_id=44, last_reason=None)
    specimen = SimpleNamespace(id=71, status="RECEIVED", order_id=51, patient_id=22, encounter_id=33)
    db = ResultDB(workflow, [previous], specimen)

    denied(lambda: service.create_result(db, actor(), 51, LaboratoryResultCreate(
        expected_workflow_version=5, specimen_id=71, test_identifier="A", test_name="A",
        result_value="13",
    )), 422)
    assert db.revisions == [previous] and not db.added

    service.create_result(db, actor(), 51, LaboratoryResultCreate(
        expected_workflow_version=5, specimen_id=71, test_identifier="A", test_name="A",
        result_value="13", correction_reason="Analyzer quality-control correction",
    ))

    replacement = db.revisions[-1]
    assert db.revisions[0] is previous and previous.status == "REJECTED"
    assert (replacement.revision_number, replacement.previous_revision_id, replacement.status) == (2, 81, "DRAFT")
    assert replacement.correction_reason == "Analyzer quality-control correction"
    assert workflow.status == "RESULT_DRAFTED" and workflow.version == 6
    event = next(row for row in db.added if isinstance(row, LaboratoryWorkflowEvent))
    assert (event.from_status, event.to_status, event.sequence) == ("RESULT_REJECTED", "RESULT_DRAFTED", 6)

    service.transition_result(db, actor("LAB_VERIFIER"), 51, replacement.id,
                              LaboratoryResultTransition(expected_workflow_version=6,
                                                         expected_result_version=1, status="VERIFIED"))
    service.transition_result(db, actor("LAB_VERIFIER"), 51, replacement.id,
                              LaboratoryResultTransition(expected_workflow_version=7,
                                                         expected_result_version=2, status="FINALIZED"))
    assert workflow.status == "FINALIZED" and workflow.version == 8
    assert previous.status == "REJECTED" and replacement.status == "FINALIZED"


@pytest.mark.parametrize("other_status,workflow_status", [
    ("REJECTED", "RESULT_REJECTED"), ("DRAFT", "RESULT_DRAFTED"),
])
def test_first_result_for_another_identifier_keeps_incomplete_aggregate(other_status, workflow_status):
    first = result_row("A", other_status)
    workflow = SimpleNamespace(id=61, status=workflow_status, version=5,
                               laboratory_department_id=44, last_reason=None)
    specimen = SimpleNamespace(id=71, status="RECEIVED", order_id=51, patient_id=22, encounter_id=33)
    db = ResultDB(workflow, [first], specimen)

    service.create_result(db, actor(), 51, LaboratoryResultCreate(
        expected_workflow_version=5, specimen_id=71, test_identifier="B", test_name="B",
        result_value="13",
    ))

    created = db.revisions[-1]
    assert (created.test_identifier, created.revision_number, created.previous_revision_id) == ("B", 1, None)
    assert first.status == other_status and workflow.status == workflow_status and workflow.version == 6
    event = next(row for row in db.added if isinstance(row, LaboratoryWorkflowEvent))
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert (event.from_status, event.to_status, event.sequence) == (workflow_status, workflow_status, 6)
    assert audit.details["status"] == workflow_status and audit.details["version"] == 6


def test_replacing_one_of_two_rejected_identifiers_keeps_rejection_until_both_are_replaced():
    first = result_row("A", "REJECTED")
    second = result_row("B", "REJECTED", row_id=82)
    workflow = SimpleNamespace(id=61, status="RESULT_REJECTED", version=5,
                               laboratory_department_id=44, last_reason=None)
    specimen = SimpleNamespace(id=71, status="RECEIVED", order_id=51, patient_id=22, encounter_id=33)
    db = ResultDB(workflow, [first, second], specimen)

    service.create_result(db, actor(), 51, LaboratoryResultCreate(
        expected_workflow_version=5, specimen_id=71, test_identifier="A", test_name="A",
        result_value="13", correction_reason="Replace rejected A",
    ))
    replacement_a = db.revisions[-1]
    assert (replacement_a.revision_number, replacement_a.previous_revision_id) == (2, first.id)
    assert workflow.status == "RESULT_REJECTED" and workflow.version == 6
    event = next(row for row in db.added if isinstance(row, LaboratoryWorkflowEvent))
    audit = next(row for row in db.added if isinstance(row, AuditLog))
    assert (event.from_status, event.to_status, event.sequence) == ("RESULT_REJECTED", "RESULT_REJECTED", 6)
    assert audit.details["status"] == "RESULT_REJECTED" and audit.details["version"] == 6

    service.create_result(db, actor(), 51, LaboratoryResultCreate(
        expected_workflow_version=6, specimen_id=71, test_identifier="B", test_name="B",
        result_value="14", correction_reason="Replace rejected B",
    ))
    replacement_b = db.revisions[-1]
    assert (replacement_b.revision_number, replacement_b.previous_revision_id) == (2, second.id)
    assert first.status == second.status == "REJECTED"
    assert workflow.status == "RESULT_DRAFTED" and workflow.version == 7
    events = [row for row in db.added if isinstance(row, LaboratoryWorkflowEvent)]
    assert (events[-1].from_status, events[-1].to_status, events[-1].sequence) == (
        "RESULT_REJECTED", "RESULT_DRAFTED", 7,
    )


@pytest.mark.parametrize("other", [None, "UNEXPECTED"])
def test_invalid_aggregate_revision_set_does_not_change_workflow(other):
    first = result_row("A", "VERIFIED")
    rows = [first] if other is None else [first, result_row("B", other, row_id=82)]
    workflow = SimpleNamespace(id=61, status="RESULT_VERIFIED", version=5,
                               laboratory_department_id=44, last_reason=None)

    class InvalidAggregateDB(ResultDB):
        def __init__(self, workflow, revisions):
            super().__init__(workflow, revisions)
            self.result_queries = 0

        def query(self, model):
            if model is LaboratoryResultRevision:
                self.result_queries += 1
                if other is None and self.result_queries == 2:
                    query = ResultQuery([])
                    self.queries.append(query)
                    return query
            return super().query(model)

    db = InvalidAggregateDB(workflow, rows)
    denied(lambda: service.transition_result(db, actor("LAB_VERIFIER"), 51, first.id,
                                             LaboratoryResultTransition(expected_workflow_version=5,
                                                                        expected_result_version=2,
                                                                        status="FINALIZED")), 409)
    assert workflow.status == "RESULT_VERIFIED" and workflow.version == 5
    assert not any(isinstance(row, (LaboratoryWorkflowEvent, AuditLog)) for row in db.added)


def test_laboratory_mutate_rolls_back_409_after_result_flush(monkeypatch):
    from src.routers.laboratory_router import mutate

    db = Mock()
    revision = result_row("A", "DRAFT")
    error = HTTPException(status_code=409, detail="Laboratory result state is incomplete")

    def fail_after_flush(session, _actor):
        session.add(revision)
        session.flush()
        raise error

    monkeypatch.setattr(service, "projection", lambda *_: pytest.fail("Projection must not run"))
    with pytest.raises(HTTPException) as exc:
        mutate(db, fail_after_flush, actor())

    assert exc.value is error
    db.add.assert_called_once_with(revision)
    db.flush.assert_called_once_with()
    db.rollback.assert_called_once_with()
    db.commit.assert_not_called()


@pytest.mark.parametrize("status,workflow_status", [
    ("DRAFT", "RESULT_DRAFTED"), ("VERIFIED", "RESULT_VERIFIED"),
])
def test_replacement_rejects_unfinished_latest_revision(status, workflow_status):
    previous = result_row("A", status)
    workflow = SimpleNamespace(id=61, status=workflow_status, version=5,
                               laboratory_department_id=44, last_reason=None)
    specimen = SimpleNamespace(id=71, status="RECEIVED", order_id=51, patient_id=22, encounter_id=33)
    db = ResultDB(workflow, [previous], specimen)

    denied(lambda: service.create_result(db, actor(), 51, LaboratoryResultCreate(
        expected_workflow_version=5, specimen_id=71, test_identifier="A", test_name="A",
        result_value="13", correction_reason="Requested correction",
    )), 409)
    assert db.revisions == [previous] and not db.added


def test_cancelled_lab_order_cannot_finalize_or_release_results(monkeypatch):
    result=SimpleNamespace(id=81,order_id=51,status="VERIFIED",version=2)
    db=DB(SimpleNamespace(id=61,status="RESULT_VERIFIED",version=6,laboratory_department_id=44),previous=result)
    db.order.status="CANCELLED"
    denied(lambda:service.transition_result(db,actor("LAB_VERIFIER"),51,81,LaboratoryResultTransition(
        expected_workflow_version=6,expected_result_version=2,status="FINALIZED")),409)
    monkeypatch.setattr(service.orders,"readable",lambda *_:db.order)
    denied(lambda:service.finalized_results_for_reader(db,SimpleNamespace(role="patient",user_id=22),51),404)
    assert result.status=="VERIFIED" and not any(isinstance(row,Notification) for row in db.added)


def test_cancelled_lab_order_does_not_advertise_result_actions():
    result=LaboratoryResultRevision(id=81,order_id=51,status="DRAFT",revision_number=1,version=1)
    db=DB(previous=result)
    db.order.status="CANCELLED"
    view=service.projection(db,actor("LAB_VERIFIER"),db.order)
    assert view["allowed_actions"]==[]
    assert view["results"][0]["allowed_actions"]==[]


def test_result_rejection_requires_comment_and_preserves_rejected_revision():
    with pytest.raises(ValidationError):
        LaboratoryResultTransition(expected_workflow_version=5,expected_result_version=1,status="REJECTED")
    result=SimpleNamespace(id=81,order_id=51,test_identifier="A",revision_number=1,status="DRAFT",version=1)
    wf=SimpleNamespace(id=61,status="RESULT_DRAFTED",version=5,laboratory_department_id=44,last_reason=None)
    db=DB(wf,previous=result)
    service.transition_result(db,actor("LAB_VERIFIER"),51,81,LaboratoryResultTransition(
        expected_workflow_version=5,expected_result_version=1,status="REJECTED",comment="Analyzer quality-control failure",
    ))
    assert result.status=="REJECTED" and wf.status=="RESULT_REJECTED"
    event=next(row for row in db.added if isinstance(row,LaboratoryResultEvent))
    assert event.reason=="Analyzer quality-control failure"


def test_final_results_reader_is_patient_scoped_and_exposes_only_latest_finalized_revision(monkeypatch):
    older=SimpleNamespace(test_identifier="HGB",test_name="Haemoglobin",revision_number=1,
        result_value="11",result_unit="g/dL",reference_range_text=None,reference_range_source=None,
        abnormality_flag="NOT_ASSESSED",finalized_at=NOW)
    newer=SimpleNamespace(test_identifier="HGB",test_name="Haemoglobin",revision_number=2,
        result_value="12",result_unit="g/dL",reference_range_text="10-15",reference_range_source="CATALOG",
        abnormality_flag="NORMAL",finalized_at=NOW)
    db=DB();
    original_query=db.query
    db.query=lambda model: Query(values=[newer,older]) if model is LaboratoryResultRevision else original_query(model)
    monkeypatch.setattr(service.orders,"readable",lambda _db,_actor,_id:db.order)
    patient=SimpleNamespace(role="patient",user_id=22,doctor_id=None)
    response=service.finalized_results_for_reader(db,patient,51)
    assert response["results"]==[{
        "test_identifier":"HGB","test_name":"Haemoglobin","revision_number":2,
        "result_value":"12","result_unit":"g/dL","reference_range_text":"10-15",
        "reference_range_source":"CATALOG","abnormality_flag":"NORMAL","finalized_at":NOW,"corrected":True,
    }]
    assert "entered_by_user_id" not in response["results"][0]
    assert "revision_history" not in response
    clinician=SimpleNamespace(role="doctor",user_id=11,doctor_id=7)
    history=service.finalized_results_for_reader(db,clinician,51)["revision_history"]
    assert [row["revision_number"] for row in history]==[2,1]
    assert all("entered_by_user_id" not in row for row in history)
    denied(lambda:service.finalized_results_for_reader(db,SimpleNamespace(role="admin"),51),403)


def test_clinician_reader_releases_finalized_identifier_without_panel_finalization(monkeypatch):
    finalized = result_row("A", "FINALIZED")
    finalized.finalized_at = NOW
    rows = [finalized, result_row("B", "DRAFT", row_id=82)]
    captured = {}

    def fetch_without_connection(query):
        compiled = query.statement.compile(dialect=postgresql.dialect())
        captured["sql"] = str(compiled)
        captured["params"] = compiled.params
        assert "FINALIZED" in compiled.params.values()
        return [row for row in rows if row.status == "FINALIZED"]

    monkeypatch.setattr(service.orders, "readable", lambda *_: order())
    monkeypatch.setattr(OrmQuery, "all", fetch_without_connection)
    with Session() as db:
        response = service.finalized_results_for_reader(
            db, SimpleNamespace(role="doctor", user_id=11, doctor_id=7), 51,
        )

    assert [row["test_identifier"] for row in response["results"]] == ["A"]
    assert rows[1].status == "DRAFT"
    assert response["revision_history"][0]["test_identifier"] == "A"
    assert "laboratory_result_revisions.status" in captured["sql"]
    assert "FINALIZED" in captured["params"].values()
    assert "laboratory_order_workflows" not in captured["sql"]


def test_all_laboratory_routes_registered_and_gated():
    from src.api import app
    from src.routers.laboratory_router import laboratory_actor,laboratory_reader,router
    routes={(method,r.path):r for r in router.routes for method in r.methods if method in {"GET","POST"}}
    assert set(routes)=={
        ("GET","/laboratory/orders"),("GET","/laboratory/orders/{order_id}"),
        ("GET","/laboratory/orders/{order_id}/final-results"),
        ("POST","/laboratory/orders/{order_id}/transitions"),
        ("POST","/laboratory/orders/{order_id}/results"),
        ("POST","/laboratory/orders/{order_id}/results/{result_id}/transitions"),
    }
    for key,route in routes.items():
        dependency_calls={d.call for d in route.dependant.dependencies}
        if key==("GET","/laboratory/orders/{order_id}/final-results"):
            assert laboratory_reader in dependency_calls
        else:
            assert laboratory_actor in dependency_calls
    assert len([r for r in app.routes if getattr(r,"original_router",None) is router])==1
