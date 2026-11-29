"""Source-only RIS tests; no database connection is opened."""
from datetime import datetime,timezone
from pathlib import Path
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from src import radiology_service as service
from src.clinical_order_models import (ClinicalOrder,ImagingOrderDetail,ImagingStudy,RadiologyReportEvent,RadiologyReportRevision,RadiologyStaffAssignment,RadiologyWorkflow,RadiologyWorkflowEvent)
from src.models import AuditLog,Base,Department,Encounter,Notification,User
from src.schemas.radiology import RadiologyReportCreate,RadiologyReportTransition,RadiologyTransition
NOW=datetime(2026,10,16,tzinfo=timezone.utc)
def denied(fn,status):
 with pytest.raises(HTTPException) as exc:fn()
 assert exc.value.status_code==status
def actor(role="RAD_STAFF"):return service.RadiologyActor(80,90,44,role)
def order(status="SIGNED"):return SimpleNamespace(id=51,patient_id=22,encounter_id=33,requested_by_user_id=11,requested_by_doctor_id=7,destination_department_id=44,order_type="IMAGING",order_code="XR-CHEST",display_name="Chest X-ray",priority="URGENT",status=status,signed_at=NOW,created_at=NOW)
class Q:
 def __init__(self,value=None,values=None):self.value=value;self.values=values or [];self.locked=False
 def join(self,*a,**k):return self
 def outerjoin(self,*a,**k):return self
 def filter(self,*a):return self
 def order_by(self,*a):return self
 def offset(self,*a):return self
 def limit(self,*a):return self
 def with_for_update(self):self.locked=True;return self
 def populate_existing(self):return self
 def first(self):return self.value
 def all(self):return self.values
class DB:
 def __init__(self,w=None,study=None,report=None):self.order=order();self.w=w;self.study=study;self.report=report;self.detail=SimpleNamespace(modality="XR",body_region="Chest",requested_procedure="Chest X-ray");self.added=[]
 def query(self,m):
  if m is ClinicalOrder:return Q(self.order)
  if m is RadiologyWorkflow:return Q(self.w)
  if m is ImagingOrderDetail:return Q(self.detail)
  if m is ImagingStudy:return Q(self.study,[self.study] if self.study else [])
  if m is RadiologyReportRevision:return Q(self.report,[self.report] if self.report else [])
  return Q(None,[])
 def get(self,m,k):
  if m is User and k==22:return SimpleNamespace(id=22,mrn="HMS-22",full_name="Patient")
  if m is Encounter and k==33:return SimpleNamespace(id=33,status="IN_PROGRESS")
 def add(self,x):
  self.added.append(x)
  if isinstance(x,RadiologyWorkflow):x.id=61;self.w=x
  if isinstance(x,ImagingStudy):x.id=71;self.study=x
  if isinstance(x,RadiologyReportRevision):x.id=81;self.report=x
 def flush(self):pass
def test_contract_is_dedicated_and_has_revision_history():
 from src.schema_registry import current_metadata
 assert ImagingOrderDetail.__table__.metadata is not Base.metadata
 assert "imaging_order_details" not in Base.metadata.tables
 assert {"patient_id","encounter_id","study_identifier"}<=set(ImagingStudy.__table__.columns.keys())
 assert {"previous_revision_id","amendment_reason"}<=set(RadiologyReportRevision.__table__.columns.keys())
 assert "radiology_workflows" in current_metadata().tables
def test_schema_rejects_spoofed_identity_and_requires_reasons_and_study_fields():
 with pytest.raises(ValidationError):RadiologyTransition(expected_version=0,status="REJECTED")
 with pytest.raises(ValidationError):RadiologyTransition(expected_version=2,status="SCHEDULED")
 with pytest.raises(ValidationError):RadiologyTransition(expected_version=3,status="ACQUISITION_IN_PROGRESS")
 with pytest.raises(ValidationError):RadiologyReportCreate(expected_workflow_version=5,study_id=71,findings="x",impression="y",radiologist_id=999)
 with pytest.raises(ValidationError):RadiologyReportTransition(expected_workflow_version=5,expected_report_version=1,status="REJECTED")
def test_storage_gate_fails_closed(monkeypatch):
 monkeypatch.setattr(service.orders,"require_order_schema",lambda d:None);monkeypatch.setattr(service,"inspect",lambda b:SimpleNamespace(has_table=lambda *a,**k:False))
 denied(lambda:service.require_schema(SimpleNamespace(get_bind=lambda:object())),503)
class ADB:
 def __init__(self,role="department_admin",assignment=True):self.user=SimpleNamespace(id=80,role=role,password_hash="x");self.a=SimpleNamespace(id=90,department_id=44,assignment_role="RAD_STAFF") if assignment else None
 def get(self,m,k):return self.user if m is User else None
 def query(self,m):return Q(self.a)
@pytest.mark.parametrize("role",["patient","doctor","admin","hospital_admin"])
def test_only_explicit_radiology_assignments_process_orders(role):denied(lambda:service.actor_for(ADB(role),SimpleNamespace(user_id=80)),403)
def test_workflow_records_study_from_server_order_relationships():
 db=DB();service.transition(db,actor(),51,RadiologyTransition(expected_version=0,status="ACCEPTED"));w=db.w
 service.transition(db,actor(),51,RadiologyTransition(expected_version=1,status="SCHEDULED",scheduled_at=NOW));service.transition(db,actor(),51,RadiologyTransition(expected_version=2,status="READY_FOR_IMAGING"));service.transition(db,actor(),51,RadiologyTransition(expected_version=3,status="ACQUISITION_IN_PROGRESS",study_identifier="ST-51"));service.transition(db,actor(),51,RadiologyTransition(expected_version=4,status="ACQUISITION_COMPLETED"));service.transition(db,actor(),51,RadiologyTransition(expected_version=5,status="INTERPRETATION_IN_PROGRESS"))
 assert db.study.patient_id==22 and db.study.encounter_id==33 and db.study.modality=="XR" and w.status=="INTERPRETATION_IN_PROGRESS"
 assert any(isinstance(x,RadiologyWorkflowEvent) for x in db.added);assert "ST-51" not in str(next(x for x in reversed(db.added) if isinstance(x,AuditLog)).details)
def test_report_draft_requires_radiologist_and_completed_related_study():
 w=SimpleNamespace(id=61,status="INTERPRETATION_IN_PROGRESS",version=6,department_id=44,last_reason=None);s=SimpleNamespace(id=71,status="ACQUISITION_COMPLETED",order_id=51,patient_id=22,encounter_id=33)
 data=RadiologyReportCreate(expected_workflow_version=6,study_id=71,findings="No focal opacity",impression="No acute disease")
 denied(lambda:service.create_report(DB(w,s),actor(),51,data),403)
 db=DB(w,s);service.create_report(db,actor("RADIOLOGIST"),51,data);r=next(x for x in db.added if isinstance(x,RadiologyReportRevision));assert r.authored_by_user_id==80 and r.status=="DRAFT"
def test_final_report_is_not_overwritten_and_amendment_requires_reason():
 prior=SimpleNamespace(id=81,status="FINALIZED",version=3,revision_number=1)
 w=SimpleNamespace(id=61,status="REPORT_FINALIZED",version=9,department_id=44,last_reason=None);s=SimpleNamespace(id=71,status="ACQUISITION_COMPLETED",order_id=51,patient_id=22,encounter_id=33)
 base=dict(expected_workflow_version=9,study_id=71,findings="Corrected",impression="Corrected")
 denied(lambda:service.create_report(DB(w,s,prior),actor("RADIOLOGIST"),51,RadiologyReportCreate(**base)),422)
 db=DB(w,s,prior);service.create_report(db,actor("RADIOLOGIST"),51,RadiologyReportCreate(**base,amendment_reason="Transcription correction"));new=next(x for x in db.added if isinstance(x,RadiologyReportRevision));assert new.revision_number==2 and new.previous_revision_id==81 and prior.status=="FINALIZED"
def test_report_verification_and_finalization_are_versioned_and_attributed():
 r=SimpleNamespace(id=81,order_id=51,status="DRAFT",version=1)
 w=SimpleNamespace(id=61,status="REPORT_DRAFT",version=7,department_id=44,last_reason=None)
 db=DB(w,report=r);service.transition_report(db,actor("RADIOLOGIST"),51,81,RadiologyReportTransition(expected_workflow_version=7,expected_report_version=1,status="VERIFIED"));assert r.status=="VERIFIED" and r.verified_by_user_id==80
 service.transition_report(db,actor("RAD_MANAGER"),51,81,RadiologyReportTransition(expected_workflow_version=8,expected_report_version=2,status="FINALIZED"));assert r.status=="FINALIZED" and r.finalized_by_user_id==80 and w.status=="REPORT_FINALIZED"
 assert any(isinstance(x,RadiologyReportEvent) for x in db.added)
 notices=[x for x in db.added if isinstance(x,Notification)]
 assert len(notices)==1 and notices[0].user_id==11

def test_cancelled_imaging_order_cannot_finalize_or_release_report(monkeypatch):
 r=SimpleNamespace(id=81,order_id=51,status="VERIFIED",version=2)
 db=DB(SimpleNamespace(id=61,status="REPORT_VERIFIED",version=8,department_id=44),report=r)
 db.order.status="CANCELLED"
 denied(lambda:service.transition_report(db,actor("RADIOLOGIST"),51,81,RadiologyReportTransition(
  expected_workflow_version=8,expected_report_version=2,status="FINALIZED")),409)
 monkeypatch.setattr(service.orders,"readable",lambda *_:db.order)
 denied(lambda:service.released_report(db,SimpleNamespace(role="patient",user_id=22),51),404)
 assert r.status=="VERIFIED" and not any(isinstance(x,Notification) for x in db.added)

def test_cancelled_imaging_order_does_not_advertise_workflow_or_report_actions():
 report=RadiologyReportRevision(id=81,order_id=51,status="DRAFT",revision_number=1,version=1)
 db=DB(report=report)
 db.order.status="CANCELLED"
 view=service.projection(db,actor("RADIOLOGIST"),db.order)
 assert view["radiology_status"]=="ORDER_CANCELLED"
 assert view["allowed_actions"]==[] and view["reports"][0]["allowed_actions"]==[]

def test_released_imaging_reader_scopes_final_revisions_and_patient_projection(monkeypatch):
 older=SimpleNamespace(revision_number=1,findings="Earlier finding",impression="Earlier impression",finalized_at=NOW)
 latest=SimpleNamespace(revision_number=2,findings="Corrected finding",impression="Corrected impression",finalized_at=NOW)
 db=DB();db.query=lambda _model:Q(values=[latest,older])
 monkeypatch.setattr(service.orders,"readable",lambda *_:db.order)
 patient=service.released_report(db,SimpleNamespace(role="patient",user_id=22),51)
 assert patient["report"]["revision_number"]==2 and "revision_history" not in patient
 clinician=service.released_report(db,SimpleNamespace(role="doctor",user_id=11),51)
 assert [row["revision_number"] for row in clinician["revision_history"]]==[2,1]
 assert all("authored_by_user_id" not in row for row in clinician["revision_history"])
def test_routes_are_registered_and_storage_gated():
 from src.api import app
 from src.routers.radiology_router import router
 paths={(m,r.path) for r in router.routes for m in r.methods if m in {"GET","POST"}}
 assert len(paths)==7 and ("GET","/radiology/orders/{order_id}/released-report") in paths
 assert len([r for r in app.routes if getattr(r,"original_router",None)is router])==1
