from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import List, Optional
import os
import json
import logging
from pathlib import Path
from datetime import datetime
import stat
from urllib.parse import quote

from src.database import get_db
from src.models import MedicalReport, ReportExtraction, AIAnalysis, DoctorReview, Doctor, Department, User, Notification, ReportReviewRequest, AuditLog, MedicalReviewRevision
from src.auth import get_current_user
from src.patient_access import require_clinical_history
from src.clinical_write_access import active_clinician, require_report_creation, require_report_review
from src.medical_review_service import append_review_revision, latest_revision, read_review_revisions, review_projection
from src.report_extraction import DocumentLimitError, run_bounded_extraction, extraction_record, extraction_status
from src.report_pdf_export import generate_medical_report_pdf
from src.ml.department_detector import detect_department
from src.security.rate_limiter import rate_limit
from src.security.file_security import (
    sanitize_filename,
    sanitize_original_filename,
    validate_uploaded_file,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/medical-reports", tags=["Digital Medical Reports"])


def _report_upload_directory() -> Path:
    default_root = Path(__file__).resolve().parents[2] / "uploads"
    return Path(os.getenv("HMS_UPLOAD_ROOT", default_root)).resolve() / "reports"


PRIVATE_HEADERS = {"Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache",
                   "X-Content-Type-Options": "nosniff"}


def _extraction_fields(ext):
    status, source = extraction_status(ext)
    return {"extraction_status": status, "extraction_source": source,
            "validation_status": ext.validation_status if ext else None,
            "extracted_parameters": ext.extracted_json if ext and ext.extracted_json else {}}


def _review_fields(db, report):
    review = db.query(DoctorReview).filter(DoctorReview.report_id == report.id).first()
    return review_projection(review, latest_revision(db, report.id) if review else None)


def _review_request_fields(db, report):
    request = db.query(ReportReviewRequest).filter(
        ReportReviewRequest.report_id == report.id,
        ReportReviewRequest.patient_id == report.patient_id,
    ).order_by(ReportReviewRequest.created_at.desc()).first()
    if request is None:
        return None
    doctor = db.query(Doctor).filter(Doctor.id == request.doctor_id).first()
    doctor_user = db.query(User).filter(User.id == doctor.user_id).first() if doctor else None
    return {"id": request.id, "status": request.status, "doctor_id": request.doctor_id,
            "doctor_name": f"Dr. {doctor_user.full_name}" if doctor_user else "Physician",
            "notes": request.notes,
            "created_at": request.created_at.strftime("%Y-%m-%d %H:%M") if request.created_at else "",
            "completed_at": request.completed_at.strftime("%Y-%m-%d %H:%M") if request.completed_at else ""}


def _authorized_report(db, current_user, report_id):
    report = db.get(MedicalReport, report_id)
    if report is None:
        raise HTTPException(404, "Medical report not found")
    if current_user.role in {"patient", "user"}:
        require_clinical_history(db, current_user, report.patient_id)
    else:
        doctor = active_clinician(db, current_user)
        try:
            require_clinical_history(db, current_user, report.patient_id)
        except HTTPException as exc:
            if exc.status_code != 404:
                raise
            assignment = db.query(ReportReviewRequest.id).filter(
                ReportReviewRequest.report_id == report.id,
                ReportReviewRequest.patient_id == report.patient_id,
                ReportReviewRequest.doctor_id == doctor.id,
                ReportReviewRequest.status.in_(("PENDING", "IN_REVIEW")),
            ).first()
            if assignment is None:
                signed_review = db.query(DoctorReview.id).filter(
                    DoctorReview.report_id == report.id,
                    DoctorReview.doctor_id == doctor.id,
                ).first()
                if signed_review is None:
                    raise
    return report


def _stored_report_file(report):
    """Allow only portable report keys below the configured private upload root."""
    key = report.file_path
    if not key or "\\" in key:
        raise HTTPException(404, "Original document unavailable")
    parts = Path(key).parts
    if len(parts) != 2 or parts[0] != "reports" or parts[1] in {".", ".."}:
        raise HTTPException(404, "Original document unavailable")
    root = _report_upload_directory()
    candidate = root / parts[1]
    try:
        resolved = candidate.resolve(strict=True)
        if resolved.parent != root or candidate.is_symlink():
            raise HTTPException(404, "Original document unavailable")
        metadata = candidate.stat()
        if not stat.S_ISREG(metadata.st_mode) or metadata.st_size > 10 * 1024 * 1024:
            raise HTTPException(404, "Original document unavailable")
    except (OSError, RuntimeError):
        raise HTTPException(404, "Original document unavailable") from None
    return candidate


def _private_document(data: bytes, media_type: str, filename: str) -> Response:
    safe_name = sanitize_original_filename(filename)
    headers = {**PRIVATE_HEADERS, "Content-Disposition": f"attachment; filename*=UTF-8''{quote(safe_name)}"}
    return Response(data, media_type=media_type, headers=headers)

class HospitalReportCreate(BaseModel):
    patient_id: int
    department_id: int
    report_title: str
    report_type: str
    findings: str
    parameters: dict

class DoctorReviewCreate(BaseModel):
    review_status: str # APPROVED, MODIFIED, REJECTED
    clinical_notes: Optional[str] = None
    final_assessment: Optional[str] = None
    corrected_parameters: Optional[dict] = None


class DoctorReviewAmendment(BaseModel):
    expected_revision_number: int = Field(..., ge=1)
    review_status: str
    # An amendment is a complete signed snapshot; omissions must not clear text.
    clinical_notes: Optional[str] = Field(...)
    final_assessment: Optional[str] = Field(...)
    corrected_parameters: Optional[dict] = Field(...)
    amendment_reason: str = Field(..., min_length=1)

class RequestReportReviewModel(BaseModel):
    doctor_id: Optional[int] = None
    notes: Optional[str] = None

@router.get("/my")
def get_my_reports(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    if current_user.role not in {"patient", "user"}:
        raise HTTPException(403, "Patient account required")
    reports = db.query(MedicalReport).filter(MedicalReport.patient_id == current_user.user_id).order_by(MedicalReport.created_at.desc()).all()
    result = []
    for r in reports:
        dept = db.query(Department).filter(Department.id == r.department_id).first() if r.department_id else None
        doc = db.query(Doctor).filter(Doctor.id == r.doctor_id).first() if r.doctor_id else None
        doc_user = db.query(User).filter(User.id == doc.user_id).first() if doc else None
        
        ai = db.query(AIAnalysis).filter(AIAnalysis.report_id == r.id).first()
        review = db.query(DoctorReview).filter(DoctorReview.report_id == r.id).first()
        ext = db.query(ReportExtraction).filter(ReportExtraction.report_id == r.id).first()

        result.append({
            "id": r.id,
            "report_id": r.id,
            "report_source": r.report_source,
            "report_title": r.report_title,
            "report_type": r.report_type,
            "report_date": r.report_date.strftime("%Y-%m-%d") if r.report_date else (r.created_at.strftime("%Y-%m-%d") if r.created_at else ""),
            "department_name": dept.name if dept else "General",
            "department_id": r.department_id,
            "doctor_id": r.doctor_id,
            "doctor_name": doc_user.full_name if doc_user else "Hospital Medical Staff",
            "status": r.status,
            "original_filename": r.original_filename,
            **_extraction_fields(ext),
            "ai_analysis": {
                "prediction": ai.prediction,
                "probability": ai.probability,
                "risk_level": ai.risk_level,
                "important_factors": ai.important_factors,
                "explanation": ai.explanation
            } if ai else None,
            "doctor_review": review_projection(review, latest_revision(db, r.id) if review else None),
            "review_request": _review_request_fields(db, r)
        })
    return result

@router.post("/upload")
async def upload_existing_report(
    file: UploadFile = File(...),
    report_title: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user = Depends(get_current_user),
    _limiter: None = Depends(rate_limit(max_requests=10, window_seconds=60, prefix="report_upload"))
):
    if current_user.role not in {"patient", "user"}:
        raise HTTPException(403, "Patient account required")
    # Validate uploaded file for MIME type, magic bytes, and size limit
    content = await validate_uploaded_file(file, max_size_bytes=10 * 1024 * 1024)
    safe_filename = sanitize_filename(file.filename, prefix=f"user_{current_user.user_id}_")
    clean_original_filename = sanitize_original_filename(file.filename)
    upload_directory = _report_upload_directory()
    upload_directory.mkdir(parents=True, exist_ok=True)
    file_path = upload_directory / safe_filename

    try:
        file_path.write_bytes(content)
    except OSError as exc:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            pass
        logger.error("Unable to store validated report upload: %s", exc)
        raise HTTPException(status_code=500, detail="Unable to store uploaded report") from exc

    try:
        result = await run_in_threadpool(run_bounded_extraction, file_path)
    except DocumentLimitError as exc:
        file_path.unlink(missing_ok=True)
        raise HTTPException(413, str(exc)) from None
    except Exception:
        file_path.unlink(missing_ok=True)
        raise

    extracted_data = result["parameters"]
    raw_text = result["text"]
    title = (report_title or clean_original_filename or "Uploaded Report").strip()[:150]

    # Create Medical Report record
    new_report = MedicalReport(
        patient_id=current_user.user_id,
        report_source="existing_upload",
        report_title=title,
        report_type="Uploaded Diagnostic Report",
        original_filename=clean_original_filename,
        # Store a portable key; resolve it relative to HMS_UPLOAD_ROOT for reads.
        file_path=(Path("reports") / safe_filename).as_posix(),
        status="UPLOADED"
    )
    db.add(new_report)
    try:
        db.flush()

        extraction = ReportExtraction(
            report_id=new_report.id,
            ocr_raw_text=extraction_record(result["status"], result["source"], raw_text),
            extracted_json=extracted_data,
            validation_status="NEEDS_REVIEW" if result["status"] in {"SUCCESS", "PARTIAL"} else "FAILED",
            confidence_score=None,
        )
        db.add(extraction)

        dept_slug = detect_department(extracted_data, raw_text)
        dept = db.query(Department).filter(Department.code == dept_slug.upper()[:6]).first()
        if not dept:
            dept = db.query(Department).filter(Department.name.ilike(f"%{dept_slug}%")).first()

        if dept:
            new_report.department_id = dept.id

        # Both states are valid persisted enum labels and are visible in the
        # assigned review queue. Empty/failed OCR remains an unprocessed upload.
        new_report.status = "OCR_EXTRACTED" if extracted_data else "UPLOADED"
        db.commit()
    except Exception:
        db.rollback()
        try:
            file_path.unlink(missing_ok=True)
        except OSError as cleanup_error:
            logger.error("Failed to remove rolled-back report file %s: %s", file_path, cleanup_error)
        raise

    return {
        "message": "Report uploaded; extracted information requires clinical review",
        "report_id": new_report.id,
        "extracted_parameters": extracted_data,
        "extraction_status": result["status"],
        "extraction_source": result["source"],
        "validation_status": extraction.validation_status,
    }

@router.post("/hospital")
def create_hospital_report(data: HospitalReportCreate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    doctor = require_report_creation(db, current_user, data.patient_id, data.department_id)

    patient = db.query(User).filter(User.id == data.patient_id).first()
    if not patient or patient.role not in ('patient', 'user'):
        raise HTTPException(status_code=404, detail="Target patient account not found")

    dept = db.query(Department).filter(Department.id == data.department_id).first()
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found")

    new_report = MedicalReport(
        patient_id=data.patient_id,
        doctor_id=doctor.id,
        department_id=data.department_id,
        report_source="hospital",
        report_title=data.report_title[:150],
        report_type=data.report_type[:100],
        status="DOCTOR_REVIEWED"
    )
    db.add(new_report)
    # Allocate the ID without committing a report that has no signed review.
    try:
        db.flush()
    except Exception:
        db.rollback()
        raise

    # Doctor Review record
    review = DoctorReview(
        report_id=new_report.id,
        doctor_id=doctor.id,
        review_status="APPROVED",
        clinical_notes=data.findings,
        final_assessment=f"Hospital Report Generated: {data.report_title}"
    )
    db.add(review)
    new_report.status = "FINALIZED"

    # Notify patient
    notif = Notification(
        user_id=data.patient_id,
        title="New Hospital Medical Report",
        message=f"New report '{data.report_title}' has been generated by your doctor.",
        type="REPORT"
    )
    db.add(notif)
    db.add(AuditLog(user_id=current_user.user_id, action="hospital_report_created",
                    details={"report_id": new_report.id, "patient_id": data.patient_id, "doctor_id": doctor.id}))
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"message": "Hospital report created successfully", "report_id": new_report.id}

@router.get("/doctor/queue")
def get_reports_pending_review(db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    from sqlalchemy import exists, select
    doctor = active_clinician(db, current_user)
    assigned = exists(select(ReportReviewRequest.id).where(
        ReportReviewRequest.report_id == MedicalReport.id,
        ReportReviewRequest.patient_id == MedicalReport.patient_id,
        ReportReviewRequest.doctor_id == doctor.id,
        ReportReviewRequest.status.in_(("PENDING", "IN_REVIEW")),
    ))
    query = db.query(MedicalReport).filter(
        MedicalReport.status.in_(["AI_PRE_ANALYZED", "UPLOADED", "OCR_EXTRACTED"]),
        assigned,
    )

    reports = query.order_by(MedicalReport.created_at.desc()).all()
    result = []
    for r in reports:
        patient = db.query(User).filter(User.id == r.patient_id).first()
        ext = db.query(ReportExtraction).filter(ReportExtraction.report_id == r.id).first()
        ai = db.query(AIAnalysis).filter(AIAnalysis.report_id == r.id).first()
        result.append({
            "id": r.id,
            "report_id": r.id,
            "report_source": r.report_source,
            "patient_id": r.patient_id,
            "patient_name": patient.full_name if patient else "Patient",
            "patient_email": patient.email if patient else "",
            "report_title": r.report_title,
            "report_type": r.report_type,
            "report_date": r.report_date.strftime("%Y-%m-%d") if r.report_date else (r.created_at.strftime("%Y-%m-%d") if r.created_at else ""),
            "created_at": r.created_at.strftime("%Y-%m-%d %H:%M"),
            "status": r.status,
            "original_filename": r.original_filename,
            **_extraction_fields(ext),
            "extracted_json": ext.extracted_json if ext else {},
            "doctor_review": _review_fields(db, r),
            "review_request": _review_request_fields(db, r),
            "ai_analysis": {
                "model_name": ai.model_name,
                "prediction": ai.prediction,
                "probability": ai.probability,
                "risk_level": ai.risk_level,
                "important_factors": ai.important_factors,
                "explanation": ai.explanation
            } if ai else None
        })
    return result

@router.get("/patient/{patient_id}")
def get_patient_reports_for_doctor(patient_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    require_clinical_history(db, current_user, patient_id)

    reports = db.query(MedicalReport).filter(MedicalReport.patient_id == patient_id).order_by(MedicalReport.created_at.desc()).all()
    result = []
    for r in reports:
        dept = db.query(Department).filter(Department.id == r.department_id).first() if r.department_id else None
        doc = db.query(Doctor).filter(Doctor.id == r.doctor_id).first() if r.doctor_id else None
        doc_user = db.query(User).filter(User.id == doc.user_id).first() if doc else None
        ai = db.query(AIAnalysis).filter(AIAnalysis.report_id == r.id).first()
        review = db.query(DoctorReview).filter(DoctorReview.report_id == r.id).first()
        ext = db.query(ReportExtraction).filter(ReportExtraction.report_id == r.id).first()

        result.append({
            "id": r.id,
            "report_id": r.id,
            "report_source": r.report_source,
            "report_title": r.report_title,
            "report_type": r.report_type,
            "report_date": r.report_date.strftime("%Y-%m-%d") if r.report_date else (r.created_at.strftime("%Y-%m-%d") if r.created_at else ""),
            "created_at": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
            "department_name": dept.name if dept else "General",
            "doctor_name": doc_user.full_name if doc_user else "Hospital Medical Staff",
            "status": r.status,
            "original_filename": r.original_filename,
            **_extraction_fields(ext),
            "ai_analysis": {
                "model_name": ai.model_name,
                "prediction": ai.prediction,
                "probability": ai.probability,
                "risk_level": ai.risk_level,
                "important_factors": ai.important_factors,
                "explanation": ai.explanation
            } if ai else None,
            "doctor_review": review_projection(review, latest_revision(db, r.id) if review else None),
            "review_request": _review_request_fields(db, r),
        })
    return result


@router.get("/{report_id}/file")
def download_original_report(report_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    report = _authorized_report(db, current_user, report_id)
    path = _stored_report_file(report)
    descriptor = None
    try:
        descriptor = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        metadata = os.fstat(descriptor)
        if not stat.S_ISREG(metadata.st_mode) or metadata.st_size > 10 * 1024 * 1024:
            raise HTTPException(404, "Original document unavailable")
        data = os.read(descriptor, metadata.st_size + 1)
    except OSError:
        raise HTTPException(404, "Original document unavailable") from None
    finally:
        if descriptor is not None:
            os.close(descriptor)
    types = {".pdf": (b"%PDF-", "application/pdf"),
             ".png": (b"\x89PNG\r\n\x1a\n", "image/png"),
             ".jpg": (b"\xff\xd8\xff", "image/jpeg"),
             ".jpeg": (b"\xff\xd8\xff", "image/jpeg")}
    suffix = path.suffix.lower()
    if suffix not in types or not data.startswith(types[suffix][0]) or len(data) != metadata.st_size:
        raise HTTPException(404, "Original document unavailable")
    filename = report.original_filename or f"medical-report-{report.id}{suffix}"
    if Path(filename).suffix.lower() != suffix and not (suffix == ".jpg" and Path(filename).suffix.lower() == ".jpeg"):
        filename = f"medical-report-{report.id}{suffix}"
    return _private_document(data, types[suffix][1], filename)


@router.get("/{report_id}/pdf")
def export_medical_report_pdf(report_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    report = _authorized_report(db, current_user, report_id)
    ext = db.query(ReportExtraction).filter(ReportExtraction.report_id == report.id).first()
    patient = db.get(User, report.patient_id)
    pdf = generate_medical_report_pdf(report, _extraction_fields(ext), _review_fields(db, report),
                                      patient.full_name if patient else None)
    return _private_document(pdf, "application/pdf", f"medical-report-{report.id}.pdf")


@router.get("/{report_id}/review/revisions")
def get_report_review_revisions(report_id: int, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    return read_review_revisions(db, current_user, report_id)


@router.post("/{report_id}/review/revisions")
def amend_report_review(report_id: int, payload: DoctorReviewAmendment,
                        db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    return append_review_revision(db, current_user, report_id, payload)


@router.post("/{report_id}/review")
def review_report(report_id: int, review_data: DoctorReviewCreate, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    doctor = active_clinician(db, current_user)
    if review_data.review_status not in {"APPROVED", "MODIFIED", "REJECTED"}:
        raise HTTPException(status_code=422, detail="Invalid clinical review status")
    report = db.query(MedicalReport).filter(MedicalReport.id == report_id).with_for_update().populate_existing().first()
    if not report:
        raise HTTPException(status_code=404, detail="Medical report not found")
    require_report_review(db, current_user, report, doctor)

    existing_review = db.query(DoctorReview).filter(DoctorReview.report_id == report_id).first()
    if existing_review:
        raise HTTPException(status_code=409, detail="This report already has a review; revisions require a separate workflow")
    new_review = DoctorReview(
        report_id=report_id,
        doctor_id=doctor.id,
        review_status=review_data.review_status,
        clinical_notes=review_data.clinical_notes,
        final_assessment=review_data.final_assessment
    )
    db.add(new_review)

    report.status = "DOCTOR_REVIEWED" if review_data.review_status == "APPROVED" else "FINALIZED"
    report.doctor_id = doctor.id

    # Mark any pending ReportReviewRequest as COMPLETED
    from src.models import ReportReviewRequest
    pending_reqs = db.query(ReportReviewRequest).filter(
        ReportReviewRequest.report_id == report_id,
        ReportReviewRequest.patient_id == report.patient_id,
        ReportReviewRequest.doctor_id == doctor.id,
        ReportReviewRequest.status.in_(("PENDING", "IN_REVIEW"))
    ).all()
    for pr in pending_reqs:
        pr.status = "COMPLETED"
        pr.completed_at = datetime.utcnow()

    # Notify patient
    notif = Notification(
        user_id=report.patient_id,
        title="Medical Report Reviewed by Doctor",
        message=f"Your report '{report.report_title}' has been reviewed and signed by Dr. {doctor.user.full_name}.",
        type="REPORT"
    )
    db.add(notif)
    db.add(AuditLog(user_id=current_user.user_id, action="medical_report_reviewed",
                    details={"report_id": report_id, "patient_id": report.patient_id, "doctor_id": doctor.id}))
    try:
        if review_data.corrected_parameters:
            try:
                correction_json = json.dumps(review_data.corrected_parameters, allow_nan=False)
            except (TypeError, ValueError):
                raise HTTPException(422, "Corrected parameters must be finite JSON values") from None
            if len(correction_json) > 16_384:
                raise HTTPException(422, "Corrected parameters exceed the review limit")
            # The immutable original signature has no correction column. Record
            # the initial corrections as its first signed append-only revision.
            db.flush()
            db.add(MedicalReviewRevision(
                report_id=report_id, original_review_id=new_review.id,
                revision_number=2, previous_revision_id=None,
                author_user_id=current_user.user_id, author_doctor_id=doctor.id,
                review_status=review_data.review_status,
                clinical_notes=review_data.clinical_notes,
                final_assessment=review_data.final_assessment,
                corrected_parameters=review_data.corrected_parameters,
                amendment_reason="Initial clinician corrections at signing",
            ))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"message": "Doctor review finalized successfully",
            "revision_number": 2 if review_data.corrected_parameters else 1}


@router.post("/{report_id}/request-review")
def request_report_review(
    report_id: int, 
    data: Optional[RequestReportReviewModel] = None, 
    db: Session = Depends(get_db), 
    current_user = Depends(get_current_user)
):
    if current_user.role not in ('patient', 'user'):
        raise HTTPException(status_code=403, detail="Only patients may request review of their own reports")
    from src.clinical_chat.clinical_actions import create_report_review_request
    doc_id = data.doctor_id if data else None
    notes = data.notes if data else None
    res = create_report_review_request(db, current_user.user_id, report_id, doc_id, notes)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "Failed to submit report for review"))
    return res

