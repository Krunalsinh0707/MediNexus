"""Patient clinical-chat write coordination. No operation is committed pending."""

import base64
import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from src.models import ClinicalChatOperation
from src.schemas.clinical_chat import PatientMessageWriteResponse, PatientSafeConversationResponse


OPERATION_TYPES = frozenset({"conversation_create", "patient_message"})
CANONICALIZATION_VERSION = 1
RESPONSE_SCHEMA_VERSION = 1
LOCK_WAIT_MS = 2000
NO_STORE = {"Cache-Control": "no-store"}


def error(status: int, code: str, message: str, *, retry: bool = False) -> HTTPException:
    headers = {**NO_STORE, **({"Retry-After": "2"} if retry else {})}
    return HTTPException(status_code=status, detail={"code": code, "message": message}, headers=headers)


def parse_key(value: str) -> uuid.UUID:
    try:
        parsed = uuid.UUID(value)
    except (TypeError, ValueError, AttributeError):
        raise error(400, "INVALID_IDEMPOTENCY_KEY", "Provide a canonical lowercase UUIDv4 Idempotency-Key.") from None
    if parsed.version != 4 or str(parsed) != value or len(value) != 36:
        raise error(400, "INVALID_IDEMPOTENCY_KEY", "Provide a canonical lowercase UUIDv4 Idempotency-Key.")
    return parsed


def parse_operation_type(value: str) -> str:
    if value not in OPERATION_TYPES:
        raise error(400, "INVALID_OPERATION_TYPE", "Unsupported clinical chat operation type.")
    return value


def hmac_keys() -> tuple[int, dict[int, bytes]]:
    """Keys are versioned base64-encoded random bytes, never the auth signing key."""
    try:
        active = int(os.environ["HMS_CHAT_HMAC_ACTIVE_VERSION"])
        raw = json.loads(os.environ["HMS_CHAT_HMAC_KEYS_JSON"])
        if active < 1 or not isinstance(raw, dict) or not raw:
            raise ValueError
        keys = {}
        for version, encoded in raw.items():
            number = int(version)
            secret = base64.b64decode(encoded, validate=True)
            if (number < 1 or len(secret) < 32 or len(set(secret)) < 16
                    or secret == os.getenv("SECRET_KEY", "").encode()):
                raise ValueError
            keys[number] = secret
        if active not in keys:
            raise ValueError
        return active, keys
    except (KeyError, ValueError, TypeError, json.JSONDecodeError, base64.binascii.Error):
        raise error(503, "IDEMPOTENCY_CONFIG_UNAVAILABLE", "Clinical chat idempotency configuration is unavailable.") from None


def canonical_request(operation_type: str, request_fields: dict, conversation_id: int | None = None) -> bytes:
    payload = {
        "version": CANONICALIZATION_VERSION,
        "operation_type": operation_type,
        "conversation_id": conversation_id,
        "fields": request_fields,
    }
    return json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def request_digest(secret: bytes, canonical: bytes) -> bytes:
    return hmac.new(secret, canonical, hashlib.sha256).digest()


def lock_id(actor_id: int, operation_type: str, key: uuid.UUID) -> int:
    material = f"medinexus:clinical-chat:v1\0{actor_id}\0{operation_type}\0{key}".encode("ascii")
    return int.from_bytes(hashlib.sha256(material).digest()[:8], "big", signed=True)


def _acquire_lock(db, actor_id: int, operation_type: str, key: uuid.UUID, *, nonblocking: bool) -> bool:
    identifier = lock_id(actor_id, operation_type, key)
    try:
        if nonblocking:
            return bool(db.execute(text("SELECT pg_try_advisory_xact_lock(:lock_id)"), {"lock_id": identifier}).scalar_one())
        db.execute(text("SET LOCAL lock_timeout = '2000ms'"))
        db.execute(text("SELECT pg_advisory_xact_lock(:lock_id)"), {"lock_id": identifier})
        return True
    except DBAPIError as exc:
        if getattr(exc.orig, "sqlstate", None) in {"55P03", "40P01"}:
            raise error(409, "OPERATION_IN_PROGRESS", "The operation is still being resolved. Retry with the same key.", retry=True) from exc
        raise


def _find(db, actor_id: int, operation_type: str, key: uuid.UUID):
    return (db.query(ClinicalChatOperation)
            .filter(ClinicalChatOperation.actor_user_id == actor_id,
                    ClinicalChatOperation.operation_type == operation_type,
                    ClinicalChatOperation.key == key)
            .populate_existing().first())


def validated_snapshot(operation_type: str, value) -> dict:
    schema = PatientSafeConversationResponse if operation_type == "conversation_create" else PatientMessageWriteResponse
    validated = schema.model_validate(value)
    return validated.model_dump(mode="json")


def replay_snapshot(operation: ClinicalChatOperation) -> dict:
    if operation.response_schema_version != RESPONSE_SCHEMA_VERSION:
        raise error(503, "UNSUPPORTED_RESPONSE_SCHEMA", "The committed response cannot be replayed by this server version.")
    try:
        return validated_snapshot(operation.operation_type, operation.response_json)
    except Exception:
        raise error(503, "RESPONSE_UNAVAILABLE", "The committed response is unavailable.") from None


def execute_keyed(db, *, actor_id: int, operation_type: str, key_value: str,
                  request_fields: dict, conversation_id: int | None, authorize, execute):
    operation_type = parse_operation_type(operation_type)
    key = parse_key(key_value)
    active, keys = hmac_keys()  # Fail before any clinical write.
    canonical = canonical_request(operation_type, request_fields, conversation_id)
    started_at = datetime.now(timezone.utc)
    try:
        _acquire_lock(db, actor_id, operation_type, key, nonblocking=False)
        existing = _find(db, actor_id, operation_type, key)
        if existing:
            authorize(db, existing.conversation_id, False)
            secret = keys.get(existing.hmac_key_version)
            if secret is None or existing.canonicalization_version != CANONICALIZATION_VERSION:
                raise error(503, "IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE", "The committed operation cannot be matched by this server version.")
            if not hmac.compare_digest(existing.request_hmac, request_digest(secret, canonical)):
                raise error(409, "IDEMPOTENCY_KEY_REUSED", "The key belongs to a different request.")
            result = replay_snapshot(existing)
            db.rollback()  # Release the transaction-scoped lock without a write commit.
            return result, True

        conversation = authorize(db, conversation_id, True)
        result_conversation_id, response = execute(db, conversation)
        snapshot = validated_snapshot(operation_type, response)
        now = datetime.now(timezone.utc)
        db.add(ClinicalChatOperation(
            actor_user_id=actor_id, operation_type=operation_type, key=key,
            request_hmac=request_digest(keys[active], canonical), hmac_key_version=active,
            canonicalization_version=CANONICALIZATION_VERSION,
            conversation_id=result_conversation_id, response_status=200,
            response_schema_version=RESPONSE_SCHEMA_VERSION, response_json=snapshot,
            created_at=started_at, completed_at=now,
        ))
        db.flush()
        db.commit()
        return snapshot, False
    except Exception:
        db.rollback()
        raise


def reconcile(db, *, actor_id: int, operation_type: str, key_value: str, authorize):
    operation_type = parse_operation_type(operation_type)
    key = parse_key(key_value)
    try:
        if not _acquire_lock(db, actor_id, operation_type, key, nonblocking=True):
            return None
        existing = _find(db, actor_id, operation_type, key)
        if existing is None:
            raise error(404, "NO_COMMITTED_RESULT", "No committed result was observed for this key.")
        authorize(db, existing.conversation_id, False)
        return {"operation_type": operation_type, "response_status": existing.response_status,
                "response": replay_snapshot(existing)}
    finally:
        db.rollback()  # A GET never commits; it must release an acquired advisory lock.
