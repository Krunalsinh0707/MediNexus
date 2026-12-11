"""Offline BE-008 transaction/HTTP/model contracts. Synthetic sessions only."""
import base64
from contextlib import contextmanager
from copy import deepcopy
from datetime import datetime
import json
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from src import appointment_operations as op
from src.models import AppointmentOperation
from src.routers import appointments_router as routes
from src.auth import get_current_user
from src.database import get_db

KEY = '9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141'
OTHER_KEY = '03ecfda8-46c5-4891-8d33-75a22309297f'
STATE = dict(id=18, doctor_id=7, appointment_date='2099-12-01 10:30', time_slot='10:30 AM', status='CANCELLED')
PAYLOAD = {'appointment_date': '2099-12-01', 'time_slot': '11:00 AM'}


@pytest.fixture(autouse=True)
def config(monkeypatch):
    monkeypatch.setenv('HMS_APPOINTMENT_HMAC_ACTIVE_VERSION', '1')
    monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', json.dumps({'1': base64.b64encode(bytes(range(32))).decode()}))
    monkeypatch.delenv('HMS_CHAT_HMAC_KEYS_JSON', raising=False)


class FakeDB:
    def __init__(self):
        self.rows = {}
        self.pending = []
        self.effects = []
        self.committed_effects = []
        self.mutations = 0
        self.commits = self.rollbacks = 0
        self.lock_free = True
        self.owned = True
        self.fail_flush = False
        self.fail_commit = False
        self.fail_after_commit = False
        self.current_state = deepcopy(STATE)

    def execute(self, statement, params=None):
        sql = str(statement)
        assert 'lock_timeout' in sql or 'pg_try_advisory_xact_lock' in sql
        return SimpleNamespace(scalar_one=lambda: self.lock_free)

    def add(self, row):
        self.pending.append(row)

    def flush(self):
        if self.fail_flush:
            raise RuntimeError('synthetic flush failure')

    @contextmanager
    def begin_nested(self):
        effects, state = self.effects[:], deepcopy(self.current_state)
        try:
            yield
        except Exception:
            self.effects, self.current_state = effects, state
            raise

    def commit(self):
        self.commits += 1
        if self.fail_commit:
            raise RuntimeError('synthetic precommit failure')
        for row in self.pending:
            assert isinstance(row, AppointmentOperation)
            self.rows[(row.actor_user_id, row.operation_type, row.key)] = row
        self.pending.clear()
        self.committed_effects += self.effects
        self.effects.clear()
        if self.fail_after_commit:
            self.fail_after_commit = False
            raise RuntimeError('synthetic response loss after committed write')

    def rollback(self):
        self.rollbacks += 1
        self.pending.clear()
        self.effects.clear()

    def mutate(self):
        self.mutations += 1
        self.effects.extend(['notification', 'audit'])
        return deepcopy(self.current_state)


@pytest.fixture
def db(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(op, 'find', lambda db, actor, typ, key: db.rows.get((actor, typ, key)))
    def authorize(db, actor, appointment_id, **kw):
        if not db.owned:
            raise op.error(404, 'NOT_FOUND', 'Appointment not found.')
        return SimpleNamespace(id=appointment_id)
    monkeypatch.setattr(op, 'authorize', authorize)
    return db


def run(db, *, actor=22, key=KEY, typ='appointment_cancel', appointment_id=18, payload=None, mutate=None):
    return op.execute_keyed(db, actor_id=actor, operation_type=typ, key_value=key,
                            appointment_id=appointment_id, payload=payload or {}, mutate=mutate or db.mutate)


def get(db, actor=22, typ='appointment_cancel', key=KEY):
    return op.reconcile(db, actor_id=actor, operation_type=typ, key_value=key)


@pytest.mark.parametrize('value', ['bad', KEY.upper(), KEY.replace('-', ''), KEY.replace('4f54', '1f54'), '', None])
def test_invalid_keys(value):
    with pytest.raises(HTTPException) as exc:
        op.parse_key(value)
    assert exc.value.status_code == 400 and exc.value.detail['code'] == 'INVALID_IDEMPOTENCY_KEY'


def test_valid_key_and_type():
    assert op.parse_key(KEY) == UUID(KEY)
    with pytest.raises(HTTPException) as exc:
        op.parse_type('cancel')
    assert exc.value.detail['code'] == 'INVALID_OPERATION_TYPE'


@pytest.mark.parametrize('change', ['missing', 'active', 'base64', 'short', 'jwt', 'chat', 'duplicate', 'zero', 'leading_zero'])
def test_bad_config(db, monkeypatch, change):
    if change == 'missing': monkeypatch.delenv('HMS_APPOINTMENT_HMAC_KEYS_JSON')
    if change == 'active': monkeypatch.setenv('HMS_APPOINTMENT_HMAC_ACTIVE_VERSION', '2')
    if change == 'base64': monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', '{"1":"invalid"}')
    if change == 'short': monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', '{"1":"YWJj"}')
    if change == 'jwt':
        secret = 'synthetic-independent-key-material-0123456789'
        monkeypatch.setenv('SECRET_KEY', secret)
        monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', json.dumps({'1': base64.b64encode(secret.encode()).decode()}))
    if change == 'chat': monkeypatch.setenv('HMS_CHAT_HMAC_KEYS_JSON', __import__('os').environ['HMS_APPOINTMENT_HMAC_KEYS_JSON'])
    if change == 'duplicate': monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', '{"1":"a","1":"b"}')
    if change == 'zero': monkeypatch.setenv('HMS_APPOINTMENT_HMAC_ACTIVE_VERSION', '0')
    if change == 'leading_zero': monkeypatch.setenv('HMS_APPOINTMENT_HMAC_ACTIVE_VERSION', '01')
    with pytest.raises(HTTPException) as exc: run(db)
    assert exc.value.detail['code'] == 'IDEMPOTENCY_CONFIG_UNAVAILABLE'
    assert db.commits == db.mutations == 0


def test_canonical_actor_type_path_payload_version_binding():
    a = op.canonical_request(22, 'appointment_reschedule', 18, PAYLOAD)
    assert a == op.canonical_request(22, 'appointment_reschedule', 18, dict(reversed(list(PAYLOAD.items()))))
    for other in [op.canonical_request(23, 'appointment_reschedule', 18, PAYLOAD),
                  op.canonical_request(22, 'appointment_cancel', 18, PAYLOAD),
                  op.canonical_request(22, 'appointment_reschedule', 19, PAYLOAD),
                  op.canonical_request(22, 'appointment_reschedule', 18, {**PAYLOAD, 'time_slot': '11:30 AM'})]:
        assert a != other
    assert json.loads(a)['version'] == 1


def test_replay_historical_snapshot_no_duplicate_effects(db):
    first = run(db)
    db.current_state.update(status='COMPLETED', time_slot='04:00 PM')
    second = run(db)
    assert first == (STATE, 200, False)
    assert second == (STATE, 200, True)
    assert db.mutations == db.commits == 1
    assert db.committed_effects == ['notification', 'audit']
    assert get(db) == {'operation_type': 'appointment_cancel', 'appointment_id': 18, 'outcome': 'succeeded', 'response_status': 200, 'response': STATE}


@pytest.mark.parametrize('change', ['payload', 'appointment'])
def test_conflicting_key(db, change):
    run(db)
    with pytest.raises(HTTPException) as exc:
        run(db, payload={'changed': True} if change == 'payload' else {}, appointment_id=19 if change == 'appointment' else 18)
    assert exc.value.detail['code'] == 'IDEMPOTENCY_KEY_REUSED'
    assert db.mutations == 1


def test_actor_type_and_independent_key_separation(db):
    run(db)
    for actor, typ, key in [(23, 'appointment_cancel', KEY), (22, 'appointment_reschedule', KEY), (22, 'appointment_cancel', OTHER_KEY)]:
        run(db, actor=actor, typ=typ, key=key)
    assert db.mutations == db.commits == 4  # No cross-key exactly-once promise.
    assert op.lock_id(22, 'appointment_cancel', UUID(KEY)) != op.lock_id(23, 'appointment_cancel', UUID(KEY))


def test_lookup_foreign_actor_missing_and_inflight(db):
    run(db)
    with pytest.raises(HTTPException) as exc: get(db, actor=23)
    assert exc.value.status_code == 404 and exc.value.detail['code'] == 'NO_COMMITTED_RESULT'
    db.lock_free = False
    assert get(db) is None
    with pytest.raises(HTTPException) as exc: run(db)
    assert exc.value.status_code == 409 and exc.value.headers['Retry-After'] == '2'


def test_lost_ownership_private_on_replay_and_get(db):
    run(db)
    db.owned = False
    for action in [lambda: run(db), lambda: get(db)]:
        with pytest.raises(HTTPException) as exc: action()
        assert exc.value.status_code == 404
    assert db.mutations == 1


def test_terminal_rejection_savepoint_and_replay(db):
    def reject():
        db.effects.extend(['notification', 'audit'])
        db.current_state['status'] = 'REQUESTED'
        raise op.error(409, 'SLOT_UNAVAILABLE', 'This appointment slot is no longer available.')
    result, status, repeated = run(db, mutate=reject)
    assert status == 409 and not repeated
    assert db.committed_effects == []
    assert db.current_state == STATE
    assert run(db) == (result, 409, True)
    assert get(db)['outcome'] == 'rejected'


@pytest.mark.parametrize('status,code', [(403, 'PATIENT_REQUIRED'), (404, 'NOT_FOUND'), (503, 'SCHEDULING_NOT_READY')])
def test_nonterminal_errors_not_cached(db, status, code):
    def fail(): raise op.error(status, code, 'Synthetic failure')
    with pytest.raises(HTTPException): run(db, mutate=fail)
    assert db.rows == {} and db.commits == 0


@pytest.mark.parametrize('phase', ['flush', 'commit', 'mutation'])
def test_atomic_failures_not_cached(db, phase):
    db.fail_flush = phase == 'flush'
    db.fail_commit = phase == 'commit'
    def fail():
        db.effects.extend(['notification', 'audit'])
        raise RuntimeError('synthetic failure')
    with pytest.raises(HTTPException) as exc:
        run(db, mutate=fail if phase == 'mutation' else None)
    assert exc.value.status_code == 503 and exc.value.detail['code'] == 'OPERATION_UNRESOLVED'
    assert db.rows == {} and db.pending == [] and db.committed_effects == []


def test_ambiguous_commit_no_retry_then_reconciliation(db):
    db.fail_after_commit = True
    with pytest.raises(HTTPException) as exc: run(db)
    assert exc.value.detail['code'] == 'OPERATION_UNRESOLVED'
    assert db.mutations == 1
    assert get(db)['response'] == STATE
    assert run(db)[2] is True and db.mutations == 1


def test_rotation_retains_historical_match(db, monkeypatch):
    run(db)
    monkeypatch.setenv('HMS_APPOINTMENT_HMAC_ACTIVE_VERSION', '2')
    monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', json.dumps({str(i): base64.b64encode(bytes(range(32*(i-1),32*i))).decode() for i in (1,2)}))
    assert run(db)[2] is True
    monkeypatch.setenv('HMS_APPOINTMENT_HMAC_KEYS_JSON', json.dumps({'2': base64.b64encode(bytes(range(32,64))).decode()}))
    with pytest.raises(HTTPException) as exc: run(db)
    assert exc.value.detail['code'] == 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE'


@pytest.fixture
def client(db, monkeypatch):
    app = FastAPI()
    app.include_router(routes.router)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(user_id=22, role='patient')
    monkeypatch.setattr(routes, '_cancel_mutation', lambda *a: db.mutate())
    monkeypatch.setattr(routes, '_reschedule_mutation', lambda *a: db.mutate())
    return TestClient(app)


def test_http_headers_replay_reconcile_and_legacy(client, db):
    for path, payload in [('cancel', None), ('reschedule', PAYLOAD)]:
        first = client.post('/appointments/18/'+path, json=payload, headers={'Idempotency-Key': KEY})
        assert first.status_code == 200 and first.headers['Idempotency-Replayed'] == 'false'
        second = client.post('/appointments/18/'+path, json=payload, headers={'Idempotency-Key': KEY})
        assert first.json() == second.json() and second.headers['Idempotency-Replayed'] == 'true'
        rec = client.get('/appointments/operations/appointment_'+path+'/'+KEY)
        assert rec.status_code == 200 and rec.json()['response'] == STATE
        assert rec.headers['Cache-Control'] == 'no-store'
    legacy = client.post('/appointments/18/cancel')
    assert legacy.status_code == 200 and 'Idempotency-Replayed' not in legacy.headers
    db.lock_free = False
    rec = client.get('/appointments/operations/appointment_cancel/'+KEY)
    assert rec.status_code == 202 and rec.headers['Retry-After'] == '2'
    assert rec.json()['detail']['code'] == 'OPERATION_IN_PROGRESS'


def test_http_invalid_key_role_and_missing_result(client, db):
    assert client.post('/appointments/18/cancel', headers={'Idempotency-Key':'bad'}).status_code == 400
    r = client.get('/appointments/operations/appointment_cancel/'+KEY)
    assert r.status_code == 404 and r.json()['detail']['code'] == 'NO_COMMITTED_RESULT'
    assert 'delayed request' in r.json()['detail']['message']
    for role in ('doctor','admin','nurse'):
        client.app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(user_id=22,role=role)
        assert client.post('/appointments/18/cancel',headers={'Idempotency-Key':KEY}).status_code == 403
        assert client.get('/appointments/operations/appointment_cancel/'+KEY).status_code == 403
    def unauthenticated(): raise HTTPException(401)
    client.app.dependency_overrides[get_current_user] = unauthenticated
    assert client.get('/appointments/operations/appointment_cancel/'+KEY).status_code == 401


def test_safe_snapshot_minimization_and_unsupported_schema(db):
    with pytest.raises(ValueError): op.snapshot({**STATE,'patient_id':22},'succeeded',200)
    run(db)
    row = next(iter(db.rows.values()))
    row.response_schema_version = 2
    with pytest.raises(HTTPException) as exc: get(db)
    assert exc.value.detail['code'] == 'UNSUPPORTED_RESPONSE_SCHEMA'
    row.response_schema_version=1
    row.response_json={'unexpected':'secret'}
    with pytest.raises(HTTPException) as exc: get(db)
    assert exc.value.detail['code'] == 'RESPONSE_UNAVAILABLE'


def test_owned_row_query_binds_authenticated_actor_and_lock():
    from unittest.mock import MagicMock
    from sqlalchemy.dialects import postgresql
    db=MagicMock();query=db.query.return_value
    query.filter.return_value.with_for_update.return_value.populate_existing.return_value.first.return_value=SimpleNamespace(id=18)
    op.authorize(db,22,18,lock=True)
    expressions=query.filter.call_args.args
    compiled=[str(e.compile(dialect=postgresql.dialect(),compile_kwargs={'literal_binds':True})) for e in expressions]
    assert 'appointments.id = 18' in compiled and 'appointments.patient_id = 22' in compiled
    query.filter.return_value.with_for_update.assert_called_once_with()


def test_transient_failure_and_rollback_failure_safe(db,monkeypatch):
    def broken():raise RuntimeError('synthetic unavailable connection')
    monkeypatch.setattr(db,'rollback',broken)
    db.fail_commit=True
    with pytest.raises(HTTPException) as exc:run(db)
    assert exc.value.status_code==503 and exc.value.detail['code']=='OPERATION_UNRESOLVED'
    assert 'connection' not in exc.value.detail['message']


def test_lock_domain_and_cors_contract():
    import hashlib
    from pathlib import Path
    expected=int.from_bytes(hashlib.sha256(f'medinexus:appointments:v1\0{22}\0appointment_cancel\0{KEY}'.encode()).digest()[:8],'big',signed=True)
    assert op.lock_id(22,'appointment_cancel',UUID(KEY))==expected
    source=(Path(routes.__file__).parents[1]/'api.py').read_text()
    assert '"Idempotency-Key"' in source
    assert 'expose_headers=["Idempotency-Replayed", "Retry-After"]' in source
    # Cache-Control is already a CORS-safelisted response header.


def test_readonly_reconciliation_survives_missing_hmac_keys(db,monkeypatch):
    run(db)
    monkeypatch.delenv('HMS_APPOINTMENT_HMAC_KEYS_JSON')
    assert get(db)['response']==STATE
    with pytest.raises(HTTPException) as exc:run(db)
    assert exc.value.detail['code']=='IDEMPOTENCY_CONFIG_UNAVAILABLE'


def test_keyed_and_lookup_errors_never_cache(client):
    for response in [client.post('/appointments/18/cancel',headers={'Idempotency-Key':'bad'}),
                     client.post('/appointments/18/reschedule',json={},headers={'Idempotency-Key':KEY}),
                     client.get('/appointments/operations/appointment_cancel/'+KEY)]:
        assert response.headers['Cache-Control']=='no-store'
    client.app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(user_id=22,role='doctor')
    assert client.post('/appointments/18/cancel',headers={'Idempotency-Key':KEY}).headers['Cache-Control']=='no-store'
