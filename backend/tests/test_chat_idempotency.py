"""Isolated synthetic contract tests; advisory-lock concurrency needs PostgreSQL."""

import base64
import json
import uuid
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from src.clinical_chat import idempotency
from src.models import ClinicalChatOperation
from src.routers import clinical_chat_router as chat_route
from src.auth import get_current_user
from src.database import get_db


KEY = "9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141"
OTHER_KEY = "03ecfda8-46c5-4891-8d33-75a22309297f"
TEST_SECRET_1 = bytes(range(32))
TEST_SECRET_2 = bytes(range(32, 64))
RESPONSE = {
    "conversation_id": 41, "status": "OPEN", "urgency": "NORMAL",
    "escalation_status": "NONE",
    "patient_message": {"id": 51, "body": "Synthetic hello", "created_at": None},
    "assistant_message": {"id": 52, "body": "Synthetic reply", "created_at": None},
    "intent": "GENERAL_INFORMATION", "workflow_state": None,
    "clarification_options": None, "action_result": None,
}


@pytest.fixture(autouse=True)
def synthetic_keys(monkeypatch):
    monkeypatch.setenv("HMS_CHAT_HMAC_ACTIVE_VERSION", "1")
    monkeypatch.setenv("HMS_CHAT_HMAC_KEYS_JSON", json.dumps({
        "1": base64.b64encode(TEST_SECRET_1).decode(),
    }))


class FakeDB:
    def __init__(self):
        self.rows = {}
        self.pending = []
        self.commits = 0
        self.rollbacks = 0
        self.lock_free = True
        self.fail_flush = False
        self.fail_after_commit = False

    def execute(self, statement, params=None):
        sql = str(statement)
        if "pg_try_advisory_xact_lock" in sql:
            return SimpleNamespace(scalar_one=lambda: self.lock_free)
        assert "lock_timeout" in sql or "pg_advisory_xact_lock" in sql
        return SimpleNamespace(scalar_one=lambda: True)

    def add(self, row):
        self.pending.append(row)

    def flush(self):
        if self.fail_flush:
            raise RuntimeError("synthetic operation persistence failure")

    def commit(self):
        self.commits += 1
        for row in self.pending:
            if isinstance(row, ClinicalChatOperation):
                self.rows[(row.actor_user_id, row.operation_type, row.key)] = row
        self.pending.clear()
        if self.fail_after_commit:
            self.fail_after_commit = False
            raise RuntimeError("synthetic lost acknowledgment")

    def rollback(self):
        self.rollbacks += 1
        self.pending.clear()


def lookup(db, actor, operation_type, key):
    return db.rows.get((actor, operation_type, key))


def run(db, *, actor=7, key=KEY, message="Synthetic hello", conversation_id=41,
        execute=None, authorize=None):
    return idempotency.execute_keyed(
        db, actor_id=actor, operation_type="patient_message", key_value=key,
        request_fields={"message": message}, conversation_id=conversation_id,
        authorize=authorize or (lambda _db, _id, _write: SimpleNamespace(id=conversation_id)),
        execute=execute or (lambda _db, _conv: (conversation_id, RESPONSE)),
    )


def test_uuid_v4_validation_and_operation_type():
    assert idempotency.parse_key(KEY) == uuid.UUID(KEY)
    for candidate in ("invalid", KEY.upper(), "9fcb2a8e-6b87-1f54-a76f-c7d1eb5bd141", KEY.replace("-", "")):
        with pytest.raises(HTTPException) as exc:
            idempotency.parse_key(candidate)
        assert exc.value.status_code == 400
    with pytest.raises(HTTPException) as exc:
        idempotency.parse_operation_type("doctor_reply")
    assert exc.value.detail["code"] == "INVALID_OPERATION_TYPE"


def test_canonicalization_matches_json_order_and_applied_defaults():
    first = idempotency.canonical_request("conversation_create", {"title": "Clinical Consultation", "initial_message": None})
    second = idempotency.canonical_request("conversation_create", {"initial_message": None, "title": "Clinical Consultation"})
    assert first == second
    assert idempotency.canonical_request("patient_message", {"message": "Hi"}, 41) != idempotency.canonical_request("patient_message", {"message": "Hi"}, 42)
    assert idempotency.canonical_request("patient_message", {"message": "Hi"}, 41) != idempotency.canonical_request("patient_message", {"message": "Hi "}, 41)


def test_validated_request_canonicalization_is_stable_and_distinguishes_changes():
    from src.schemas.clinical_chat import CreateConversationRequest, SendMessageRequest

    forms = ({}, {"title": "Clinical Consultation"},
             {"initial_message": None, "title": "Clinical Consultation"})
    canonical = [idempotency.canonical_request(
        "conversation_create", CreateConversationRequest.model_validate(form).model_dump())
        for form in forms]
    assert canonical[0] == canonical[1] == canonical[2]
    assert canonical[0] == idempotency.canonical_request(
        "conversation_create", CreateConversationRequest.model_validate(forms[0]).model_dump())
    changed = CreateConversationRequest.model_validate({"title": "Different synthetic title"})
    assert canonical[0] != idempotency.canonical_request("conversation_create", changed.model_dump())

    message = SendMessageRequest.model_validate({"message": "Synthetic hello"}).model_dump()
    same = SendMessageRequest.model_validate(dict(message)).model_dump()
    assert idempotency.canonical_request("patient_message", message, 41) == idempotency.canonical_request(
        "patient_message", same, 41)
    assert idempotency.canonical_request("patient_message", message, 41) != idempotency.canonical_request(
        "patient_message", message, 42)
    spaced = SendMessageRequest.model_validate({"message": "Synthetic hello "}).model_dump()
    assert idempotency.canonical_request("patient_message", message, 41) != idempotency.canonical_request(
        "patient_message", spaced, 41)


def test_first_success_replay_mismatch_and_cross_user(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    db = FakeDB()
    calls = []
    action = lambda _db, _conv: (calls.append(True) or 41, RESPONSE)
    first, replayed = run(db, execute=action)
    second, replayed_again = run(db, execute=action)
    assert first == second == RESPONSE
    assert (replayed, replayed_again) == (False, True)
    assert len(calls) == db.commits == 1
    with pytest.raises(HTTPException) as exc:
        run(db, message="Changed")
    assert exc.value.status_code == 409 and exc.value.detail["code"] == "IDEMPOTENCY_KEY_REUSED"
    assert db.commits == 1
    assert run(db, actor=8)[1] is False
    assert len(db.rows) == 2


def test_expected_action_rejection_is_replayed_without_reexecution(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    rejected = {**RESPONSE, "action_result": {"success": False, "error": "SLOT_UNAVAILABLE"}}
    db = FakeDB()
    first = run(db, execute=lambda *_: (41, rejected))
    second = run(db, execute=lambda *_: pytest.fail("rejected action must not repeat"))
    assert first == (rejected, False)
    assert second == (rejected, True)
    assert db.commits == 1


def test_hmac_rotation_and_missing_historical_key(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    db = FakeDB()
    run(db)
    monkeypatch.setenv("HMS_CHAT_HMAC_ACTIVE_VERSION", "2")
    monkeypatch.setenv("HMS_CHAT_HMAC_KEYS_JSON", json.dumps({
        "1": base64.b64encode(TEST_SECRET_1).decode(),
        "2": base64.b64encode(TEST_SECRET_2).decode(),
    }))
    assert run(db)[1] is True
    monkeypatch.setenv("HMS_CHAT_HMAC_KEYS_JSON", json.dumps({"2": base64.b64encode(TEST_SECRET_2).decode()}))
    with pytest.raises(HTTPException) as exc:
        run(db)
    assert exc.value.status_code == 503
    assert exc.value.detail["code"] == "IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE"
    assert db.commits == 1


@pytest.mark.parametrize("bad_value", [None, "{}", '{"1":"not-base64"}', '{"1":"YQ=="}'])
def test_bad_config_fails_before_action(monkeypatch, bad_value):
    if bad_value is None:
        monkeypatch.delenv("HMS_CHAT_HMAC_KEYS_JSON")
    else:
        monkeypatch.setenv("HMS_CHAT_HMAC_KEYS_JSON", bad_value)
    db = FakeDB()
    with pytest.raises(HTTPException) as exc:
        run(db, execute=lambda *_: pytest.fail("clinical action must not run"))
    assert exc.value.status_code == 503 and not db.pending and db.commits == 0


def test_precommit_failure_and_snapshot_validation_roll_back(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    db = FakeDB()
    with pytest.raises(RuntimeError):
        run(db, execute=lambda *_: (_ for _ in ()).throw(RuntimeError("synthetic precommit failure")))
    assert not db.rows
    with pytest.raises(Exception):
        run(db, execute=lambda *_: (41, {"invalid": "snapshot"}))
    assert not db.rows
    assert run(db)[1] is False


def test_operation_persistence_failure_and_postcommit_exception(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    db = FakeDB()
    db.fail_flush = True
    with pytest.raises(RuntimeError, match="persistence"):
        run(db)
    assert not db.rows and db.commits == 0
    db.fail_flush = False
    db.fail_after_commit = True
    with pytest.raises(RuntimeError, match="lost acknowledgment"):
        run(db)
    assert len(db.rows) == db.commits == 1
    assert run(db, execute=lambda *_: pytest.fail("must replay"))[1] is True


def test_operation_flush_failure_rolls_back_prepared_effects_and_allows_retry(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)

    class OperationFlushDB(FakeDB):
        def __init__(self):
            super().__init__()
            self.staged_effects = []
            self.committed_effects = []
            self.fail_operation_flush = True
            self.operation_flush_attempts = 0

        def flush(self):
            if any(isinstance(row, ClinicalChatOperation) for row in self.pending):
                self.operation_flush_attempts += 1
                if self.fail_operation_flush:
                    raise RuntimeError("synthetic completed-operation flush failure")

        def commit(self):
            super().commit()
            self.committed_effects.extend(self.staged_effects)
            self.staged_effects.clear()

        def rollback(self):
            super().rollback()
            self.staged_effects.clear()

    db = OperationFlushDB()
    action_calls = []

    def stage_action(_db, _conversation):
        action_calls.append(True)
        assert db.commits == 0  # No nested clinical commit before operation flush.
        db.staged_effects.extend(("patient_message", "assistant_message", "appointment",
                                  "notification", "audit"))
        return 41, RESPONSE

    with pytest.raises(RuntimeError, match="completed-operation flush failure"):
        run(db, execute=stage_action)
    assert db.operation_flush_attempts == 1 and len(action_calls) == 1
    assert db.commits == 0 and db.rollbacks == 1
    assert not db.pending and not db.rows and not db.staged_effects and not db.committed_effects

    db.fail_operation_flush = False
    result, replayed = run(db, execute=stage_action)
    assert result == RESPONSE and replayed is False
    assert db.commits == 1 and len(action_calls) == 2
    assert db.committed_effects == ["patient_message", "assistant_message", "appointment",
                                    "notification", "audit"]
    assert run(db, execute=lambda *_: pytest.fail("must replay")) == (RESPONSE, True)
    assert db.commits == 1 and len(action_calls) == 2


def test_replay_rechecks_authorization_and_skips_action(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    db = FakeDB()
    run(db)
    def revoked(_db, _id, _write):
        raise HTTPException(status_code=403, detail="Access denied")
    with pytest.raises(HTTPException) as exc:
        run(db, authorize=revoked, execute=lambda *_: pytest.fail("must not execute"))
    assert exc.value.status_code == 403


def test_reconciliation_completed_busy_missing_and_revoked(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    db = FakeDB()
    authorize = lambda _db, _id, _write: True
    kwargs = dict(actor_id=7, operation_type="patient_message", key_value=KEY, authorize=authorize)
    db.lock_free = False
    assert idempotency.reconcile(db, **kwargs) is None
    db.lock_free = True
    with pytest.raises(HTTPException) as exc:
        idempotency.reconcile(db, **kwargs)
    assert exc.value.status_code == 404
    run(db)
    assert idempotency.reconcile(db, **kwargs)["response"] == RESPONSE
    assert db.rollbacks >= 3
    with pytest.raises(HTTPException) as exc:
        idempotency.reconcile(db, actor_id=8, operation_type="patient_message", key_value=KEY, authorize=authorize)
    assert exc.value.status_code == 404
    with pytest.raises(HTTPException) as exc:
        idempotency.reconcile(db, **{**kwargs, "authorize": lambda *_: (_ for _ in ()).throw(HTTPException(status_code=403))})
    assert exc.value.status_code == 403
    db.rows[(7, "patient_message", uuid.UUID(KEY))].response_schema_version = 99
    with pytest.raises(HTTPException) as exc:
        idempotency.reconcile(db, **kwargs)
    assert exc.value.detail["code"] == "UNSUPPORTED_RESPONSE_SCHEMA"


def test_lock_identity_is_stable_and_scoped():
    key = uuid.UUID(KEY)
    assert idempotency.lock_id(7, "patient_message", key) == idempotency.lock_id(7, "patient_message", key)
    assert idempotency.lock_id(7, "patient_message", key) != idempotency.lock_id(8, "patient_message", key)
    assert idempotency.lock_id(7, "patient_message", key) != idempotency.lock_id(7, "conversation_create", key)


def test_lock_timeout_has_bounded_retry_contract():
    class TimedOut:
        sqlstate = "55P03"

    class TimedOutDB(FakeDB):
        def execute(self, statement, params=None):
            if "pg_advisory_xact_lock" in str(statement):
                raise OperationalError(str(statement), params, TimedOut())
            return super().execute(statement, params)

    with pytest.raises(HTTPException) as exc:
        run(TimedOutDB())
    assert exc.value.status_code == 409
    assert exc.value.detail["code"] == "OPERATION_IN_PROGRESS"
    assert exc.value.headers["Retry-After"] == "2"


def test_operation_lock_precedes_clinical_execution(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    order = []
    class OrderedDB(FakeDB):
        def execute(self, statement, params=None):
            if "pg_advisory_xact_lock" in str(statement):
                order.append("operation_lock")
            return super().execute(statement, params)
    def authorize(_db, _id, for_write):
        assert for_write
        order.append("conversation_lock")
        return SimpleNamespace(id=41)
    def action(_db, _conv):
        order.append("clinical_action")
        return 41, RESPONSE
    run(OrderedDB(), authorize=authorize, execute=action)
    assert order == ["operation_lock", "conversation_lock", "clinical_action"]


def _api_client(db, role="patient"):
    app = FastAPI()
    app.include_router(chat_route.router)
    actor = SimpleNamespace(user_id=7, role=role)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: actor
    app.dependency_overrides[chat_route.require_patient_role] = lambda: actor
    return TestClient(app)


def test_keyed_creation_and_reconciliation_headers(monkeypatch):
    snapshot = {
        "id": 41, "title": "Synthetic consultation", "status": "OPEN",
        "urgency": "NORMAL", "escalation_status": "NONE",
        "created_at": "2026-12-03T00:00:00Z", "updated_at": "2026-12-03T00:00:00Z",
        "resolved_at": None, "messages": [],
    }
    seen = []
    def execute_keyed(_db, **kwargs):
        seen.append(kwargs)
        assert kwargs["operation_type"] == "conversation_create"
        assert kwargs["request_fields"] == {"title": "Synthetic consultation", "initial_message": None}
        return snapshot, False
    monkeypatch.setattr(chat_route.idempotency, "execute_keyed", execute_keyed)
    monkeypatch.setattr(chat_route.idempotency, "reconcile", lambda *_args, **_kwargs: {
        "operation_type": "conversation_create", "response_status": 200, "response": snapshot,
    })
    with _api_client(FakeDB()) as client:
        first = client.post("/clinical-chat/conversations", json={"title": "Synthetic consultation"},
                            headers={"Idempotency-Key": KEY})
        assert first.status_code == 200 and first.headers["Idempotency-Replayed"] == "false"
        assert first.headers["Cache-Control"] == "no-store"
        reconciled = client.get(f"/clinical-chat/operations/conversation_create/{KEY}")
        assert reconciled.status_code == 200 and reconciled.headers["Cache-Control"] == "no-store"
        assert reconciled.json()["response"]["id"] == 41
    assert len(seen) == 1


def test_keyed_initial_creation_commits_snapshot_once(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    conv = SimpleNamespace(id=41, patient_id=7)
    snapshot = {
        "id": 41, "title": "Synthetic", "status": "OPEN", "urgency": "NORMAL",
        "escalation_status": "NONE", "created_at": "2026-12-03T00:00:00Z",
        "updated_at": "2026-12-03T00:00:00Z", "resolved_at": None, "messages": [],
    }
    class Query:
        def filter(self, *_): return self
        def populate_existing(self): return self
        def first(self): return conv
    class RouteDB(FakeDB):
        def query(self, _model): return Query()
    db = RouteDB()
    stage_calls = []
    def stage(_db, *_args):
        stage_calls.append(True)
        assert db.commits == 0
        return conv
    monkeypatch.setattr(chat_route.orchestrator, "stage_conversation", stage)
    monkeypatch.setattr(chat_route, "_patient_conversation_response", lambda *_: snapshot)
    monkeypatch.setattr(chat_route, "can_patient_access_conversation", lambda c, actor: c.patient_id == actor)
    with _api_client(db) as client:
        first = client.post("/clinical-chat/conversations", json={"title": "Synthetic"}, headers={"Idempotency-Key": KEY})
        second = client.post("/clinical-chat/conversations", json={"title": "Synthetic"}, headers={"Idempotency-Key": KEY})
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert first.headers["Idempotency-Replayed"] == "false"
    assert second.headers["Idempotency-Replayed"] == "true"
    assert len(stage_calls) == db.commits == len(db.rows) == 1


def test_equivalent_accepted_post_representations_replay_through_route(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    conv = SimpleNamespace(id=41, patient_id=7)
    snapshot = {
        "id": 41, "title": "Clinical Consultation", "status": "OPEN", "urgency": "NORMAL",
        "escalation_status": "NONE", "created_at": "2026-12-03T00:00:00Z",
        "updated_at": "2026-12-03T00:00:00Z", "resolved_at": None, "messages": [],
    }
    db = FakeDB()
    stages = []
    monkeypatch.setattr(chat_route, "_authorize_patient_conversation", lambda _db, target, _write: conv if target else None)
    monkeypatch.setattr(chat_route, "can_patient_access_conversation", lambda c, actor: c.patient_id == actor)
    monkeypatch.setattr(chat_route.orchestrator, "stage_conversation",
                        lambda *_: stages.append(True) or conv)
    monkeypatch.setattr(chat_route, "_patient_conversation_response", lambda *_: snapshot)
    with _api_client(db) as client:
        first = client.post("/clinical-chat/conversations", json={}, headers={"Idempotency-Key": KEY})
        reordered = client.post("/clinical-chat/conversations",
                                content='{"initial_message":null,"title":"Clinical Consultation"}',
                                headers={"Idempotency-Key": KEY, "Content-Type": "application/json"})
        explicit = client.post("/clinical-chat/conversations",
                               json={"title": "Clinical Consultation", "initial_message": None},
                               headers={"Idempotency-Key": KEY})
        changed = client.post("/clinical-chat/conversations",
                              json={"title": "Different synthetic title"},
                              headers={"Idempotency-Key": KEY})
    assert first.status_code == reordered.status_code == explicit.status_code == 200
    assert first.json() == reordered.json() == explicit.json()
    assert first.headers["Idempotency-Replayed"] == "false"
    assert reordered.headers["Idempotency-Replayed"] == explicit.headers["Idempotency-Replayed"] == "true"
    assert changed.status_code == 409 and changed.json()["detail"]["code"] == "IDEMPOTENCY_KEY_REUSED"
    assert len(stages) == db.commits == len(db.rows) == 1


def test_patient_safe_snapshots_strip_unapproved_fields_and_retain_response_text(monkeypatch):
    monkeypatch.setattr(idempotency, "_find", lookup)
    sentinels = {
        "authorization": "synthetic-auth-header-sentinel",
        "token": "synthetic-auth-token-sentinel",
        "provider_payload": "synthetic-provider-payload-sentinel",
        "hmac_secret": "synthetic-hmac-secret-sentinel",
        "request": "synthetic-http-request-sentinel",
        "ai_analyses": "synthetic-clinician-analysis-sentinel",
        "_sa_instance_state": "synthetic-model-metadata-sentinel",
    }
    creation = {
        "id": 41, "title": "Synthetic consultation", "status": "OPEN", "urgency": "NORMAL",
        "escalation_status": "NONE", "created_at": "2026-12-03T00:00:00Z",
        "updated_at": "2026-12-03T00:00:00Z", "resolved_at": None,
        "messages": [{"id": 51, "conversation_id": 41, "sender_type": "assistant",
                      "sender_user_id": None, "sender_name": "HealthBot AI Assistant",
                      "body": "Synthetic welcome", "created_at": "2026-12-03T00:00:00Z",
                      **sentinels}],
        **sentinels,
    }
    safe_creation = idempotency.validated_snapshot("conversation_create", creation)
    assert set(safe_creation) == set(idempotency.PatientSafeConversationResponse.model_fields)
    assert set(safe_creation["messages"][0]) == set(idempotency.PatientSafeConversationResponse.model_fields["messages"].annotation.__args__[0].model_fields)
    assert safe_creation["messages"][0]["body"] == "Synthetic welcome"

    message = {**RESPONSE, "patient_message": {**RESPONSE["patient_message"], **sentinels},
               "assistant_message": {**RESPONSE["assistant_message"], **sentinels},
               "action_result": {"success": True, "appointment_id": 91}, **sentinels}
    safe_message = idempotency.validated_snapshot("patient_message", message)
    assert set(safe_message) == set(idempotency.PatientMessageWriteResponse.model_fields)
    assert safe_message["patient_message"]["body"] == "Synthetic hello"
    assert safe_message["assistant_message"]["body"] == "Synthetic reply"
    assert safe_message["action_result"] == {"success": True, "appointment_id": 91}
    combined = json.dumps([safe_creation, safe_message])
    assert all(value not in combined for value in sentinels.values())

    db = FakeDB()
    first, replayed = run(db, execute=lambda *_: (41, message))
    assert not replayed and first == safe_message
    operation = lookup(db, 7, "patient_message", uuid.UUID(KEY))
    assert operation.response_json == safe_message
    replay, replayed = run(db, execute=lambda *_: pytest.fail("replay must not execute"))
    assert replayed and replay == safe_message
    reconciled = idempotency.reconcile(
        db, actor_id=7, operation_type="patient_message", key_value=KEY,
        authorize=lambda *_: True)
    assert reconciled == {"operation_type": "patient_message", "response_status": 200,
                          "response": safe_message}
    assert all(value not in json.dumps(reconciled) for value in sentinels.values())


def test_reconciliation_busy_and_invalid_type(monkeypatch):
    monkeypatch.setattr(chat_route.idempotency, "reconcile", lambda *_args, **_kwargs: None)
    with _api_client(FakeDB()) as client:
        busy = client.get(f"/clinical-chat/operations/patient_message/{KEY}")
        assert busy.status_code == 202
        assert busy.headers["Retry-After"] == "2"
        assert busy.headers["Cache-Control"] == "no-store"
    with pytest.raises(HTTPException) as exc:
        idempotency.parse_operation_type("clinician_reply")
    assert exc.value.status_code == 400


def test_patient_message_keyed_branch_rechecks_ownership_without_early_row_lock(monkeypatch):
    conv = SimpleNamespace(id=41, status="OPEN", patient_id=7)
    class Query:
        locked = False
        def filter(self, *_): return self
        def populate_existing(self): return self
        def with_for_update(self):
            self.locked = True
            return self
        def first(self): return conv
    class RouteDB(FakeDB):
        def __init__(self):
            super().__init__()
            self.queries = []
        def query(self, _model):
            query = Query()
            self.queries.append(query)
            return query
    db = RouteDB()
    monkeypatch.setattr(chat_route, "can_patient_access_conversation", lambda c, actor: c.patient_id == actor)
    def execute_keyed(session, **kwargs):
        assert not db.queries[0].locked
        assert kwargs["operation_type"] == "patient_message"
        assert kwargs["conversation_id"] == 41
        kwargs["authorize"](session, 41, True)
        assert db.queries[-1].locked
        return RESPONSE, True
    monkeypatch.setattr(chat_route.idempotency, "execute_keyed", execute_keyed)
    with _api_client(db) as client:
        result = client.post("/clinical-chat/conversations/41/messages",
                             json={"message": "Synthetic hello"}, headers={"Idempotency-Key": KEY})
        assert result.status_code == 200
        assert result.headers["Idempotency-Replayed"] == "true"
        assert result.json()["assistant_message"]["id"] == 52
    conv.patient_id = 8
    with _api_client(RouteDB()) as client:
        denied = client.post("/clinical-chat/conversations/41/messages",
                             json={"message": "Synthetic hello"}, headers={"Idempotency-Key": KEY})
        assert denied.status_code == 403


def test_unkeyed_creation_and_patient_message_keep_legacy_path(monkeypatch):
    conv = SimpleNamespace(id=41, status="OPEN", patient_id=7)
    class Query:
        def filter(self, *_): return self
        def with_for_update(self): return self
        def populate_existing(self): return self
        def first(self): return conv
    class RouteDB(FakeDB):
        def query(self, _model): return Query()
    monkeypatch.setattr(chat_route, "can_patient_access_conversation", lambda *_: True)
    monkeypatch.setattr(chat_route.orchestrator, "create_conversation", lambda **_: conv)
    monkeypatch.setattr(chat_route, "_patient_conversation_response", lambda *_: {
        "id": 41, "title": "Synthetic", "status": "OPEN", "urgency": "NORMAL",
        "escalation_status": "NONE", "created_at": "2026-12-03T00:00:00Z",
        "updated_at": "2026-12-03T00:00:00Z", "resolved_at": None, "messages": [],
    })
    monkeypatch.setattr(chat_route.orchestrator, "process_patient_message", lambda **_: RESPONSE)
    with _api_client(RouteDB()) as client:
        created = client.post("/clinical-chat/conversations", json={})
        sent = client.post("/clinical-chat/conversations/41/messages", json={"message": "Synthetic hello"})
    assert created.status_code == sent.status_code == 200
    assert "Idempotency-Replayed" not in created.headers
    assert "Idempotency-Replayed" not in sent.headers


def test_clinician_message_does_not_enter_patient_idempotency(monkeypatch):
    conv = SimpleNamespace(id=41, status="OPEN", patient_id=7)
    class Query:
        def filter(self, *_): return self
        def with_for_update(self): return self
        def populate_existing(self): return self
        def first(self): return conv
    class RouteDB(FakeDB):
        def query(self, _model): return Query()
    monkeypatch.setattr(chat_route, "can_doctor_modify_conversation", lambda *_: True)
    monkeypatch.setattr(chat_route.orchestrator, "process_doctor_reply", lambda **_: object())
    monkeypatch.setattr(chat_route, "_format_message", lambda *_: {"id": 52, "body": "Synthetic clinician reply"})
    monkeypatch.setattr(chat_route.idempotency, "execute_keyed", lambda *_a, **_k: pytest.fail("patient-only scope"))
    with _api_client(RouteDB(), role="doctor") as client:
        result = client.post("/clinical-chat/conversations/41/messages",
                             json={"message": "Synthetic clinician reply"}, headers={"Idempotency-Key": KEY})
    assert result.status_code == 200
    assert "Idempotency-Replayed" not in result.headers


def test_operation_model_blocks_silent_identity_loss():
    table = ClinicalChatOperation.__table__
    assert table.c.response_json.nullable is False
    assert table.c.conversation_id.nullable is False
    assert {fk.ondelete for fk in table.foreign_keys} == {"RESTRICT"}
    assert "uq_clinical_chat_operation_identity" in {constraint.name for constraint in table.constraints}
    assert "ck_clinical_chat_operation_hmac_length" in {constraint.name for constraint in table.constraints}
