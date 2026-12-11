from fastapi import APIRouter, Depends, HTTPException, Request, Header
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Annotated, List, Optional

from src.database import get_db
from src.models import Appointment, Doctor, Department, User, Notification, AuditLog
from src.auth import get_current_user
from src.security.rate_limiter import rate_limit
from src.encounter_service import refuse_linked_appointment_change
from src.config.scheduling import hospital_today
from src.appointment_service import APPOINTMENT_TRANSITIONS, SchedulingError, book, reschedule
from src.clinical_chat.clinical_actions import cancel_patient_appointment
from src.encounter_models import Encounter

class AppointmentRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()
        async def handle(request):
            no_store = (request.headers.get("Idempotency-Key") is not None
                        or request.url.path.startswith("/appointments/operations/"))
            try:
                response = await handler(request)
            except HTTPException as exc:
                if no_store:
                    exc.headers = {**(exc.headers or {}), "Cache-Control": "no-store"}
                raise
            except RequestValidationError as exc:
                if not no_store:
                    raise
                response = await request_validation_exception_handler(request, exc)
            if no_store:
                response.headers["Cache-Control"] = "no-store"
            return response
        return handle


router = APIRouter(prefix="/appointments", tags=["Appointments"], route_class=AppointmentRoute)

ALLOWED_APPOINTMENT_STATUSES = {"REQUESTED", "CONFIRMED", "REJECTED", "CANCELLED", "COMPLETED", "NO_SHOW"}
class AppointmentCreate(BaseModel):
    doctor_id: int
    department_id: Optional[int] = None
    appointment_date: str # ISO format string e.g. "2026-08-15 10:00:00"
    time_slot: str
    reason: Optional[str] = None

class AppointmentStatusUpdate(BaseModel):
    status: str # CONFIRMED, REJECTED, CANCELLED, COMPLETED
    notes: Optional[str] = None

class AppointmentReschedule(BaseModel):
    appointment_date: str
    time_slot: str


def _patient_appointment_actor(current_user):
    if current_user.role not in {"patient", "user"}:
        raise HTTPException(status_code=403, detail={"code": "PATIENT_REQUIRED", "message": "A patient account is required."})
    return current_user.user_id


def _appointment_state(app):
    return {"id": app.id, "doctor_id": app.doctor_id,
            "appointment_date": app.appointment_date.strftime("%Y-%m-%d %H:%M"),
            "time_slot": app.time_slot, "status": app.status}


def _appointment_error(exc):
    return HTTPException(status_code=exc.status_code,
                         detail={"code": exc.code, "message": exc.message})


def _cancel_mutation(db, patient_id, appointment_id):
    result = cancel_patient_appointment(db, patient_id, appointment_id)
    if not result["success"]:
        code = result["error"]
        if code == "NOT_AUTHORIZED":
            code = "NOT_FOUND"
        status = 404 if code == "NOT_FOUND" else 409
        raise HTTPException(status_code=status, detail={"code": code, "message":
                            "Appointment not found." if status == 404 else result["message"]})
    app = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    db.add(AuditLog(user_id=patient_id, action="appointment_cancelled",
                    details={"appointment_id": appointment_id}))
    return _appointment_state(app)


def _reschedule_mutation(db, patient_id, appointment_id, data):
    try:
        app = reschedule(db, patient_id=patient_id, appointment_id=appointment_id,
                         target_date=data.appointment_date, slot=data.time_slot)
        return _appointment_state(app)
    except SchedulingError as exc:
        if exc.code == "NOT_AUTHORIZED":
            raise HTTPException(status_code=404, detail={"code": "NOT_FOUND", "message":
                                "Appointment not found."}) from exc
        raise _appointment_error(exc) from exc
    except HTTPException as exc:
        if exc.status_code == 409:
            raise HTTPException(status_code=409, detail={"code": "VISIT_WORKFLOW_REQUIRED",
                                                        "message": exc.detail}) from exc
        raise


def _direct_mutation(db, actor, appointment_id, operation_type, key, payload, mutate):
    if key is not None:
        from src.appointment_operations import execute_keyed, NO_STORE
        body, status, replayed = execute_keyed(
            db, actor_id=actor, operation_type=operation_type, key_value=key,
            appointment_id=appointment_id, payload=payload, mutate=mutate)
        return JSONResponse(body, status_code=status,
                            headers={**NO_STORE, "Idempotency-Replayed": str(replayed).lower()})
    try:
        result = mutate()
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise


@router.post("/{appointment_id}/cancel")
def cancel_appointment(appointment_id: int, db: Session = Depends(get_db),
                       current_user=Depends(get_current_user),
                       idempotency_key: Annotated[Optional[str], Header(alias="Idempotency-Key")] = None):
    patient_id = _patient_appointment_actor(current_user)
    return _direct_mutation(db, patient_id, appointment_id, "appointment_cancel", idempotency_key, {},
                            lambda: _cancel_mutation(db, patient_id, appointment_id))


@router.post("/{appointment_id}/reschedule")
def reschedule_appointment(appointment_id: int, data: AppointmentReschedule,
                           db: Session = Depends(get_db), current_user=Depends(get_current_user),
                           idempotency_key: Annotated[Optional[str], Header(alias="Idempotency-Key")] = None):
    patient_id = _patient_appointment_actor(current_user)
    return _direct_mutation(db, patient_id, appointment_id, "appointment_reschedule", idempotency_key,
                            data.model_dump(), lambda: _reschedule_mutation(db, patient_id, appointment_id, data))


@router.get("/operations/{operation_type}/{key}")
def get_appointment_operation(operation_type: str, key: str,
                              db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    from src.appointment_operations import reconcile, NO_STORE
    patient_id = _patient_appointment_actor(current_user)
    result = reconcile(db, actor_id=patient_id, operation_type=operation_type, key_value=key)
    if result is None:
        return JSONResponse({"detail": {"code": "OPERATION_IN_PROGRESS",
                                        "message": "Operation is still being resolved."}},
                            status_code=202, headers={**NO_STORE, "Retry-After": "2"})
    return JSONResponse(result, headers=NO_STORE)

@router.post("")
def book_appointment(
    data: AppointmentCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _limiter: None = Depends(rate_limit(max_requests=15, window_seconds=60, prefix="book_app"))
):
    try:
        new_app = book(db, patient_id=current_user.user_id, doctor_id=data.doctor_id,
                       department_id=data.department_id, target_date=data.appointment_date,
                       slot=data.time_slot, reason=data.reason)
        appointment_id = new_app.id
        db.commit()
        return {"message": "Appointment requested successfully", "appointment_id": appointment_id}
    except SchedulingError as exc:
        db.rollback()
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except Exception:
        db.rollback()
        raise

@router.get("/my")
def get_patient_appointments(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    appointments = db.query(Appointment).filter(Appointment.patient_id == current_user.user_id).order_by(Appointment.appointment_date.desc()).all()
    result = []
    for app in appointments:
        doc = db.query(Doctor).filter(Doctor.id == app.doctor_id).first()
        doc_user = db.query(User).filter(User.id == doc.user_id).first() if doc else None
        dept = db.query(Department).filter(Department.id == app.department_id).first()
        linked_visit = db.query(Encounter.id).filter(Encounter.appointment_id == app.id).first() is not None
        eligible = app.status in {"REQUESTED", "CONFIRMED"} and not linked_visit
        result.append({
            "id": app.id,
            "doctor_id": app.doctor_id,
            "doctor_name": doc_user.full_name if doc_user else "Doctor",
            "specialization": doc.specialization if doc else "",
            "department_name": dept.name if dept else "General",
            "appointment_date": app.appointment_date.strftime("%Y-%m-%d %H:%M"),
            "time_slot": app.time_slot,
            "reason": app.reason,
            "status": app.status,
            "notes": app.notes,
            "can_cancel": eligible,
            "can_reschedule": eligible,
            "eligibility_reason": ("VISIT_WORKFLOW_REQUIRED" if linked_visit else
                                   "INVALID_STATE" if not eligible else None)
        })
    return result

@router.get("/doctor")
def get_doctor_appointments(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.user_id).first()
    if not doctor and current_user.role not in ['admin', 'hospital_admin']:
        raise HTTPException(status_code=403, detail="Doctor profile required")

    query = db.query(Appointment)
    if doctor:
        query = query.filter(Appointment.doctor_id == doctor.id)

    appointments = query.order_by(Appointment.appointment_date.desc()).all()
    result = []
    for app in appointments:
        patient = db.query(User).filter(User.id == app.patient_id).first()
        result.append({
            "id": app.id,
            "patient_id": app.patient_id,
            "patient_name": patient.full_name if patient else "Patient",
            "patient_email": patient.email if patient else "",
            "patient_mobile": patient.mobile_no if patient else "",
            "appointment_date": app.appointment_date.strftime("%Y-%m-%d %H:%M"),
            "time_slot": app.time_slot,
            "reason": app.reason,
            "status": app.status,
            "notes": app.notes
        })
    return result

@router.get("/doctor/{doctor_id}/availability")
def get_appointment_availability(
    doctor_id: int,
    date_str: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    from datetime import datetime as dt_datetime, timedelta
    from src.clinical_chat.clinical_actions import check_appointment_availability

    target_date = hospital_today() + timedelta(days=1)
    if date_str:
        try:
            target_date = dt_datetime.strptime(date_str, "%Y-%m-%d").date()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid date format. Expected YYYY-MM-DD.")

    return check_appointment_availability(db, doctor_id, target_date)


@router.put("/{appointment_id}/status")
def update_appointment_status(appointment_id: int, update: AppointmentStatusUpdate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    status_clean = (update.status or "").strip().upper()
    if status_clean not in ALLOWED_APPOINTMENT_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid appointment status. Allowed: {', '.join(sorted(ALLOWED_APPOINTMENT_STATUSES))}")

    app = db.query(Appointment).filter(Appointment.id == appointment_id).with_for_update().populate_existing().first()
    if not app:
        raise HTTPException(status_code=404, detail="Appointment not found")

    user_role = (current_user.role or "").lower()
    if user_role in ['patient', 'user']:
        if app.patient_id != current_user.user_id:
            raise HTTPException(status_code=403, detail="Not authorized to update this appointment")
        if status_clean != "CANCELLED":
            raise HTTPException(status_code=400, detail="Patients may only cancel appointments")
    elif user_role in ['doctor', 'emergency_doctor']:
        doc = db.query(Doctor).filter(Doctor.user_id == current_user.user_id).first()
        if not doc or doc.status != "Active" or app.doctor_id != doc.id:
            raise HTTPException(status_code=403, detail="Doctor not assigned to this appointment")
    elif user_role not in ['admin', 'hospital_admin']:
        raise HTTPException(status_code=403, detail="Not authorized")

    if status_clean == "COMPLETED":
        raise HTTPException(status_code=409, detail="Complete the linked encounter workflow first")
    refuse_linked_appointment_change(db, app.id)
    previous_status = app.status
    if status_clean not in APPOINTMENT_TRANSITIONS.get(previous_status, set()):
        raise HTTPException(status_code=409, detail="Appointment status transition is not allowed")
    app.status = status_clean
    if update.notes:
        app.notes = update.notes

    # Notify doctor if patient cancelled, or patient if doctor updated
    if user_role in ['patient', 'user']:
        doc = db.query(Doctor).filter(Doctor.id == app.doctor_id).first()
        if doc and doc.user_id:
            notif = Notification(
                user_id=doc.user_id,
                title="Appointment Cancelled by Patient",
                message=f"Appointment #{app.id} on {app.appointment_date.strftime('%Y-%m-%d')} has been cancelled by the patient.",
                type="APPOINTMENT"
            )
            db.add(notif)
    else:
        notif = Notification(
            user_id=app.patient_id,
            title=f"Appointment {update.status.title()}",
            message=f"Your appointment status has been updated to {update.status}.",
            type="APPOINTMENT"
        )
        db.add(notif)

    db.add(AuditLog(user_id=current_user.user_id, action="appointment_status_changed",
                    details={"appointment_id": app.id, "from_status": previous_status, "to_status": status_clean}))
    db.commit()
    return {"message": f"Appointment status updated to {update.status}"}
