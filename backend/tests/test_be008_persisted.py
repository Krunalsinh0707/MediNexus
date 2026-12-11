"""Prepared native BE-008 tests. NOT authorized by merely importing this file.

Requires separately approved migrated, empty Linux disposable target, its exact
protected profile and restricted test-role passfile. Never provisions schema.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import json
import os
from threading import Event
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session

from disposable_lab_harness import require_target, verify_connected_target, verify_schema_layout, verify_required_objects, verify_operation_objects
from integration_harness import IntegrationSafetyError
from linux_persisted_guard import persisted_target, persisted_connect_args
from scripts.linux_schema_catalog import verify_catalog
from src.schema_registry import current_metadata
from src.models import Appointment, AppointmentOperation, AuditLog, Department, Doctor, Notification, User
from src.appointment_service import book
from src.config.scheduling import hospital_today
from src.routers import appointments_router as routes
from src import appointment_operations as operations

NEW_HEAD='f0a1b2c3d4e5'
pytestmark=pytest.mark.skipif(os.getenv('HMS_BE008_PERSISTED')!='1',reason='Separate BE-008 migrated-target native approval required')


def checked(engine, target):
    connection=engine.connect();transaction=connection.begin()
    try:
        verify_connected_target(connection,engine.url,'7716479205329244196',target=target)
        if connection.execute(text('SELECT version_num FROM public.alembic_version')).scalars().all()!=[NEW_HEAD]:
            raise IntegrationSafetyError('BE-008 native schema revision differs')
        metadata=current_metadata()
        verify_schema_layout(connection,metadata)
        verify_required_objects(connection)
        verify_operation_objects(connection)
        verify_catalog(connection,metadata,target['admin_role'])
        # Privileges of new objects must be independently proven, not assumed from old grants.
        grants=connection.execute(text("SELECT has_table_privilege(current_user,'public.appointment_operations','SELECT'),has_table_privilege(current_user,'public.appointment_operations','INSERT'),has_table_privilege(current_user,'public.appointment_operations','UPDATE'),has_table_privilege(current_user,'public.appointment_operations','DELETE'),has_sequence_privilege(current_user,'public.appointment_operations_id_seq','USAGE'),has_sequence_privilege(current_user,'public.appointment_operations_id_seq','SELECT'),has_schema_privilege(current_user,'public','CREATE')")).one()
        if tuple(grants)!=(True,True,True,True,True,True,False):raise IntegrationSafetyError('BE-008 grants differ')
        return connection,transaction
    except Exception:
        transaction.rollback();connection.close();raise


def run(lab, fn):
    conn,tx=checked(lab['engine'],lab['target'])
    try:
        with Session(bind=conn,join_transaction_mode='control_fully') as db:return fn(db)
    finally:
        if tx.is_active:tx.rollback()
        conn.close()


def counts(lab):
    return run(lab,lambda db:(db.query(AppointmentOperation).count(),db.query(Notification).count(),db.query(AuditLog).count()))


def state(lab, appid):
    return run(lab,lambda db:routes._appointment_state(db.get(Appointment,appid)))


def cancel(lab, appid, key, actor=None):
    return run(lab,lambda db:routes.cancel_appointment(appid,db=db,current_user=actor or lab['actor'],idempotency_key=key))


def move(lab, appid, key, slot):
    return run(lab,lambda db:routes.reschedule_appointment(appid,routes.AppointmentReschedule(appointment_date=lab['day'].isoformat(),time_slot=slot),db=db,current_user=lab['actor'],idempotency_key=key))


def reconcile(lab, key, typ='appointment_cancel', actor=None):
    return run(lab,lambda db:operations.reconcile(db,actor_id=(actor or lab['actor']).user_id,operation_type=typ,key_value=key))


def make_appointment(lab,slot):
    def create(db):
        app=book(db,patient_id=lab['patient'],doctor_id=lab['doctor'],department_id=lab['department'],target_date=lab['day'],slot=slot,reason='BE008 synthetic')
        appid=app.id;db.commit();return appid
    return run(lab,create)


def assert_empty(engine,target):
    conn,tx=checked(engine,target)
    try:
        for name in current_metadata().tables:
            if conn.execute(text(f'SELECT count(*) FROM public."{name}"')).scalar_one()!=0:
                raise IntegrationSafetyError('BE-008 requires all application tables empty')
    finally:tx.rollback();conn.close()


@pytest.fixture
def lab(monkeypatch):
    if os.getenv('HMS_BE008_TEST_APPROVAL')!=NEW_HEAD:
        raise IntegrationSafetyError('Exact BE-008 native test authorization absent')
    if not os.getenv('HMS_APPOINTMENT_HMAC_KEYS_JSON'):
        raise IntegrationSafetyError('Supply separate synthetic HMAC config in approved test process')
    url=require_target();target=persisted_target()
    if target is None or target['system_id']!='7716479205329244196':
        raise IntegrationSafetyError('Only the approved Linux target is supported')
    monkeypatch.setenv('HMS_HOSPITAL_TIMEZONE','UTC')
    args=persisted_connect_args(target)
    args['options']='-c statement_timeout=15000 -c lock_timeout=2000'
    engine=create_engine(url,hide_parameters=True,connect_args=args,pool_size=4,max_overflow=0)
    assert_empty(engine,target)
    base=1_500_000_000+uuid4().int%100_000_000
    marker=uuid4().hex
    lab=dict(engine=engine,target=target,patient=base,other=base+1,clinician=base+2,department=base+3,doctor=base+4,day=hospital_today()+timedelta(days=30),actor=SimpleNamespace(user_id=base,role='patient'))
    try:
        def create(db):
            db.add_all([User(id=base+i,full_name='BE008 Synthetic',role='doctor' if i==2 else 'patient',email=f'be008-{marker}-{i}@example.test',mobile_no=str(base+i),password_hash='synthetic-only') for i in range(3)])
            db.add(Department(id=base+3,name='BE008-'+marker,code='B'+marker[:12]));db.flush()
            db.add(Doctor(id=base+4,user_id=base+2,department_id=base+3,specialization='Synthetic',qualification='Synthetic',status='Active',availability={'days':'all'}));db.commit()
        run(lab,create)
        yield lab
    finally:
        # Scoped deletion of synthetic terminal test identities, never a runtime retention job.
        conn,tx=checked(engine,target)
        try:
            values={'p':base,'o':base+1,'c':base+2,'dept':base+3,'doc':base+4}
            for sql in [
                'DELETE FROM appointment_operations WHERE actor_user_id IN (:p,:o)',
                'DELETE FROM appointments WHERE patient_id IN (:p,:o)',
                'DELETE FROM notifications WHERE user_id IN (:p,:o,:c)',
                'DELETE FROM audit_logs WHERE user_id IN (:p,:o,:c)',
                'DELETE FROM doctors WHERE id=:doc', 'DELETE FROM departments WHERE id=:dept',
                'DELETE FROM users WHERE id IN (:p,:o,:c)']:
                conn.execute(text(sql),values)
            tx.commit()
        except Exception:tx.rollback();raise
        finally:conn.close()
        try:assert_empty(engine,target)
        finally:engine.dispose()


def test_native_cancel_replay_visibility_isolation(lab):
    appid=make_appointment(lab,'09:00 AM');before=counts(lab);key=str(uuid4())
    first=cancel(lab,appid,key)
    assert first.status_code==200 and first.headers['Idempotency-Replayed']=='false'
    assert state(lab,appid)['status']=='CANCELLED'
    assert counts(lab)==tuple(a+b for a,b in zip(before,(1,1,1)))
    replay=cancel(lab,appid,key)
    assert replay.body==first.body and replay.headers['Idempotency-Replayed']=='true'
    assert reconcile(lab,key)['response']==json.loads(first.body)
    assert counts(lab)==tuple(a+b for a,b in zip(before,(1,1,1)))
    with pytest.raises(HTTPException) as exc:reconcile(lab,key,actor=SimpleNamespace(user_id=lab['other'],role='patient'))
    assert exc.value.status_code==404
    # Native ownership denial must prevent effects even under an independent key.
    before_foreign=counts(lab)
    with pytest.raises(HTTPException) as exc:
        cancel(lab,appid,str(uuid4()),actor=SimpleNamespace(user_id=lab['other'],role='patient'))
    assert exc.value.status_code==404 and exc.value.detail['code']=='NOT_FOUND'
    assert counts(lab)==before_foreign
    # Prove parent deletions are blocked by reviewed operation FKs, beyond catalog checks.
    from sqlalchemy.exc import IntegrityError
    for statement,identifier in [('DELETE FROM appointments WHERE id=:id',appid),
                                 ('DELETE FROM users WHERE id=:id',lab['patient'])]:
        with pytest.raises(IntegrityError) as restricted:
            run(lab,lambda db:db.execute(text(statement),{'id':identifier}))
        assert getattr(restricted.value.orig,'sqlstate',None) in {'23001','23503'}
        assert restricted.value.orig.diag.constraint_name in {
            'appointment_operations_appointment_id_fkey',
            'appointment_operations_actor_user_id_fkey'}
    assert counts(lab)==before_foreign


def test_native_reschedule_historical_and_business_rejection(lab):
    appid=make_appointment(lab,'09:00 AM');key=str(uuid4())
    first=move(lab,appid,key,'10:00 AM');snapshot=json.loads(first.body)
    assert first.status_code==200
    assert move(lab,appid,str(uuid4()),'11:00 AM').status_code==200
    assert state(lab,appid)['time_slot']=='11:00 AM'
    assert json.loads(move(lab,appid,key,'10:00 AM').body)==snapshot
    assert reconcile(lab,key,'appointment_reschedule')['response']==snapshot
    rejected_key=str(uuid4());before=counts(lab)
    reject=move(lab,appid,rejected_key,'11:00 AM')
    assert reject.status_code==409 and json.loads(reject.body)['detail']['code']=='UNCHANGED_SLOT'
    assert move(lab,appid,rejected_key,'11:00 AM').body==reject.body
    assert counts(lab)==(before[0]+1,before[1],before[2])


@pytest.mark.parametrize('phase',['notification','audit','operation'])
def test_native_atomic_flush_failure(lab,phase):
    appid=make_appointment(lab,'09:00 AM');before=counts(lab);original=state(lab,appid);key=str(uuid4())
    kind={'notification':Notification,'audit':AuditLog,'operation':AppointmentOperation}[phase]
    def fail(db,*_):
        if any(isinstance(row,kind) for row in db.new):raise RuntimeError('BE008 synthetic flush failure')
    event.listen(Session,'before_flush',fail)
    try:
        with pytest.raises(HTTPException) as exc:cancel(lab,appid,key)
        assert exc.value.detail['code']=='OPERATION_UNRESOLVED'
    finally:event.remove(Session,'before_flush',fail)
    assert state(lab,appid)==original and counts(lab)==before
    with pytest.raises(HTTPException) as exc:reconcile(lab,key)
    assert exc.value.detail['code']=='NO_COMMITTED_RESULT'


def test_native_committed_response_loss(lab):
    appid=make_appointment(lab,'09:00 AM');key=str(uuid4());before=counts(lab)
    def invoke(db):
        original=db.commit
        def lost():original();raise RuntimeError('synthetic lost acknowledgement after actual commit')
        db.commit=lost
        return routes.cancel_appointment(appid,db=db,current_user=lab['actor'],idempotency_key=key)
    with pytest.raises(HTTPException) as exc:run(lab,invoke)
    assert exc.value.detail['code']=='OPERATION_UNRESOLVED'
    assert reconcile(lab,key)['response']['status']=='CANCELLED'
    assert cancel(lab,appid,key).headers['Idempotency-Replayed']=='true'
    assert counts(lab)==tuple(a+b for a,b in zip(before,(1,1,1)))


def test_native_concurrent_same_key(lab):
    appid=make_appointment(lab,'09:00 AM');key=str(uuid4());held=Event();release=Event();before=counts(lab)
    original=routes._cancel_mutation
    def hold(*args):
        result=original(*args);held.set()
        assert release.wait(10),'bounded synthetic hold timed out'
        return result
    with ThreadPoolExecutor(max_workers=2) as executor,patch.object(routes,'_cancel_mutation',hold):
        future=executor.submit(cancel,lab,appid,key)
        try:
            assert held.wait(10)
            assert reconcile(lab,key) is None
            with pytest.raises(HTTPException) as exc:cancel(lab,appid,key)
            assert exc.value.detail['code']=='OPERATION_IN_PROGRESS'
        finally:release.set()
        assert future.result(timeout=10).status_code==200
    assert cancel(lab,appid,key).headers['Idempotency-Replayed']=='true'
    assert counts(lab)==tuple(a+b for a,b in zip(before,(1,1,1)))


def test_native_concurrent_different_keys_row_state(lab):
    appid=make_appointment(lab,'09:00 AM');held=Event();release=Event();entering=Event();before=counts(lab)
    original=routes._cancel_mutation
    def hold(*args):
        result=original(*args);held.set();assert release.wait(10);return result
    def attempt(*args):entering.set();return cancel(*args)
    with ThreadPoolExecutor(max_workers=2) as executor:
        with patch.object(routes,'_cancel_mutation',hold):
            first=executor.submit(cancel,lab,appid,str(uuid4()))
            try:
                assert held.wait(10)
                second=executor.submit(attempt,lab,appid,str(uuid4()))
                assert entering.wait(10)
            finally:release.set()
            assert first.result(timeout=10).status_code==200
            # The second key is independent and must honor the latest locked row state.
            assert second.result(timeout=10).status_code==409
    assert counts(lab)==tuple(a+b for a,b in zip(before,(2,1,1)))


def test_native_slot_conflict_and_key_reuse(lab):
    first=make_appointment(lab,'09:00 AM');other=make_appointment(lab,'10:00 AM');key=str(uuid4())
    result=move(lab,first,key,'10:00 AM')
    assert result.status_code==409 and json.loads(result.body)['detail']['code']=='SLOT_UNAVAILABLE'
    with pytest.raises(HTTPException) as exc:move(lab,first,key,'11:00 AM')
    assert exc.value.detail['code']=='IDEMPOTENCY_KEY_REUSED'
    assert state(lab,first)['time_slot']=='09:00 AM' and state(lab,other)['time_slot']=='10:00 AM'
