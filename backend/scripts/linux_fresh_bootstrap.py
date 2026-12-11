"""Guarded Linux helper/schema initialization and independent read-only proof.

No dotenv, engine, Docker inspection or database connection on import. Mutating
entrypoints own their transaction and never retry an uncertain outcome.
"""

import argparse
from dataclasses import dataclass, field
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text, Float, REAL
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND / "tests"))

from scripts import bootstrap_fresh_db as base  # noqa: E402
from disposable_lab_harness import (  # noqa: E402
    verify_schema_layout, verify_required_objects, verify_operation_objects,
)
from integration_harness import IntegrationSafetyError  # noqa: E402
from linux_disposable_target import load_profile, verify_container  # noqa: E402
from protected_artifacts import verify_linux_path  # noqa: E402
from scripts.linux_schema_catalog import verify_catalog, verify_inventory
from src.patient_identity_db import MRN_FUNCTION_DDL  # noqa: E402
from src.medical_review_db_v1 import VALIDATE_INSERT_FUNCTION_SQL, IMMUTABLE_FUNCTION_SQL  # noqa: E402


# Current fresh-schema contract; historical DB-003 harness remains pinned to d3e4f5a6b7c8.
EXPECTED_HEAD = "f0a1b2c3d4e5"

class InitializationStopped(IntegrationSafetyError):
    """State must be independently inspected; this exception grants no retry."""


@dataclass(frozen=True)
class Settings:
    profile: dict
    profile_path: Path
    profile_sha256: str
    passfiles: dict
    environ: dict = field(repr=False)


def reject(message):
    raise IntegrationSafetyError(message)


def profile_digest(path):
    """Hash actual file bytes, without newline normalization or symlink following."""
    path = verify_linux_path(path)
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as handle:
        opened, current = os.fstat(handle.fileno()), path.lstat()
        if (opened.st_dev, opened.st_ino) != (current.st_dev, current.st_ino):
            reject("Approved profile changed while opening")
        payload = handle.read(65537)
        if len(payload) > 65536:
            reject("Approved profile exceeds size limit")
        return hashlib.sha256(payload).hexdigest()


def require_settings(action, environ=None, database_url=None):
    values = dict(os.environ if environ is None else environ)
    if action not in {"helper", "schema", "verify"}:
        reject("Unsupported Linux initialization operation")
    if values.get("PYTHON_DOTENV_DISABLED") != "1" or any(
        source.get(key) for source in (values, os.environ) for key in ("HMS_DATABASE_URL", "DATABASE_URL")
    ):
        reject("Initialization requires dotenv and application URL isolation")
    if any(key.startswith("PG") and value for key, value in values.items()) or any(
        key.startswith("PG") and value for key, value in os.environ.items()
    ):
        reject("Initialization requires explicit per-role passfiles, not inherited libpq options")
    forbidden = ("HMS_DB002_FRESH_BOOTSTRAP", "HMS_DB003_GUARDED_UPGRADE",
                 "HMS_DISPOSABLE_LAB_TESTS", "HMS_QA010B_OPT_IN", "HMS_SEED_DEFAULTS")
    if any(values.get(key) for key in forbidden) or any(
        key.startswith("HMS_") and ("PERSISTED" in key or key.startswith("HMS_QA010B_")) and value
        for key, value in values.items()
    ):
        reject("Unrelated mutation opt-ins are prohibited")
    authorization = {"helper": "HMS_LINUX_HELPER_INSTALL", "schema": "HMS_LINUX_FRESH_BOOTSTRAP",
                     "verify": "HMS_LINUX_SCHEMA_VERIFY"}
    if values.get(authorization[action]) != "1" or any(
        values.get(key) for other, key in authorization.items() if other != action
    ):
        reject("Exactly one explicit Linux operation authorization is required")
    profile = load_profile(values)
    if profile is None:
        reject("Explicit approved Linux target profile is required")
    expected_hash = values.get("HMS_LINUX_DISPOSABLE_PROFILE_SHA256", "")
    path = Path(values["HMS_LINUX_DISPOSABLE_PROFILE_FILE"])
    if not re.fullmatch(r"[0-9a-f]{64}", expected_hash) or profile_digest(path) != expected_hash:
        reject("Approved Linux profile hash differs")
    passfiles = {}
    for kind in ("admin", "owner", "test"):
        path_value = values.get("HMS_LINUX_" + kind.upper() + "_PASSFILE", "")
        file = verify_linux_path(path_value)
        if not file.is_file() or BACKEND.parent in file.parents:
            reject("Role passfiles must be protected external regular files")
        passfiles[profile[kind + "_role"]] = file
    if len(set(passfiles.values())) != 3:
        reject("Three distinct role passfiles are required")
    approval_values = {key: values[key] for key in (
        "HMS_DISPOSABLE_LAB_PROFILE", "HMS_LINUX_DISPOSABLE_APPROVED", "HMS_LINUX_DISPOSABLE_PROFILE_FILE"
    )}
    settings = Settings(profile, path, expected_hash, passfiles, approval_values)
    if action == "schema":
        require_owner_url(database_url, settings)
        if values.get("HMS_FRESH_DATABASE_URL") and make_url(values["HMS_FRESH_DATABASE_URL"]) != make_url(database_url):
            reject("Fresh database URL differs from the requested owner target")
    revalidate(settings)
    return settings


def require_owner_url(value, settings):
    try:
        url = make_url(value)
    except Exception:
        reject("An explicit Linux owner URL is required")
    p = settings.profile
    if (url.drivername, url.host, url.port, url.database, url.username) != (
        "postgresql+psycopg", "127.0.0.1", p["host_port"], p["database"], p["owner_role"]
    ) or url.password is not None or url.query:
        reject("Fresh owner URL is outside the approved Linux target")


def verify_forwarding(port):
    """Fail closed in Codespaces; do not create/remove tunnels or edit settings."""
    if os.environ.get("CODESPACES") != "true":
        return
    name = os.environ.get("CODESPACE_NAME")
    if not name:
        reject("Codespaces identity is unavailable")
    try:
        settings = json.loads((Path.home() / ".vscode-remote/data/Machine/settings.json").read_text())
        if settings.get("remote.portsAttributes", {}).get(str(port), {}).get("onAutoForward") != "ignore":
            reject("Disposable port automatic forwarding must be ignored")
        result = subprocess.run(["gh", "codespace", "ports", "--codespace", name,
                                 "--json", "sourcePort,visibility"], capture_output=True,
                                text=True, timeout=20, check=False)
        if result.returncode or any(int(item["sourcePort"]) == port for item in json.loads(result.stdout)):
            reject("Disposable database must not be forwarded through Codespaces")
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
        reject("Codespaces forwarding restrictions cannot be verified")


def revalidate(settings):
    if any(os.environ.get(key) for key in ("HMS_DATABASE_URL", "DATABASE_URL")) or any(
        key.startswith("PG") and value for key, value in os.environ.items()
    ):
        reject("Process database environment changed or is not isolated")
    if profile_digest(settings.profile_path) != settings.profile_sha256 or load_profile(settings.environ) != settings.profile:
        reject("Approved Linux profile changed during initialization")
    for file in settings.passfiles.values():
        verify_linux_path(file)
    verify_container(settings.profile)
    verify_forwarding(settings.profile["host_port"])


def engine_for(settings, role, *, read_only):
    if role not in settings.passfiles:
        reject("Unexpected database role")
    p = settings.profile
    url = f"postgresql+psycopg://{role}@127.0.0.1:{p['host_port']}/{p['database']}"
    options = "-c statement_timeout=30000 -c lock_timeout=3000"
    if read_only:
        options += " -c default_transaction_read_only=on"
    return create_engine(url, hide_parameters=True, poolclass=NullPool,
                         connect_args={"connect_timeout": 5, "passfile": str(settings.passfiles[role]),
                                       "options": options})


def identity(connection, settings, role):
    """Dedicated admin/owner/test proof; fixture's test-only checker is unchanged."""
    p = settings.profile
    if role not in {p["admin_role"], p["owner_role"], p["test_role"]}:
        reject("Unexpected identity role")
    row = tuple(connection.execute(text(
        "SELECT current_database(),current_user,session_user,host(inet_server_addr()),"
        "inet_server_port(),current_setting('server_version_num'),system_identifier::text,"
        "pg_postmaster_start_time(),pg_backend_pid() FROM pg_catalog.pg_control_system()"
    )).one())
    if row[:7] != (p["database"], role, role, p["server_address"], p["server_port"],
                   str(p["server_version_num"]), p["system_id"]) or row[7] is None or not row[8]:
        reject("Linux connected database, role, endpoint, version or cluster differs")
    owner = connection.execute(text(
        "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()"
    )).scalar_one()
    if owner != p["owner_role"]:
        reject("Disposable database ownership differs")
    principals = connection.execute(text(
        "SELECT rolname,rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,"
        "rolinherit,(SELECT count(*) FROM pg_auth_members m WHERE m.member=r.oid) "
        "FROM pg_roles r WHERE rolname IN "
        "('medinexus_db002_admin','medinexus_db002_owner','medinexus_db002_test')"
    )).all()
    expected = {
        p["admin_role"]: (True, True, True, True, True, True, True, 0),
        p["owner_role"]: (True, False, False, False, False, False, False, 0),
        p["test_role"]: (True, False, False, False, False, False, False, 0),
    }
    if len(principals) != 3 or {r[0]: tuple(r[1:]) for r in principals} != expected:
        reject("Maintenance or restricted-role attributes/memberships differ")
    if role == p["admin_role"] and connection.execute(text(
        "SELECT current_setting('data_directory')"
    )).scalar_one() != p["data_directory"]:
        reject("Canonical Linux data directory differs")
    if connection.execute(text("SELECT current_schema()")).scalar_one() != "public":
        reject("Unexpected current schema")
    durability = dict(connection.execute(text(
        "SELECT name,setting FROM pg_settings WHERE name IN ('fsync','full_page_writes','synchronous_commit')"
    )).all())
    if durability != {"fsync": "on", "full_page_writes": "on", "synchronous_commit": "on"}:
        reject("PostgreSQL durability configuration differs")
    permissions = tuple(connection.execute(text(
        "SELECT has_database_privilege(current_user,current_database(),'CONNECT'),"
        "has_database_privilege(current_user,current_database(),'CREATE'),"
        "has_database_privilege(current_user,current_database(),'TEMP'),"
        "has_schema_privilege(current_user,'public','USAGE'),"
        "has_schema_privilege(current_user,'public','CREATE'),"
        "has_database_privilege(current_user,'postgres','CONNECT'),"
        "has_database_privilege(current_user,'template1','CONNECT')"
    )).one())
    expected_permissions = ((True,) * 7 if role == p["admin_role"] else
                            (True, False, False, True, False, False, False) if role == p["test_role"] else
                            (True, True, True, True, True, False, False))
    if permissions != expected_permissions:
        reject("Role database/schema privileges differ")
    public_grants = connection.execute(text(
        "SELECT (SELECT count(*) FROM pg_database d, LATERAL aclexplode(d.datacl) a "
        "WHERE d.datname=current_database() AND a.grantee=0) + "
        "(SELECT count(*) FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a "
        "WHERE n.nspname='public' AND a.grantee=0)"
    )).scalar_one()
    if public_grants:
        reject("PUBLIC database/schema privileges are not revoked")
    return p["system_id"], row[7], row[8]


def paired_proof(connection, settings, role, *, exclusive=False):
    actor = identity(connection, settings, role)
    engine = engine_for(settings, settings.profile["admin_role"], read_only=True)
    try:
        with engine.connect() as admin:
            with admin.begin():
                admin.execute(text("SET TRANSACTION READ ONLY"))
                if admin.execute(text("SHOW transaction_read_only")).scalar_one() != "on":
                    reject("Independent maintenance proof is not read-only")
                proof = identity(admin, settings, settings.profile["admin_role"])
                if actor[:2] != proof[:2] or actor[2] == proof[2]:
                    reject("Maintenance and actor are not independent connections to one postmaster")
                if exclusive and admin.execute(text(
                    "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() "
                    "AND pid<>pg_backend_pid() AND pid<>:actor_pid AND backend_type='client backend'"
                ), {"actor_pid": actor[2]}).scalar_one() != 0:
                    reject("Unrelated disposable database sessions are present")
    finally:
        engine.dispose()
    return actor


def helper_proof(connection):
    # This existing routine is catalog-only and platform independent. It checks
    # complete schema/function ACLs, grantors, grantability, return type and body.
    base._verify_db002_helper(connection)


def baseline(connection, *, helper, settings):
    if helper:
        helper_proof(connection)
    base.assert_database_empty(connection, verified_db002_helper=helper)
    verify_inventory(connection, None, "helper" if helper else "empty", settings.profile["admin_role"])


def mutation_boundary(connection, settings, role, *, helper):
    revalidate(settings)
    paired_proof(connection, settings, role, exclusive=True)
    # Serializes cooperating initializer processes; no waiting or session kills.
    if not connection.execute(text("SELECT pg_try_advisory_xact_lock(5005, 1)")).scalar_one():
        reject("Another initializer owns the disposable execution gate")
    baseline(connection, helper=helper, settings=settings)


HELPER_DDL = (
    "CREATE SCHEMA db002_identity AUTHORIZATION medinexus_db002_admin",
    "REVOKE ALL ON SCHEMA db002_identity FROM PUBLIC",
    "GRANT USAGE ON SCHEMA db002_identity TO medinexus_db002_test",
    "CREATE FUNCTION db002_identity.data_directory() RETURNS text LANGUAGE sql "
    "SECURITY DEFINER SET search_path=pg_catalog "
    "AS 'SELECT pg_catalog.current_setting(''data_directory'')'",
    "REVOKE ALL ON FUNCTION db002_identity.data_directory() FROM PUBLIC",
    "GRANT EXECUTE ON FUNCTION db002_identity.data_directory() TO medinexus_db002_test",
)
DEFAULT_DDL = (
    "ALTER DEFAULT PRIVILEGES FOR ROLE medinexus_db002_owner IN SCHEMA public "
    "GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO medinexus_db002_test",
    "ALTER DEFAULT PRIVILEGES FOR ROLE medinexus_db002_owner IN SCHEMA public "
    "GRANT USAGE,SELECT ON SEQUENCES TO medinexus_db002_test",
    "ALTER DEFAULT PRIVILEGES FOR ROLE medinexus_db002_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC",
)


def source_head():
    scripts = ScriptDirectory.from_config(Config(str(base.ALEMBIC_INI)))
    if scripts.get_heads() != [EXPECTED_HEAD]:
        reject("Source Alembic head differs from the reviewed initialization head")
    return scripts


def type_signature(value, dialect):
    # PostgreSQL resolves FLOAT(p) to REAL or DOUBLE PRECISION on reflection.
    if isinstance(value, Float):
        real = isinstance(value, REAL) or (value.precision is not None and value.precision <= 24)
        return "real" if real else "double precision"
    compiled = re.sub(r"\s+", "", str(value.compile(dialect=dialect))).casefold()
    return compiled.removeprefix("public.") if getattr(value, "schema", None) in (None, "public") else compiled


def verify_guards_and_acl(connection, settings, metadata):
    """Compare source guard bodies and exact owner/test object privilege sets."""
    p = settings.profile
    schemas = connection.execute(text(
        "SELECT nspname FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema','public') "
        "AND nspname NOT LIKE 'pg_toast%' ORDER BY nspname"
    )).scalars().all()
    if schemas != ["db002_identity"]:
        reject("Unexpected non-system schema inventory")
    expected_enums = {col.type.name for table in metadata.tables.values() for col in table.columns
                      if getattr(col.type, "enums", None) is not None and getattr(col.type, "native_enum", False)}
    types = connection.execute(text(
        "SELECT t.typname,t.typtype FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace "
        "WHERE n.nspname='public' AND t.typrelid=0 AND (t.typtype<>'b' OR t.typelem=0)"
    )).all()
    if {tuple(row) for row in types} != {(name, "e") for name in expected_enums}:
        reject("Unexpected standalone type or enum inventory")
    expected_functions = {}
    for name, ddl in (("assign_and_protect_patient_mrn", MRN_FUNCTION_DDL),
                      ("validate_medical_review_revision_insert", VALIDATE_INSERT_FUNCTION_SQL),
                      ("reject_medical_review_revision_change", IMMUTABLE_FUNCTION_SQL)):
        expected_functions[name] = re.search(r"AS\s+\$\$(.*?)\$\$", ddl, re.S | re.I).group(1).strip()
    functions = connection.execute(text(
        "SELECT p.proname,p.prosrc,pg_get_userbyid(p.proowner),p.pronargs,p.prorettype::regtype::text,"
        "p.prosecdef,p.proconfig,l.lanname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace "
        "JOIN pg_language l ON l.oid=p.prolang WHERE n.nspname='public'"
    )).all()
    if len(functions) != 3 or {r[0] for r in functions} != set(expected_functions) or any(
        r[1].strip() != expected_functions[r[0]] or tuple(r[2:]) != (p["owner_role"], 0, "trigger", False, None, "plpgsql")
        for r in functions
    ):
        reject("Clinical guard definitions/ownership differ")
    triggers = connection.execute(text(
        "SELECT t.tgname,c.relname,p.proname,t.tgtype,t.tgenabled,t.tgnargs,t.tgqual IS NULL,"
        "ARRAY(SELECT a.attname FROM pg_attribute a WHERE a.attrelid=t.tgrelid "
        "AND a.attnum=ANY(t.tgattr) ORDER BY a.attname) "
        "FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
        "JOIN pg_proc p ON p.oid=t.tgfoid WHERE n.nspname='public' AND NOT t.tgisinternal"
    )).all()
    expected_triggers = {
        ("users_patient_mrn_guard", "users", "assign_and_protect_patient_mrn", 23, "O", 0, True, ("mrn", "role")),
        ("medical_review_revision_validate_insert", "medical_review_revisions", "validate_medical_review_revision_insert", 7, "O", 0, True, ()),
        ("medical_review_revision_immutable_rows", "medical_review_revisions", "reject_medical_review_revision_change", 27, "O", 0, True, ()),
        ("medical_review_revision_immutable_truncate", "medical_review_revisions", "reject_medical_review_revision_change", 34, "O", 0, True, ()),
    }
    if {(*r[:7], tuple(r[7])) for r in triggers} != expected_triggers:
        reject("Clinical trigger execution semantics differ")
    expected_relations = {name: "r" for name in (*metadata.tables, "alembic_version")}
    expected_relations.update({f"{t.name}_{t.autoincrement_column.name}_seq": "S"
                               for t in metadata.tables.values() if t.autoincrement_column is not None})
    expected_relations["patient_mrn_seq"] = "S"
    relations = connection.execute(text(
        "SELECT c.relname,c.relkind,pg_get_userbyid(c.relowner) FROM pg_class c "
        "JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind NOT IN ('i','I')"
    )).all()
    if len(relations) != len(expected_relations) or {r[0]: r[1] for r in relations} != expected_relations or any(r[2] != p["owner_role"] for r in relations):
        reject("Public relation/sequence inventory or ownership differs")
    acl = connection.execute(text(
        "SELECT c.relname,pg_get_userbyid(a.grantee),a.privilege_type,a.is_grantable,pg_get_userbyid(a.grantor) "
        "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace, "
        "LATERAL aclexplode(COALESCE(c.relacl,ARRAY[]::aclitem[])) a "
        "WHERE n.nspname='public' AND c.relkind IN ('r','S')"
    )).all()
    test_grants = {}
    for name, grantee, privilege, grantable, grantor in acl:
        if grantee not in {p["owner_role"], p["test_role"]} or grantor != p["owner_role"] or grantable:
            reject("Unexpected public object ACL principal or grant option")
        if grantee == p["test_role"]:
            test_grants.setdefault(name, set()).add(privilege)
    for name, kind in expected_relations.items():
        required = {"SELECT"} if name == "alembic_version" else (
            {"USAGE", "SELECT"} if kind == "S" else {"SELECT", "INSERT", "UPDATE", "DELETE"})
        if test_grants.get(name) != required:
            reject("Restricted test table/sequence permissions differ")
    defaults = connection.execute(text(
        "SELECT d.defaclobjtype,COALESCE(n.nspname,''),pg_get_userbyid(a.grantee),"
        "a.privilege_type,a.is_grantable,pg_get_userbyid(a.grantor) FROM pg_default_acl d "
        "LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace, LATERAL aclexplode(d.defaclacl) a "
        "WHERE d.defaclrole='medinexus_db002_owner'::regrole"
    )).all()
    expected_defaults = {("r", "public", p["test_role"], privilege, False, p["owner_role"])
                         for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE")}
    expected_defaults |= {("S", "public", p["test_role"], privilege, False, p["owner_role"])
                          for privilege in ("USAGE", "SELECT")}
    expected_defaults.add(("f", "", p["owner_role"], "EXECUTE", False, p["owner_role"]))
    if {tuple(row) for row in defaults} != expected_defaults:
        reject("Owner default privilege configuration differs")
    public_execution = connection.execute(text(
        "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace, "
        "LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a "
        "WHERE n.nspname='public' AND (a.grantee<>p.proowner OR a.is_grantable)"
    )).scalar_one()
    if public_execution:
        reject("Unexpected clinical guard execution grants")


def metadata_for_revision(revision):
    metadata = base.current_metadata()
    if revision == "d3e4f5a6b7c8":
        metadata.remove(metadata.tables["appointment_operations"])
    elif revision != EXPECTED_HEAD:
        reject("Unsupported explicit schema verification revision")
    return metadata


def verify_installed(connection, settings, *, revision=EXPECTED_HEAD):
    """Catalog/empty-data proof, shared by precommit and independent verification."""
    helper_proof(connection)
    base.validated_module_ddl()
    source_head()
    metadata = metadata_for_revision(revision)
    if connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all() != [revision]:
        reject("Installed Alembic revision differs")
    verify_schema_layout(connection, metadata)
    verify_required_objects(connection)
    verify_operation_objects(connection)
    inspector = inspect(connection)
    dialect = connection.dialect
    for table in metadata.sorted_tables:
        actual = inspector.get_columns(table.name, schema="public")
        expected = {col.name: col for col in table.columns}
        if {col["name"] for col in actual} != set(expected):
            reject("Installed model column inventory differs")
        for col in actual:
            model = expected[col["name"]]
            if (type_signature(col["type"], dialect), col["nullable"]) != (
                type_signature(model.type, dialect), model.nullable
            ):
                reject("Installed column type/nullability differs")
            if getattr(col["type"], "enums", None) != getattr(model.type, "enums", None):
                reject("Installed enum labels differ")
        if inspector.get_pk_constraint(table.name, schema="public")["constrained_columns"] != [c.name for c in table.primary_key.columns]:
            reject("Installed primary key differs")
        expected_unique = {tuple(c.name for c in constraint.columns) for constraint in table.constraints
                           if constraint.__class__.__name__ == "UniqueConstraint"}
        if {tuple(c["column_names"]) for c in inspector.get_unique_constraints(table.name, schema="public")} != expected_unique:
            reject("Installed unique constraints differ")
        expected_checks = {c.name for c in table.constraints if c.__class__.__name__ == "CheckConstraint"}
        if {c["name"] for c in inspector.get_check_constraints(table.name, schema="public")} != expected_checks:
            reject("Installed check constraint inventory differs")
        def fk_key(columns, referred_table, referred_columns, delete, update):
            return (tuple(columns), referred_table, tuple(referred_columns), delete or None, update or None)
        expected_fk = {fk_key([e.parent.name for e in c.elements], c.referred_table.name,
                              [e.column.name for e in c.elements], c.ondelete, c.onupdate)
                       for c in table.foreign_key_constraints}
        actual_fk = {fk_key(c["constrained_columns"], c["referred_table"], c["referred_columns"],
                            c.get("options", {}).get("ondelete"), c.get("options", {}).get("onupdate"))
                     for c in inspector.get_foreign_keys(table.name, schema="public")
                     if c.get("referred_schema") in (None, "public")}
        if actual_fk != expected_fk or len(actual_fk) != len(inspector.get_foreign_keys(table.name, schema="public")):
            reject("Installed foreign keys differ")
        actual_indexes = [index for index in inspector.get_indexes(table.name, schema="public")
                          if not index.get("duplicates_constraint")]
        if {index["name"]: index["unique"] for index in actual_indexes} != {index.name: bool(index.unique) for index in table.indexes}:
            reject("Installed explicit index inventory differs")
        if connection.execute(text(f'SELECT count(*) FROM public."{table.name}"')).scalar_one() != 0:
            reject("Disposable application data is not empty")
    ownership = connection.execute(text(
        "SELECT DISTINCT pg_get_userbyid(relowner) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
        "WHERE n.nspname='public' AND c.relkind IN ('r','S')"
    )).scalars().all()
    if ownership != [settings.profile["owner_role"]]:
        reject("Application object ownership differs")
    grants = connection.execute(text(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace, "
        "LATERAL aclexplode(COALESCE(c.relacl,ARRAY[]::aclitem[])) a "
        "WHERE n.nspname='public' AND c.relkind IN ('r','S') AND a.grantee=0"
    )).scalar_one()
    if grants:
        reject("PUBLIC has application table/sequence privileges")
    marker = connection.execute(text(
        "SELECT has_table_privilege('medinexus_db002_test','public.alembic_version','SELECT'),"
        "has_table_privilege('medinexus_db002_test','public.alembic_version','INSERT'),"
        "has_table_privilege('medinexus_db002_test','public.alembic_version','UPDATE'),"
        "has_table_privilege('medinexus_db002_test','public.alembic_version','DELETE')"
    )).one()
    if tuple(marker) != (True, False, False, False):
        reject("Test role can modify migration state or cannot read it")
    verify_guards_and_acl(connection, settings, metadata)
    verify_catalog(connection, metadata, settings.profile["admin_role"])
    return {"revision": EXPECTED_HEAD, "tables": len(metadata.tables),
            "columns": sum(len(t.columns) for t in metadata.tables.values()), "application_rows": 0}


def verify_state(settings, mode, role):
    if mode not in {"empty", "helper", "installed"}:
        reject("Unsupported independent verification mode")
    revalidate(settings)
    engine = engine_for(settings, role, read_only=True)
    try:
        with engine.connect() as connection:
            with connection.begin():
                connection.execute(text("SET TRANSACTION READ ONLY"))
                if connection.execute(text("SHOW transaction_read_only")).scalar_one() != "on":
                    reject("Independent verification must be read-only")
                paired_proof(connection, settings, role)
                if mode == "installed":
                    result = verify_installed(connection, settings)
                else:
                    baseline(connection, helper=mode == "helper", settings=settings)
                    if mode == "helper" and role == settings.profile["test_role"]:
                        if connection.execute(text("SELECT db002_identity.data_directory()")).scalar_one() != settings.profile["data_directory"]:
                            reject("Protected helper returned another directory")
                    result = {"application_rows": 0}
                return {"profile": "linux_docker", "state": mode, "role": role, **result}
    finally:
        engine.dispose()


def verify_linux(mode, role, environ=None):
    settings = require_settings("verify", environ)
    return verify_state(settings, mode, role)


def install_helper(environ=None):
    settings = require_settings("helper", environ)
    admin_role = settings.profile["admin_role"]
    verify_state(settings, "empty", admin_role)
    engine = engine_for(settings, admin_role, read_only=False)
    try:
        with engine.connect() as connection:
            with connection.begin():
                mutation_boundary(connection, settings, admin_role, helper=False)
                for statement in HELPER_DDL:
                    connection.execute(text(statement))
                helper_proof(connection)
                revalidate(settings)
                paired_proof(connection, settings, admin_role, exclusive=True)
        # New physical connections; never trust only this transaction's success.
        for role in (admin_role, settings.profile["test_role"]):
            verify_state(settings, "helper", role)
        return {"state": "helper", "independently_verified": True}
    except Exception:
        raise InitializationStopped("Helper initialization stopped; inspect independently before any retry") from None
    finally:
        engine.dispose()


def bootstrap_linux(database_url, environ=None):
    settings = require_settings("schema", environ, database_url)
    base.validated_module_ddl()
    scripts = source_head()
    owner_role = settings.profile["owner_role"]
    verify_state(settings, "helper", settings.profile["admin_role"])
    engine = engine_for(settings, owner_role, read_only=False)
    try:
        with engine.connect() as connection:
            with connection.begin():
                mutation_boundary(connection, settings, owner_role, helper=True)
                for statement in DEFAULT_DDL:
                    connection.execute(text(statement))
                base.current_metadata().create_all(connection)
                base.install_patient_identity_database_objects(connection)
                base.install_medical_review_revision_guards(connection)
                MigrationContext.configure(connection).stamp(scripts, EXPECTED_HEAD)
                connection.execute(text("REVOKE INSERT,UPDATE,DELETE ON TABLE public.alembic_version FROM medinexus_db002_test"))
                verify_installed(connection, settings)
                revalidate(settings)
                paired_proof(connection, settings, owner_role, exclusive=True)
        for role in (settings.profile["admin_role"], owner_role, settings.profile["test_role"]):
            verify_state(settings, "installed", role)
        return EXPECTED_HEAD
    except Exception:
        raise InitializationStopped("Schema initialization stopped; inspect independently before any retry") from None
    finally:
        engine.dispose()


def main(argv=None):
    class SafeParser(argparse.ArgumentParser):
        def error(self, _message):
            self.exit(2, "Invalid Linux initialization command\n")
    parser = SafeParser(description=__doc__)
    parser.add_argument("action", choices=("helper", "verify"))
    parser.add_argument("--authorize", required=True, choices=("helper", "verify"))
    parser.add_argument("--state", choices=("empty", "helper", "installed"))
    parser.add_argument("--role")
    args = parser.parse_args(argv)
    try:
        if args.authorize != args.action:
            reject("Operation authorization differs")
        if args.action == "helper":
            if args.state or args.role:
                reject("Helper install does not accept verification options")
            result = install_helper()
        else:
            result = verify_linux(args.state, args.role)
        print(json.dumps(result, sort_keys=True))
        return 0
    except Exception:
        print(json.dumps({"status": "STOPPED", "retry_safe": False,
                          "reason": "INDEPENDENT_STATE_INSPECTION_REQUIRED"}), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
