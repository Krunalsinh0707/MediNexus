"""Operator-approved, read-only existence check for one disposable database.

This standalone utility never reads application URLs or dotenv files. It does
not provision a database. Run it only after the maintenance database and login
role have been approved separately from the disposable test target.
"""

from dataclasses import dataclass
import getpass
import os
import re
import warnings

import psycopg


CANDIDATE_DATABASE = "medinexus_lab_disposable_test"
HOST = "127.0.0.1"
PORT = 5432
FORBIDDEN_MAINTENANCE_DATABASES = {
    "medinexus", "health_analyzer", CANDIDATE_DATABASE, "template0", "template1",
}
IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z_0-9]{0,62}\Z")


class PreflightRejected(RuntimeError):
    """The target or connected session did not meet the approved guard."""


@dataclass(frozen=True)
class MaintenanceTarget:
    host: str
    port: int
    database: str
    role: str


def validate_target(host: str, port: str, database: str, role: str) -> MaintenanceTarget:
    """Require an exact endpoint and explicit, conservative database/role names."""
    if host != HOST or port != str(PORT):
        raise PreflightRejected("The approved local endpoint is required")
    if not IDENTIFIER.fullmatch(database or "") or database.casefold() in FORBIDDEN_MAINTENANCE_DATABASES:
        raise PreflightRejected("An approved maintenance database is required")
    if not IDENTIFIER.fullmatch(role or ""):
        raise PreflightRejected("An approved login role is required")
    return MaintenanceTarget(host, PORT, database, role)


def validate_approval(target: MaintenanceTarget, host: str, port: str,
                      database: str, role: str) -> None:
    """Require the operator to re-enter all four approved identity fields."""
    if (host, port, database, role) != (
        target.host, str(target.port), target.database, target.role,
    ):
        raise PreflightRejected("Maintenance target approval does not match")


def check_candidate_exists(target: MaintenanceTarget, password: str, connect_fn) -> bool:
    """Use one connection and one catalog query; always attempt rollback/close."""
    if not password:
        raise PreflightRejected("A password is required")
    connection = connect_fn(
        host=target.host, hostaddr=target.host, port=target.port,
        dbname=target.database,
        user=target.role, password=password, connect_timeout=5,
        target_session_attrs="any", autocommit=True,
    )
    try:
        # Autocommit avoids an implicit transaction before this first command.
        connection.execute("BEGIN READ ONLY")
        mode = connection.execute(
            "SELECT current_setting('transaction_read_only')"
        ).fetchone()
        if mode != ("on",):
            raise PreflightRejected("Read-only transaction was not confirmed")

        identity = connection.execute(
            "SELECT current_database(), inet_server_addr()::text, "
            "inet_server_port(), current_user, session_user"
        ).fetchone()
        if identity != (
            target.database, target.host, target.port, target.role, target.role,
        ):
            raise PreflightRejected("Connected identity differs from approval")

        result = connection.execute(
            "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_database WHERE datname = %s)",
            (CANDIDATE_DATABASE,),
        ).fetchone()
        if result is None or type(result[0]) is not bool:
            raise PreflightRejected("Catalog existence result was invalid")
        return result[0]
    finally:
        try:
            connection.execute("ROLLBACK")
        finally:
            connection.close()


def main(*, input_fn=None, password_prompt=None, output=None, connect_fn=None,
         environ=None) -> int:
    """Collect target and independent approval before asking for a password."""
    input_fn = input if input_fn is None else input_fn
    password_prompt = getpass.getpass if password_prompt is None else password_prompt
    output = print if output is None else output
    connect_fn = psycopg.connect if connect_fn is None else connect_fn
    environ = os.environ if environ is None else environ
    try:
        if environ.get("PYTHON_DOTENV_DISABLED") != "1":
            raise PreflightRejected("Dotenv loading must be disabled")
        target = validate_target(
            input_fn("Maintenance host: "), input_fn("Maintenance port: "),
            input_fn("Maintenance database: "), input_fn("Login role: "),
        )
        validate_approval(
            target,
            input_fn("Approve host (re-enter): "),
            input_fn("Approve port (re-enter): "),
            input_fn("Approve database (re-enter): "),
            input_fn("Approve role (re-enter): "),
        )
        # getpass may otherwise fall back to an echoed stdin prompt.
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            password = password_prompt("Password (no echo): ")
        exists = check_candidate_exists(target, password, connect_fn)
    except Exception:
        # Never include libpq errors, passwords, connection details, or tracebacks.
        output("FAIL candidate_exists=unknown")
        return 1
    output("PASS candidate_exists=" + ("yes" if exists else "no"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
