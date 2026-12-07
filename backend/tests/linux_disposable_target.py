"""Explicit Linux/Docker disposable identity; no provisioned defaults.

The approval file is operator evidence, never authorization to create resources.
Docker inspection is read-only and bounded. Nothing connects on import.
"""

import ipaddress
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys

from sqlalchemy import text

from integration_harness import IntegrationSafetyError
from protected_artifacts import read_protected_text, verify_linux_path


FIELDS = frozenset({
    "version", "system_id", "server_version_num", "host_port", "server_port",
    "server_address", "database", "owner_role", "test_role", "admin_role",
    "data_directory", "container_id", "container_name", "image_id", "volume_name",
    "volume_destination", "network_name", "network_id",
    "secret_file",
})
DATABASE = "medinexus_lab_disposable_test"
TEST_ROLE = "medinexus_db002_test"
OWNER_ROLE = "medinexus_db002_owner"
ADMIN_ROLE = "medinexus_db002_admin"


def fail(message):
    raise IntegrationSafetyError(message)


def load_profile(environ=None):
    values = os.environ if environ is None else environ
    name = values.get("HMS_DISPOSABLE_LAB_PROFILE", "windows_db002")
    if name == "windows_db002":
        return None
    if name != "linux_docker" or sys.platform != "linux":
        fail("Unsupported disposable target profile/platform")
    if values.get("HMS_LINUX_DISPOSABLE_APPROVED") != "1":
        fail("Separate Linux disposable execution approval is required")
    try:
        path = verify_linux_path(values.get("HMS_LINUX_DISPOSABLE_PROFILE_FILE", ""))
        project = Path(__file__).resolve().parents[2]
        if path == project or project in path.parents:
            fail("Linux approval evidence must be outside the repository")
        def unique_pairs(pairs):
            result = {}
            for key, value in pairs:
                if key in result:
                    fail("Duplicate Linux profile field")
                result[key] = value
            return result
        profile = json.loads(read_protected_text(path), object_pairs_hook=unique_pairs)
        validate_profile(profile)
        return profile
    except (OSError, ValueError, TypeError):
        fail("Linux disposable approval evidence is invalid")


def validate_profile(p):
    if not isinstance(p, dict) or set(p) != FIELDS:
        fail("Linux profile field allowlist differs")
    if any(type(p[k]) is not int for k in ("version", "server_version_num", "host_port", "server_port")):
        fail("Linux profile integer fields are invalid")
    if p["version"] != 1 or not 180000 <= p["server_version_num"] < 190000 or not (
        1024 <= p["host_port"] <= 65535 and p["host_port"] not in {5432, 15432}
    ) or p["server_port"] != 5432:
        fail("Linux profile version or endpoint is outside the allowlist")
    if (p["database"], p["owner_role"], p["test_role"], p["admin_role"]) != (
        DATABASE, OWNER_ROLE, TEST_ROLE, ADMIN_ROLE
    ):
        fail("Application database or unapproved roles are prohibited")
    if not isinstance(p["system_id"], str) or not re.fullmatch(r"[0-9]{18,20}", p["system_id"]):
        fail("Independent Linux system identifier is required")
    for key in ("container_id", "network_id"):
        if not isinstance(p[key], str) or not re.fullmatch(r"[0-9a-f]{64}", p[key]):
            fail("Full Docker identity is required")
    if not isinstance(p["image_id"], str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", p["image_id"]):
        fail("Exact Docker image identity is required")
    for key in ("container_name", "volume_name", "network_name"):
        if not isinstance(p[key], str) or not re.fullmatch(r"medinexus-disposable-[a-z0-9-]+", p[key]):
            fail("Dedicated disposable Docker resources are required")
    for key in ("data_directory", "volume_destination"):
        value = p[key]
        if not isinstance(value, str) or not value.startswith("/") or "\\" in value or ".." in PurePosixPath(value).parts or str(PurePosixPath(value)) != value:
            fail("Canonical Linux data paths are required")
    if PurePosixPath(p["volume_destination"]) not in PurePosixPath(p["data_directory"]).parents:
        fail("Data directory must be inside the dedicated volume")
    if not isinstance(p["secret_file"], str):
        fail("Protected container credential path is required")
    secret = verify_linux_path(p["secret_file"])
    project = Path(__file__).resolve().parents[2]
    if not secret.is_file() or project in secret.parents:
        fail("Container credential file must be private and outside the repository")
    try:
        address = ipaddress.IPv4Address(p["server_address"])
        if not address.is_private or address.is_loopback or address.is_unspecified or address.is_multicast:
            fail("Expected Docker bridge address is required")
    except (ValueError, TypeError):
        fail("Invalid Docker bridge address")


def verify_libpq_environment(values):
    if any(key.startswith("PG") and key != "PGPASSFILE" and value for key, value in values.items()):
        fail("Inherited libpq configuration is prohibited")
    path = verify_linux_path(values.get("PGPASSFILE", ""))
    project = Path(__file__).resolve().parents[2]
    if not path.is_file() or project in path.parents:
        fail("A protected external PostgreSQL passfile is required")


def connection_args(values):
    """Pin validated credentials even for library callers supplying an env map."""
    verify_libpq_environment(values)
    if any(key.startswith("PG") and key != "PGPASSFILE" and value for key, value in os.environ.items()):
        fail("Inherited process libpq configuration is prohibited")
    return {"connect_timeout": 5, "passfile": values["PGPASSFILE"], "options": ""}


def inspect_resource(kind, identifier):
    try:
        result = subprocess.run(
            ["docker", "--host", "unix:///var/run/docker.sock", "inspect", "--type", kind, identifier],
            capture_output=True, text=True, timeout=10, check=False, env={"PATH": os.defpath},
        )
        if result.returncode:
            fail("Docker container identity could not be verified")
        records = json.loads(result.stdout)
        if not isinstance(records, list) or len(records) != 1 or not isinstance(records[0], dict):
            fail("Ambiguous Docker container identity")
        return records[0]
    except (OSError, subprocess.TimeoutExpired, ValueError):
        fail("Docker container identity unavailable")


def inspect_container(identifier):
    return inspect_resource("container", identifier)


def inspect_volume(identifier):
    return inspect_resource("volume", identifier)


def paths_overlap(left, right):
    """Compare Docker's canonical daemon paths without resolving them on the client."""
    for value in (left, right):
        if not isinstance(value, str) or not value.startswith("/") or ".." in PurePosixPath(value).parts or str(PurePosixPath(value)) != value:
            fail("Docker storage paths are not canonical")
    left, right = PurePosixPath(left), PurePosixPath(right)
    return left == right or left in right.parents or right in left.parents


def verify_container(p):
    """Reject application identity, shared mounts, extra networks and public binds."""
    validate_profile(p)
    target = inspect_container(p["container_id"])
    application = inspect_container("medinexus-cloud-db")
    try:
        mounts = target["Mounts"]
        app_mounts = application["Mounts"]
        bindings = {"5432/tcp": [{"HostIp": "127.0.0.1", "HostPort": str(p["host_port"])}]}
        networks = target["NetworkSettings"]["Networks"]
        if target["Id"] != p["container_id"] or target["Id"] == application["Id"] or target["Name"] != "/" + p["container_name"] or target["Image"] != p["image_id"] or not target["State"]["Running"]:
            fail("Docker container identity differs")
        if target["HostConfig"]["NetworkMode"] != p["network_name"] or target["HostConfig"].get("Privileged") is not False or target["HostConfig"].get("PidMode", "") or target["HostConfig"].get("VolumesFrom") or target["HostConfig"]["PortBindings"] != bindings or target["NetworkSettings"]["Ports"] != bindings:
            fail("Unsafe Docker isolation or port binding")
        if set(networks) != {p["network_name"]} or networks[p["network_name"]]["NetworkID"] != p["network_id"] or networks[p["network_name"]]["IPAddress"] != p["server_address"]:
            fail("Docker network identity differs")
        volumes = [m for m in mounts if m["Type"] == "volume"]
        secrets = [m for m in mounts if m["Type"] == "bind"]
        if len(mounts) != 2 or len(volumes) != 1 or len(secrets) != 1:
            fail("Only dedicated data and read-only credential mounts are permitted")
        volume, secret = volumes[0], secrets[0]
        if volume["Name"] != p["volume_name"] or volume["Destination"] != p["volume_destination"] or volume.get("RW") is not True or not volume.get("Source"):
            fail("Dedicated Docker volume identity differs")
        if secret["Source"] != p["secret_file"] or secret["Destination"] != "/run/secrets/medinexus-postgres-password" or secret.get("RW") is not False:
            fail("Container password must use the approved read-only file mount")
        volume_identity = inspect_volume(p["volume_name"])
        if volume_identity["Name"] != p["volume_name"] or volume_identity["Driver"] != "local" or volume_identity["Scope"] != "local" or volume_identity["Options"] not in (None, {}) or volume_identity["Mountpoint"] != volume["Source"]:
            fail("Docker volume backing storage cannot be verified as dedicated")
        environment = dict(entry.split("=", 1) for entry in target["Config"]["Env"])
        if environment.get("PGDATA") != p["data_directory"] or environment.get("POSTGRES_USER") != ADMIN_ROLE or environment.get("POSTGRES_PASSWORD_FILE") != secret["Destination"] or any(key in environment for key in ("POSTGRES_PASSWORD", "PGPASSWORD", "POSTGRES_HOST_AUTH_METHOD")):
            fail("Unsafe PostgreSQL container configuration")
        if not app_mounts:
            fail("Application storage exclusion evidence is missing")
        if any(paths_overlap(m["Source"], candidate) or m.get("Name") == p["volume_name"]
               for m in app_mounts for candidate in (volume["Source"], secret["Source"])):
            fail("Application database storage cannot be reused")
    except (KeyError, TypeError, ValueError):
        fail("Docker isolation evidence is incomplete")


def verify_database(connection, url, system_id, p):
    validate_profile(p)
    verify_container(p)
    actual = tuple(connection.execute(text(
        "SELECT current_database(), current_user, host(inet_server_addr()), "
        "inet_server_port(), current_setting('server_version_num'), "
        "system_identifier::text FROM pg_catalog.pg_control_system()"
    )).one())
    if system_id != p["system_id"] or actual != (
        p["database"], p["test_role"], p["server_address"], p["server_port"],
        str(p["server_version_num"]), p["system_id"],
    ) or (url.host, url.port, url.database, url.username) != (
        "127.0.0.1", p["host_port"], p["database"], p["test_role"]
    ):
        fail("Connected Linux disposable identity differs")
    owner = connection.execute(text(
        "SELECT pg_get_userbyid(datdba) FROM pg_catalog.pg_database WHERE datname=current_database()"
    )).scalar_one()
    if owner != p["owner_role"]:
        fail("Linux database owner differs")
    roles = connection.execute(text(
        "SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, "
        "(SELECT count(*) FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) "
        "FROM pg_catalog.pg_roles r WHERE rolname IN "
        "('medinexus_db002_owner','medinexus_db002_test') ORDER BY rolname"
    )).all()
    if len(roles) != 2 or {r[0] for r in roles} != {OWNER_ROLE, TEST_ROLE} or any(any(r[1:]) for r in roles):
        fail("Disposable owner/test roles are not restricted")
    helper = connection.execute(text(
        "SELECT pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig, p.prosrc, "
        "p.pronargs, l.lanname, pg_get_userbyid(n.nspowner), "
        "(SELECT count(*) FROM aclexplode(COALESCE(p.proacl, acldefault('f',p.proowner))) a "
        " WHERE pg_get_userbyid(a.grantee) NOT IN ('medinexus_db002_admin','medinexus_db002_test') "
        " OR a.privilege_type <> 'EXECUTE' OR a.is_grantable), "
        "has_schema_privilege('medinexus_db002_owner',n.oid,'CREATE'), "
        "has_schema_privilege('medinexus_db002_test',n.oid,'CREATE') "
        "FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace "
        "JOIN pg_catalog.pg_language l ON l.oid=p.prolang "
        "WHERE n.nspname='db002_identity' AND p.proname='data_directory'"
    )).all()
    expected = (ADMIN_ROLE, True, ["search_path=pg_catalog"],
                "SELECT pg_catalog.current_setting('data_directory')", 0, "sql", ADMIN_ROLE, 0, False, False)
    if len(helper) != 1 or tuple(helper[0]) != expected:
        fail("Protected data-directory helper differs")
    # Never invoke a SECURITY DEFINER function until its catalog proof passes.
    directory = connection.execute(text("SELECT db002_identity.data_directory()")).scalar_one()
    if directory != p["data_directory"]:
        fail("Linux data directory differs")
    # Reject broad schema creation independently of the fixture script's guard.
    if connection.execute(text("SELECT has_schema_privilege(current_user,'public','CREATE')")).scalar_one():
        fail("Disposable test role can create schema objects")
