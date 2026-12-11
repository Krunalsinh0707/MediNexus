"""Request-level transaction owner for direct keyed appointment mutations.

This coordinator owns commit/rollback of the dedicated request Session. Call it
only from the direct patient routes, never within another service transaction.
Only terminal results are stored; locks and uncommitted results are not state.
"""
import base64
import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from src.models import Appointment, AppointmentOperation

OPERATION_TYPES = {'appointment_cancel', 'appointment_reschedule'}
SCHEMA_VERSION = 1
NO_STORE = {'Cache-Control': 'no-store'}
BUSINESS_REJECTIONS = {'INVALID_STATE', 'UNCHANGED_SLOT', 'DOCTOR_UNAVAILABLE',
                       'SLOT_UNAVAILABLE', 'VISIT_WORKFLOW_REQUIRED', 'PAST_SLOT',
                       'INVALID_DATE', 'INVALID_SLOT', 'DEPARTMENT_MISMATCH'}


def error(status, code, message, *, retry=False):
    return HTTPException(status, detail={'code': code, 'message': message},
                         headers={**NO_STORE, **({'Retry-After': '2'} if retry else {})})


def parse_key(value):
    try:
        key = uuid.UUID(value)
        if key.version != 4 or str(key) != value or len(value) != 36:
            raise ValueError()
        return key
    except (TypeError, ValueError, AttributeError):
        raise error(400, 'INVALID_IDEMPOTENCY_KEY', 'Provide a canonical lowercase UUIDv4 Idempotency-Key.') from None


def parse_type(value):
    if value not in OPERATION_TYPES:
        raise error(400, 'INVALID_OPERATION_TYPE', 'Unsupported appointment operation type.')
    return value


def hmac_keys():
    try:
        active_text = os.environ['HMS_APPOINTMENT_HMAC_ACTIVE_VERSION']
        raw_text = os.environ['HMS_APPOINTMENT_HMAC_KEYS_JSON']
        if len(raw_text) > 16384:
            raise ValueError()
        raw = json.loads(raw_text, object_pairs_hook=_unique_pairs)
        active = int(active_text)
        if str(active) != active_text or not 1 <= active <= 32767 or not isinstance(raw, dict) or not raw:
            raise ValueError()
        keys = {}
        unrelated = {os.getenv('SECRET_KEY', '').encode()}
        # Explicitly reject reuse of the project's separately configured chat keys.
        for value in json.loads(os.getenv('HMS_CHAT_HMAC_KEYS_JSON', '{}')).values():
            unrelated.add(base64.b64decode(value, validate=True))
        for version, encoded in raw.items():
            number = int(version)
            secret = base64.b64decode(encoded, validate=True)
            if (str(number) != version or not 1 <= number <= 32767 or len(secret) < 32
                    or len(secret) > 128 or len(set(secret)) < 16 or secret in unrelated):
                raise ValueError()
            keys[number] = secret
        if active not in keys:
            raise ValueError()
        return active, keys
    except (KeyError, ValueError, TypeError, AttributeError):
        raise error(503, 'IDEMPOTENCY_CONFIG_UNAVAILABLE', 'Appointment idempotency configuration is unavailable.') from None


def _unique_pairs(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError()
        result[k] = v
    return result


def canonical_request(actor_id, operation_type, appointment_id, payload):
    return json.dumps({'version': SCHEMA_VERSION, 'actor_id': actor_id,
                       'operation_type': operation_type, 'appointment_id': appointment_id,
                       'payload': payload}, sort_keys=True, separators=(',', ':'),
                      ensure_ascii=False, allow_nan=False).encode()


def digest(secret, canonical):
    return hmac.new(secret, canonical, hashlib.sha256).digest()


def lock_id(actor_id, operation_type, key):
    raw = f'medinexus:appointments:v1\0{actor_id}\0{operation_type}\0{key}'.encode('ascii')
    return int.from_bytes(hashlib.sha256(raw).digest()[:8], 'big', signed=True)


def acquire(db, actor, operation_type, key):
    # Nonblocking same-key coordination. Row/slot waits also have a bounded timeout.
    db.execute(text("SET LOCAL lock_timeout = '2000ms'"))
    return db.execute(text('SELECT pg_try_advisory_xact_lock(:lock_id)'),
                      {'lock_id': lock_id(actor, operation_type, key)}).scalar_one() is True


def find(db, actor, operation_type, key):
    return db.query(AppointmentOperation).filter(
        AppointmentOperation.actor_user_id == actor,
        AppointmentOperation.operation_type == operation_type,
        AppointmentOperation.key == key).populate_existing().first()


def authorize(db, actor, appointment_id, *, lock=False):
    query = db.query(Appointment).filter(Appointment.id == appointment_id,
                                       Appointment.patient_id == actor)
    if lock:
        query = query.with_for_update()
    row = query.populate_existing().first()
    if row is None:
        raise error(404, 'NOT_FOUND', 'Appointment not found.')
    return row


class AppointmentSnapshot(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    id: int = Field(gt=0)
    doctor_id: int = Field(gt=0)
    appointment_date: str = Field(pattern=r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$')
    time_slot: str
    status: Literal['CANCELLED', 'REQUESTED']


def snapshot(value, outcome, status):
    if outcome == 'succeeded' and status == 200:
        result = AppointmentSnapshot.model_validate(value).model_dump(mode='json')
    elif (outcome == 'rejected' and status in (400, 409) and isinstance(value, dict)
          and set(value) == {'detail'} and isinstance(value['detail'], dict)
          and set(value['detail']) == {'code', 'message'}
          and value['detail']['code'] in BUSINESS_REJECTIONS
          and isinstance(value['detail']['message'], str)):
        result = value
    else:
        raise ValueError('Unsupported terminal snapshot')
    if len(json.dumps(result, allow_nan=False).encode()) > 4096:
        raise ValueError('Snapshot exceeds bound')
    return result


def replay(row):
    if row.response_schema_version != SCHEMA_VERSION:
        raise error(503, 'UNSUPPORTED_RESPONSE_SCHEMA', 'Stored appointment response schema is unavailable.')
    try:
        return snapshot(row.response_json, row.outcome, row.response_status)
    except (ValueError, TypeError):
        raise error(503, 'RESPONSE_UNAVAILABLE', 'Stored appointment response is unavailable.') from None


def _rollback(db):
    try:
        db.rollback()
        return True
    except Exception:
        return False  # Failed connection cleanup must not replace the safe unresolved error.


def execute_keyed(db, *, actor_id, operation_type, key_value, appointment_id, payload, mutate):
    operation_type = parse_type(operation_type)
    key = parse_key(key_value)
    active, keys = hmac_keys()  # Before any appointment/database write.
    canonical = canonical_request(actor_id, operation_type, appointment_id, payload)
    started = datetime.now(timezone.utc)
    try:
        if not acquire(db, actor_id, operation_type, key):
            raise error(409, 'OPERATION_IN_PROGRESS', 'Operation is still being resolved; reconcile the original key.', retry=True)
        existing = find(db, actor_id, operation_type, key)
        if existing:
            authorize(db, actor_id, existing.appointment_id)
            secret = keys.get(existing.hmac_key_version)
            if secret is None or existing.canonicalization_version != SCHEMA_VERSION:
                raise error(503, 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE', 'The historical request cannot be matched.')
            if not hmac.compare_digest(existing.request_hmac, digest(secret, canonical)):
                raise error(409, 'IDEMPOTENCY_KEY_REUSED', 'The key belongs to a different request.')
            result = replay(existing)
            status = existing.response_status
            if not _rollback(db):
                raise error(503, 'OPERATION_UNRESOLVED', 'Operation reconciliation is temporarily unavailable.', retry=True)
            return result, status, True
        authorize(db, actor_id, appointment_id, lock=True)
        outcome, status = 'succeeded', 200
        try:
            # Roll back every mutation/notification/audit before recording a business rejection.
            with db.begin_nested():
                result = mutate()
                result = snapshot(result, outcome, status)
                db.flush()
        except HTTPException as exc:
            if (exc.status_code not in (400, 409) or not isinstance(exc.detail, dict)
                    or exc.detail.get('code') not in BUSINESS_REJECTIONS):
                raise
            outcome, status = 'rejected', exc.status_code
            result = snapshot({'detail': exc.detail}, outcome, status)
        db.add(AppointmentOperation(
            actor_user_id=actor_id, operation_type=operation_type, key=key,
            appointment_id=appointment_id, request_hmac=digest(keys[active], canonical),
            hmac_key_version=active, canonicalization_version=SCHEMA_VERSION,
            outcome=outcome, response_status=status, response_schema_version=SCHEMA_VERSION,
            response_json=result, created_at=started, completed_at=datetime.now(timezone.utc)))
        db.flush()
        db.commit()
        return result, status, False
    except HTTPException as exc:
        exc.headers = {**NO_STORE, **(exc.headers or {}), **({'Retry-After': '2'} if exc.status_code == 503 else {})}
        if not _rollback(db):
            raise error(503, "OPERATION_UNRESOLVED", "Operation reconciliation is temporarily unavailable.", retry=True) from None
        raise
    except Exception:
        # COMMIT may have succeeded before a transport failure: never retry here.
        _rollback(db)
        raise error(503, 'OPERATION_UNRESOLVED', 'No terminal result confirmed; reconcile using the original key.', retry=True) from None


def reconcile(db, *, actor_id, operation_type, key_value):
    operation_type, key = parse_type(operation_type), parse_key(key_value)
    try:
        if not acquire(db, actor_id, operation_type, key):
            return None
        row = find(db, actor_id, operation_type, key)
        if row is None:
            raise error(404, 'NO_COMMITTED_RESULT', 'No committed result is currently visible; a delayed request may still execute.')
        authorize(db, actor_id, row.appointment_id)
        return {'operation_type': operation_type, 'appointment_id': row.appointment_id, 'outcome': row.outcome,
                'response_status': row.response_status, 'response': replay(row)}
    except HTTPException:
        raise
    except Exception:
        raise error(503, 'OPERATION_UNRESOLVED', 'Operation reconciliation is temporarily unavailable.', retry=True) from None
    finally:
        _rollback(db)
