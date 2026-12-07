"""Read-only catalog verification for the approved DB-003 disposable target."""

import argparse
import json
import sys
from pathlib import Path

from sqlalchemy import create_engine, text

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))
from src.schema_registry import current_metadata
from linux_disposable_target import load_profile, connection_args


DATABASE = "medinexus_lab_disposable_test"
SYSTEM_ID = "7713911594975124980"
DATA_DIRECTORY = "d:/medinexus-testdb/db002/pgdata"
EXPECTED_CONSTRAINTS = {
    "uq_clinical_chat_operation_identity",
    "ck_clinical_chat_operation_hmac_length",
    "ck_clinical_chat_operation_type",
    "ck_clinical_chat_operation_versions",
    "ck_clinical_chat_operation_response_status",
    "clinical_chat_operations_pkey",
    "clinical_chat_operations_actor_user_id_fkey",
    "clinical_chat_operations_conversation_id_fkey",
}


def verify(mode, role):
    target = load_profile()
    if target:
        if mode != "installed" or role != target["test_role"]:
            raise ValueError("Linux verifier requires installed schema and restricted test role")
        from qa010b_browser_fixture import require_execution_environment
        from disposable_lab_harness import read_only_snapshot, require_empty_rows
        url = require_execution_environment("verify", target=target)
        import os
        engine = create_engine(url, hide_parameters=True, connect_args=connection_args(os.environ))
        try:
            snapshot = read_only_snapshot(engine, url, tuple(current_metadata().tables),
                                          target["system_id"], target=target)
            require_empty_rows(snapshot)
            return {"profile": "linux_docker", "revision": "d3e4f5a6b7c8",
                    "tables": len(snapshot), "rows": 0}
        finally:
            engine.dispose()
    url = f"postgresql+psycopg://{role}@127.0.0.1:15432/{DATABASE}"
    engine = create_engine(url, connect_args={"connect_timeout": 5})
    try:
        with engine.connect() as conn:
            conn.execute(text("SET TRANSACTION READ ONLY"))
            identity = tuple(conn.execute(text(
                "SELECT current_database(), current_user, host(inet_server_addr()), "
                "inet_server_port(), current_setting('server_version'), "
                "system_identifier::text FROM pg_catalog.pg_control_system()"
            )).one())
            assert identity == (DATABASE, role, "127.0.0.1", 15432, "18.6", SYSTEM_ID), identity
            directory_sql = ("SELECT current_setting('data_directory')" if role == "medinexus_db002_admin"
                             else "SELECT db002_identity.data_directory()")
            directory = conn.execute(text(directory_sql)).scalar_one().replace("\\", "/").casefold()
            assert directory == DATA_DIRECTORY
            owner = conn.execute(text(
                "SELECT pg_get_userbyid(datdba) FROM pg_catalog.pg_database WHERE datname=current_database()"
            )).scalar_one()
            assert owner == "medinexus_db002_owner"
            revision = conn.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all()
            expected_revision = "c0d1e2f3a4b5" if mode == "baseline" else "d3e4f5a6b7c8"
            assert revision == [expected_revision], revision
            metadata = current_metadata()
            expected_tables = set(metadata.tables)
            if mode == "baseline":
                expected_tables.remove("clinical_chat_operations")
            tables = set(conn.execute(text(
                "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='public'"
            )).scalars())
            assert tables == expected_tables | {"alembic_version"}, (tables - expected_tables, expected_tables - tables)
            actual_columns = set(conn.execute(text(
                "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'"
            )).all())
            expected_columns = {(name, col.name) for name in expected_tables
                                for col in metadata.tables[name].columns}
            assert {(t, c) for t, c in actual_columns if t in expected_tables} == expected_columns
            total_rows = 0
            for name in sorted(expected_tables):
                count = conn.execute(text(f'SELECT count(*) FROM public."{name}"')).scalar_one()
                total_rows += count
            assert total_rows == 0, total_rows
            constraints = set(conn.execute(text(
                "SELECT conname FROM pg_catalog.pg_constraint WHERE connamespace='public'::regnamespace"
            )).scalars())
            indexes = set(conn.execute(text(
                "SELECT indexname FROM pg_catalog.pg_indexes WHERE schemaname='public'"
            )).scalars())
            triggers = set(conn.execute(text(
                "SELECT tgname FROM pg_catalog.pg_trigger WHERE NOT tgisinternal AND "
                "tgrelid IN (SELECT oid FROM pg_catalog.pg_class WHERE relnamespace='public'::regnamespace)"
            )).scalars())
            functions = set(conn.execute(text(
                "SELECT proname FROM pg_catalog.pg_proc WHERE pronamespace='public'::regnamespace"
            )).scalars())
            assert "ck_appointments_active_canonical_slot" in constraints
            assert "uq_appointments_active_doctor_start" in indexes
            assert {"users_patient_mrn_guard", "medical_review_revision_validate_insert",
                    "medical_review_revision_immutable_rows", "medical_review_revision_immutable_truncate"} <= triggers
            assert {"assign_and_protect_patient_mrn", "validate_medical_review_revision_insert",
                    "reject_medical_review_revision_change"} <= functions
            index_def = conn.execute(text(
                "SELECT indexdef FROM pg_catalog.pg_indexes WHERE schemaname='public' "
                "AND indexname='uq_appointments_active_doctor_start'"
            )).scalar_one()
            assert all(part in index_def for part in ("UNIQUE", "doctor_id", "appointment_date", "WHERE"))
            result = {"role": role, "revision": expected_revision, "tables": len(expected_tables),
                      "columns": len(expected_columns), "rows": total_rows,
                      "constraints": len(constraints), "indexes": len(indexes),
                      "functions": len(functions), "triggers": len(triggers)}
            if mode == "installed":
                assert EXPECTED_CONSTRAINTS <= constraints, EXPECTED_CONSTRAINTS - constraints
                assert "ix_clinical_chat_operations_conversation_id" in indexes
                details = conn.execute(text(
                    "SELECT a.attname, pg_catalog.format_type(a.atttypid,a.atttypmod), "
                    "a.attnotnull, a.attidentity FROM pg_catalog.pg_attribute a "
                    "WHERE a.attrelid='public.clinical_chat_operations'::regclass "
                    "AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum"
                )).all()
                assert len(details) == 13
                types = {row[0]: (row[1], row[2], row[3]) for row in details}
                assert types["id"] == ("bigint", True, "d")
                assert types["key"][0] == "uuid" and types["response_json"][0] == "jsonb"
                assert types["request_hmac"][0] == "bytea"
                assert types["created_at"][0] == types["completed_at"][0] == "timestamp with time zone"
                result["operation_columns"] = types
                result["operation_constraints"] = sorted(EXPECTED_CONSTRAINTS)
            conn.rollback()
            return result
    finally:
        engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("baseline", "installed"))
    parser.add_argument("role", choices=("medinexus_db002_admin", "medinexus_db002_test"))
    args = parser.parse_args()
    print(json.dumps(verify(args.mode, args.role), sort_keys=True))
