"""One opt-in PostgreSQL proof that the integration harness rolls writes back.

This module never loads dotenv and remains skipped unless the dedicated
MediNexus integration-test opt-in is present in the process environment.
"""

import os
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, func, select, text

import integration_harness as harness
from src.models import AuditLog


pytestmark = pytest.mark.skipif(
    os.environ.get("HMS_MEDINEXUS_INTEGRATION_TESTS") != "1",
    reason="real PostgreSQL rollback proof requires explicit opt-in",
)


def _unused_negative_id():
    """Avoid advancing PostgreSQL's nontransactional audit_logs sequence."""
    return -(1_000_000_000 + uuid4().int % 1_000_000_000)


def _read_only_audit_state(engine, url, record_id, marker):
    with engine.connect() as connection:
        with connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            harness.verify_identity(connection, url)
            count = connection.execute(
                select(func.count()).select_from(AuditLog)
            ).scalar_one()
            matches = connection.execute(
                select(func.count()).select_from(AuditLog).where(
                    (AuditLog.id == record_id) | (AuditLog.action == marker)
                )
            ).scalar_one()
            return count, matches


def test_real_postgresql_write_is_absent_after_outer_rollback():
    url = harness.require_target()
    marker, _unused_email = harness.synthetic_identity()
    record_id = _unused_negative_id()
    verifier = create_engine(url, hide_parameters=True, connect_args={"connect_timeout": 5})

    try:
        before_count, before_matches = _read_only_audit_state(
            verifier, url, record_id, marker
        )
        assert before_matches == 0, "synthetic audit identifier unexpectedly exists"

        with harness.orm_rollback_scope() as session:
            session.add(AuditLog(
                id=record_id,
                user_id=None,
                action=marker,
                details={"test": "phase-4b-rollback-proof"},
                ip_address="127.0.0.1",
                status="SyntheticRollbackProof",
            ))
            session.flush()
            assert session.scalar(
                select(func.count()).select_from(AuditLog).where(
                    (AuditLog.id == record_id) & (AuditLog.action == marker)
                )
            ) == 1

            # This releases the ORM savepoint. The harness-owned outer
            # transaction must remain active and roll the row back on exit.
            session.commit()
            assert session.scalar(
                select(func.count()).select_from(AuditLog).where(
                    (AuditLog.id == record_id) & (AuditLog.action == marker)
                )
            ) == 1

        after_count, after_matches = _read_only_audit_state(
            verifier, url, record_id, marker
        )
        assert after_count == before_count
        assert after_matches == 0
        print(
            f"phase4b rollback verified: table=audit_logs id={record_id} "
            f"marker={marker} baseline_rows={before_count}"
        )
    finally:
        verifier.dispose()
