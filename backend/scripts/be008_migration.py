"""Bounded BE-008 Linux disposable migration/independent verification.

Never invoke upgrade without task-specific operator authorization. Imports do
not inspect Docker, read credentials, connect or mutate. No automatic retries.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import sys

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND / 'tests'))
from scripts import linux_fresh_bootstrap as fresh
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext
from sqlalchemy import text

OLD_HEAD = 'd3e4f5a6b7c8'
NEW_HEAD = 'f0a1b2c3d4e5'
PROFILE_HASH = 'cc79bb770ebeb55831c0a9e51b2b92a49e3ed172340ac3a48c6f13e649d6e9a0'


def settings_for(action):
    if action not in {'verify-before', 'upgrade', 'verify-after'}:
        fresh.reject('Unsupported BE-008 migration action')
    settings = fresh.require_settings('verify')
    p = settings.profile
    if (settings.profile_sha256 != PROFILE_HASH or
        (p['host_port'], p['database'], p['container_name'], p['system_id'], p['server_version_num']) !=
        (25432, 'medinexus_lab_disposable_test', 'medinexus-disposable-cloud-db', '7716479205329244196', 180007)):
        fresh.reject('BE-008 target differs from the approved Linux target')
    flag = os.getenv('HMS_BE008_SCHEMA_CHANGE')
    if (action == 'upgrade' and flag != NEW_HEAD) or (action != 'upgrade' and flag):
        fresh.reject('BE-008 schema change requires an exact, task-specific execution authorization')
    return settings


def independent(settings, revision):
    for role in (settings.profile['admin_role'], settings.profile['owner_role'], settings.profile['test_role']):
        engine = fresh.engine_for(settings, role, read_only=True)
        try:
            with engine.connect() as conn, conn.begin():
                fresh.revalidate(settings)
                fresh.paired_proof(conn, settings, role, exclusive=True)
                fresh.verify_installed(conn, settings, revision=revision)
        finally:
            engine.dispose()


def run(action):
    settings = settings_for(action)
    if action in ('verify-before', 'verify-after'):
        revision = OLD_HEAD if action == 'verify-before' else NEW_HEAD
        independent(settings, revision)
        return {'revision': revision, 'independent_roles_verified': 3, 'application_rows': 0}
    # Require three independent empty baseline proofs before opening owner DDL transaction.
    independent(settings, OLD_HEAD)
    spec = importlib.util.spec_from_file_location('be008_revision', BACKEND / 'alembic/versions/f0a1b2c3d4e5_appointment_operations.py')
    revision = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(revision)
    engine = fresh.engine_for(settings, settings.profile['owner_role'], read_only=False)
    try:
        with engine.connect() as conn, conn.begin():
            fresh.revalidate(settings)
            fresh.paired_proof(conn, settings, settings.profile['owner_role'], exclusive=True)
            conn.execute(text('LOCK TABLE public.alembic_version IN ACCESS EXCLUSIVE MODE'))
            fresh.verify_installed(conn, settings, revision=OLD_HEAD)
            with Operations.context(MigrationContext.configure(conn)):
                revision.upgrade()
            MigrationContext.configure(conn).stamp(fresh.source_head(), NEW_HEAD)
            fresh.verify_installed(conn, settings, revision=NEW_HEAD)
            fresh.revalidate(settings)
            fresh.paired_proof(conn, settings, settings.profile['owner_role'], exclusive=True)
        independent(settings, NEW_HEAD)
        return {'revision': NEW_HEAD, 'independent_roles_verified': 3, 'application_rows': 0}
    except Exception:
        raise fresh.InitializationStopped('BE-008 execution stopped; independently inspect before any retry or recovery.') from None
    finally:
        engine.dispose()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('verify-before', 'upgrade', 'verify-after'))
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.action), sort_keys=True))
    except Exception:
        raise SystemExit('BE-008 verification/execution stopped. No automatic retry is authorized.') from None
