from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime
import logging

from src.database import get_db
from src.models import EmergencyRequest, Doctor, User, Notification, AuditLog
from src.auth import get_current_user, get_current_doctor
from src.security.rate_limiter import rate_limit

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/emergency", tags=["Emergency System"])

ALLOWED_SEVERITIES = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
ALLOWED_STATUSES = {"ACKNOWLEDGED", "ASSIGNED", "IN_REVIEW", "IN_TREATMENT", "RESOLVED", "CANCELLED"}
STATUS_TRANSITIONS = {
    "REQUESTED": {"ACKNOWLEDGED", "ASSIGNED", "CANCELLED"},
    "ACKNOWLEDGED": {"ASSIGNED", "IN_REVIEW", "CANCELLED"},
    "ASSIGNED": {"IN_REVIEW", "CANCELLED"},
    "IN_REVIEW": {"IN_TREATMENT", "CANCELLED"},
    "IN_TREATMENT": {"RESOLVED", "CANCELLED"},
    "RESOLVED": set(), "CANCELLED": set(),
}


def _patient_actor(current_user):
    if current_user.role not in {"patient", "user"}:
        raise HTTPException(status_code=403, detail="Patient account required")


def _queue_scope(db, current_user):
    if current_user.role in {"admin", "hospital_admin", "emergency_doctor"}:
        return None
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.user_id,
                                     Doctor.status == "Active").first()
    if current_user.role != "doctor" or doctor is None:
        raise HTTPException(status_code=403, detail="Active clinician profile required")
    return doctor.id

class EmergencyCreate(BaseModel):
    severity: str # Patient-reported urgency, not a clinical priority assessment.
    symptoms: Optional[str] = None
    location: Optional[str] = None
    contact_phone: Optional[str] = None

class EmergencyStatusUpdate(BaseModel):
    status: str # ACKNOWLEDGED, ASSIGNED, IN_REVIEW, IN_TREATMENT, RESOLVED, CANCELLED
    doctor_id: Optional[int] = None

@router.post("/request")
def trigger_emergency(
    data: EmergencyCreate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user),
    _limiter: None = Depends(rate_limit(max_requests=5, window_seconds=300, prefix="emergency_req"))
):
    _patient_actor(current_user)
    severity_clean = (data.severity or "").strip().upper()
    if severity_clean not in ALLOWED_SEVERITIES:
        raise HTTPException(status_code=400, detail=f"Invalid severity level. Allowed: {', '.join(sorted(ALLOWED_SEVERITIES))}")

    user = db.query(User).filter(User.id == current_user.user_id).first()
    
    emergency = EmergencyRequest(
        patient_id=current_user.user_id,
        severity=severity_clean,
        status="REQUESTED",
        symptoms=(data.symptoms or "").strip()[:500],
        location=(data.location or "").strip()[:255],
        contact_phone=(data.contact_phone or (user.mobile_no if user else ""))[:30]
    )
    if not emergency.symptoms:
        raise HTTPException(status_code=422, detail="Symptoms are required")
    db.add(emergency)
    
    # Notify emergency doctors & admins
    emergency_docs = db.query(Doctor).join(User, Doctor.user_id == User.id).filter(
        Doctor.status == "Active", User.role == "emergency_doctor").all()
    for doc in emergency_docs:
        db.add(Notification(
            user_id=doc.user_id,
            title="🔴 EMERGENCY ALERT TRIGGERED",
            message="A patient emergency request is awaiting clinical review.",
            type="EMERGENCY"
        ))

    try:
        db.flush()
        emergency_id = emergency.id
        db.add(AuditLog(user_id=current_user.user_id, action="emergency_requested",
                        details={"emergency_id": emergency_id}))
        db.commit()
    except Exception:
        db.rollback()
        raise
    logger.info("Emergency request submitted")
    return {"message": "Emergency request submitted for review.", "emergency_id": emergency_id, "status": "REQUESTED"}

@router.get("/my")
def get_my_emergencies(db: Session = Depends(get_db), current_user = Depends(get_current_user)):
    """Allows patient to view only their own emergency history."""
    _patient_actor(current_user)
    requests = db.query(EmergencyRequest).filter(
        EmergencyRequest.patient_id == current_user.user_id
    ).order_by(EmergencyRequest.created_at.desc()).limit(50).all()
    
    return [
        {
            "id": r.id,
            "severity": r.severity,
            "status": r.status,
            "symptoms": r.symptoms,
            "location": r.location,
            "created_at": r.created_at.strftime("%Y-%m-%d %H:%M:%S") if r.created_at else ""
        }
        for r in requests
    ]

@router.get("/queue")
def get_emergency_queue(db: Session = Depends(get_db), current_user = Depends(get_current_doctor)):
    """Hospital leaders/emergency clinicians see the queue; other doctors see assigned rows."""
    doctor_id = _queue_scope(db, current_user)
    query = db.query(EmergencyRequest).filter(
        EmergencyRequest.status.notin_(("RESOLVED", "CANCELLED")))
    if doctor_id is not None:
        query = query.filter(EmergencyRequest.assigned_doctor_id == doctor_id)
    requests = query.order_by(EmergencyRequest.created_at.desc()).all()
    result = []
    for r in requests:
        patient = db.query(User).filter(User.id == r.patient_id).first()
        doc = db.query(Doctor).filter(Doctor.id == r.assigned_doctor_id).first() if r.assigned_doctor_id else None
        doc_user = db.query(User).filter(User.id == doc.user_id).first() if doc else None

        result.append({
            "id": r.id,
            "patient_id": r.patient_id,
            "patient_name": patient.full_name if patient else "Patient",
            "patient_mobile": patient.mobile_no if patient else "",
            "patient_blood_group": patient.blood_group if patient else "",
            "severity": r.severity,
            "status": r.status,
            "symptoms": r.symptoms,
            "location": r.location,
            "assigned_doctor": doc_user.full_name if doc_user else "Unassigned",
            "assigned_doctor_id": r.assigned_doctor_id,
            "created_at": r.created_at.strftime("%Y-%m-%d %H:%M:%S") if r.created_at else ""
        })
    return result


@router.get("/clinicians")
def get_emergency_clinicians(db: Session = Depends(get_db), current_user = Depends(get_current_doctor)):
    if current_user.role not in {"admin", "hospital_admin", "emergency_doctor"}:
        raise HTTPException(status_code=403, detail="Emergency assignment authorization required")
    rows = db.query(Doctor).join(User, Doctor.user_id == User.id).filter(
        Doctor.status == "Active", User.role == "emergency_doctor",
        User.password_hash.is_not(None)).all()
    return [{"id": doctor.id, "full_name": doctor.user.full_name} for doctor in rows]

@router.put("/{emergency_id}/status")
def update_emergency_status(
    emergency_id: int,
    update: EmergencyStatusUpdate,
    db: Session = Depends(get_db),
    current_user = Depends(get_current_doctor)
):
    """Restricted to clinicians and administrators."""
    status_clean = (update.status or "").strip().upper()
    if status_clean not in ALLOWED_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid emergency status. Allowed: {', '.join(sorted(ALLOWED_STATUSES))}")

    actor_doctor_id = _queue_scope(db, current_user)
    req = db.query(EmergencyRequest).filter(EmergencyRequest.id == emergency_id).with_for_update().populate_existing().first()
    if not req:
        raise HTTPException(status_code=404, detail="Emergency request not found")
    if actor_doctor_id is not None and req.assigned_doctor_id != actor_doctor_id:
        raise HTTPException(status_code=403, detail="Emergency request is not assigned to this clinician")
    if status_clean not in STATUS_TRANSITIONS.get(req.status, set()):
        raise HTTPException(status_code=409, detail="Emergency status transition is not allowed")
    if status_clean == "ASSIGNED" and update.doctor_id is None:
        raise HTTPException(status_code=422, detail="An active emergency clinician must be assigned")
    if update.doctor_id is not None:
        target = db.query(Doctor).join(User, Doctor.user_id == User.id).filter(
            Doctor.id == update.doctor_id, Doctor.status == "Active",
            User.role == "emergency_doctor", User.password_hash.is_not(None)).first()
        if target is None:
            raise HTTPException(status_code=422, detail="Active emergency clinician required")
        if actor_doctor_id is not None and update.doctor_id != actor_doctor_id:
            raise HTTPException(status_code=403, detail="Cannot reassign another clinician")

    req.status = status_clean
    if update.doctor_id is not None:
        req.assigned_doctor_id = update.doctor_id
    if status_clean == "RESOLVED":
        req.resolved_at = datetime.now()

    # Notify patient
    db.add(Notification(
        user_id=req.patient_id,
        title="Emergency Request Status Update",
        message=f"Your emergency request status is now: {status_clean}.",
        type="EMERGENCY"
    ))

    db.add(AuditLog(user_id=current_user.user_id, action="emergency_status_changed",
                    details={"emergency_id": req.id, "to_status": status_clean,
                             "assigned_doctor_id": req.assigned_doctor_id}))
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"message": f"Emergency status updated to {status_clean}", "status": status_clean,
            "emergency_id": req.id}
