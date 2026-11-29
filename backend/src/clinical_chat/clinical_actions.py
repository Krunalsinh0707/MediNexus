import logging
from typing import Dict, Any, List, Optional
from datetime import datetime, date, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import desc, func
from fastapi import HTTPException
from src.encounter_service import refuse_linked_appointment_change
from src.config.scheduling import hospital_today, hospital_zone
from src.appointment_service import (
    APPOINTMENT_TRANSITIONS, SchedulingError, availability as appointment_availability,
    book as book_slot, reschedule as reschedule_slot,
)

from src.models import (
    User, Doctor, Department, Appointment,
    MedicalReport, DoctorReview, ReportExtraction, AIAnalysis,
    ReportReviewRequest, Notification, PatientReport, CbcReport,
    ClinicalConversation
)
from src.clinical_chat.audit_service import audit_service

logger = logging.getLogger(__name__)

def list_patient_reports(db: Session, patient_id: int) -> Dict[str, Any]:
    """
    Retrieves all medical reports owned by the authenticated patient.
    Enforces strict patient ownership.
    """
    try:
        reports = (
            db.query(MedicalReport)
            .filter(MedicalReport.patient_id == patient_id)
            .order_by(MedicalReport.report_date.desc(), MedicalReport.id.desc())
            .all()
        )

        formatted_reports = []
        for r in reports:
            doc = db.query(Doctor).filter(Doctor.id == r.doctor_id).first() if r.doctor_id else None
            doc_name = f"Dr. {doc.user.full_name}" if doc and doc.user else None
            dept = db.query(Department).filter(Department.id == r.department_id).first() if r.department_id else None
            dept_name = dept.name if dept else None

            review = db.query(DoctorReview).filter(DoctorReview.report_id == r.id).first()
            pending_review = db.query(ReportReviewRequest).filter(
                ReportReviewRequest.report_id == r.id,
                ReportReviewRequest.status == "PENDING"
            ).first()

            formatted_reports.append({
                "id": r.id,
                "title": r.report_title,
                "type": r.report_type or "Diagnostic Report",
                "date": r.report_date.strftime("%Y-%m-%d") if r.report_date else (r.created_at.strftime("%Y-%m-%d") if r.created_at else None),
                "status": r.status,
                "doctor_id": r.doctor_id,
                "doctor_name": doc_name,
                "department_id": r.department_id,
                "department_name": dept_name,
                "has_review": review is not None,
                "review_status": review.review_status if review else None,
                "is_pending_review": pending_review is not None
            })

        return {
            "success": True,
            "reports": formatted_reports,
            "count": len(formatted_reports)
        }
    except Exception:
        logger.exception("Error listing reports for patient %s", patient_id)
        raise


def get_patient_report(db: Session, patient_id: int, report_id: int) -> Dict[str, Any]:
    """
    Retrieves full details of a specific report owned by the patient.
    Strictly verifies ownership: patient_id == report.patient_id.
    """
    try:
        report = db.query(MedicalReport).filter(MedicalReport.id == report_id).first()
        if not report:
            return {
                "success": False,
                "error": "NOT_FOUND",
                "message": "Report not found."
            }

        if report.patient_id != patient_id:
            logger.warning(f"Patient {patient_id} attempted unauthorized access to report {report_id}")
            return {
                "success": False,
                "error": "NOT_AUTHORIZED",
                "message": "You are not authorized to access this report."
            }

        doc = db.query(Doctor).filter(Doctor.id == report.doctor_id).first() if report.doctor_id else None
        doc_name = f"Dr. {doc.user.full_name}" if doc and doc.user else None
        dept = db.query(Department).filter(Department.id == report.department_id).first() if report.department_id else None

        ext = db.query(ReportExtraction).filter(ReportExtraction.report_id == report.id).first()
        ai = db.query(AIAnalysis).filter(AIAnalysis.report_id == report.id).first()
        review = db.query(DoctorReview).filter(DoctorReview.report_id == report.id).first()

        return {
            "success": True,
            "report": {
                "id": report.id,
                "title": report.report_title,
                "type": report.report_type,
                "date": report.report_date.strftime("%Y-%m-%d") if report.report_date else None,
                "status": report.status,
                "doctor_id": report.doctor_id,
                "doctor_name": doc_name,
                "department_id": report.department_id,
                "department_name": dept.name if dept else None,
                "extracted_parameters": ext.extracted_json if ext else {},
                "ai_summary": ai.explanation if ai else None,
                "ai_prediction": ai.prediction if ai else None,
                "ai_risk": ai.risk_level if ai else None,
                "doctor_notes": review.clinical_notes if review else None,
                "doctor_assessment": review.final_assessment if review else None,
                "reviewed_at": review.reviewed_at.strftime("%Y-%m-%d %H:%M") if review and review.reviewed_at else None
            }
        }
    except Exception:
        logger.exception("Error fetching report %s for patient %s", report_id, patient_id)
        raise


def get_latest_patient_report(db: Session, patient_id: int) -> Dict[str, Any]:
    """
    Finds the latest medical report for the authenticated patient.
    Checks MedicalReport first; if none, checks legacy CbcReport/PatientReport.
    """
    try:
        report = (
            db.query(MedicalReport)
            .filter(MedicalReport.patient_id == patient_id)
            .order_by(MedicalReport.report_date.desc(), MedicalReport.id.desc())
            .first()
        )
        if report:
            return get_patient_report(db, patient_id, report.id)

        # Fallback check for legacy CbcReport
        cbc = (
            db.query(CbcReport)
            .filter(CbcReport.user_id == patient_id)
            .order_by(CbcReport.created_at.desc())
            .first()
        )
        if cbc:
            return {
                "success": True,
                "report": {
                    "id": cbc.id,
                    "title": "Complete Blood Count (CBC) Report",
                    "type": "CBC Blood Test",
                    "date": cbc.created_at.strftime("%Y-%m-%d") if cbc.created_at else None,
                    "status": "COMPLETED",
                    "doctor_name": "Hospital Medical Staff",
                    "extracted_parameters": {
                        "hemoglobin": cbc.hemoglobin,
                        "wbc": cbc.wbc_count,
                        "rbc": cbc.rbc_count,
                        "platelets": cbc.platelet_count
                    }
                }
            }

        return {
            "success": True,
            "report": None,
            "message": "No medical reports found on file for your account."
        }
    except Exception:
        logger.exception("Error getting latest report for patient %s", patient_id)
        raise


def create_report_review_request(
    db: Session,
    patient_id: int,
    report_id: int,
    doctor_id: Optional[int] = None,
    notes: Optional[str] = None
) -> Dict[str, Any]:
    """
    Initiates a formal report review request from the patient to a designated doctor.
    - Validates ownership of the report.
    - Validates target doctor exists, is Active, and is authorized.
    - Prevents duplicate pending review requests.
    - Creates ReportReviewRequest record.
    - Notifies the doctor in-app.
    """
    try:
        # 1. Validate report ownership
        report = db.query(MedicalReport).filter(MedicalReport.id == report_id).with_for_update().populate_existing().first()
        if not report:
            return {
                "success": False,
                "error": "REPORT_NOT_FOUND",
                "message": f"Medical report #{report_id} was not found."
            }

        if report.patient_id != patient_id:
            logger.warning(f"Patient {patient_id} tried to request review for report {report_id} owned by {report.patient_id}")
            return {
                "success": False,
                "error": "NOT_AUTHORIZED",
                "message": "You can only submit reports that belong to your account."
            }

        if db.query(DoctorReview.id).filter(DoctorReview.report_id == report.id).first():
            return {
                "success": False,
                "error": "ALREADY_REVIEWED",
                "message": "This report already has a signed review; revisions need a separate clinical workflow."
            }

        # 2. Determine target doctor
        target_doctor_id = doctor_id or report.doctor_id
        if not target_doctor_id:
            # Cannot route silently: require doctor assignment or patient selection
            return {
                "success": False,
                "error": "NO_DOCTOR_ASSIGNED",
                "message": "This report does not have an assigned physician. Please select a doctor or department to route your review request."
            }

        doctor = db.query(Doctor).join(User, User.id == Doctor.user_id).filter(
            Doctor.id == target_doctor_id, Doctor.status == "Active",
            User.role.in_(("doctor", "emergency_doctor")), User.password_hash.is_not(None),
        ).first()
        if not doctor:
            return {
                "success": False,
                "error": "DOCTOR_UNAVAILABLE",
                "message": "The requested physician must have an active profile and account."
            }

        # 3. Check for existing pending review request
        existing_req = db.query(ReportReviewRequest).filter(
            ReportReviewRequest.report_id == report.id,
            ReportReviewRequest.status.in_(("PENDING", "IN_REVIEW"))
        ).first()

        if existing_req:
            return {
                "success": True,
                "already_pending": True,
                "request_id": existing_req.id,
                "message": f"Report '{report.report_title}' already has an active review request."
            }

        # 4. Create new ReportReviewRequest
        new_req = ReportReviewRequest(
            report_id=report.id,
            patient_id=patient_id,
            doctor_id=doctor.id,
            status="PENDING",
            notes=notes
        )
        db.add(new_req)

        # Update report assigned doctor if not already set
        if not report.doctor_id:
            report.doctor_id = doctor.id
        if not report.department_id and doctor.department_id:
            report.department_id = doctor.department_id

        patient = db.query(User).filter(User.id == patient_id).first()
        patient_name = patient.full_name if patient else "A patient"

        # 5. Create notification for doctor
        notif = Notification(
            user_id=doctor.user_id,
            title="New Report Review Request",
            message=f"{patient_name} submitted report '{report.report_title}' for clinical review.",
            type="REPORT"
        )
        db.add(notif)
        db.flush()

        doc_name = f"Dr. {doctor.user.full_name}" if doctor.user else "your physician"
        return {
            "success": True,
            "request_id": new_req.id,
            "report_id": report.id,
            "report_title": report.report_title,
            "doctor_id": doctor.id,
            "doctor_name": doc_name,
            "status": "PENDING",
            "message": f"Report '{report.report_title}' has been successfully submitted to {doc_name} for clinical review."
        }
    except Exception:
        logger.exception("Error submitting report %s for review", report_id)
        raise


def list_patient_appointments(db: Session, patient_id: int) -> Dict[str, Any]:
    """
    Retrieves all appointments for the authenticated patient with real doctor/department names.
    """
    try:
        appointments = (
            db.query(Appointment)
            .filter(Appointment.patient_id == patient_id)
            .order_by(Appointment.appointment_date.asc(), Appointment.id.asc())
            .all()
        )

        results = []
        for app in appointments:
            doc = db.query(Doctor).filter(Doctor.id == app.doctor_id).first()
            doc_name = f"Dr. {doc.user.full_name}" if doc and doc.user else "Physician"
            dept = db.query(Department).filter(Department.id == app.department_id).first()
            dept_name = dept.name if dept else (doc.department.name if doc and doc.department else "General")

            results.append({
                "id": app.id,
                "doctor_id": app.doctor_id,
                "doctor_name": doc_name,
                "specialization": doc.specialization if doc else "",
                "department_name": dept_name,
                "appointment_date": app.appointment_date.strftime("%Y-%m-%d"),
                "time_slot": app.time_slot,
                "status": app.status,
                "reason": app.reason,
                "is_upcoming": app.status in ["REQUESTED", "CONFIRMED"] and app.appointment_date.date() >= hospital_today()
            })

        return {
            "success": True,
            "appointments": results,
            "count": len(results)
        }
    except Exception:
        logger.exception("Error listing appointments for patient %s", patient_id)
        raise


def check_appointment_availability(
    db: Session,
    doctor_id: int,
    target_date: date,
    *,
    hospital_timezone: str | None = None,
) -> Dict[str, Any]:
    """Return live availability using the shared canonical scheduling rules."""
    timezone_name = hospital_zone(hospital_timezone).key
    hospital_date = hospital_today(hospital_timezone).isoformat()
    try:
        return appointment_availability(db, doctor_id, target_date,
                                        hospital_timezone=hospital_timezone)
    except SchedulingError as exc:
        return {"success": False, "timezone": timezone_name, "hospital_date": hospital_date,
                "error": exc.code, "message": exc.message}
    except Exception:
        logger.exception("Appointment availability failed for doctor %s", doctor_id)
        raise


def create_appointment_request(
    db: Session,
    patient_id: int,
    doctor_id: int,
    appointment_date: date,
    time_slot: str,
    reason: Optional[str] = None
) -> Dict[str, Any]:
    """
    Creates an appointment request for the authenticated patient after verifying real slot availability.
    """
    try:
        new_app = book_slot(db, patient_id=patient_id, doctor_id=doctor_id,
                            target_date=appointment_date, slot=time_slot,
                            reason=reason or "Consultation booked via HealthBot")
        doctor = new_app.doctor
        doc_name = f"Dr. {doctor.user.full_name}" if doctor and doctor.user else "Physician"

        return {
            "success": True,
            "appointment_id": new_app.id,
            "doctor_id": doctor.id,
            "doctor_name": doc_name,
            "date": new_app.appointment_date.date().isoformat(),
            "time_slot": new_app.time_slot,
            "status": "REQUESTED",
            "message": f"Appointment request successfully created with {doc_name} for {new_app.appointment_date.date().isoformat()} at {new_app.time_slot}."
        }
    except SchedulingError as exc:
        return {"success": False, "error": exc.code, "message": exc.message}
    except Exception:
        logger.exception("Error booking appointment for patient %s with doctor %s", patient_id, doctor_id)
        raise


def cancel_patient_appointment(
    db: Session,
    patient_id: int,
    appointment_id: int
) -> Dict[str, Any]:
    """
    Cancels an appointment owned by the authenticated patient.
    Strictly verifies patient ownership and status transition rules.
    """
    try:
        app = db.query(Appointment).filter(Appointment.id == appointment_id).with_for_update().populate_existing().first()
        if not app:
            return {
                "success": False,
                "error": "NOT_FOUND",
                "message": f"Appointment #{appointment_id} not found."
            }

        if app.patient_id != patient_id:
            logger.warning(f"Patient {patient_id} attempted to cancel appointment {appointment_id} owned by {app.patient_id}")
            return {
                "success": False,
                "error": "NOT_AUTHORIZED",
                "message": "You are not authorized to cancel this appointment."
            }

        if "CANCELLED" not in APPOINTMENT_TRANSITIONS.get(app.status, set()):
            return {
                "success": False,
                "error": "INVALID_STATE",
                "message": "This appointment cannot be cancelled from its current status."
            }

        refuse_linked_appointment_change(db, app.id)
        app.status = "CANCELLED"

        # Notify doctor
        doc = db.query(Doctor).filter(Doctor.id == app.doctor_id).first()
        if doc and doc.user_id:
            patient = db.query(User).filter(User.id == patient_id).first()
            patient_name = patient.full_name if patient else "A patient"
            notif = Notification(
                user_id=doc.user_id,
                title="Appointment Cancelled",
                message=f"{patient_name} has cancelled the appointment scheduled for {app.appointment_date.strftime('%Y-%m-%d')} ({app.time_slot}).",
                type="APPOINTMENT"
            )
            db.add(notif)

        return {
            "success": True,
            "appointment_id": app.id,
            "status": "CANCELLED",
            "message": f"Your appointment #{app.id} on {app.appointment_date.strftime('%Y-%m-%d')} at {app.time_slot} has been successfully cancelled."
        }
    except HTTPException as exc:
        if exc.status_code != 409:
            raise
        return {"success": False, "error": "VISIT_WORKFLOW_REQUIRED", "message": exc.detail}
    except Exception:
        logger.exception("Error cancelling appointment %s for patient %s", appointment_id, patient_id)
        raise


def reschedule_patient_appointment(
    db: Session,
    patient_id: int,
    appointment_id: int,
    new_date: date,
    new_slot: str
) -> Dict[str, Any]:
    """
    Reschedules an existing appointment owned by the authenticated patient.
    The clinical-chat request commits the shared session after this action.
    """
    try:
        app = reschedule_slot(db, patient_id=patient_id, appointment_id=appointment_id,
                              target_date=new_date, slot=new_slot)
        doc_name = f"Dr. {app.doctor.user.full_name}" if app.doctor and app.doctor.user else "Physician"
        return {
            "success": True,
            "appointment_id": app.id,
            "doctor_name": doc_name,
            "new_date": app.appointment_date.date().isoformat(),
            "new_time_slot": app.time_slot,
            "message": f"Appointment #{app.id} successfully rescheduled to {app.appointment_date.date().isoformat()} at {app.time_slot} with {doc_name}."
        }
    except SchedulingError as exc:
        return {"success": False, "error": exc.code, "message": exc.message}
    except HTTPException as exc:
        if exc.status_code != 409:
            raise
        return {"success": False, "error": "VISIT_WORKFLOW_REQUIRED", "message": exc.detail}
    except Exception:
        logger.exception("Error rescheduling appointment %s", appointment_id)
        raise


def get_doctor_and_department_info(
    db: Session,
    doctor_name: Optional[str] = None,
    specialization: Optional[str] = None,
    department_name: Optional[str] = None,
    department_id: Optional[int] = None
) -> Dict[str, Any]:
    """
    Queries real doctor and department records.
    Never uses mock data or fabricated associations.
    """
    try:
        # If department query
        if department_name is not None or department_id is not None:
            dept_query = db.query(Department)
            if department_id:
                dept_query = dept_query.filter(Department.id == department_id)
            elif department_name:
                dept_query = dept_query.filter(Department.name.ilike(f"%{department_name}%"))

            departments = dept_query.all()
            dept_results = []
            for d in departments:
                doc_count = db.query(Doctor).filter(Doctor.department_id == d.id, Doctor.status == "Active").count()
                dept_results.append({
                    "id": d.id,
                    "name": d.name,
                    "code": d.code,
                    "description": d.description,
                    "active_doctors_count": doc_count
                })

            return {
                "success": True,
                "type": "departments",
                "departments": dept_results,
                "count": len(dept_results)
            }

        # If doctor query
        doc_query = db.query(Doctor).filter(Doctor.status == "Active")
        if doctor_name:
            clean_name = doctor_name.lower().replace("dr.", "").replace("dr", "").strip()
            doc_query = doc_query.join(User, Doctor.user_id == User.id).filter(User.full_name.ilike(f"%{clean_name}%"))
        if specialization:
            doc_query = doc_query.filter(Doctor.specialization.ilike(f"%{specialization}%"))

        doctors = doc_query.all()
        doc_results = []
        for doc in doctors:
            dept = db.query(Department).filter(Department.id == doc.department_id).first()
            doc_results.append({
                "id": doc.id,
                "name": f"Dr. {doc.user.full_name}" if doc.user else "Physician",
                "specialization": doc.specialization,
                "department_name": dept.name if dept else "General",
                "department_id": doc.department_id,
                "experience_years": doc.experience_years,
                "qualification": doc.qualification
            })

        return {
            "success": True,
            "type": "doctors",
            "doctors": doc_results,
            "count": len(doc_results)
        }
    except Exception:
        logger.exception("Error querying doctors/departments")
        raise


def get_patient_doctor_relationship(db: Session, patient_id: int) -> Dict[str, Any]:
    """
    Resolves the patient's assigned or primary physician only from verified database records:
    1. Assigned doctor in ClinicalConversation
    2. Attending doctor from recent MedicalReport
    3. Doctor from recent Appointment
    Returns None if no verified relationship exists.
    """
    try:
        # Check active clinical conversations
        conv = (
            db.query(ClinicalConversation)
            .filter(
                ClinicalConversation.patient_id == patient_id,
                ClinicalConversation.assigned_doctor_id.isnot(None)
            )
            .order_by(ClinicalConversation.updated_at.desc())
            .first()
        )
        if conv and conv.assigned_doctor:
            doc = conv.assigned_doctor
            dept = db.query(Department).filter(Department.id == doc.department_id).first()
            return {
                "success": True,
                "has_relationship": True,
                "doctor": {
                    "id": doc.id,
                    "name": f"Dr. {doc.user.full_name}" if doc.user else "Doctor",
                    "specialization": doc.specialization,
                    "department_name": dept.name if dept else "General",
                    "source": "Consultation Assignment"
                }
            }

        # Check recent medical reports
        report = (
            db.query(MedicalReport)
            .filter(
                MedicalReport.patient_id == patient_id,
                MedicalReport.doctor_id.isnot(None)
            )
            .order_by(MedicalReport.created_at.desc())
            .first()
        )
        if report and report.doctor_id:
            doc = db.query(Doctor).filter(Doctor.id == report.doctor_id).first()
            if doc:
                dept = db.query(Department).filter(Department.id == doc.department_id).first()
                return {
                    "success": True,
                    "has_relationship": True,
                    "doctor": {
                        "id": doc.id,
                        "name": f"Dr. {doc.user.full_name}" if doc.user else "Doctor",
                        "specialization": doc.specialization,
                        "department_name": dept.name if dept else "General",
                        "source": "Medical Report Reviewer"
                    }
                }

        # Check recent appointments
        app = (
            db.query(Appointment)
            .filter(Appointment.patient_id == patient_id)
            .order_by(Appointment.appointment_date.desc())
            .first()
        )
        if app and app.doctor_id:
            doc = db.query(Doctor).filter(Doctor.id == app.doctor_id).first()
            if doc:
                dept = db.query(Department).filter(Department.id == doc.department_id).first()
                return {
                    "success": True,
                    "has_relationship": True,
                    "doctor": {
                        "id": doc.id,
                        "name": f"Dr. {doc.user.full_name}" if doc.user else "Doctor",
                        "specialization": doc.specialization,
                        "department_name": dept.name if dept else "General",
                        "source": "Appointment History"
                    }
                }

        return {
            "success": True,
            "has_relationship": False,
            "doctor": None,
            "message": "You currently do not have an assigned primary physician on file."
        }
    except Exception:
        logger.exception("Error determining doctor relationship for patient %s", patient_id)
        raise
