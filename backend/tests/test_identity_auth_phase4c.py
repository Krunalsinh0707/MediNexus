"""Source-only identity and authentication regression tests for Phase 4C."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from src import auth
from src.routers import auth_router, password_reset


class _Cursor:
    def __init__(self, rows):
        self.rows = iter(rows)
        self.statements = []
        self.closed = False

    def execute(self, statement, params=None):
        self.statements.append((statement, params))

    def fetchone(self):
        return next(self.rows, None)

    def close(self):
        self.closed = True


class _Connection:
    def __init__(self, rows):
        self.cursor_instance = _Cursor(rows)
        self.committed = False
        self.closed = False

    def cursor(self, dictionary=False):
        assert dictionary is True
        return self.cursor_instance

    def commit(self):
        self.committed = True

    def close(self):
        self.closed = True


def test_password_hash_verification_accepts_only_the_original_password():
    password_hash = auth.get_password_hash("Synthetic-Password-4C!")
    assert auth.verify_password("Synthetic-Password-4C!", password_hash)
    assert not auth.verify_password("Wrong-Password-4C!", password_hash)


def test_token_validation_uses_current_database_role_instead_of_token_role():
    token = auth.create_access_token({
        "sub": "synthetic@example.test",
        "user_id": 41,
        "role": "patient",
    })
    query = MagicMock()
    query.filter.return_value.first.return_value = SimpleNamespace(
        id=41,
        email="synthetic@example.test",
        role="admin",
        password_hash="credentialed",
    )
    db = MagicMock()
    db.query.return_value = query

    identity = asyncio.run(auth.get_current_user(token=token, db=db))

    assert identity.user_id == 41
    assert identity.email == "synthetic@example.test"
    assert identity.role == "admin"


def test_invalid_token_and_non_admin_role_are_denied():
    with pytest.raises(HTTPException) as invalid:
        asyncio.run(auth.get_current_user(token="not-a-jwt", db=MagicMock()))
    assert invalid.value.status_code == 401

    with pytest.raises(HTTPException) as denied:
        asyncio.run(auth.get_current_admin(auth.TokenData(user_id=9, role="patient")))
    assert denied.value.status_code == 403


def test_failed_login_is_generic_and_closes_raw_connection(monkeypatch):
    connection = _Connection([None])
    monkeypatch.setattr(auth_router, "get_db_connection", lambda: connection)

    with pytest.raises(HTTPException) as denied:
        asyncio.run(auth_router.login(
            SimpleNamespace(username="absent@example.test", password="wrong"),
            _limiter=None,
        ))

    assert denied.value.status_code == 401
    assert denied.value.detail == "Invalid credentials"
    assert connection.cursor_instance.closed
    assert connection.closed
    assert "password_hash IS NOT NULL" in connection.cursor_instance.statements[0][0]


def test_registration_duplicate_stops_before_hash_insert_and_commit(monkeypatch):
    connection = _Connection([{"id": 77}])
    password_hash = MagicMock()
    monkeypatch.setattr(auth_router, "get_db_connection", lambda: connection)
    monkeypatch.setattr(auth_router, "get_password_hash", password_hash)

    with pytest.raises(HTTPException) as duplicate:
        asyncio.run(auth_router.register(
            auth_router.UserCreate(
                email="DUPLICATE@example.test",
                mobile_no="9876543210",
                blood_group="O+",
                password="Strong-Password-4C!",
                full_name="Synthetic Duplicate",
            ),
            _limiter=None,
        ))

    assert duplicate.value.status_code == 400
    assert duplicate.value.detail == "Email already registered"
    password_hash.assert_not_called()
    assert not connection.committed
    assert connection.cursor_instance.closed
    assert connection.closed


def test_forgot_password_uses_injected_session_and_mocked_delivery(monkeypatch):
    user = SimpleNamespace(full_name="Synthetic User", password_hash="credentialed")
    query = MagicMock()
    query.filter.return_value.first.return_value = user
    db = MagicMock()
    db.query.return_value = query
    create_otp = MagicMock(return_value=(True, "OTP Generated Successfully", "123456"))
    delivery = AsyncMock(return_value=True)
    monkeypatch.setattr(password_reset.otp_service, "create_otp_for_email", create_otp)
    monkeypatch.setattr(password_reset.email_service, "send_password_reset_otp", delivery)

    result = asyncio.run(password_reset.forgot_password(
        password_reset.ForgotPasswordRequest(email=" Synthetic@Example.Test "),
        request=SimpleNamespace(client=None, headers={}),
        db=db,
        _limiter=None,
    ))

    assert result.success is True
    create_otp.assert_called_once_with(
        db=db,
        email="synthetic@example.test",
        ip_address=None,
        user_agent=None,
    )
    delivery.assert_awaited_once_with(
        "synthetic@example.test", "123456", "Synthetic User"
    )
