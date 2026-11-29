"""Workforce tests use fake sessions; they never connect to PostgreSQL."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace as NS

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from src import workforce_service as service
from src.models import Base, User, Department, Doctor
from src.inpatient_models import Ward
from src.clinical_order_models import PharmacyStaffAssignment
from src.workforce_models import (WorkforceBase, WorkforceAssignment, WorkforceAssignmentEvent,
    WorkforceShift, WorkforceShiftEvent, WorkforceAttendance, WorkforceAttendanceEvent,
    WorkforceCorrectionRequest)
from src.schemas.workforce import (AssignmentCreate, AssignmentChange, ShiftCreate,
    ShiftChange, ClockOut, CorrectionCreate, CorrectionDecision)
from src.routers import workforce_router


class Q:
    def __init__(self, rows): self.rows = rows
    def filter(self, *args): return self
    def with_for_update(self): return self
    def populate_existing(self): return self
    def order_by(self, *args): return self
    def limit(self, *args): return self
    def offset(self, *args): return self
    def first(self): return self.rows[0] if self.rows else None
    def all(self): return self.rows


class DB:
    def __init__(self, rows=None): self.rows = rows or {}; self.added = []; self.rolled_back = False
    def query(self, model): return Q(self.rows.get(model, []))
    def get(self, model, key): return next((row for row in self.rows.get(model, []) if row.id == key), None)
    def add(self, row):
        self.added.append(row)
        if not getattr(row, "id", None): row.id = 100 + len(self.added)
    def flush(self): pass
    def commit(self): pass
    def rollback(self): self.rolled_back = True
    def get_bind(self): return object()


def denied(fn, status):
    with pytest.raises(HTTPException) as exc: fn()
    assert exc.value.status_code == status


def instant(hours=0): return datetime.now(timezone.utc) + timedelta(hours=hours)


def context():
    staff = NS(id=22, role="department_admin", password_hash="hash", full_name="Assigned Staff")
    department = NS(id=7, name="Pharmacy", code="PHARM")
    source = NS(id=12, user_id=22, department_id=7, assignment_role="PHARMACY_STAFF", is_active=1)
    db = DB({User: [staff], Department: [department], PharmacyStaffAssignment: [source]})
    return db, service.Actor(1, "hospital_admin"), staff, source


def assignment(**kw):
    values = dict(user_id=22, department_id=7, source_module="PHARMACY",
                  assignment_role="PHARMACY_STAFF", starts_at=instant(-1),
                  expires_at=instant(8), reason="Approved staffing request")
    values.update(kw)
    return AssignmentCreate(**values)


def test_schema_gate_and_model_isolation(monkeypatch):
    from src.schema_registry import current_metadata
    assert "workforce_assignments" not in Base.metadata.tables
    assert WorkforceAssignment.__table__.metadata is WorkforceBase.metadata
    assert "workforce_assignments" in current_metadata().tables
    monkeypatch.setattr(service, "inspect", lambda _: NS(get_table_names=lambda **__: []))
    denied(lambda: service.require_schema(DB()), 503)
    monkeypatch.setattr(service, "inspect", lambda _: (_ for _ in ()).throw(RuntimeError("catalog")))
    denied(lambda: service.require_schema(DB()), 503)


def test_assignment_uses_existing_identity_and_revocation_deactivates_source(monkeypatch):
    db, actor, staff, source = context()
    monkeypatch.setattr(service, "require_source_table", lambda db, module: None)
    row = service.grant(db, actor, assignment())
    assert row.user_id == staff.id and row.source_assignment_id == source.id
    assert any(isinstance(item, WorkforceAssignmentEvent) for item in db.added)
    service.change_assignment(db, actor, row, AssignmentChange(expected_version=1,
        action="SUSPEND", reason="Approved leave"))
    assert source.is_active == 0 and row.status == "SUSPENDED"
    service.change_assignment(db, actor, row, AssignmentChange(expected_version=2,
        action="REVOKE", reason="Assignment ended"))
    assert source.is_active == 0 and row.status == "REVOKED"
    denied(lambda: service.change_assignment(db, actor, row, AssignmentChange(expected_version=3,
        action="RESUME", reason="Unauthorized resume")), 409)


def test_expired_linked_assignment_denied_in_real_session_contract(monkeypatch):
    db, _, _, _ = context()
    row = NS(status="ACTIVE", starts_at=instant(-3), expires_at=instant(-1))
    db.rows[WorkforceAssignment] = [row]
    monkeypatch.setattr(service, "Session", DB)
    monkeypatch.setattr(service, "inspect", lambda _: NS(has_table=lambda *args, **kw: True))
    assert service.source_assignment_current(db, "PHARMACY", 12) is False
    row.expires_at = instant(3)
    assert service.source_assignment_current(db, "PHARMACY", 12) is True
    row.status = "REVOKED"
    assert service.source_assignment_current(db, "PHARMACY", 12) is False
    monkeypatch.setattr(service, "inspect", lambda _: (_ for _ in ()).throw(RuntimeError("catalog")))
    denied(lambda: service.source_assignment_current(db, "PHARMACY", 12), 503)


def test_revoking_old_suspension_preserves_newer_active_permission(monkeypatch):
    db, actor, _, source = context()
    monkeypatch.setattr(service, "require_source_table", lambda db, module: None)
    old = NS(id=31, user_id=22, department_id=7, source_module="PHARMACY",
             source_assignment_id=12, status="SUSPENDED", version=2, expires_at=None)
    newer = NS(id=32, status="ACTIVE")
    db.rows[WorkforceAssignment] = [newer]
    service.change_assignment(db, actor, old, AssignmentChange(
        expected_version=2, action="REVOKE", reason="Superseded by later assignment"))
    assert old.status == "REVOKED" and source.is_active == 1


def test_scope_and_least_privilege_reject_cross_department_and_patient(monkeypatch):
    db, actor, staff, _ = context()
    monkeypatch.setattr(service, "require_source_table", lambda db, module: None)
    denied(lambda: service.grant(db, service.Actor(2, "department_admin"), assignment()), 403)
    denied(lambda: service.grant(db, actor, assignment(department_id=99)), 422)
    staff.role = "patient"
    denied(lambda: service.grant(db, actor, assignment()), 422)
    staff.role = "department_admin"
    db.rows[Ward] = [NS(id=5, department_id=8, is_active=1)]
    denied(lambda: service.grant(db, actor, assignment(source_module="WARD",
        assignment_role="NURSE", ward_id=5)), 422)


def test_directory_exposes_legacy_permission_without_inventing_history(monkeypatch):
    db, _, staff, source = context()
    monkeypatch.setattr(service, "inspect", lambda _: NS(get_table_names=lambda **__: ["pharmacy_staff_assignments"]))
    rows = service.legacy_assignments(db, staff, None, [])
    assert rows[0]["source_assignment_id"] == source.id
    assert rows[0]["provenance"] == "LEGACY_UNMANAGED"
    assert rows[0]["history_available"] is False
    assert service.legacy_assignments(db, staff, None, [NS(source_module="PHARMACY",
        source_assignment_id=source.id)]) == []


def test_inactive_staff_account_remains_visible_but_cannot_receive_assignment(monkeypatch):
    db, actor, staff, _ = context()
    staff.password_hash = None
    monkeypatch.setattr(service, "legacy_assignments", lambda *args: [])
    view = workforce_router.staff_detail(staff.id, db, actor)
    assert view["active"] is False and view["staff_identifier"] == "STAFF-000022"
    denied(lambda: service.grant(db, actor, assignment()), 422)


def test_assignment_validation_rejects_forged_actor_and_bad_times():
    with pytest.raises(ValidationError): assignment(assigned_by_user_id=999)
    with pytest.raises(ValidationError): assignment(expires_at=instant(-2))
    with pytest.raises(ValidationError): assignment(starts_at=datetime.now())
    with pytest.raises(ValidationError): assignment(source_module="WARD", assignment_role="NURSE")


def test_shifts_need_assignment_and_detect_overlap(monkeypatch):
    db, actor, _, _ = context()
    data = ShiftCreate(user_id=22, department_id=7, title="Day shift",
                       starts_at=instant(1), ends_at=instant(9))
    denied(lambda: service.schedule(db, actor, data), 409)
    monkeypatch.setattr(service, "assigned_to_scope", lambda *args: True)
    old = NS(id=5, user_id=22, status="SCHEDULED", starts_at=instant(2), ends_at=instant(10))
    db.rows[WorkforceShift] = [old]
    denied(lambda: service.schedule(db, actor, data), 409)
    db.rows[WorkforceShift] = []
    row = service.schedule(db, actor, data)
    assert row.user_id == 22 and any(isinstance(e, WorkforceShiftEvent) for e in db.added)
    service.change_shift(db, actor, row, ShiftChange(expected_version=1, action="CANCEL",
        reason="Coverage changed"))
    assert row.status == "CANCELLED"
    denied(lambda: service.change_shift(db, actor, row, ShiftChange(expected_version=2,
        action="CANCEL", reason="Repeat cancellation")), 409)


def test_attendance_attribution_missing_out_and_preserved_correction_events(monkeypatch):
    db, admin, _, _ = context()
    worker = service.Actor(22, "department_admin")
    shift = NS(id=5, user_id=22, department_id=7, ward_id=None, status="SCHEDULED",
               starts_at=instant(-1), ends_at=instant(7))
    monkeypatch.setattr(service, "assigned_to_scope", lambda *args: True)
    attendance = service.clock_in(db, worker, shift)
    assert attendance.user_id == 22 and service.attendance_view(attendance)["missing_clock_out"]
    denied(lambda: service.clock_in(db, admin, shift), 403)
    monkeypatch.setattr(service, "now", lambda: instant(1))
    request = service.request_correction(db, worker, attendance,
        CorrectionCreate(proposed_clock_out_at=instant(0.5), reason="Missed clock out"))
    db.rows[WorkforceAttendance] = [attendance]
    service.decide_correction(db, admin, request, CorrectionDecision(
        decision="APPROVED", reason="Reviewed shift log"))
    assert request.reviewed_by_user_id == admin.user_id
    assert attendance.clocked_out_at == request.proposed_clock_out_at
    assert {e.action for e in db.added if isinstance(e, WorkforceAttendanceEvent)} == {"CLOCK_IN", "CORRECTION"}
    assert service.attendance_view(attendance)["hours"] is not None


def test_clock_out_and_correction_authorization(monkeypatch):
    db, admin, _, _ = context()
    worker = service.Actor(22, "department_admin")
    row = NS(id=6, shift_id=5, user_id=22, clocked_in_at=instant(-2), clocked_out_at=None, version=1)
    denied(lambda: service.clock_out(db, admin, row, ClockOut(expected_version=1)), 403)
    service.clock_out(db, worker, row, ClockOut(expected_version=1))
    assert row.version == 2 and row.clocked_out_at is not None
    denied(lambda: service.clock_out(db, worker, row, ClockOut(expected_version=1)), 409)
    denied(lambda: service.request_correction(db, admin, row,
        CorrectionCreate(proposed_clock_out_at=instant(-1), reason="Fix time")), 403)
    with pytest.raises(ValidationError): CorrectionCreate(proposed_clock_out_at=datetime.now(), reason="No timezone")


def test_router_paths_and_failure_rollback():
    db, actor, _, _ = context()
    paths = {route.path for route in workforce_router.router.routes}
    assert {"/workforce/staff", "/workforce/assignments", "/workforce/shifts",
            "/workforce/attendance", "/workforce/corrections"}.issubset(paths)
    denied(lambda: workforce_router.save(db, lambda: service.admin(
        service.Actor(2, "department_admin"))), 403)
    assert db.rolled_back
