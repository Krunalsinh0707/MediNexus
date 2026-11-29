import asyncio
import importlib.util
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from src.auth import TokenData, require_patient_management_role
from src.models import User
from src.routers import auth_router, patients_router, password_reset


BACKEND = Path(__file__).resolve().parents[1]
MIGRATION_PATH = BACKEND / "alembic" / "versions" / "e4f5a6b7c8d9_patient_identity_and_registration.py"
SPEC = importlib.util.spec_from_file_location("patient_identity_migration", MIGRATION_PATH)
migration = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(migration)


class Result:
    def __init__(self, rows=(), scalar=None):
        self.rows = list(rows)
        self.scalar = scalar

    def one_or_none(self):
        return self.rows[0] if self.rows else None

    def scalars(self):
        return self

    def all(self):
        return self.rows

    def fetchall(self):
        return self.rows

    def __iter__(self):
        return iter(self.rows)

    def scalar_one_or_none(self):
        return self.scalar


class RoleCatalogConnection:
    def __init__(self, labels, dependencies=None, type_name="role"):
        self.labels = labels
        self.dependencies = dependencies if dependencies is not None else [
            SimpleNamespace(object_description="column role of table users", is_expected_column=True)
        ]
        self.type_name = type_name

    def execute(self, statement, params=None):
        sql = str(statement)
        if "SELECT t.oid, t.typname" in sql:
            return Result([SimpleNamespace(oid=23, typname=self.type_name, typtype="e", attnum=6)])
        if "SELECT enumlabel" in sql:
            return Result(self.labels)
        if "pg_describe_object" in sql:
            return Result(self.dependencies)
        if "SELECT 1 FROM pg_catalog.pg_type" in sql:
            return Result(scalar=None)
        raise AssertionError(f"Unexpected catalog query: {sql}")


def test_model_role_enum_persists_exact_seven_string_labels():
    role_column = User.__table__.c.role
    assert role_column.type.name == "user_role_enum"
    assert role_column.type.enums == list(migration.CURRENT_ROLE_LABELS)
    assert role_column.default.arg == "patient"
    assert User.__table__.c.date_of_birth.nullable is True
    assert User.__table__.c.mrn.nullable is True
    assert User.__table__.c.email.nullable is True
    assert User.__table__.c.mobile_no.nullable is True
    assert User.__table__.c.password_hash.nullable is True


def test_migration_collision_preflight_reports_credentialed_user_ids():
    class CollisionConnection:
        def __init__(self):
            self.calls = 0

        def execute(self, statement):
            sql = str(statement)
            assert "password_hash IS NOT NULL" in sql
            assert "lower(btrim(email))" in sql or "regexp_replace(mobile_no" in sql
            self.calls += 1
            rows = [SimpleNamespace(user_ids=[4, 9])] if self.calls == 1 else []
            return Result(rows)

    with pytest.raises(RuntimeError, match=r"user IDs \[4, 9\]"):
        migration._assert_no_credential_collisions(CollisionConnection())


def test_migration_schema_preflight_accepts_expected_d2_users_shape():
    expected = {
        "id": ("integer", None, "NO"),
        "email": ("character varying", 255, "NO"),
        "mobile_no": ("character varying", 20, "NO"),
        "blood_group": ("character varying", 5, "NO"),
        "password_hash": ("character varying", 255, "NO"),
        "full_name": ("character varying", 255, "NO"),
        "role": ("USER-DEFINED", None, "YES"),
    }

    class SchemaConnection:
        def execute(self, statement):
            sql = str(statement)
            if "information_schema.columns" in sql:
                return Result([SimpleNamespace(column_name=name, data_type=value[0], character_maximum_length=value[1], is_nullable=value[2]) for name, value in expected.items()])
            if "array_agg(a.attname" in sql:
                return Result([["email"], ["mobile_no"]])
            if "existing_objects" in sql or "assign_and_protect_patient_mrn" in sql:
                return Result()
            if "pg_class AS c" in sql:
                return Result()
            raise AssertionError(sql)

    migration._preflight_identity_schema(SchemaConnection())


def test_migration_schema_preflight_rejects_missing_required_column_before_ddl():
    class IncompatibleSchemaConnection:
        def execute(self, statement):
            sql = str(statement)
            if "information_schema.columns" in sql:
                return Result([SimpleNamespace(column_name="id", data_type="integer", character_maximum_length=None, is_nullable="NO")])
            raise AssertionError("The preflight must stop before reading further catalogs")

    with pytest.raises(RuntimeError, match="model-shaped d2 public.users schema"):
        migration._preflight_identity_schema(IncompatibleSchemaConnection())


def test_upgrade_rejects_missing_baseline_column_before_any_schema_change(monkeypatch):
    class IncompatibleSchemaConnection:
        def execute(self, statement):
            sql = str(statement)
            if "information_schema.columns" in sql:
                return Result([SimpleNamespace(
                    column_name="id", data_type="integer",
                    character_maximum_length=None, is_nullable="NO",
                )])
            raise AssertionError("Upgrade must abort during baseline preflight")

    ddl_calls = []
    monkeypatch.setattr(migration.op, "get_bind", lambda: IncompatibleSchemaConnection())
    monkeypatch.setattr(migration.op, "execute", lambda *args, **kwargs: ddl_calls.append((args, kwargs)))
    monkeypatch.setattr(migration.op, "add_column", lambda *args, **kwargs: ddl_calls.append((args, kwargs)))
    monkeypatch.setattr(migration.op, "alter_column", lambda *args, **kwargs: ddl_calls.append((args, kwargs)))

    with pytest.raises(RuntimeError, match="model-shaped d2 public.users schema"):
        migration.upgrade()

    assert ddl_calls == []


def test_role_migration_replaces_known_legacy_enum_transactionally(monkeypatch):
    statements = []
    monkeypatch.setattr(migration.op, "execute", lambda statement: statements.append(str(statement)))
    connection = RoleCatalogConnection(["user", "admin"])

    migration._reconcile_user_role_enum(connection)

    assert any("CREATE TYPE public.user_role_enum_phase2a AS ENUM" in sql for sql in statements)
    assert any("USING role::text::public.user_role_enum_phase2a" in sql for sql in statements)
    assert any("DROP TYPE public.role" in sql for sql in statements)
    assert any("RENAME TO user_role_enum" in sql for sql in statements)
    assert len(statements) == 4


def test_role_migration_rejects_unexpected_enum_labels_before_ddl(monkeypatch):
    statements = []
    monkeypatch.setattr(migration.op, "execute", lambda statement: statements.append(str(statement)))
    connection = RoleCatalogConnection(["user", "admin", "unknown"])

    with pytest.raises(RuntimeError, match="unexpected labels"):
        migration._reconcile_user_role_enum(connection)
    assert statements == []


def test_role_migration_rejects_unsupported_enum_dependency_before_ddl(monkeypatch):
    statements = []
    monkeypatch.setattr(migration.op, "execute", lambda statement: statements.append(str(statement)))
    dependencies = [
        SimpleNamespace(object_description="column role of table users", is_expected_column=True),
        SimpleNamespace(object_description="column other_role of table departments", is_expected_column=False),
    ]
    connection = RoleCatalogConnection(["user", "admin"], dependencies=dependencies)

    with pytest.raises(RuntimeError, match="unsupported dependencies"):
        migration._reconcile_user_role_enum(connection)
    assert statements == []


def test_role_migration_accepts_current_enum_without_ddl(monkeypatch):
    statements = []
    monkeypatch.setattr(migration.op, "execute", lambda statement: statements.append(str(statement)))
    connection = RoleCatalogConnection(migration.CURRENT_ROLE_LABELS, type_name="user_role_enum")

    migration._reconcile_user_role_enum(connection)

    assert statements == []


def test_patient_management_authorization_is_limited_to_hospital_admins():
    for role in ("admin", "hospital_admin"):
        result = asyncio.run(require_patient_management_role(TokenData(user_id=1, role=role)))
        assert result.role == role

    for role in ("department_admin", "doctor", "user"):
        with pytest.raises(HTTPException) as error:
            asyncio.run(require_patient_management_role(TokenData(user_id=2, role=role)))
        assert error.value.status_code == 403


def test_staff_patient_registration_blocks_exact_identifier_duplicates(monkeypatch):
    db = MagicMock()
    monkeypatch.setattr(patients_router, "_exact_identifier_matches", lambda *args: [SimpleNamespace(id=8)])
    with pytest.raises(HTTPException) as error:
        patients_router.register_patient(
            patients_router.PatientCreateRequest(full_name="Ada Patient", email="ADA@example.test"),
            db=db,
            actor=TokenData(user_id=1, role="admin"),
        )
    assert error.value.status_code == 409
    assert error.value.detail["code"] == "duplicate_identifier"
    db.rollback.assert_called_once()
    db.add.assert_not_called()


def test_staff_patient_registration_requests_review_for_demographic_match(monkeypatch):
    db = MagicMock()
    candidate = SimpleNamespace(
        id=8, mrn="HMS-00000008", full_name="Ada Patient", date_of_birth=None,
        email=None, mobile_no=None, blood_group=None, created_at=None,
    )
    monkeypatch.setattr(patients_router, "_exact_identifier_matches", lambda *args: [])
    monkeypatch.setattr(patients_router, "_demographic_matches", lambda *args: [candidate])

    with pytest.raises(HTTPException) as error:
        patients_router.register_patient(
            patients_router.PatientCreateRequest(full_name="Ada Patient", date_of_birth="2000-01-01"),
            db=db,
            actor=TokenData(user_id=1, role="admin"),
        )
    assert error.value.status_code == 409
    assert error.value.detail["code"] == "demographic_review_required"
    assert error.value.detail["matches"][0]["mrn"] == "HMS-00000008"
    db.add.assert_not_called()


def test_staff_patient_registration_creates_record_without_portal_credentials(monkeypatch):
    db = MagicMock()
    created = []
    monkeypatch.setattr(patients_router, "_exact_identifier_matches", lambda *args: [])
    monkeypatch.setattr(patients_router, "_demographic_matches", lambda *args: [])
    db.add.side_effect = created.append
    db.flush.side_effect = lambda: (setattr(created[0], "id", 41), setattr(created[0], "mrn", "HMS-00000041"))
    db.refresh.side_effect = lambda value: None

    result = patients_router.register_patient(
        patients_router.PatientCreateRequest(full_name="New Patient", date_of_birth="1990-05-01"),
        db=db,
        actor=TokenData(user_id=1, role="hospital_admin"),
    )

    assert result["mrn"] == "HMS-00000041"
    assert created[0].role == "patient"
    assert created[0].password_hash is None
    assert created[0].email is None
    assert created[0].mobile_no is None
    db.commit.assert_called_once()


def test_login_query_excludes_records_without_credentials(monkeypatch):
    class Cursor:
        def __init__(self):
            self.sql = ""
            self.closed = False

        def execute(self, sql, params=None):
            self.sql = sql

        def fetchone(self):
            return {"id": 9, "email": "person@example.test", "password_hash": "hash", "role": "user"}

        def close(self):
            self.closed = True

    class Connection:
        def __init__(self):
            self.cur = Cursor()

        def cursor(self, dictionary=False):
            return self.cur

        def close(self):
            pass

    conn = Connection()
    monkeypatch.setattr(auth_router, "get_db_connection", lambda: conn)
    monkeypatch.setattr(auth_router, "verify_password", lambda plain, hashed: True)
    monkeypatch.setattr(auth_router, "create_access_token", lambda **kwargs: "token")
    monkeypatch.setattr(auth_router, "ACCESS_TOKEN_EXPIRE_MINUTES", 30)

    result = asyncio.run(auth_router.login(
        SimpleNamespace(username="person@example.test", password="secret"), _limiter=None
    ))

    assert result["access_token"] == "token"
    assert "password_hash IS NOT NULL" in conn.cur.sql


def test_password_reset_email_lookup_requires_credentialed_account():
    query = MagicMock()
    db = MagicMock()
    db.query.return_value = query
    query.filter.return_value.first.return_value = None
    request = SimpleNamespace(client=None, headers={})
    result = asyncio.run(password_reset.forgot_password(
        password_reset.ForgotPasswordRequest(email="staff@example.test"),
        request=request,
        db=db,
        _limiter=None,
    ))

    assert result.success is False
    assert any("password_hash IS NOT NULL" in str(expr) for expr in query.filter.call_args.args)
