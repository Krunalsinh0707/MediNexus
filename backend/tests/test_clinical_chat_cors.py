"""In-process checks of the production app's clinical chat CORS configuration."""

from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from src.api import app, _get_allowed_origins
from src.database import get_db
from src.routers import clinical_chat_router as chat_route


ORIGIN = "http://localhost:5173"
PATH = "/clinical-chat/conversations"
KEY = "9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141"
SNAPSHOT = {
    "id": 41, "title": "Synthetic consultation", "status": "OPEN",
    "urgency": "NORMAL", "escalation_status": "NONE",
    "created_at": "2026-12-03T00:00:00Z", "updated_at": "2026-12-03T00:00:00Z",
    "resolved_at": None, "messages": [],
}


def _preflight(client, origin=ORIGIN, headers="authorization,content-type,idempotency-key", method="POST"):
    return client.options(PATH, headers={
        "Origin": origin,
        "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": headers,
    })


def _header_names(value):
    return {part.strip().lower() for part in value.split(",")}


@pytest.fixture
def client():
    # Do not enter TestClient's lifespan: production startup checks PostgreSQL.
    instance = TestClient(app)
    yield instance
    instance.close()


def test_preflight_uses_actual_app_allowlist_and_does_not_run_action(monkeypatch, client):
    def forbidden(*_args, **_kwargs):
        pytest.fail("Preflight entered a clinical route")

    monkeypatch.setattr(chat_route.idempotency, "execute_keyed", forbidden)
    allowed = _preflight(client)
    assert allowed.status_code == 200
    assert allowed.headers["Access-Control-Allow-Origin"] == ORIGIN
    assert allowed.headers["Access-Control-Allow-Credentials"] == "true"
    assert {"authorization", "content-type", "accept", "origin", "x-requested-with", "idempotency-key"} <= _header_names(
        allowed.headers["Access-Control-Allow-Headers"]
    )
    assert _header_names(allowed.headers["Access-Control-Allow-Methods"]) == {
        "get", "post", "put", "delete", "patch", "options"
    }
    assert _preflight(client, headers="x-unapproved-clinical-header").status_code == 400
    assert _preflight(client, method="TRACE").status_code == 400


def test_unapproved_origin_is_not_granted_access(client):
    result = _preflight(client, origin="https://unapproved.invalid")
    assert result.status_code == 400
    assert "Access-Control-Allow-Origin" not in result.headers


def test_configured_default_origins_and_extra_origin_behavior(monkeypatch):
    monkeypatch.setenv("CORS_ALLOW_ORIGINS", "http://localhost:5173,https://synthetic.example")
    assert _get_allowed_origins() == [
        "http://localhost:5173", "http://127.0.0.1:5173",
        "http://localhost:5174", "http://127.0.0.1:5174",
        "https://synthetic.example",
    ]


def test_response_headers_exposed_on_clinical_paths(monkeypatch, client):
    app.dependency_overrides[get_db] = lambda: object()
    actor = SimpleNamespace(user_id=7, role="patient")
    app.dependency_overrides[chat_route.require_patient_role] = lambda: actor
    replayed = iter([False, True])
    monkeypatch.setattr(chat_route.idempotency, "execute_keyed", lambda *_a, **_k: (SNAPSHOT, next(replayed)))
    try:
        for expected in ("false", "true"):
            result = client.post(PATH, json={"title": "Synthetic consultation"},
                                 headers={"Origin": ORIGIN, "Idempotency-Key": KEY})
            assert result.status_code == 200
            assert result.headers["Idempotency-Replayed"] == expected
            assert result.headers["Cache-Control"] == "no-store"
            assert result.headers["Access-Control-Allow-Origin"] == ORIGIN
            assert {"idempotency-replayed", "retry-after"} <= _header_names(
                result.headers["Access-Control-Expose-Headers"]
            )
        monkeypatch.setattr(chat_route.idempotency, "reconcile", lambda *_a, **_k: None)
        pending = client.get(f"/clinical-chat/operations/conversation_create/{KEY}",
                             headers={"Origin": ORIGIN})
        assert pending.status_code == 202
        assert pending.headers["Retry-After"] == "2"
        assert pending.headers["Cache-Control"] == "no-store"
        assert "retry-after" in _header_names(pending.headers["Access-Control-Expose-Headers"])
        def busy(*_args, **_kwargs):
            raise HTTPException(status_code=409, detail={"code": "OPERATION_IN_PROGRESS"},
                                headers={"Retry-After": "2", "Cache-Control": "no-store"})
        monkeypatch.setattr(chat_route.idempotency, "execute_keyed", busy)
        in_progress = client.post(PATH, json={"title": "Synthetic consultation"},
                                  headers={"Origin": ORIGIN, "Idempotency-Key": KEY})
        assert in_progress.status_code == 409
        assert in_progress.headers["Retry-After"] == "2"
        assert in_progress.headers["Cache-Control"] == "no-store"
        assert "retry-after" in _header_names(in_progress.headers["Access-Control-Expose-Headers"])
    finally:
        app.dependency_overrides.clear()


def test_protected_clinical_route_still_requires_authentication(client):
    app.dependency_overrides[get_db] = lambda: object()
    try:
        result = client.post(PATH, json={"title": "Synthetic consultation"},
                             headers={"Origin": ORIGIN, "Idempotency-Key": KEY})
    finally:
        app.dependency_overrides.clear()
    assert result.status_code == 401
    assert result.headers["Access-Control-Allow-Origin"] == ORIGIN
