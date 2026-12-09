"""Opt-in QA-BATCH-01A proof on the exact approved empty Linux disposable database."""
import asyncio
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

sys.path.insert(0, os.path.dirname(__file__))
from disposable_lab_harness import require_target, read_only_snapshot, require_empty_rows, verify_identity
from linux_persisted_guard import persisted_target, persisted_system_id, persisted_connect_args
from src.schema_registry import current_metadata
from src.models import User, Doctor, Department, PasswordResetOTP, ClinicalConversation
from src.auth import get_password_hash, verify_password
from src.services.otp_service import otp_service, _hash_otp
from src.routers.password_reset import reset_password
from src.schemas.password_reset import ResetPasswordRequest
from src.routers.doctors_router import create_doctor, DoctorCreate
from src.routers.clinical_chat_router import _commit_clinician_write
from src.clinical_chat.orchestration import orchestrator


pytestmark = pytest.mark.skipif(os.environ.get("HMS_QA_BATCH_01A_PERSISTED") != "1",
                                reason="Exact disposable QA-BATCH-01A opt-in required")
TABLES = tuple(current_metadata().tables)


@pytest.fixture
def lab():
    target = persisted_target()
    assert target is not None
    url = require_target(target=target)
    engine = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target),
                           pool_size=4, max_overflow=0)
    before = read_only_snapshot(engine, url, TABLES, persisted_system_id(target), target=target)
    require_empty_rows(before)
    marker = uuid4().hex
    base = 1_500_000_000 + uuid4().int % 200_000_000
    patient, other, clinician, department, doctor, conversation = (base + n for n in range(6))
    emails = [f"qa01a-{marker}@example.test", f"qa01a-other-{marker}@example.test",
              f"qa01a-doctor-{marker}@example.test", f"qa01a-created-{marker}@example.test"]
    original_hash = get_password_hash("SyntheticOld1!")
    with Session(engine) as db:
        db.add_all([
            User(id=patient, email=emails[0], mobile_no="7000000001", full_name="Synthetic A", role="patient", password_hash=original_hash),
            User(id=other, email=emails[1], mobile_no="7000000002", full_name="Synthetic B", role="patient", password_hash=original_hash),
            User(id=clinician, email=emails[2], mobile_no="7000000003", full_name="Synthetic Clinician", role="doctor", password_hash=original_hash),
            Department(id=department, name="QA01A-" + marker, code="Q" + marker[:12]),
        ])
        db.flush()
        db.add(Doctor(id=doctor, user_id=clinician, department_id=department,
                      specialization="Synthetic", qualification="Synthetic", status="Active"))
        db.commit()
    try:
        yield dict(engine=engine, url=url, target=target, marker=marker, emails=emails,
                   patient=patient, other=other, clinician=clinician, department=department,
                   doctor=doctor, conversation=conversation, original_hash=original_hash)
    finally:
        # Delete only identities owned by this test. Every table returns to the zero-row baseline.
        with engine.begin() as conn:
            verify_identity(conn, url, persisted_system_id(target), target=target)
            conn.execute(text("DELETE FROM clinical_conversations WHERE id=:id"), {"id": conversation})
            conn.execute(text("DELETE FROM audit_logs WHERE user_id IN (:p,:o,:d)"),
                         {"p": patient, "o": other, "d": clinician})
            conn.execute(text("DELETE FROM password_reset_otp WHERE email IN (:a,:b,:c,:new)"),
                         dict(zip(("a", "b", "c", "new"), emails)))
            conn.execute(text("DELETE FROM doctors WHERE user_id IN (SELECT id FROM users WHERE email=:email)"),
                         {"email": emails[3]})
            conn.execute(text("DELETE FROM users WHERE email=:email"), {"email": emails[3]})
            conn.execute(text("DELETE FROM doctors WHERE id=:id"), {"id": doctor})
            conn.execute(text("DELETE FROM users WHERE id IN (:p,:o,:d)"),
                         {"p": patient, "o": other, "d": clinician})
            conn.execute(text("DELETE FROM departments WHERE id=:id"), {"id": department})
        engine.dispose()
        verifier = create_engine(url, hide_parameters=True, connect_args=persisted_connect_args(target))
        try:
            require_empty_rows(read_only_snapshot(verifier, url, TABLES, persisted_system_id(target), target=target))
        finally:
            verifier.dispose()


def _reset(engine, email, code):
    req = ResetPasswordRequest(email=email, otp=code, password="SyntheticNew1!", confirm_password="SyntheticNew1!")
    with Session(engine) as db:
        return asyncio.run(reset_password(req, db=db, _limiter=None)).success


def _read(lab, query, params):
    with lab["engine"].connect() as conn:
        with conn.begin():
            conn.execute(text("SET TRANSACTION READ ONLY"))
            verify_identity(conn, lab["url"], persisted_system_id(lab["target"]), target=lab["target"])
            return conn.execute(text(query), params).all()


def test_verified_reset_expiry_binding_replay_and_committed_effect(lab):
    email, other = lab["emails"][:2]
    with Session(lab["engine"]) as db:
        ok, _, code = otp_service.create_otp_for_email(db, email.upper())
        assert ok
        assert otp_service.verify_otp_for_email(db, email, code)[0]
    assert not _reset(lab["engine"], other, code)
    assert _reset(lab["engine"], email, code)
    assert not _reset(lab["engine"], email, code)
    row = _read(lab, "SELECT password_hash FROM users WHERE id=:id", {"id": lab["patient"]})[0]
    assert verify_password("SyntheticNew1!", row[0])
    assert _read(lab, "SELECT count(*) FROM password_reset_otp WHERE email=:email", {"email": email})[0][0] == 0
    with Session(lab["engine"]) as db:
        db.add(PasswordResetOTP(email=email, otp=_hash_otp("123456"), verified=True,
                                expires_at=datetime.now(timezone.utc) - timedelta(seconds=1)))
        db.commit()
    assert not _reset(lab["engine"], email, "123456")
    assert _read(lab, "SELECT password_hash FROM users WHERE id=:id", {"id": lab["patient"]})[0][0] == row[0]


def test_two_connections_consume_only_one_verified_challenge(lab):
    email = lab["emails"][0]
    with Session(lab["engine"]) as db:
        ok, _, code = otp_service.create_otp_for_email(db, email)
        assert ok and otp_service.verify_otp_for_email(db, email, code)[0]
    barrier = Barrier(2)
    def attempt():
        barrier.wait(timeout=10)
        return _reset(lab["engine"], email, code)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: attempt(), range(2)))
    assert sorted(results) == [False, True]
    assert _read(lab, "SELECT count(*) FROM password_reset_otp WHERE email=:email", {"email": email})[0][0] == 0


def test_password_and_challenge_roll_back_together_on_late_failure(lab):
    email = lab["emails"][0]
    with Session(lab["engine"]) as db:
        ok, _, code = otp_service.create_otp_for_email(db, email)
        assert ok and otp_service.verify_otp_for_email(db, email, code)[0]
    with Session(lab["engine"]) as db:
        req = ResetPasswordRequest(email=email, otp=code, password="SyntheticNew1!", confirm_password="SyntheticNew1!")
        def fail_commit():
            db.flush()
            raise RuntimeError("synthetic late commit failure")
        with patch.object(db, "commit", side_effect=fail_commit):
            with pytest.raises(RuntimeError, match="synthetic late commit failure"):
                asyncio.run(reset_password(req, db=db, _limiter=None))
    assert _read(lab, "SELECT password_hash FROM users WHERE id=:id", {"id": lab["patient"]})[0][0] == lab["original_hash"]
    assert _read(lab, "SELECT count(*) FROM password_reset_otp WHERE email=:email", {"email": email})[0][0] == 1


def test_doctor_creation_rollback_and_committed_success(lab):
    data = DoctorCreate(email=lab["emails"][3], password="SyntheticNew1!", full_name="Synthetic New Doctor",
                        mobile_no="7000000004", department_id=lab["department"],
                        specialization="Synthetic", qualification="Synthetic")
    with Session(lab["engine"]) as db:
        original_flush = db.flush
        def fail_doctor(*args, **kwargs):
            if any(isinstance(item, Doctor) for item in db.new):
                raise RuntimeError("synthetic doctor insert failure")
            return original_flush(*args, **kwargs)
        with patch.object(db, "flush", side_effect=fail_doctor):
            with pytest.raises(RuntimeError, match="synthetic doctor insert failure"):
                create_doctor(data, db=db, current_user=None)
    assert _read(lab, "SELECT count(*) FROM users WHERE email=:email", {"email": data.email})[0][0] == 0
    with Session(lab["engine"]) as db:
        result = create_doctor(data, db=db, current_user=None)
    assert _read(lab, "SELECT count(*) FROM doctors WHERE id=:id", {"id": result["doctor_id"]})[0][0] == 1


def test_clinician_action_rollback_then_persistence(lab):
    with Session(lab["engine"]) as db:
        db.add(ClinicalConversation(id=lab["conversation"], patient_id=lab["patient"],
                                    assigned_doctor_id=lab["doctor"], department_id=lab["department"],
                                    status="DOCTOR_RESPONDED", urgency="NORMAL", escalation_status="NONE"))
        db.commit()
    def act(fail):
        with Session(lab["engine"]) as db:
            conv = db.query(ClinicalConversation).filter(ClinicalConversation.id == lab["conversation"]).with_for_update().first()
            def stage():
                updated = orchestrator.resolve_conversation(db, conv, lab["clinician"], "Synthetic review")
                if fail:
                    raise RuntimeError("synthetic later operation failure")
                return updated
            return _commit_clinician_write(db, stage)
    with pytest.raises(RuntimeError, match="synthetic later operation failure"):
        act(True)
    params = {"id": lab["conversation"]}
    assert _read(lab, "SELECT status FROM clinical_conversations WHERE id=:id", params)[0][0] == "DOCTOR_RESPONDED"
    assert _read(lab, "SELECT count(*) FROM clinical_events WHERE conversation_id=:id", params)[0][0] == 0
    act(False)
    assert _read(lab, "SELECT status FROM clinical_conversations WHERE id=:id", params)[0][0] == "RESOLVED"
    assert _read(lab, "SELECT count(*) FROM clinical_events WHERE conversation_id=:id", params)[0][0] == 1
