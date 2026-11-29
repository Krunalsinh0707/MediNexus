"""Canonical hospital-local appointment slots and database-backed booking rules.

New appointment timestamps are naive hospital-local wall times. Existing rows
are never converted; the migration refuses noncanonical legacy rows.
"""

from datetime import date, datetime, time, timedelta
import re

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from src.config.scheduling import hospital_zone
from src.models import Appointment, AuditLog, Doctor, Notification, User


ACTIVE_STATUSES = ("REQUESTED", "CONFIRMED")
APPOINTMENT_TRANSITIONS = {
    "REQUESTED": {"CONFIRMED", "REJECTED", "CANCELLED"},
    "CONFIRMED": {"CANCELLED", "COMPLETED", "NO_SHOW"},
}
SLOT_INDEX = "uq_appointments_active_doctor_start"
SLOT_STARTS = {
    f"{(hour - 1) % 12 + 1:02d}:{minute:02d} {'AM' if hour < 12 else 'PM'}": time(hour, minute)
    for hour in range(9, 17) for minute in (0, 30)
}
SLOT_LABELS = tuple(SLOT_STARTS)


class SchedulingError(Exception):
    def __init__(self, status_code: int, code: str, message: str):
        self.status_code = status_code
        self.code = code
        self.message = message
        super().__init__(message)


def parse_appointment_date(value: str | date) -> date:
    if isinstance(value, datetime):
        raise SchedulingError(400, "INVALID_DATE", "Provide a date in YYYY-MM-DD format.")
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise SchedulingError(400, "INVALID_DATE", "Provide a date in YYYY-MM-DD format.")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise SchedulingError(400, "INVALID_DATE", "Provide a valid calendar date.") from exc


def validate_slot(target_date: date, slot: str, *, hospital_timezone: str | None = None,
                  now: datetime | None = None) -> datetime:
    if not isinstance(slot, str) or slot not in SLOT_LABELS:
        raise SchedulingError(400, "INVALID_SLOT", "Select a 30-minute slot from 09:00 through 16:30.")
    zone = hospital_zone(hospital_timezone)
    if now is not None and now.tzinfo is None:
        raise ValueError("Scheduling clock must be timezone-aware")
    current = now.astimezone(zone) if now is not None else datetime.now(zone)
    local_start = datetime.combine(target_date, SLOT_STARTS[slot])
    if local_start.replace(tzinfo=zone) <= current:
        raise SchedulingError(400, "PAST_SLOT", "Select a future appointment slot in the hospital timezone.")
    return local_start


def doctor_works_on_date(doctor: Doctor, target_date: date) -> bool:
    if doctor.status != "Active":
        return False
    availability = doctor.availability or {}
    days = availability.get("days")
    weekday = target_date.weekday()
    if isinstance(days, list):
        names = {target_date.strftime("%A").lower(), target_date.strftime("%a").lower()}
        return any(isinstance(day, str) and day.lower() in names for day in days)
    if isinstance(days, str):
        lower = days.lower()
        if "all" in lower or "everyday" in lower or "7 days" in lower:
            return True
        if "mon" in lower and "sat" in lower:
            return weekday < 6
        if "mon" in lower and "fri" in lower:
            return weekday < 5
        return target_date.strftime("%a").lower() in lower
    return weekday < 5


def require_slot_index(db) -> None:
    """Fail closed until the guarded migration has installed a valid unique index."""
    ready = db.execute(text(
        "SELECT i.indisunique AND i.indisvalid AND c.convalidated "
        "FROM pg_catalog.pg_index i "
        "JOIN pg_catalog.pg_constraint c ON c.conrelid = i.indrelid "
        "AND c.conname = 'ck_appointments_active_canonical_slot' "
        "WHERE i.indexrelid = to_regclass('public.uq_appointments_active_doctor_start')"
    )).scalar_one_or_none()
    if ready is not True:
        raise SchedulingError(503, "SCHEDULING_NOT_READY", "Appointment slot protection is not installed.")


def _active_slots(db, doctor_id: int, target_date: date, *, exclude_id: int | None = None):
    start = datetime.combine(target_date, time.min)
    end = start + timedelta(days=1)
    query = db.query(Appointment).filter(
        Appointment.doctor_id == doctor_id,
        Appointment.appointment_date >= start,
        Appointment.appointment_date < end,
        Appointment.status.in_(ACTIVE_STATUSES),
    )
    if exclude_id is not None:
        query = query.filter(Appointment.id != exclude_id)
    return query.all()


def availability(db, doctor_id: int, target_date: date, *, hospital_timezone: str | None = None):
    zone = hospital_zone(hospital_timezone)
    target_date = parse_appointment_date(target_date)
    require_slot_index(db)
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if doctor is None:
        raise SchedulingError(404, "DOCTOR_NOT_FOUND", "Doctor not found.")
    working = doctor_works_on_date(doctor, target_date)
    now = datetime.now(zone)
    available = []
    unavailable = []
    claimed = set()
    if working:
        claimed = {row.appointment_date for row in _active_slots(db, doctor_id, target_date)}
        for label in SLOT_LABELS:
            start = datetime.combine(target_date, SLOT_STARTS[label])
            if start in claimed or start.replace(tzinfo=zone) <= now:
                unavailable.append(label)
            else:
                available.append(label)
    else:
        unavailable = list(SLOT_LABELS)
    return {
        "success": True,
        "timezone": zone.key,
        "doctor_id": doctor.id,
        "doctor_name": f"Dr. {doctor.user.full_name}" if doctor.user else "Doctor",
        "date": target_date.isoformat(),
        "hospital_date": now.date().isoformat(),
        "is_working_day": working,
        "slots": list(SLOT_LABELS),
        "available_slots": available,
        "unavailable_slots": unavailable,
        "booked_slots_count": len(claimed),
        "message": f"Found {len(available)} available slots.",
    }


def _validate_parties(db, patient_id: int, doctor_id: int, target_date: date, department_id=None):
    patient = db.query(User).filter(User.id == patient_id).first()
    if patient is None or patient.role not in {"patient", "user"}:
        raise SchedulingError(403, "PATIENT_REQUIRED", "An authorized patient account is required.")
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if doctor is None or not doctor_works_on_date(doctor, target_date):
        raise SchedulingError(409, "DOCTOR_UNAVAILABLE", "The doctor is unavailable on this date.")
    if doctor.department_id is None or (department_id is not None and department_id != doctor.department_id):
        raise SchedulingError(400, "DEPARTMENT_MISMATCH", "The selected department does not match the doctor.")
    return patient, doctor


def _is_slot_conflict(exc: IntegrityError) -> bool:
    diag = getattr(exc.orig, "diag", None)
    return (getattr(exc.orig, "sqlstate", None) == "23505"
            and getattr(diag, "constraint_name", None) == SLOT_INDEX)


def book(db, *, patient_id: int, doctor_id: int, target_date: str | date,
         slot: str, department_id=None, reason=None, hospital_timezone: str | None = None):
    target_date = parse_appointment_date(target_date)
    start = validate_slot(target_date, slot, hospital_timezone=hospital_timezone)
    require_slot_index(db)
    patient, doctor = _validate_parties(db, patient_id, doctor_id, target_date, department_id)
    if any(row.appointment_date == start for row in _active_slots(db, doctor_id, target_date)):
        raise SchedulingError(409, "SLOT_UNAVAILABLE", "This appointment slot is no longer available.")
    appointment = Appointment(patient_id=patient.id, doctor_id=doctor.id,
                              department_id=doctor.department_id, appointment_date=start,
                              time_slot=slot, reason=reason, status="REQUESTED")
    try:
        with db.begin_nested():
            db.add(appointment)
            db.flush()
            db.add(Notification(user_id=doctor.user_id, title="New Appointment Request",
                                message=f"A patient requested an appointment on {target_date} at {slot}.",
                                type="APPOINTMENT"))
            db.add(AuditLog(user_id=patient.id, action="appointment_requested",
                            details={"appointment_id": appointment.id, "doctor_id": doctor.id,
                                     "date": target_date.isoformat(), "slot": slot}))
            db.flush()
    except IntegrityError as exc:
        if _is_slot_conflict(exc):
            raise SchedulingError(409, "SLOT_UNAVAILABLE", "This appointment slot is no longer available.") from exc
        raise
    return appointment


def reschedule(db, *, patient_id: int, appointment_id: int, target_date: str | date,
               slot: str, hospital_timezone: str | None = None):
    from src.encounter_service import refuse_linked_appointment_change

    target_date = parse_appointment_date(target_date)
    start = validate_slot(target_date, slot, hospital_timezone=hospital_timezone)
    require_slot_index(db)
    appointment = (db.query(Appointment).filter(Appointment.id == appointment_id)
                   .with_for_update().populate_existing().first())
    if appointment is None:
        raise SchedulingError(404, "NOT_FOUND", "Appointment not found.")
    if appointment.patient_id != patient_id:
        raise SchedulingError(403, "NOT_AUTHORIZED", "This appointment is not yours.")
    if appointment.status not in ACTIVE_STATUSES:
        raise SchedulingError(409, "INVALID_STATE", "Only active appointments can be rescheduled.")
    if appointment.appointment_date == start:
        raise SchedulingError(409, "UNCHANGED_SLOT", "Select a different slot to reschedule.")
    refuse_linked_appointment_change(db, appointment.id)
    _validate_parties(db, patient_id, appointment.doctor_id, target_date)
    if any(row.appointment_date == start for row in _active_slots(
            db, appointment.doctor_id, target_date, exclude_id=appointment.id)):
        raise SchedulingError(409, "SLOT_UNAVAILABLE", "This appointment slot is no longer available.")
    old_start, old_slot = appointment.appointment_date, appointment.time_slot
    try:
        with db.begin_nested():
            appointment.appointment_date = start
            appointment.time_slot = slot
            appointment.status = "REQUESTED"
            db.flush()
            db.add(Notification(user_id=appointment.doctor.user_id, title="Appointment Rescheduled",
                                message=f"An appointment was rescheduled to {target_date} at {slot}.",
                                type="APPOINTMENT"))
            db.add(AuditLog(user_id=patient_id, action="appointment_rescheduled",
                            details={"appointment_id": appointment.id,
                                     "old_date": old_start.date().isoformat(), "old_slot": old_slot,
                                     "new_date": target_date.isoformat(), "new_slot": slot}))
            db.flush()
    except IntegrityError as exc:
        if _is_slot_conflict(exc):
            raise SchedulingError(409, "SLOT_UNAVAILABLE", "This appointment slot is no longer available.") from exc
        raise
    return appointment
