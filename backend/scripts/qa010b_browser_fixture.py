"""Opt-in, exact-target synthetic browser fixtures for a separately approved QA-010B run.

Importing this module does not connect to a database or load dotenv. Never use
against a deployed or shared database. See docs/shared/QA010A_BROWSER_API_PLAN.md.
"""

import argparse
from datetime import date, timedelta
import getpass
import json
import os
from pathlib import Path
import subprocess
import sys
from uuid import UUID, uuid4

from sqlalchemy import create_engine, insert, text

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

from disposable_lab_harness import (  # noqa: E402
    IntegrationSafetyError, read_only_snapshot, require_empty_rows, require_target,
    verify_identity, verify_operation_objects, verify_required_objects,
    verify_schema_layout,
)
from src.schema_registry import current_metadata  # noqa: E402


SYSTEM_ID = "7713911594975124980"
MANIFEST_VERSION = 1
PROJECT_ROOT = Path(__file__).resolve().parents[2]
TABLES = tuple(current_metadata().tables)
ALLOWED_TABLES = frozenset({
    "users", "departments", "doctors", "appointments", "clinical_conversations",
    "clinical_messages", "clinical_chat_operations", "clinical_events",
    "clinical_assignments", "clinical_alerts", "clinical_ai_analyses",
    "notifications", "audit_logs",
})
MANIFEST_FIELDS = frozenset({
    "version", "run_id", "state", "system_id", "database", "role", "ids",
    "fixture_date", "slot",
})
ID_FIELDS = frozenset({"patient_a", "patient_b", "doctor_user", "department", "doctor"})


def require_execution_environment(action, environ=None):
    values = os.environ if environ is None else environ
    if action not in {"provision", "verify", "cleanup"}:
        raise IntegrationSafetyError("Unsupported fixture action")
    if values.get("HMS_QA010B_OPT_IN") != "1":
        raise IntegrationSafetyError("QA-010B explicit opt-in is required")
    if action == "provision" and values.get("HMS_QA010B_PROVISION") != "1":
        raise IntegrationSafetyError("Fixture provision opt-in is required")
    if action == "cleanup" and values.get("HMS_QA010B_CLEANUP") != "1":
        raise IntegrationSafetyError("Fixture cleanup opt-in is required")
    if values.get("HMS_DISPOSABLE_LAB_APPROVED_SYSTEM_ID") != SYSTEM_ID:
        raise IntegrationSafetyError("Approved system ID differs from QA-010B target")
    url = require_target(values)
    if url.password is not None or any(values.get(name) for name in ("PGPASSWORD", "PGSERVICE", "PGOPTIONS")):
        raise IntegrationSafetyError("Inline or inherited PostgreSQL credentials/options are prohibited")
    passfile = Path(values.get("PGPASSFILE", ""))
    if not passfile.is_absolute() or passfile.is_symlink() or not passfile.is_file():
        raise IntegrationSafetyError("A protected absolute PostgreSQL passfile is required")
    if PROJECT_ROOT == passfile.resolve() or PROJECT_ROOT in passfile.resolve().parents:
        raise IntegrationSafetyError("PostgreSQL passfile must be outside the repository")
    verify_artifact_acl(passfile)
    return url


def approved_artifact_directory(path, environ=None):
    values = os.environ if environ is None else environ
    approved = values.get("HMS_QA010B_APPROVED_ARTIFACT_DIR")
    candidate = Path(path)
    if not approved or not candidate.is_absolute() or candidate.is_symlink():
        raise IntegrationSafetyError("A protected absolute artifact directory is required")
    candidate = candidate.resolve(strict=True)
    if not candidate.is_dir() or candidate != Path(approved).resolve(strict=True):
        raise IntegrationSafetyError("Artifact directory differs from the approved directory")
    if candidate == PROJECT_ROOT or PROJECT_ROOT in candidate.parents:
        raise IntegrationSafetyError("Artifact directory must be outside the repository")
    verify_artifact_acl(candidate)
    return candidate


def verify_artifact_acl(path):
    """Reject Windows ACLs with any principal beyond operator, SYSTEM, or Administrators."""
    if os.name != "nt":
        raise IntegrationSafetyError("Protected QA artifacts require Windows ACL verification")
    result = subprocess.run(("icacls", str(path)), capture_output=True, text=True, check=False)
    if result.returncode:
        raise IntegrationSafetyError("Could not inspect artifact ACL")
    identity = subprocess.run(("whoami",), capture_output=True, text=True, check=False)
    if identity.returncode or not identity.stdout.strip():
        raise IntegrationSafetyError("Could not identify artifact owner")
    validate_acl_output(result.stdout, path, identity.stdout.strip())


def validate_acl_output(output, path, operator):
    allowed = {"nt authority\\system", "builtin\\administrators",
               "s-1-5-18", "s-1-5-32-544"}
    operator = operator.casefold()
    entries = 0
    for line in output.splitlines():
        if line.casefold().startswith(str(path).casefold()):
            line = line[len(str(path)):]
        line = line.strip()
        if ":(" not in line:
            continue
        principal = line.split(":(", 1)[0].casefold()
        entries += 1
        if principal not in allowed and principal != operator:
            raise IntegrationSafetyError("Artifact ACL includes an unapproved principal")
    if not entries:
        raise IntegrationSafetyError("Artifact ACL has no verifiable entries")


def future_appointment_date(today=None):
    target = (today or date.today()) + timedelta(days=21)
    while target.weekday() >= 5:
        target += timedelta(days=1)
    return target


def new_manifest(run_id=None, today=None):
    run_id = str(UUID(run_id)) if run_id else str(uuid4())
    result = {
        "version": MANIFEST_VERSION,
        "run_id": run_id,
        "state": "prepared",
        "system_id": SYSTEM_ID,
        "database": "medinexus_lab_disposable_test",
        "role": "medinexus_db002_test",
        "ids": _ids_for_run(run_id),
        "fixture_date": future_appointment_date(today).isoformat(),
        "slot": "09:00 AM",
    }
    return validate_manifest(result)


def _ids_for_run(run_id):
    base = 1_500_000_000 + UUID(run_id).int % 200_000_000
    return dict(zip(sorted(ID_FIELDS), range(base, base + 5)))


def validate_manifest(data):
    if not isinstance(data, dict) or set(data) != MANIFEST_FIELDS:
        raise IntegrationSafetyError("Manifest field allowlist differs")
    try:
        run_id = str(UUID(data["run_id"], version=4))
        fixture_date = date.fromisoformat(data["fixture_date"])
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        raise IntegrationSafetyError("Manifest identifier or date is invalid") from exc
    if data["run_id"] != run_id or type(data["version"]) is not int or \
       data["version"] != MANIFEST_VERSION or data["fixture_date"] != fixture_date.isoformat() or \
       data["state"] not in {"prepared", "committed", "cleaned"} or \
       data["system_id"] != SYSTEM_ID or data["database"] != "medinexus_lab_disposable_test" or \
       data["role"] != "medinexus_db002_test" or data["slot"] != "09:00 AM" or \
       fixture_date.weekday() >= 5:
        raise IntegrationSafetyError("Manifest target or state differs")
    ids = data["ids"]
    if not isinstance(ids, dict) or set(ids) != ID_FIELDS or \
       any(type(value) is not int or value < 1_500_000_000 or value >= 1_700_000_005 for value in ids.values()) or \
       len(set(ids.values())) != 5 or ids != _ids_for_run(run_id):
        raise IntegrationSafetyError("Manifest fixture IDs are invalid")
    return data


def manifest_path(directory, run_id):
    run_id = str(UUID(run_id))
    if UUID(run_id).version != 4:
        raise IntegrationSafetyError("Run ID must be UUIDv4")
    return directory / f"qa010b-{run_id}.json"


def save_manifest(path, manifest, *, create=False):
    validate_manifest(manifest)
    payload = json.dumps(manifest, sort_keys=True, separators=(",", ":"))
    if create:
        with path.open("x", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        verify_artifact_acl(path)
        return
    temporary = path.with_name(path.name + f".{uuid4().hex}.tmp")
    try:
        with temporary.open("x", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
        verify_artifact_acl(path)
    finally:
        temporary.unlink(missing_ok=True)


def load_manifest(path, directory):
    if path.parent.resolve() != directory or path.is_symlink() or not path.is_file():
        raise IntegrationSafetyError("Manifest must be a regular file in the approved directory")
    verify_artifact_acl(path)
    data = json.loads(path.read_text(encoding="utf-8"))
    validate_manifest(data)
    if path.name != manifest_path(directory, data["run_id"]).name:
        raise IntegrationSafetyError("Manifest filename and run ID differ")
    return data


def verify_restricted_role(connection):
    row = connection.execute(text(
        "SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, "
        "(SELECT count(*) FROM pg_catalog.pg_auth_members WHERE member=r.oid), "
        "has_schema_privilege(current_user,'public','CREATE') "
        "FROM pg_catalog.pg_roles r WHERE rolname=current_user"
    )).one()
    if any(row):
        raise IntegrationSafetyError("Restricted role has unexpected elevated privileges or memberships")


def lock_application_tables(connection):
    # Names come only from the source metadata, never from a manifest or CLI.
    for name in TABLES:
        connection.execute(text(f'LOCK TABLE public."{name}" IN SHARE ROW EXCLUSIVE MODE NOWAIT'))


def guard_connection(connection, url):
    verify_identity(connection, url, SYSTEM_ID)
    verify_restricted_role(connection)
    verify_schema_layout(connection, current_metadata())
    verify_required_objects(connection)
    verify_operation_objects(connection)


def _all_counts(connection):
    return {name: connection.execute(text(f'SELECT count(*) FROM public."{name}"')).scalar_one()
            for name in TABLES}


def _fixture_labels(manifest):
    marker = UUID(manifest["run_id"]).hex
    return {
        "emails": (f"qa010b-a-{marker}@example.test", f"qa010b-b-{marker}@example.test",
                   f"qa010b-doctor-{marker}@example.test"),
        "department_name": f"QA010B-{marker}",
        "department_code": f"Q{marker[:12]}",
        "mobiles": (f"70{int(marker[:8], 16) % 100_000_000:08d}",
                    f"71{int(marker[:8], 16) % 100_000_000:08d}",
                    f"80{int(marker[:8], 16) % 100_000_000:08d}"),
    }


def provision_rows(connection, manifest, passwords):
    from src.auth import get_password_hash
    from src.models import Department, Doctor, User

    ids = manifest["ids"]
    labels = _fixture_labels(manifest)
    actors = (("patient_a", "patient", "QA010B Synthetic Patient A"),
              ("patient_b", "patient", "QA010B Synthetic Patient B"),
              ("doctor_user", "doctor", "QA010B Synthetic Doctor"))
    for index, (name, role, full_name) in enumerate(actors):
        connection.execute(insert(User).values(
            id=ids[name], role=role, full_name=full_name,
            email=labels["emails"][index], mobile_no=labels["mobiles"][index],
            password_hash=get_password_hash(passwords[index]),
        ))
    connection.execute(insert(Department).values(
        id=ids["department"], name=labels["department_name"], code=labels["department_code"]
    ))
    connection.execute(insert(Doctor).values(
        id=ids["doctor"], user_id=ids["doctor_user"], department_id=ids["department"],
        specialization="QA010B synthetic general medicine", qualification="Synthetic test clinician",
        status="Active", availability={"days": "all"},
    ))


def _rows(connection, table, columns):
    selected = ", ".join(columns)
    return connection.execute(text(f'SELECT {selected} FROM public."{table}"')).all()


def owned_snapshot(connection, manifest, *, require_fixtures=True):
    """Return counts and IDs only after rejecting every unowned application row."""
    ids = manifest["ids"]
    people = {ids["patient_a"], ids["patient_b"], ids["doctor_user"]}
    patients = {ids["patient_a"], ids["patient_b"]}
    labels = _fixture_labels(manifest)
    counts = _all_counts(connection)
    if any(counts[name] for name in set(TABLES) - ALLOWED_TABLES):
        raise IntegrationSafetyError("Unrelated application table contains rows")
    users = _rows(connection, "users", ("id", "email", "role"))
    expected_users = {
        ids["patient_a"]: (labels["emails"][0], "patient"),
        ids["patient_b"]: (labels["emails"][1], "patient"),
        ids["doctor_user"]: (labels["emails"][2], "doctor"),
    }
    if any(row[0] not in expected_users or (row[1], row[2]) != expected_users[row[0]] for row in users):
        raise IntegrationSafetyError("User ownership differs")
    departments = _rows(connection, "departments", ("id", "name", "code"))
    if any(tuple(row) != (ids["department"], labels["department_name"], labels["department_code"])
           for row in departments):
        raise IntegrationSafetyError("Department ownership differs")
    doctors = _rows(connection, "doctors", ("id", "user_id", "department_id"))
    if any(tuple(row) != (ids["doctor"], ids["doctor_user"], ids["department"])
           for row in doctors):
        raise IntegrationSafetyError("Doctor ownership differs")
    if (require_fixtures or any(counts.values())) and \
       (len(users) != 3 or len(departments) != 1 or len(doctors) != 1):
        raise IntegrationSafetyError("Manifest fixtures are missing or ambiguous")
    conversations = _rows(connection, "clinical_conversations", ("id", "patient_id"))
    if any(row[1] not in patients for row in conversations):
        raise IntegrationSafetyError("Conversation belongs to another patient")
    conv_ids = {row[0] for row in conversations}
    appointments = _rows(connection, "appointments", (
        "id", "patient_id", "doctor_id", "department_id", "appointment_date", "time_slot", "status"))
    if any(row[1] not in patients or row[2] != ids["doctor"] or row[3] not in (None, ids["department"])
           for row in appointments):
        raise IntegrationSafetyError("Appointment belongs outside fixture")
    columns = {
        "clinical_chat_operations": ("id", "actor_user_id", "conversation_id", "operation_type"),
        "clinical_messages": ("id", "conversation_id", "sender_user_id", "sender_type"),
        "clinical_events": ("id", "conversation_id", "actor_user_id"),
        "clinical_assignments": ("id", "conversation_id", "assigned_by_user_id", "department_id", "doctor_id"),
        "clinical_alerts": ("id", "conversation_id", "acknowledged_by_user_id", "department_id", "assigned_doctor_id"),
        "clinical_ai_analyses": ("id", "conversation_id", "message_id"),
    }
    records = {table: _rows(connection, table, selected) for table, selected in columns.items()}
    for table, rows in records.items():
        if any(row[1] not in (patients if table == "clinical_chat_operations" else conv_ids)
               for row in rows):
            raise IntegrationSafetyError(f"{table} belongs outside fixture")
    if any(row[2] not in conv_ids for row in records["clinical_chat_operations"]):
        raise IntegrationSafetyError("Operation conversation differs")
    if any(row[3] not in {"conversation_create", "patient_message"}
           for row in records["clinical_chat_operations"]):
        raise IntegrationSafetyError("Operation type differs")
    if any(row[3] not in {"patient", "doctor", "assistant", "system"}
           for row in records["clinical_messages"]):
        raise IntegrationSafetyError("Message sender type differs")
    for table in ("clinical_messages", "clinical_events", "clinical_assignments", "clinical_alerts"):
        if any(row[2] is not None and row[2] not in people for row in records[table]):
            raise IntegrationSafetyError(f"{table} actor differs")
    for table in ("clinical_assignments", "clinical_alerts"):
        if any(row[3] not in (None, ids["department"]) or row[4] not in (None, ids["doctor"])
               for row in records[table]):
            raise IntegrationSafetyError(f"{table} department or doctor differs")
    message_ids = {row[0] for row in records["clinical_messages"]}
    if any(row[2] is not None and row[2] not in message_ids
           for row in records["clinical_ai_analyses"]):
        raise IntegrationSafetyError("AI analysis message differs")
    simple = {
        "notifications": ("id", "user_id"),
        "audit_logs": ("id", "user_id"),
    }
    for table, selected in simple.items():
        records[table] = _rows(connection, table, selected)
        if any(row[1] not in people for row in records[table]):
            raise IntegrationSafetyError(f"{table} actor differs")
    return {
        "counts": counts,
        "ids": {table: sorted(row[0] for row in rows) for table, rows in {
            "users": users, "departments": departments, "doctors": doctors,
            "appointments": appointments, "clinical_conversations": conversations,
            **records,
        }.items()},
        "records": {
            "appointments": [
                {"id": row[0], "patient_id": row[1], "doctor_id": row[2],
                 "date": row[4].isoformat(), "slot": row[5], "status": row[6]}
                for row in appointments
            ],
            "operations": [
                {"id": row[0], "actor_user_id": row[1], "conversation_id": row[2],
                 "operation_type": row[3]}
                for row in records["clinical_chat_operations"]
            ],
            "messages": [
                {"id": row[0], "conversation_id": row[1], "sender_type": row[3]}
                for row in records["clinical_messages"]
            ],
        },
    }


def _delete_ids(connection, table, ids):
    if not ids:
        return
    # Bound IDs come from ownership-validated database rows, not manifest text.
    connection.execute(text(f'DELETE FROM public."{table}" WHERE id = ANY(:ids)'), {"ids": ids})


def cleanup_rows(connection, snapshot):
    ids = snapshot["ids"]
    for table in (
        "clinical_chat_operations", "clinical_ai_analyses", "clinical_events",
        "clinical_alerts", "clinical_assignments", "clinical_messages",
        "clinical_conversations", "appointments", "notifications", "audit_logs",
        "doctors", "departments", "users",
    ):
        _delete_ids(connection, table, ids[table])


def execute(action, artifact_dir, run_id=None, *, engine_factory=create_engine,
            passwords=None, environ=None):
    values = os.environ if environ is None else environ
    url = require_execution_environment(action, values)
    directory = approved_artifact_directory(artifact_dir, values)
    if action == "provision":
        manifest = new_manifest(run_id)
        path = manifest_path(directory, manifest["run_id"])
        if passwords is None:
            passwords = tuple(getpass.getpass(f"QA-010B synthetic {name} password: ")
                              for name in ("patient A", "patient B", "doctor"))
        if len(passwords) != 3 or any(not isinstance(value, str) or len(value) < 8 for value in passwords):
            raise IntegrationSafetyError("Three nonblank synthetic passwords of at least 8 characters are required")
        save_manifest(path, manifest, create=True)
    else:
        if not run_id:
            raise IntegrationSafetyError("A run ID is required")
        path = manifest_path(directory, run_id)
        manifest = load_manifest(path, directory)
        if action == "cleanup" and manifest["state"] == "cleaned":
            raise IntegrationSafetyError("Fixture is already marked cleaned")
    engine = engine_factory(url, hide_parameters=True, connect_args={"connect_timeout": 5},
                            pool_size=1, max_overflow=0)
    try:
        if action == "provision":
            # Independent read-only snapshot before the write transaction.
            require_empty_rows(read_only_snapshot(engine, url, TABLES, SYSTEM_ID))
        with engine.connect() as connection:
            with connection.begin():
                if action != "verify":
                    lock_application_tables(connection)
                else:
                    connection.execute(text("SET TRANSACTION READ ONLY"))
                guard_connection(connection, url)
                if action == "provision":
                    if any(_all_counts(connection).values()):
                        raise IntegrationSafetyError("Application rows appeared before fixture insertion")
                    provision_rows(connection, manifest, passwords)
                elif action == "cleanup":
                    snapshot = owned_snapshot(connection, manifest, require_fixtures=manifest["state"] == "committed")
                    cleanup_rows(connection, snapshot)
                else:
                    snapshot = owned_snapshot(connection, manifest, require_fixtures=manifest["state"] == "committed")
                    if manifest["state"] == "cleaned" and any(snapshot["counts"].values()):
                        raise IntegrationSafetyError("Cleaned manifest still has application rows")
                    return {"run_id": manifest["run_id"], "manifest_state": manifest["state"], **snapshot}
        if action == "provision":
            manifest["state"] = "committed"
            save_manifest(path, manifest)
            return {"run_id": manifest["run_id"], "manifest": str(path),
                    "fixture_date": manifest["fixture_date"], "slot": manifest["slot"]}
        require_empty_rows(read_only_snapshot(engine, url, TABLES, SYSTEM_ID))
        manifest["state"] = "cleaned"
        save_manifest(path, manifest)
        return {"run_id": manifest["run_id"], "state": "cleaned"}
    finally:
        engine.dispose()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("provision", "verify", "cleanup"))
    parser.add_argument("--artifact-dir", required=True)
    parser.add_argument("--run-id", help="UUIDv4; required for verify/cleanup")
    args = parser.parse_args(argv)
    result = execute(args.action, args.artifact_dir, args.run_id)
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
