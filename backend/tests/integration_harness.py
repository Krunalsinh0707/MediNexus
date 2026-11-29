"""Opt-in, ORM-only PostgreSQL test scope for the existing medinexus schema.

This module does not load dotenv or connect on import. Do not use it for routes
that open raw psycopg connections, independent SessionLocal sessions, background
jobs, file writes, or schema changes: their effects escape the outer transaction.
"""

from contextlib import contextmanager
from contextlib import ExitStack
from ipaddress import ip_interface
import os
import re
import smtplib
import socket
import sys
from unittest.mock import patch
from uuid import uuid4

import psycopg
import requests
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from src.schema_registry import current_metadata


EXPECTED_HEAD = "b9c0d1e2f3a4"


class IntegrationSafetyError(RuntimeError):
    pass


def synthetic_identity():
    """Return a unique, clearly synthetic marker and non-deliverable email."""
    marker = "medinexus-it-" + uuid4().hex
    return marker, marker + "@example.test"


SCHEMA_WRITE = re.compile(
    r"^\s*(?:(?:--[^\n]*\n)|(?:/\*.*?\*/))*\s*"
    r"(?:CREATE|ALTER|DROP|TRUNCATE|VACUUM|REINDEX|GRANT|REVOKE|COMMENT|DO|CALL)\b",
    re.IGNORECASE | re.DOTALL,
)


def reject_schema_write(_connection, _cursor, statement, _parameters, _context, _executemany):
    if SCHEMA_WRITE.match(statement):
        raise IntegrationSafetyError("Schema mutation or destructive SQL is prohibited in integration tests")


def require_target(environ=None):
    """Require process-supplied configuration; never consult a .env fallback."""
    values = os.environ if environ is None else environ
    if values.get("HMS_MEDINEXUS_INTEGRATION_TESTS") != "1":
        raise IntegrationSafetyError("Explicit HMS_MEDINEXUS_INTEGRATION_TESTS=1 is required")
    if values.get("PYTHON_DOTENV_DISABLED") != "1":
        raise IntegrationSafetyError("Disable dotenv loading for the integration test process")
    raw = values.get("HMS_DATABASE_URL")
    if not raw:
        raise IntegrationSafetyError("Set HMS_DATABASE_URL explicitly in the test process")
    try:
        url = make_url(raw)
    except Exception:
        raise IntegrationSafetyError("Invalid HMS_DATABASE_URL") from None
    if (url.drivername, url.host, url.port, url.database) != (
        "postgresql+psycopg", "127.0.0.1", 5432, "medinexus"
    ) or url.query or not url.username:
        raise IntegrationSafetyError("Only explicit 127.0.0.1:5432/medinexus is allowed")
    return url


def verify_identity(connection, url):
    """Check actual connection before touching any application table."""
    if connection.execute(text("SELECT current_database()")).scalar_one() != "medinexus":
        raise IntegrationSafetyError("Connected database differs from medinexus")
    address = connection.execute(text("SELECT inet_server_addr()")).scalar_one()
    port = connection.execute(text("SELECT inet_server_port()")).scalar_one()
    role = connection.execute(text("SELECT current_user")).scalar_one()
    try:
        address_matches = ip_interface(str(address)) == ip_interface("127.0.0.1/32")
    except (ValueError, TypeError):
        address_matches = False
    if not address_matches or port != 5432 or role != url.username:
        raise IntegrationSafetyError("Connected server endpoint or role differs from the URL")
    if connection.execute(text("SELECT current_schema()")).scalar_one() != "public":
        raise IntegrationSafetyError("Current schema is not public")
    revision = connection.execute(text("SELECT version_num FROM public.alembic_version")).scalars().all()
    if revision != [EXPECTED_HEAD]:
        raise IntegrationSafetyError("The medinexus schema is not at the expected head")


def fingerprint_rows(connection, table_names):
    """Count and hash every row without returning patient contents to the test."""
    expected = set(current_metadata().tables)
    if not table_names or set(table_names) - expected:
        raise IntegrationSafetyError("Only declared application tables may be fingerprinted")
    quote = connection.dialect.identifier_preparer.quote
    result = {}
    for name in sorted(set(table_names)):
        table = "public." + quote(name)
        result[name] = connection.execute(text(
            "SELECT count(*), md5(COALESCE(jsonb_agg(to_jsonb(t) "
            "ORDER BY to_jsonb(t)::text)::text, '[]')) FROM " + table + " AS t"
        )).one()
    return result


def read_only_snapshot(engine, url, table_names):
    with engine.connect() as connection:
        with connection.begin():
            connection.execute(text("SET TRANSACTION READ ONLY"))
            verify_identity(connection, url)
            return fingerprint_rows(connection, table_names)


@contextmanager
def block_external_calls():
    """Fail closed for secondary DB sessions, network, mail, and known AI providers."""
    def deny(*_args, **_kwargs):
        raise IntegrationSafetyError("External network or mail is blocked during integration tests")

    with ExitStack() as stack:
        for obj, attribute in ((socket.socket, "connect"), (socket.socket, "connect_ex"),
                               (smtplib, "SMTP"), (smtplib, "SMTP_SSL"),
                               (psycopg, "connect"), (requests.sessions.Session, "request")):
            stack.enter_context(patch.object(obj, attribute, deny))
        for module_name, attribute in (
            ("src.chatbot.llm_provider", "GeminiProvider.generate_response"),
            ("src.chatbot.llm_provider", "OpenAIProvider.generate_response"),
            ("src.chatbot.llm_provider", "OllamaProvider.generate_response"),
            ("src.clinical_chat.llm_service", "ClinicalLLMService._call_gemini"),
            ("src.clinical_chat.llm_service", "ClinicalLLMService._call_openai"),
            ("src.services.email_service", "EmailService._send_otp_sync"),
            ("src.services.email_service", "EmailService.send_password_reset_otp"),
            ("src.sms_service", "send_otp_sms"),
        ):
            stack.enter_context(patch(module_name + "." + attribute, deny))
        # Routers often import these factories by name, so replace aliases
        # already loaded as well as the source for any later imports.
        for name, module in tuple(sys.modules.items()):
            if name.startswith("src.") and module is not None:
                for attribute in ("SessionLocal", "get_db_connection", "send_otp_sms"):
                    if hasattr(module, attribute):
                        stack.enter_context(patch.object(module, attribute, deny))
        yield


@contextmanager
def orm_rollback_scope(environ=None):
    """Permit only one bound ORM session; always roll back its outer transaction.

    Session.commit() may release its savepoint but cannot commit this outer
    transaction. PostgreSQL sequences are nontransactional and may advance.
    Secondary connections and raw psycopg are not contained by this scope.
    """
    url = require_target(environ)
    engine = create_engine(url, hide_parameters=True, connect_args={"connect_timeout": 5})
    tables = tuple(current_metadata().tables)
    try:
        before = read_only_snapshot(engine, url, tables)
        escaped = False
        try:
            with engine.connect() as connection:
                outer = connection.begin()
                try:
                    verify_identity(connection, url)
                    event.listen(connection, "before_cursor_execute", reject_schema_write)
                    session = Session(bind=connection, join_transaction_mode="create_savepoint",
                                      expire_on_commit=False)
                    try:
                        with block_external_calls():
                            yield session
                    finally:
                        try:
                            session.close()
                        finally:
                            event.remove(connection, "before_cursor_execute", reject_schema_write)
                finally:
                    escaped = not outer.is_active
                    if not escaped:
                        outer.rollback()
        finally:
            after = read_only_snapshot(engine, url, tables)
            if before != after:
                raise IntegrationSafetyError("Application rows changed despite transaction rollback")
            if escaped:
                raise IntegrationSafetyError("Outer transaction escaped the test scope")
    finally:
        engine.dispose()
