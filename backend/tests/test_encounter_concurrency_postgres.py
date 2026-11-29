"""Opt-in two-session encounter update test on an initialized test database.

Synthetic rows are deliberately retained for inspection. Never run on an
application database, the Phase 2A rollback fixture, or before fresh bootstrap.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from threading import Event
from time import monotonic, sleep
import os

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from src import encounter_service as service
from src.auth import TokenData
from src.models import Base, AuditLog, Department, Doctor, Encounter, EncounterNote, User
from src.schemas.encounters import NoteWrite


@pytest.mark.skipif(os.environ.get('HMS_PHASE2B_CONCURRENCY_VALIDATION') != '1', reason='Requires explicit initialized Phase 2B test target')
def test_two_sessions_cannot_overwrite_a_concurrent_note():
    value = os.environ.get('HMS_FRESH_DATABASE_URL')
    assert value, 'An explicitly authorized fresh test URL is required'
    url = make_url(value)
    assert (url.get_backend_name(), url.host, url.port or 5432, url.database, url.username) == (
        'postgresql', 'localhost', 5432, 'hms_phase2b_fresh_test', 'hms_test_user'
    ), 'Refusing a different database or role before connecting'
    assert not set(url.query) - {'sslmode', 'connect_timeout', 'application_name'}
    engine = create_engine(url, hide_parameters=True)
    admin_id, doctor_user_id, patient_id = 2100000000, 2100000001, 2100000002
    doctor_id, department_id = 2100000000, 2100000000
    try:
        with engine.connect() as connection:
            with connection.begin():
                connection.execute(text('SET TRANSACTION READ ONLY'))
                identity = connection.execute(text("SELECT current_database(),current_user,current_setting('server_version_num')::int,current_setting('port')::int,has_database_privilege(current_user,current_database(),'CONNECT'),has_schema_privilege('public','USAGE'),has_schema_privilege('public','CREATE'),current_schema()")).one()
                assert identity[0] == url.database and identity[1] == url.username and identity[2] >= 100000 and identity[3] == 5432
                assert identity[4] and identity[5] and identity[6] and identity[7] == 'public'
                assert connection.execute(text('SELECT version_num FROM public.alembic_version')).scalars().all() == ['f6a7b8c9d0e1']
                assert set(Base.metadata.tables).issubset(inspect(connection).get_table_names(schema='public'))
                for table_name in ('users', 'doctors', 'departments', 'encounters', 'encounter_notes', 'audit_logs'):
                    for privilege in ('SELECT', 'INSERT', 'UPDATE'):
                        assert connection.execute(text('SELECT has_table_privilege(:table,:privilege)'),
                            {'table': 'public.' + table_name, 'privilege': privilege}).scalar_one()
                for sequence in ('users_id_seq', 'doctors_id_seq', 'departments_id_seq',
                                 'encounters_id_seq', 'encounter_notes_id_seq',
                                 'audit_logs_id_seq', 'patient_mrn_seq'):
                    assert connection.execute(text("SELECT has_sequence_privilege(:sequence,'USAGE')"),
                        {'sequence': 'public.' + sequence}).scalar_one()
                assert connection.execute(text('SELECT count(*) FROM public.users WHERE id IN (:admin,:doctor,:patient)'),
                    {'admin': admin_id, 'doctor': doctor_user_id, 'patient': patient_id}).scalar_one() == 0
                assert connection.execute(text('SELECT count(*) FROM public.departments WHERE id=:id'), {'id': department_id}).scalar_one() == 0
                assert connection.execute(text('SELECT count(*) FROM public.doctors WHERE id=:id'), {'id': doctor_id}).scalar_one() == 0

        # These are the only committed test rows. They remain after validation.
        with Session(engine) as session:
            session.add_all([
                Department(id=department_id, name='Phase 2B concurrent test', code='P2BCONC'),
                User(id=admin_id, role='hospital_admin', full_name='Synthetic registration staff',
                     email='phase2b-concurrency-admin@example.test', mobile_no='8800000010', password_hash='synthetic-only'),
                User(id=doctor_user_id, role='doctor', full_name='Synthetic clinician',
                     email='phase2b-concurrency-doctor@example.test', mobile_no='8800000011', password_hash='synthetic-only'),
                User(id=patient_id, role='patient', full_name='Synthetic patient', password_hash=None),
            ])
            session.flush()
            session.add(Doctor(id=doctor_id, user_id=doctor_user_id, department_id=department_id,
                               specialization='General', qualification='Synthetic', status='Active'))
            session.flush()
            encounter = Encounter(patient_id=patient_id, doctor_id=doctor_id, department_id=department_id,
                                  created_by_user_id=admin_id, creation_key='concurrent-note-test',
                                  creation_fingerprint='synthetic-concurrent-note', status='IN_PROGRESS',
                                  version=1, started_at=datetime.now(timezone.utc))
            session.add(encounter)
            session.flush()
            encounter_id = encounter.id
            session.commit()

        first_written, allow_first_commit, second_waiting = Event(), Event(), Event()
        second_pid = []

        def first_writer():
            with Session(engine) as session:
                actor = service.actor_for(session, TokenData(user_id=doctor_user_id, role='doctor'))
                service.write_note(session, actor, encounter_id, NoteWrite(
                    expected_version=1, assessment='First assessment', plan='First plan', patient_summary='First summary'))
                first_written.set()
                assert allow_first_commit.wait(timeout=10), 'First writer was not released'
                session.commit()

        def second_writer():
            assert first_written.wait(timeout=10), 'First writer never acquired the encounter lock'
            with Session(engine) as session:
                actor = service.actor_for(session, TokenData(user_id=doctor_user_id, role='doctor'))
                second_pid.append(session.execute(text('SELECT pg_backend_pid()')).scalar_one())
                second_waiting.set()
                try:
                    service.write_note(session, actor, encounter_id, NoteWrite(
                        expected_version=1, assessment='Stale assessment', plan='Stale plan', patient_summary='Stale summary'))
                except HTTPException as error:
                    session.rollback()
                    return error.status_code
                session.commit()
                return 200

        observed_lock_wait = False
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                first = pool.submit(first_writer)
                second = pool.submit(second_writer)
                assert second_waiting.wait(timeout=10), 'Second writer never opened a separate session'
                deadline = monotonic() + 5
                while monotonic() < deadline:
                    with engine.connect() as observer:
                        observer.execute(text('SET TRANSACTION READ ONLY'))
                        wait_type = observer.execute(text('SELECT wait_event_type FROM pg_stat_activity WHERE pid=:pid'),
                            {'pid': second_pid[0]}).scalar_one_or_none()
                    if wait_type == 'Lock':
                        observed_lock_wait = True
                        break
                    sleep(0.05)
                allow_first_commit.set()
                first.result(timeout=10)
                assert second.result(timeout=10) == 409
        finally:
            allow_first_commit.set()
        assert observed_lock_wait, 'The second database session was not observed waiting for the first'

        with engine.connect() as connection:
            connection.execute(text('SET TRANSACTION READ ONLY'))
            assert connection.execute(text('SELECT version_num FROM public.alembic_version')).scalars().all() == ['f6a7b8c9d0e1']
            encounter = connection.execute(text('SELECT patient_id,doctor_id,status,version FROM public.encounters WHERE id=:id'),
                {'id': encounter_id}).one()
            assert encounter == (patient_id, doctor_id, 'IN_PROGRESS', 2)
            notes = connection.execute(text('SELECT assessment FROM public.encounter_notes WHERE encounter_id=:id'),
                {'id': encounter_id}).scalars().all()
            assert notes == ['First assessment']
            assert connection.execute(text("SELECT count(*) FROM public.audit_logs WHERE action='Encounter note revision saved' AND (details->>'encounter_id')::int=:id"),
                {'id': encounter_id}).scalar_one() == 1
    finally:
        engine.dispose()
