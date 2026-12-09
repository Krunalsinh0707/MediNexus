"""Guarded, repeatable synthetic demo data seed for MediNexus.

Importing this module never loads dotenv, connects to a database, or mutates
records. Execution requires explicit authorization, target database/host
confirmation, non-production environment, and an already-initialized current
schema (Alembic head). Never run against shared or production databases.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
import getpass
import hashlib
import json
import os
from pathlib import Path
import secrets
import sys
from typing import Any, Mapping
from zoneinfo import ZoneInfo

from sqlalchemy.engine import make_url


BACKEND_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))


class DemoSeedSafetyError(RuntimeError):
    """Raised when synthetic demo seeding fails a safety preflight."""


DEMO_EMAIL_DOMAIN = "medinexus.example.invalid"

# Roles strictly restricted to backend/src/models.py user_role_enum values.
SUPPORTED_USER_ROLES = frozenset({
    "hospital_admin",
    "department_admin",
    "doctor",
    "emergency_doctor",
    "patient",
})

DEPARTMENT_CATALOG = (
    ("Cardiology", "CARD", "Heart, vascular, and circulatory care."),
    ("Oncology", "ONCO", "Cancer detection and oncological therapy."),
    ("Orthopedics", "ORTHO", "Bone, joint, and musculoskeletal care."),
    ("Neurology", "NEURO", "Brain and nervous system care."),
    ("Pulmonology", "PULMO", "Lungs and respiratory medicine."),
    ("Endocrinology", "ENDO", "Hormones, metabolism, and diabetes care."),
    ("Gastroenterology", "GASTRO", "Digestive system and hepatology."),
    ("Hematology", "HEMA", "Blood disorders and CBC evaluation."),
    ("Nephrology", "NEPHRO", "Kidney disease and renal balance."),
    ("Dermatology", "DERM", "Skin, hair, and cutaneous care."),
    ("Pediatrics", "PEDI", "Infant, child, and adolescent care."),
    ("Gynecology", "GYNE", "Women's reproductive and maternal care."),
    ("General Medicine", "GENMED", "Primary internal medicine."),
    ("Emergency", "EMERG", "Critical care and emergency response."),
    ("Laboratory", "LAB", "Clinical laboratory diagnostics."),
    ("Radiology", "RAD", "Diagnostic imaging workflows."),
    ("Pharmacy", "PHARM", "Prescription review (dispensing disabled)."),
)

DEMO_ACCOUNT_SPECS = (
    {"key": "hospital_admin", "email": f"demo-hosp-admin@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100001", "full_name": "Demo Hospital Administrator", "role": "hospital_admin"},
    {"key": "department_admin", "email": f"demo-dept-admin@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100002", "full_name": "Demo Department Administrator", "role": "department_admin"},
    {"key": "patient_1", "email": f"demo-patient-1@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100003", "full_name": "Demo Patient Priya Nair", "role": "patient", "blood_group": "O+", "dob": date(1992, 4, 15)},
    {"key": "patient_2", "email": f"demo-patient-2@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100004", "full_name": "Demo Patient Rohan Kulkarni", "role": "patient", "blood_group": "A+", "dob": date(1987, 9, 22)},
    {"key": "doctor_card", "email": f"demo-doctor-card@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100005", "full_name": "Dr. Demo Kavita Rao", "role": "doctor", "dept": "CARD", "membership": "LEAD", "spec": "Cardiology", "qual": "MD Cardiology", "license": "DEMO-LIC-CARD-01", "exp": 9},
    {"key": "doctor_genmed", "email": f"demo-doctor-genmed@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100006", "full_name": "Dr. Demo Vikram Sen", "role": "doctor", "dept": "GENMED", "membership": "MEMBER", "spec": "General Medicine", "qual": "MD Internal Medicine", "license": "DEMO-LIC-GEN-02", "exp": 7},
    {"key": "emerg_doctor", "email": f"demo-emerg-doc@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100007", "full_name": "Dr. Demo Meera Iyer", "role": "emergency_doctor", "dept": "EMERG", "membership": "RESPONDER", "spec": "Emergency Medicine", "qual": "MD Emergency Medicine", "license": "DEMO-LIC-EMERG-03", "exp": 8},
    {"key": "lab_staff", "email": f"demo-lab-staff@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100008", "full_name": "Demo Laboratory Technologist", "role": "department_admin"},
    {"key": "rad_staff", "email": f"demo-rad-staff@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100009", "full_name": "Demo Radiology Technologist", "role": "department_admin"},
    {"key": "pharm_staff", "email": f"demo-pharm-staff@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100010", "full_name": "Demo Pharmacy Reviewer", "role": "department_admin"},
    {"key": "nurse_staff", "email": f"demo-nurse-staff@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100011", "full_name": "Demo Charge Nurse", "role": "department_admin"},
    {"key": "inventory_staff", "email": f"demo-inventory-staff@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100012", "full_name": "Demo Inventory Coordinator", "role": "department_admin"},
    {"key": "billing_staff", "email": f"demo-billing-staff@{DEMO_EMAIL_DOMAIN}", "mobile": "5550100013", "full_name": "Demo Billing & Insurance Specialist", "role": "department_admin"},
)


@dataclass(frozen=True)
class SeedTargetConfig:
    database_url: str
    database_name: str
    host: str
    timezone_name: str
    environment: str


def validate_target_environment(
    environ: Mapping[str, str],
    *,
    authorized_flag: bool,
    target_database: str | None,
    target_host: str | None,
) -> SeedTargetConfig:
    """Fail closed unless explicit authorization and target identity match."""
    if not authorized_flag:
        raise DemoSeedSafetyError("Refusing to seed without --authorize-synthetic-demo.")
    if environ.get("HMS_SYNTHETIC_DEMO_SEED") != "1":
        raise DemoSeedSafetyError("Set HMS_SYNTHETIC_DEMO_SEED=1 in the process environment before seeding.")

    environment = (environ.get("ENVIRONMENT") or "development").strip().lower()
    if environment == "production":
        raise DemoSeedSafetyError("Synthetic demo seeding is prohibited when ENVIRONMENT=production.")

    raw_url = (environ.get("HMS_DATABASE_URL") or "").strip()
    if not raw_url:
        raise DemoSeedSafetyError("Set HMS_DATABASE_URL explicitly before running synthetic demo seed.")
    try:
        parsed = make_url(raw_url)
    except Exception as exc:
        raise DemoSeedSafetyError("HMS_DATABASE_URL is not a valid database URL.") from exc

    if parsed.drivername != "postgresql+psycopg" or not parsed.database or not parsed.host:
        raise DemoSeedSafetyError("HMS_DATABASE_URL must be an explicit postgresql+psycopg URL with host and database.")

    if "prod" in parsed.database.lower() or "prod" in parsed.host.lower():
        raise DemoSeedSafetyError("Refusing to seed a target whose database or host contains 'prod'.")

    if not target_database or target_database != parsed.database:
        raise DemoSeedSafetyError("Specify --target-database matching the database name in HMS_DATABASE_URL.")
    if not target_host or target_host != parsed.host:
        raise DemoSeedSafetyError("Specify --target-host matching the host in HMS_DATABASE_URL.")

    tz_name = (environ.get("HMS_HOSPITAL_TIMEZONE") or "").strip()
    if not tz_name:
        raise DemoSeedSafetyError("Set HMS_HOSPITAL_TIMEZONE to a valid IANA timezone.")
    try:
        ZoneInfo(tz_name)
    except Exception as exc:
        raise DemoSeedSafetyError(f"Invalid HMS_HOSPITAL_TIMEZONE '{tz_name}'.") from exc

    if not (environ.get("HMS_INSURANCE_FIELD_KEY") or "").strip():
        raise DemoSeedSafetyError("Set HMS_INSURANCE_FIELD_KEY before seeding synthetic insurance policies.")

    return SeedTargetConfig(
        database_url=raw_url,
        database_name=parsed.database,
        host=parsed.host,
        timezone_name=tz_name,
        environment=environment,
    )


def validate_credentials_output_path(path_value: str) -> Path:
    """Require an outside-repository regular file target for ephemeral passwords."""
    candidate = Path(path_value)
    if not candidate.is_absolute():
        raise DemoSeedSafetyError("--credentials-out must be an absolute path outside the repository.")
    if candidate.is_symlink():
        raise DemoSeedSafetyError("--credentials-out must not be a symlink.")
    resolved_parent = candidate.parent.resolve()
    if resolved_parent == PROJECT_ROOT or PROJECT_ROOT in resolved_parent.parents:
        raise DemoSeedSafetyError("--credentials-out must be outside the repository tree.")
    return resolved_parent / candidate.name


def generate_ephemeral_passwords() -> dict[str, str]:
    """Generate distinct runtime-only passwords; never hardcoded or reused."""
    return {spec["key"]: f"Demo!{secrets.token_urlsafe(14)}" for spec in DEMO_ACCOUNT_SPECS}


def prompt_passwords() -> dict[str, str]:
    """Prompt interactively for synthetic demo passwords without echoing."""
    passwords: dict[str, str] = {}
    for spec in DEMO_ACCOUNT_SPECS:
        value = getpass.getpass(f"Enter synthetic password for {spec['email']} ({spec['role']}): ")
        if len(value) < 12:
            raise DemoSeedSafetyError("Synthetic demo passwords must be at least 12 characters.")
        passwords[spec["key"]] = value
    return passwords


def write_ephemeral_credentials(output_path: Path, passwords: Mapping[str, str]) -> None:
    """Persist runtime credentials outside Git with restrictive permissions."""
    payload = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "notice": "Synthetic non-production demo accounts only. Keep outside Git.",
        "accounts": [
            {"email": spec["email"], "role": spec["role"], "password": passwords[spec["key"]]}
            for spec in DEMO_ACCOUNT_SPECS
        ],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(output_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2)
        handle.write("\n")


def next_demo_weekday(today: date, offset_days: int = 7) -> date:
    """Return a deterministic future weekday for canonical slot seeding."""
    target = today + timedelta(days=offset_days)
    while target.weekday() >= 5:
        target += timedelta(days=1)
    return target


def _creation_fingerprint(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def seed_demo_data(db, *, timezone_name: str, passwords: Mapping[str, str]) -> dict[str, int]:
    """Idempotently seed synthetic MediNexus demo records inside the caller's session."""
    from src.auth import get_password_hash
    from src.billing_models import BillingCharge, BillingEvent, BillingInvoice, BillingPayment, BillingStaffAssignment, BillingTariff
    from src.clinical_order_models import (
        ClinicalOrder, ClinicalOrderEvent, ImagingOrderDetail,
        LaboratoryStaffAssignment, MedicationOrderDetail,
        PharmacyStaffAssignment, RadiologyStaffAssignment,
    )
    from src.encounter_models import Encounter, EncounterAllergyReview
    from src.inpatient_models import Bed, InpatientStaffAssignment, Room, Ward
    from src.insurance_models import InsurancePolicy, InsurancePolicyEvent
    from src.insurance_service import secure_identifier
    from src.inventory_models import InventoryBatch, InventoryItem, InventoryLocation, InventoryStaffAssignment
    from src.models import (
        Appointment, ClinicalRoutingRule, Department, Doctor,
        DoctorDepartmentMembership, EmergencyRequest, Notification, User,
    )
    from src.workforce_models import WorkforceAssignment, WorkforceAssignmentEvent, WorkforceAttendance, WorkforceShift

    for spec in DEMO_ACCOUNT_SPECS:
        if spec["role"] not in SUPPORTED_USER_ROLES:
            raise DemoSeedSafetyError(f"Unsupported role in seed spec: {spec['role']}")
        if len(passwords.get(spec["key"], "")) < 12:
            raise DemoSeedSafetyError(f"Missing or short password for {spec['key']}")

    counts = {"created": 0, "existing": 0}
    now_utc = datetime.now(timezone.utc)
    local_today = datetime.now(ZoneInfo(timezone_name)).date()
    future_day = next_demo_weekday(local_today, offset_days=7)

    # 1. Departments
    dept_by_code: dict[str, Department] = {}
    for name, code, desc in DEPARTMENT_CATALOG:
        dept = db.query(Department).filter(Department.code == code).first()
        if dept is None:
            dept = Department(name=name, code=code, description=desc)
            db.add(dept)
            db.flush()
            counts["created"] += 1
        else:
            counts["existing"] += 1
        dept_by_code[code] = dept

    # 2. Clinical Routing Rules
    routing_specs = (
        ("chest_pain", "EMERG", "EMERGENCY_REVIEW"),
        ("cardiac", "CARD", "HIGH_PRIORITY"),
        ("diabetes", "ENDO", "MODERATE"),
        ("general", "GENMED", "NORMAL"),
        ("emergency", "EMERG", "EMERGENCY_REVIEW"),
    )
    for category, dept_code, priority in routing_specs:
        existing_rule = db.query(ClinicalRoutingRule).filter(
            ClinicalRoutingRule.category_or_indicator == category
        ).first()
        if existing_rule is None:
            db.add(ClinicalRoutingRule(
                category_or_indicator=category,
                department_id=dept_by_code[dept_code].id,
                priority=priority,
                is_enabled=True,
                version="1.0",
            ))
            counts["created"] += 1
        else:
            counts["existing"] += 1

    # 3. Users & Clinician Profiles
    users: dict[str, User] = {}
    doctors: dict[str, Doctor] = {}
    for spec in DEMO_ACCOUNT_SPECS:
        user = db.query(User).filter(User.email == spec["email"]).first()
        if user is None:
            user = User(
                email=spec["email"],
                mobile_no=spec["mobile"],
                blood_group=spec.get("blood_group", "O+"),
                date_of_birth=spec.get("dob"),
                password_hash=get_password_hash(passwords[spec["key"]]),
                full_name=spec["full_name"],
                mrn=None,  # Database trigger assigns MRN for patient accounts.
                role=spec["role"],
                email_verified=1,
                mobile_verified=1,
            )
            db.add(user)
            db.flush()
            counts["created"] += 1
        else:
            counts["existing"] += 1
        users[spec["key"]] = user

        if spec["role"] in {"doctor", "emergency_doctor"}:
            doctor = db.query(Doctor).filter(Doctor.user_id == user.id).first()
            if doctor is None:
                doctor = Doctor(
                    user_id=user.id,
                    department_id=dept_by_code[spec["dept"]].id,
                    specialization=spec["spec"],
                    qualification=spec["qual"],
                    license_number=spec["license"],
                    experience_years=spec["exp"],
                    availability={"days": "Mon - Fri", "hours": "09:00 AM - 04:30 PM"},
                    status="Active",
                )
                db.add(doctor)
                db.flush()
                counts["created"] += 1
            else:
                counts["existing"] += 1
            doctors[spec["key"]] = doctor

            membership = db.query(DoctorDepartmentMembership).filter(
                DoctorDepartmentMembership.doctor_id == doctor.id,
                DoctorDepartmentMembership.department_id == dept_by_code[spec["dept"]].id,
            ).first()
            if membership is None:
                db.add(DoctorDepartmentMembership(
                    doctor_id=doctor.id,
                    department_id=dept_by_code[spec["dept"]].id,
                    role=spec["membership"],
                    is_active=True,
                ))
                counts["created"] += 1
            else:
                counts["existing"] += 1

    hosp_admin = users["hospital_admin"]

    # 4. Ward, Room, Bed & Inventory Locations / Catalog
    ward = db.query(Ward).filter(Ward.code == "DEMO-WARD-A").first()
    if ward is None:
        ward = Ward(code="DEMO-WARD-A", name="Demo General Medical Ward", department_id=dept_by_code["GENMED"].id, is_active=1)
        db.add(ward)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    room = db.query(Room).filter(Room.ward_id == ward.id, Room.code == "101").first()
    if room is None:
        room = Room(ward_id=ward.id, code="101")
        db.add(room)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    bed = db.query(Bed).filter(Bed.room_id == room.id, Bed.code == "101-A").first()
    if bed is None:
        db.add(Bed(room_id=room.id, code="101-A", maintenance_status="AVAILABLE"))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    pharm_loc = db.query(InventoryLocation).filter(InventoryLocation.code == "DEMO-PHARM-LOC").first()
    if pharm_loc is None:
        pharm_loc = InventoryLocation(department_id=dept_by_code["PHARM"].id, code="DEMO-PHARM-LOC", name="Demo Pharmacy Store", kind="PHARMACY", is_active=1)
        db.add(pharm_loc)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    med_item = db.query(InventoryItem).filter(InventoryItem.code == "DEMO-ITEM-MED-01").first()
    if med_item is None:
        med_item = InventoryItem(
            code="DEMO-ITEM-MED-01",
            name="Synthetic Demo Tablet 500 mg",
            category="MEDICATION",
            unit="TABLET",
            description="Synthetic catalog item (dispensing remains disabled).",
            reorder_level=Decimal("50.000"),
            supplier_reference="DEMO-SUPPLIER-01",
            is_active=1,
            created_by_user_id=hosp_admin.id,
        )
        db.add(med_item)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    batch = db.query(InventoryBatch).filter(
        InventoryBatch.item_id == med_item.id,
        InventoryBatch.location_id == pharm_loc.id,
        InventoryBatch.lot_number == "DEMO-LOT-2026A",
    ).first()
    if batch is None:
        db.add(InventoryBatch(
            item_id=med_item.id,
            location_id=pharm_loc.id,
            lot_number="DEMO-LOT-2026A",
            quantity_received=Decimal("100.000"),
            quantity_on_hand=Decimal("100.000"),
            quantity_reserved=Decimal("0.000"),
            unit_cost=Decimal("5.00"),
            currency="INR",
            manufactured_on=local_today - timedelta(days=30),
            expires_on=local_today + timedelta(days=365),
            supplier_reference="DEMO-SUPPLIER-01",
            receipt_reference="DEMO-RCPT-001",
            status="AVAILABLE",
        ))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    # 5. Departmental Staff Assignments + Workforce Governance Records
    def _ensure_workforce(user_id: int, dept_id: int, source_module: str, source_id: int, role_code: str, *, ward_id=None, location_id=None):
        wa = db.query(WorkforceAssignment).filter(
            WorkforceAssignment.source_module == source_module,
            WorkforceAssignment.source_assignment_id == source_id,
            WorkforceAssignment.status == "ACTIVE",
        ).first()
        if wa is None:
            wa = WorkforceAssignment(
                user_id=user_id,
                department_id=dept_id,
                ward_id=ward_id,
                location_id=location_id,
                source_module=source_module,
                source_assignment_id=source_id,
                assignment_role=role_code,
                status="ACTIVE",
                starts_at=now_utc - timedelta(days=1),
                assigned_by_user_id=hosp_admin.id,
                reason="Synthetic demo operational assignment",
            )
            db.add(wa)
            db.flush()
            db.add(WorkforceAssignmentEvent(
                assignment_id=wa.id,
                version=1,
                from_status=None,
                to_status="ACTIVE",
                actor_user_id=hosp_admin.id,
                reason="Synthetic demo operational assignment",
            ))
            counts["created"] += 1
        else:
            counts["existing"] += 1

    lab_assign = db.query(LaboratoryStaffAssignment).filter(
        LaboratoryStaffAssignment.user_id == users["lab_staff"].id,
        LaboratoryStaffAssignment.department_id == dept_by_code["LAB"].id,
    ).first()
    if lab_assign is None:
        lab_assign = LaboratoryStaffAssignment(user_id=users["lab_staff"].id, department_id=dept_by_code["LAB"].id, assignment_role="LAB_VERIFIER", is_active=1)
        db.add(lab_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["lab_staff"].id, dept_by_code["LAB"].id, "LABORATORY", lab_assign.id, "LAB_VERIFIER")

    rad_assign = db.query(RadiologyStaffAssignment).filter(
        RadiologyStaffAssignment.user_id == users["rad_staff"].id,
        RadiologyStaffAssignment.department_id == dept_by_code["RAD"].id,
    ).first()
    if rad_assign is None:
        rad_assign = RadiologyStaffAssignment(user_id=users["rad_staff"].id, department_id=dept_by_code["RAD"].id, assignment_role="RAD_MANAGER", is_active=1)
        db.add(rad_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["rad_staff"].id, dept_by_code["RAD"].id, "RADIOLOGY", rad_assign.id, "RAD_MANAGER")

    pharm_assign = db.query(PharmacyStaffAssignment).filter(
        PharmacyStaffAssignment.user_id == users["pharm_staff"].id,
        PharmacyStaffAssignment.department_id == dept_by_code["PHARM"].id,
    ).first()
    if pharm_assign is None:
        pharm_assign = PharmacyStaffAssignment(user_id=users["pharm_staff"].id, department_id=dept_by_code["PHARM"].id, assignment_role="PHARMACY_MANAGER", is_active=1)
        db.add(pharm_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["pharm_staff"].id, dept_by_code["PHARM"].id, "PHARMACY", pharm_assign.id, "PHARMACY_MANAGER")

    nurse_assign = db.query(InpatientStaffAssignment).filter(
        InpatientStaffAssignment.user_id == users["nurse_staff"].id,
        InpatientStaffAssignment.ward_id == ward.id,
    ).first()
    if nurse_assign is None:
        nurse_assign = InpatientStaffAssignment(user_id=users["nurse_staff"].id, ward_id=ward.id, role="CHARGE_NURSE", is_active=1)
        db.add(nurse_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["nurse_staff"].id, dept_by_code["GENMED"].id, "WARD", nurse_assign.id, "CHARGE_NURSE", ward_id=ward.id)

    adt_assign = db.query(InpatientStaffAssignment).filter(
        InpatientStaffAssignment.user_id == users["department_admin"].id,
        InpatientStaffAssignment.ward_id == ward.id,
    ).first()
    if adt_assign is None:
        adt_assign = InpatientStaffAssignment(user_id=users["department_admin"].id, ward_id=ward.id, role="WARD_MANAGER", is_active=1)
        db.add(adt_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["department_admin"].id, dept_by_code["GENMED"].id, "WARD", adt_assign.id, "WARD_MANAGER", ward_id=ward.id)

    inv_assign = db.query(InventoryStaffAssignment).filter(
        InventoryStaffAssignment.user_id == users["inventory_staff"].id,
        InventoryStaffAssignment.location_id == pharm_loc.id,
    ).first()
    if inv_assign is None:
        inv_assign = InventoryStaffAssignment(user_id=users["inventory_staff"].id, location_id=pharm_loc.id, assignment_role="INVENTORY_MANAGER", is_active=1)
        db.add(inv_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["inventory_staff"].id, dept_by_code["PHARM"].id, "INVENTORY", inv_assign.id, "INVENTORY_MANAGER", location_id=pharm_loc.id)

    bill_assign = db.query(BillingStaffAssignment).filter(
        BillingStaffAssignment.user_id == users["billing_staff"].id,
        BillingStaffAssignment.department_id == dept_by_code["GENMED"].id,
    ).first()
    if bill_assign is None:
        bill_assign = BillingStaffAssignment(user_id=users["billing_staff"].id, department_id=dept_by_code["GENMED"].id, role="BILLING_MANAGER", is_active=1)
        db.add(bill_assign)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1
    _ensure_workforce(users["billing_staff"].id, dept_by_code["GENMED"].id, "BILLING", bill_assign.id, "BILLING_MANAGER")

    # Workforce Shift + Attendance sample
    shift = db.query(WorkforceShift).filter(
        WorkforceShift.user_id == users["nurse_staff"].id,
        WorkforceShift.title == "Demo Day Shift (Ward A)",
    ).first()
    if shift is None:
        shift_start = datetime.combine(local_today, time(9, 0), tzinfo=timezone.utc)
        shift = WorkforceShift(
            user_id=users["nurse_staff"].id,
            department_id=dept_by_code["GENMED"].id,
            ward_id=ward.id,
            title="Demo Day Shift (Ward A)",
            starts_at=shift_start,
            ends_at=shift_start + timedelta(hours=8),
            status="SCHEDULED",
            created_by_user_id=hosp_admin.id,
        )
        db.add(shift)
        db.flush()
        db.add(WorkforceAttendance(
            shift_id=shift.id,
            user_id=users["nurse_staff"].id,
            clocked_in_at=shift_start,
        ))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    # 6. Billing Tariff Catalog
    tariff = db.query(BillingTariff).filter(
        BillingTariff.department_id == dept_by_code["GENMED"].id,
        BillingTariff.service_code == "DEMO-CONS-GEN",
    ).first()
    if tariff is None:
        tariff = BillingTariff(
            department_id=dept_by_code["GENMED"].id,
            service_code="DEMO-CONS-GEN",
            description="Synthetic Outpatient Consultation (Demo)",
            unit_price=Decimal("500.00"),
            currency="INR",
            tax_required=0,
            approval_reference="DEMO-TARIFF-2026",
            approved_by_user_id=hosp_admin.id,
            is_active=1,
        )
        db.add(tariff)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    # 7. Future Canonical Appointments (local-naive hospital timestamps)
    slot_specs = (
        ("req_card", "patient_1", "doctor_card", "CARD", time(9, 0), "09:00 AM", "REQUESTED", "Synthetic routine cardiac check"),
        ("req_genmed", "patient_2", "doctor_genmed", "GENMED", time(9, 30), "09:30 AM", "REQUESTED", "Synthetic general health review"),
        ("conf_checkin", "patient_1", "doctor_genmed", "GENMED", time(10, 0), "10:00 AM", "CONFIRMED", "Synthetic follow-up check-in"),
        ("conf_inprog", "patient_2", "doctor_card", "CARD", time(10, 30), "10:30 AM", "CONFIRMED", "Synthetic cardiology follow-up"),
    )
    appointments: dict[str, Appointment] = {}
    for key, p_key, d_key, dept_code, slot_t, slot_label, app_status, reason in slot_specs:
        dt = datetime.combine(future_day, slot_t)
        app = db.query(Appointment).filter(
            Appointment.doctor_id == doctors[d_key].id,
            Appointment.appointment_date == dt,
        ).first()
        if app is None:
            app = Appointment(
                patient_id=users[p_key].id,
                doctor_id=doctors[d_key].id,
                department_id=dept_by_code[dept_code].id,
                appointment_date=dt,
                time_slot=slot_label,
                status=app_status,
                reason=reason,
            )
            db.add(app)
            db.flush()
            counts["created"] += 1
        else:
            counts["existing"] += 1
        appointments[key] = app

    # 8. Checked-in and In-progress Encounters
    checkin_enc = db.query(Encounter).filter(
        Encounter.created_by_user_id == hosp_admin.id,
        Encounter.creation_key == "demo-enc-checkin-001",
    ).first()
    if checkin_enc is None:
        checkin_enc = Encounter(
            patient_id=users["patient_1"].id,
            appointment_id=appointments["conf_checkin"].id,
            doctor_id=doctors["doctor_genmed"].id,
            department_id=dept_by_code["GENMED"].id,
            created_by_user_id=hosp_admin.id,
            creation_key="demo-enc-checkin-001",
            creation_fingerprint=_creation_fingerprint("demo-enc-checkin-001"),
            chief_complaint="Synthetic routine follow-up check-in",
            status="CHECKED_IN",
            checked_in_at=now_utc,
        )
        db.add(checkin_enc)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    inprog_enc = db.query(Encounter).filter(
        Encounter.created_by_user_id == hosp_admin.id,
        Encounter.creation_key == "demo-enc-inprog-001",
    ).first()
    if inprog_enc is None:
        inprog_enc = Encounter(
            patient_id=users["patient_2"].id,
            appointment_id=appointments["conf_inprog"].id,
            doctor_id=doctors["doctor_card"].id,
            department_id=dept_by_code["CARD"].id,
            created_by_user_id=hosp_admin.id,
            creation_key="demo-enc-inprog-001",
            creation_fingerprint=_creation_fingerprint("demo-enc-inprog-001"),
            chief_complaint="Synthetic cardiology follow-up encounter",
            status="IN_PROGRESS",
            checked_in_at=now_utc - timedelta(minutes=15),
            started_at=now_utc,
        )
        db.add(inprog_enc)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    allergy_review = db.query(EncounterAllergyReview).filter(
        EncounterAllergyReview.encounter_id == inprog_enc.id,
        EncounterAllergyReview.encounter_version == inprog_enc.version,
    ).first()
    if allergy_review is None:
        allergy_review = EncounterAllergyReview(
            encounter_id=inprog_enc.id,
            encounter_version=inprog_enc.version,
            outcome="NO_KNOWN",
            snapshot=[],
            reviewed_by_user_id=users["doctor_card"].id,
            reviewed_by_doctor_id=doctors["doctor_card"].id,
        )
        db.add(allergy_review)
        db.flush()
        counts["created"] += 1
    else:
        counts["existing"] += 1

    # 9. Synthetic Signed Lab, Radiology & Medication Orders (no verified findings)
    def _ensure_signed_order(order_code: str, order_type: str, dept_code: str, display_name: str, indication: str | None):
        existing = db.query(ClinicalOrder).filter(
            ClinicalOrder.encounter_id == inprog_enc.id,
            ClinicalOrder.order_code == order_code,
        ).first()
        if existing is not None:
            counts["existing"] += 1
            return existing, False
        order = ClinicalOrder(
            patient_id=users["patient_2"].id,
            encounter_id=inprog_enc.id,
            requested_by_user_id=users["doctor_card"].id,
            requested_by_doctor_id=doctors["doctor_card"].id,
            destination_department_id=dept_by_code[dept_code].id,
            order_type=order_type,
            priority="ROUTINE",
            order_code=order_code,
            display_name=display_name,
            clinical_indication=indication,
            status="SIGNED",
            version=2,
            signed_at=now_utc,
        )
        db.add(order)
        db.flush()
        db.add(ClinicalOrderEvent(
            order_id=order.id, sequence=1, order_version=1,
            from_status=None, to_status="DRAFT",
            actor_user_id=users["doctor_card"].id, actor_doctor_id=doctors["doctor_card"].id,
        ))
        db.add(ClinicalOrderEvent(
            order_id=order.id, sequence=2, order_version=2,
            from_status="DRAFT", to_status="SIGNED",
            actor_user_id=users["doctor_card"].id, actor_doctor_id=doctors["doctor_card"].id,
        ))
        counts["created"] += 1
        return order, True

    _ensure_signed_order("DEMO-LAB-CBC", "LAB", "LAB", "Synthetic Complete Blood Count (Demo)", "Synthetic baseline hematology review")
    rad_order, rad_created = _ensure_signed_order("DEMO-RAD-CXR", "IMAGING", "RAD", "Synthetic Chest Radiograph PA (Demo)", "Synthetic baseline imaging order")
    if rad_created:
        db.add(ImagingOrderDetail(
            order_id=rad_order.id,
            modality="XR",
            body_region="CHEST",
            requested_procedure="Synthetic Demo Chest Radiograph PA",
        ))
    med_order, med_created = _ensure_signed_order("DEMO-MED-001", "MEDICATION", "PHARM", "Synthetic Demo Tablet 500 mg", None)
    if med_created:
        db.add(MedicationOrderDetail(
            order_id=med_order.id,
            medication_identifier_system="LOCAL",
            medication_identifier="DEMO-MED-001",
            medication_display_name="Synthetic Demo Tablet 500 mg",
            dose=Decimal("500.0000"),
            dose_unit="mg",
            route="ORAL",
            frequency="ONCE DAILY",
            duration_value=5,
            duration_unit="DAYS",
            quantity=Decimal("5.000"),
            quantity_unit="TABLET",
            start_date=future_day,
            instructions="Synthetic demo prescription (dispensing disabled).",
            allergy_review_id=allergy_review.id,
            allergy_warning_snapshot=[],
            allergy_acknowledged_at=now_utc,
        ))

    # 10. Emergency Requests
    emerg_req = db.query(EmergencyRequest).filter(
        EmergencyRequest.patient_id == users["patient_1"].id,
        EmergencyRequest.location == "Demo Outpatient Waiting Area",
    ).first()
    if emerg_req is None:
        db.add(EmergencyRequest(
            patient_id=users["patient_1"].id,
            severity="HIGH",
            status="REQUESTED",
            symptoms="Synthetic demo symptom report for emergency queue verification",
            location="Demo Outpatient Waiting Area",
            contact_phone=users["patient_1"].mobile_no,
        ))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    emerg_assigned = db.query(EmergencyRequest).filter(
        EmergencyRequest.patient_id == users["patient_2"].id,
        EmergencyRequest.location == "Demo Emergency Bay 1",
    ).first()
    if emerg_assigned is None:
        db.add(EmergencyRequest(
            patient_id=users["patient_2"].id,
            severity="MEDIUM",
            status="ASSIGNED",
            symptoms="Synthetic demo assigned emergency request",
            location="Demo Emergency Bay 1",
            contact_phone=users["patient_2"].mobile_no,
            assigned_doctor_id=doctors["emerg_doctor"].id,
        ))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    # 11. Manual Billing & Unverified Insurance Records
    invoice = db.query(BillingInvoice).filter(BillingInvoice.invoice_number == "DEMO-INV-2026-0001").first()
    if invoice is None:
        invoice = BillingInvoice(
            invoice_number="DEMO-INV-2026-0001",
            creation_key="demo-inv-0001",
            patient_id=users["patient_1"].id,
            department_id=dept_by_code["GENMED"].id,
            appointment_id=appointments["conf_checkin"].id,
            encounter_id=checkin_enc.id,
            currency="INR",
            status="ISSUED",
            version=2,
            due_date=future_day + timedelta(days=14),
            created_by_user_id=users["billing_staff"].id,
            issued_at=now_utc,
            released_at=now_utc,
        )
        db.add(invoice)
        db.flush()
        charge = BillingCharge(
            invoice_id=invoice.id,
            tariff_id=tariff.id,
            description="Synthetic Outpatient Consultation (Demo)",
            quantity=Decimal("1.000"),
            unit_price=Decimal("500.00"),
            line_total=Decimal("500.00"),
            source_type="MANUAL",
            source_id=None,
            idempotency_key="demo-chg-0001",
            created_by_user_id=users["billing_staff"].id,
        )
        db.add(charge)
        db.flush()
        db.add(BillingPayment(
            invoice_id=invoice.id,
            amount=Decimal("500.00"),
            currency="INR",
            method="CASH",
            reference="DEMO-MANUAL-CASH-001",
            idempotency_key="demo-pay-0001",
            status="MANUALLY_RECORDED",
            recorded_by_user_id=users["billing_staff"].id,
            recorded_at=now_utc,
        ))
        db.add(BillingEvent(invoice_id=invoice.id, sequence=1, event_type="CREATED", actor_user_id=users["billing_staff"].id))
        db.add(BillingEvent(invoice_id=invoice.id, sequence=2, event_type="ISSUED", actor_user_id=users["billing_staff"].id))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    ciphertext, digest, last4 = secure_identifier("DEMO-MEM-0001")
    policy = db.query(InsurancePolicy).filter(
        InsurancePolicy.patient_id == users["patient_1"].id,
        InsurancePolicy.insurer_code == "DEMO-INS",
        InsurancePolicy.plan_code == "DEMO-PLAN-A",
        InsurancePolicy.member_identifier_digest == digest,
    ).first()
    if policy is None:
        policy = InsurancePolicy(
            patient_id=users["patient_1"].id,
            department_id=dept_by_code["GENMED"].id,
            insurer_code="DEMO-INS",
            insurer_name="Synthetic Demo Insurer",
            plan_code="DEMO-PLAN-A",
            member_identifier_ciphertext=ciphertext,
            member_identifier_digest=digest,
            member_last4=last4,
            policyholder_relationship="SELF",
            coverage_start=local_today,
            coverage_end=local_today + timedelta(days=365),
            status="UNVERIFIED",
            version=1,
            created_by_user_id=users["billing_staff"].id,
        )
        db.add(policy)
        db.flush()
        db.add(InsurancePolicyEvent(
            policy_id=policy.id,
            sequence=1,
            action="CREATED",
            actor_user_id=users["billing_staff"].id,
            reason="Synthetic demo policy (no live insurer integration)",
        ))
        counts["created"] += 1
    else:
        counts["existing"] += 1

    # 12. Notifications
    notif_specs = (
        ("patient_1", "Synthetic Demo Appointment Confirmed", "Your synthetic demo appointment is confirmed for follow-up check-in.", "APPOINTMENT"),
        ("doctor_card", "Synthetic Demo Appointment Request", "A synthetic demo patient appointment request is awaiting review.", "APPOINTMENT"),
        ("emerg_doctor", "Synthetic Demo Emergency Assigned", "A synthetic demo emergency request has been assigned to your queue.", "EMERGENCY"),
    )
    for u_key, title, message, n_type in notif_specs:
        existing_notif = db.query(Notification).filter(
            Notification.user_id == users[u_key].id,
            Notification.title == title,
        ).first()
        if existing_notif is None:
            db.add(Notification(user_id=users[u_key].id, title=title, message=message, type=n_type, is_read=False))
            counts["created"] += 1
        else:
            counts["existing"] += 1

    return counts


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Guarded synthetic demo seed for MediNexus.")
    parser.add_argument("--authorize-synthetic-demo", action="store_true", help="Explicit authorization opt-in.")
    parser.add_argument("--target-database", required=True, help="Expected PostgreSQL database name matching HMS_DATABASE_URL.")
    parser.add_argument("--target-host", required=True, help="Expected PostgreSQL host matching HMS_DATABASE_URL.")
    parser.add_argument("--password-mode", choices=("ephemeral", "prompt"), default="ephemeral")
    parser.add_argument("--credentials-out", help="Optional absolute outside-repo JSON path for ephemeral passwords (0600).")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None, *, environ: Mapping[str, str] | None = None) -> int:
    env = os.environ if environ is None else environ
    args = parse_args(argv)
    config = validate_target_environment(
        env,
        authorized_flag=args.authorize_synthetic_demo,
        target_database=args.target_database,
        target_host=args.target_host,
    )
    out_path = validate_credentials_output_path(args.credentials_out) if args.credentials_out else None

    if args.password_mode == "prompt":
        passwords = prompt_passwords()
    else:
        if out_path is None:
            raise DemoSeedSafetyError("Ephemeral mode requires --credentials-out <outside-repo-path> so passwords are never printed or lost.")
        passwords = generate_ephemeral_passwords()

    from src.database import SessionLocal, require_current_schema
    require_current_schema()

    db = SessionLocal()
    try:
        counts = seed_demo_data(db, timezone_name=config.timezone_name, passwords=passwords)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

    if out_path is not None:
        write_ephemeral_credentials(out_path, passwords)

    print(
        f"Synthetic demo seed complete for {config.database_name}@{config.host}: "
        f"created={counts['created']} existing={counts['existing']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
