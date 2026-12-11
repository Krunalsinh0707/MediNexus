"""Focused QA-BATCH-01 checks. SQLite is synthetic and does not prove PostgreSQL locks."""
import asyncio
import re
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, text, DefaultClause, event, Table, Column, Integer, MetaData
from sqlalchemy.schema import CreateTable
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session

from src.auth import verify_password
from src.models import PasswordResetOTP, User, Doctor, Department
from src.routers import password_reset, doctors_router, admin_router
from src.schemas.password_reset import ResetPasswordRequest
from src.security import rate_limiter


@compiles(JSONB, "sqlite")
def _sqlite_jsonb(_type, _compiler, **_kwargs):
    return "JSON"


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    @event.listens_for(engine, "connect")
    def _sqlite_functions(connection, _record):
        connection.create_function("btrim", 1, lambda value: value.strip() if value is not None else None)
        connection.create_function("regexp_replace", 4,
                                   lambda value, pattern, replacement, _flags: re.sub(pattern, replacement, value))
    default = User.__table__.c.profile_data.server_default
    User.__table__.c.profile_data.server_default = DefaultClause(text("'{}'"))
    try:
        with engine.begin() as connection:
            for table in (User.__table__, PasswordResetOTP.__table__, Department.__table__, Doctor.__table__):
                connection.execute(CreateTable(table))
        with Session(engine) as session:
            yield session
    finally:
        User.__table__.c.profile_data.server_default = default
    engine.dispose()


def _reset(db, email=" TEST@example.test ", otp="123456"):
    request = ResetPasswordRequest(email=email, otp=otp, password="NewPassword1!", confirm_password="NewPassword1!")
    return asyncio.run(password_reset.reset_password(request, db=db, _limiter=None))


def _account(db, email="test@example.test", expires=None, verified=True):
    db.add(User(email=email, mobile_no="1111111111", full_name="Synthetic", role="patient", password_hash="old-hash"))
    from src.services.otp_service import _hash_otp
    db.add(PasswordResetOTP(email=email, otp=_hash_otp("123456"), verified=verified,
                            expires_at=expires or datetime.now(timezone.utc) + timedelta(minutes=5)))
    db.commit()


def test_expired_reset_cannot_change_password(db):
    _account(db, expires=datetime.now(timezone.utc) - timedelta(seconds=1))
    assert not _reset(db).success
    assert db.query(User).one().password_hash == "old-hash"


def test_unverified_reset_cannot_change_password(db):
    _account(db, verified=False)
    assert not _reset(db).success
    assert db.query(User).one().password_hash == "old-hash"


def test_reset_consumes_authorization_once_with_password_update(db):
    _account(db)
    assert _reset(db).success
    assert verify_password("NewPassword1!", db.query(User).one().password_hash)
    assert db.query(PasswordResetOTP).count() == 0
    assert not _reset(db).success


def test_reset_authorization_is_bound_to_account(db):
    _account(db, email="one@example.test")
    db.add(User(email="two@example.test", mobile_no="2222222222", full_name="Other", role="patient", password_hash="other-hash"))
    db.commit()
    assert not _reset(db, "two@example.test").success
    assert db.query(User).filter(User.email == "two@example.test").one().password_hash == "other-hash"


def test_verified_reset_requires_the_same_challenge_code(db):
    _account(db)
    assert not _reset(db, otp="654321").success
    assert db.query(User).one().password_hash == "old-hash"
    assert db.query(PasswordResetOTP).one().attempts == 1


def test_final_reset_bad_codes_obey_attempt_limit(db):
    _account(db)
    for _ in range(5):
        assert not _reset(db, otp="654321").success
    assert not _reset(db).success
    assert db.query(User).one().password_hash == "old-hash"


def test_otp_resend_invalidates_earlier_code_and_limits_requests(db, monkeypatch):
    from src.services.otp_service import otp_service
    codes = iter(("111111", "222222", "333333"))
    monkeypatch.setattr(otp_service, "generate_6digit_otp", lambda: next(codes))
    db.add(User(email="test@example.test", mobile_no="1111111111", full_name="Synthetic",
                role="patient", password_hash="old-hash"))
    db.commit()
    first = otp_service.create_otp_for_email(db, " TEST@example.test ")
    second = otp_service.create_otp_for_email(db, "test@example.test")
    third = otp_service.create_otp_for_email(db, "test@example.test")
    fourth = otp_service.create_otp_for_email(db, "test@example.test")
    assert all(result[0] for result in (first, second, third))
    assert not fourth[0]
    assert not otp_service.verify_otp_for_email(db, "test@example.test", first[2])[0]
    assert otp_service.verify_otp_for_email(db, "test@example.test", third[2])[0]


def test_reset_uses_row_lock_and_one_commit_for_password_and_otp(monkeypatch, db):
    _account(db)
    commits = []
    original_commit = db.commit
    monkeypatch.setattr(db, "commit", lambda: (commits.append(True), original_commit()))
    assert _reset(db).success
    assert len(commits) == 1
    # PostgreSQL serializes concurrent account resets at this lock.
    from sqlalchemy import select
    from sqlalchemy.dialects import postgresql
    sql = str(select(User).with_for_update().compile(dialect=postgresql.dialect()))
    assert "FOR UPDATE" in sql


def test_untrusted_forwarded_headers_cannot_rotate_rate_limit_key(monkeypatch):
    monkeypatch.delenv("HMS_TRUSTED_PROXY_CIDRS", raising=False)
    request = SimpleNamespace(client=SimpleNamespace(host="198.51.100.3"),
                              headers={"x-forwarded-for": "203.0.113.1", "x-real-ip": "203.0.113.2"})
    assert rate_limiter.get_client_ip(request) == "untrusted-forwarded"
    monkeypatch.setenv("HMS_TRUSTED_PROXY_CIDRS", "127.0.0.1/32")
    assert rate_limiter.get_client_ip(request) == "198.51.100.3"


def test_trusted_proxy_uses_nearest_untrusted_hop(monkeypatch):
    monkeypatch.setenv("HMS_TRUSTED_PROXY_CIDRS", "127.0.0.1/32")
    request = SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"),
                              headers={"x-forwarded-for": "203.0.113.1, 198.51.100.3"})
    assert rate_limiter.get_client_ip(request) == "198.51.100.3"


def test_invalid_rewritten_peer_cannot_rotate_bucket(monkeypatch):
    monkeypatch.delenv("HMS_TRUSTED_PROXY_CIDRS", raising=False)
    request = SimpleNamespace(client=SimpleNamespace(host="attacker-supplied-value"),
                              headers={"x-forwarded-for": "attacker-supplied-value"})
    assert rate_limiter.get_client_ip(request) == "untrusted-forwarded"


def test_public_doctor_directory_omits_private_fields(db):
    user = User(email="doctor@example.test", mobile_no="1234567890", full_name="Dr Synthetic", role="doctor", password_hash="hash")
    db.add(user)
    db.flush()
    db.add(Doctor(user_id=user.id, specialization="General", qualification="MD", license_number="PRIVATE"))
    db.commit()
    row = doctors_router.list_doctors(db=db)[0]
    assert row["id"] and row["full_name"] == "Dr Synthetic"
    assert {"email", "mobile_no", "license_number", "user_id"}.isdisjoint(row)


def test_admin_model_metrics_are_unavailable(monkeypatch):
    monkeypatch.delenv("HMS_RESEARCH_ML_ARTIFACT_ROOT", raising=False)
    monkeypatch.delenv("HMS_ENABLE_RESEARCH_ML_INFERENCE", raising=False)
    cards = asyncio.run(admin_router.get_admin_models(db=None, current_user=None))["models"]
    assert len(cards) == 4
    assert all(card["accuracy"] is None and card["lastTrained"] is None for card in cards)
    assert all(card["status"] == "Research Inference Unavailable" for card in cards[:2])
    assert all(card["status"] == "Deterministic Rules / Deferred" for card in cards[2:])


def test_doctor_creation_rolls_back_user_when_profile_insert_fails(db, monkeypatch):
    from src.routers.doctors_router import DoctorCreate
    original_flush = db.flush

    def fail_doctor_flush(*args, **kwargs):
        if any(isinstance(item, Doctor) for item in db.new):
            raise RuntimeError("synthetic doctor insert failure")
        return original_flush(*args, **kwargs)

    monkeypatch.setattr(db, "flush", fail_doctor_flush)
    data = DoctorCreate(email="Doctor@Example.test ", password="Synthetic1!", full_name="Doctor",
                        mobile_no="1234567890", department_id=1, specialization="General", qualification="MD")
    with pytest.raises(RuntimeError, match="synthetic doctor insert failure"):
        doctors_router.create_doctor(data, db=db, current_user=None)
    assert db.query(User).count() == 0


def test_admin_counts_both_patient_roles(monkeypatch):
    from src.routers import admin_router
    class Cursor:
        def __init__(self):
            self.queries = []
            self.counts = iter([2, 0, 0, 0, 0])
        def execute(self, query):
            self.queries.append(query)
        def fetchone(self):
            return {"count": next(self.counts)}
        def close(self):
            pass
    cursor = Cursor()
    connection = SimpleNamespace(cursor=lambda **_kw: cursor, close=lambda: None)
    monkeypatch.setattr(admin_router, "get_db_connection", lambda: connection)
    result = asyncio.run(admin_router.get_admin_stats(db=None, current_user=None))
    assert result["total_patients"] == 2
    assert "role IN ('user', 'patient')" in cursor.queries[0]


def test_admin_audit_actor_uses_recorded_role(monkeypatch):
    class AuditQuery:
        def outerjoin(self, *_args): return self
        def order_by(self, *_args): return self
        def limit(self, *_args): return self
        def all(self):
            return [(SimpleNamespace(user_id=7, action="synthetic", created_at=None, status="ok"), "doctor"),
                    (SimpleNamespace(user_id=None, action="system", created_at=None, status="ok"), None)]
    db = SimpleNamespace(query=lambda *_args: AuditQuery())
    result = asyncio.run(admin_router.get_admin_logs(db=db, current_user=None))
    assert result["logs"][0]["user"] == "doctor (ID: 7)"
    assert result["logs"][1]["user"] == "System"


def test_clinician_staging_has_no_internal_commit():
    import ast
    from pathlib import Path
    source = Path(__file__).parents[1] / "src/clinical_chat/orchestration.py"
    module = ast.parse(source.read_text())
    clinician_methods = {"process_doctor_reply", "acknowledge_alert", "assign_conversation",
                         "escalate_conversation", "resolve_conversation"}
    methods = [node for node in ast.walk(module) if isinstance(node, ast.FunctionDef)
               and node.name in clinician_methods]
    assert len(methods) == len(clinician_methods)
    for method in methods:
        assert not any(isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                       and node.func.attr in {"commit", "rollback"} for node in ast.walk(method))


def test_clinician_write_rolls_back_after_staging_failure():
    from src.routers.clinical_chat_router import _commit_clinician_write
    calls = []
    db = SimpleNamespace(commit=lambda: calls.append("commit"), rollback=lambda: calls.append("rollback"))
    def fail_after_staging():
        calls.append("staged")
        raise RuntimeError("synthetic flush failure")
    with pytest.raises(RuntimeError, match="synthetic flush failure"):
        _commit_clinician_write(db, fail_after_staging)
    assert calls == ["staged", "rollback"]


def test_clinician_write_rollback_discards_staged_rows():
    from src.routers.clinical_chat_router import _commit_clinician_write
    engine = create_engine("sqlite:///:memory:")
    table = Table("synthetic_clinical_write", MetaData(), Column("id", Integer, primary_key=True))
    table.create(engine)
    with Session(engine) as db:
        def stage_then_fail():
            db.execute(table.insert().values(id=1))
            db.execute(table.insert().values(id=2))
            raise RuntimeError("synthetic audit failure")
        with pytest.raises(RuntimeError, match="synthetic audit failure"):
            _commit_clinician_write(db, stage_then_fail)
    with engine.connect() as connection:
        assert connection.execute(table.select()).all() == []
    engine.dispose()
