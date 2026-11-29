import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from src.routers import admin_router, auth_router


class RegistrationCursor:
    def __init__(self, inserted_user):
        self.inserted_user = inserted_user
        self.fetchone_calls = 0
        self.statements = []
        self.closed = False

    def execute(self, statement, params=None):
        self.statements.append((statement, params))

    def fetchone(self):
        self.fetchone_calls += 1
        if self.fetchone_calls <= 2:
            return None
        return self.inserted_user

    def close(self):
        self.closed = True


class RegistrationConnection:
    def __init__(self, inserted_user):
        self.db_cursor = RegistrationCursor(inserted_user)
        self.committed = False
        self.rolled_back = False
        self.closed = False

    def cursor(self, dictionary=False):
        assert dictionary is True
        return self.db_cursor

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


def valid_registration_payload():
    return auth_router.UserCreate(
        email="new.patient@example.test",
        mobile_no="9876543210",
        blood_group="O+",
        password="strong-pass-123",
        full_name="New Patient",
    )


def test_registration_uses_postgres_returning_id(monkeypatch):
    connection = RegistrationConnection({"id": 41})
    token_data = {}
    monkeypatch.setattr(auth_router, "get_db_connection", lambda: connection)
    monkeypatch.setattr(auth_router, "get_password_hash", lambda password: "hashed")
    monkeypatch.setattr(
        auth_router,
        "create_access_token",
        lambda data, expires_delta: token_data.update(data) or "signed-token",
    )

    result = asyncio.run(auth_router.register(valid_registration_payload(), _limiter=None))

    assert "RETURNING id" in connection.db_cursor.statements[-1][0]
    assert token_data["user_id"] == 41
    assert result["access_token"] == "signed-token"
    assert connection.committed is True
    assert connection.closed is True
    assert connection.db_cursor.closed is True


def test_registration_fails_closed_when_insert_returns_no_id(monkeypatch):
    connection = RegistrationConnection(None)
    monkeypatch.setattr(auth_router, "get_db_connection", lambda: connection)
    monkeypatch.setattr(auth_router, "get_password_hash", lambda password: "hashed")

    with pytest.raises(HTTPException) as error:
        asyncio.run(auth_router.register(valid_registration_payload(), _limiter=None))

    assert error.value.status_code == 500
    assert connection.rolled_back is True
    assert connection.committed is False
    assert connection.closed is True


def test_empty_admin_audit_log_does_not_create_events():
    db = MagicMock()
    db.query.return_value.order_by.return_value.limit.return_value.all.return_value = []

    result = asyncio.run(
        admin_router.get_admin_logs(db=db, current_user=SimpleNamespace(user_id=7))
    )

    assert result == {"logs": []}
    db.add.assert_not_called()
    db.commit.assert_not_called()