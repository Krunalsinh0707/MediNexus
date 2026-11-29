"""Offline checks only: no engine connection or Alembic upgrade is run."""

import importlib.util
from pathlib import Path

import pytest
import sqlalchemy as sa
from sqlalchemy.schema import CreateIndex, CreateTable
from sqlalchemy.engine import make_url

from src import database
from src.models import Base
from src.schema_registry import current_metadata, module_tables, validated_module_ddl


def revision_module():
    path = (Path(__file__).resolve().parents[1] / "alembic" / "versions" /
            "b9c0d1e2f3a4_module_database_foundation.py")
    spec = importlib.util.spec_from_file_location("module_foundation_revision", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Result:
    def __init__(self, value):
        self.value = value

    def scalar_one(self):
        return self.value

    def scalars(self):
        return self

    def all(self):
        return self.value


class Connection:
    dialect = type("Dialect", (), {"name": "postgresql"})()

    def __init__(self, revision="a8b9c0d1e2f3", collisions=()):
        self.revision = revision
        self.collisions = list(collisions)
        self.ddl = []

    def execute(self, statement, params=None):
        query = str(statement)
        if "server_version_num" in query:
            return Result("180000")
        if "current_schema()" in query:
            return Result("public")
        if "SELECT version_num" in query:
            return Result([self.revision])
        if "pg_catalog.pg_class" in query:
            return Result(self.collisions)
        if "has_schema_privilege" in query or "has_table_privilege" in query:
            return Result(True)
        raise AssertionError(f"Unexpected preflight query: {query}")

    def exec_driver_sql(self, statement):
        self.ddl.append(statement)


class Inspector:
    def __init__(self, missing_column=None, missing_enum=None, wrong_pk=None, wrong_type=None):
        self.missing_column = missing_column
        self.missing_enum = missing_enum
        self.wrong_pk = wrong_pk
        self.wrong_type = wrong_type

    def has_table(self, name, schema=None):
        return schema == "public" and (name == "alembic_version" or name in Base.metadata.tables)

    def get_columns(self, name, schema=None):
        return [{"name": column.name,
                 "type": sa.String() if (name, column.name) == self.wrong_type else column.type}
                for column in Base.metadata.tables[name].columns
                if (name, column.name) != self.missing_column]

    def get_pk_constraint(self, name, schema=None):
        return {"constrained_columns": [] if name == self.wrong_pk else
                [column.name for column in Base.metadata.tables[name].primary_key.columns]}

    def get_indexes(self, name, schema=None):
        return [{"name": index.name} for index in Base.metadata.tables[name].indexes]

    def get_enums(self, schema=None):
        enums = {column.type.name: column.type.enums for table in Base.metadata.tables.values()
                 for column in table.columns if isinstance(column.type, sa.Enum)}
        return [{"name": name, "labels": labels} for name, labels in enums.items()
                if name != self.missing_enum]


def test_frozen_ddl_covers_only_new_tables_and_has_single_ordered_head():
    revision = revision_module()
    metadata = current_metadata()
    names = {table.name for table in module_tables(metadata)}
    statements = validated_module_ddl()
    assert revision.down_revision == "a8b9c0d1e2f3"
    assert len(Base.metadata.tables) == 38 and len(names) == 65
    assert len(metadata.tables) == 103 and len(statements) == 301
    assert len([sql for sql in statements if sql.startswith("CREATE TABLE ")]) == 65
    assert not any(sql.startswith("CREATE TABLE users ") for sql in statements)
    assert {"clinical_orders", "pharmacy_dispense_workflows", "laboratory_order_workflows",
            "radiology_workflows", "inpatient_admissions", "nursing_observations",
            "billing_invoices", "insurance_claims", "inventory_movements",
            "workforce_assignments"}.issubset(names)


def test_fresh_bootstrap_metadata_compiles_without_database_connection():
    emitted = []
    engine = sa.create_mock_engine("postgresql+psycopg://", lambda sql, *a, **kw: emitted.append(sql))
    current_metadata().create_all(engine, checkfirst=False)
    assert sum(isinstance(statement, CreateTable) for statement in emitted) == 103
    assert sum(isinstance(statement, CreateIndex) for statement in emitted) == 307


def test_missing_baseline_column_refuses_before_any_ddl(monkeypatch):
    revision = revision_module()
    connection = Connection()
    monkeypatch.setattr(revision, "inspect", lambda _: Inspector(("users", "role")))
    monkeypatch.setattr(revision.op, "get_bind", lambda: connection)
    with pytest.raises(RuntimeError, match="users columns missing"):
        revision.upgrade()
    assert connection.ddl == []


def test_wrong_revision_and_existing_module_objects_refuse_before_ddl(monkeypatch):
    revision = revision_module()
    monkeypatch.setattr(revision, "inspect", lambda _: Inspector())
    for connection, message in ((Connection(revision="f6a7b8c9d0e1"), "Expected exactly"),
                                (Connection(collisions=["clinical_orders"]), "already exist")):
        monkeypatch.setattr(revision.op, "get_bind", lambda: connection)
        with pytest.raises(RuntimeError, match=message):
            revision.upgrade()
        assert connection.ddl == []


def test_unexpected_role_enum_refuses_before_ddl(monkeypatch):
    revision = revision_module()
    connection = Connection()
    monkeypatch.setattr(revision, "inspect", lambda _: Inspector(missing_enum="user_role_enum"))
    monkeypatch.setattr(revision.op, "get_bind", lambda: connection)
    with pytest.raises(RuntimeError, match="user_role_enum labels"):
        revision.upgrade()
    assert connection.ddl == []


@pytest.mark.parametrize("inspector,message", [
    (Inspector(wrong_type=("users", "id")), "users.id type differs"),
    (Inspector(wrong_pk="users"), "users.id primary key differs"),
])
def test_drifted_core_fk_target_refuses_before_ddl(monkeypatch, inspector, message):
    revision = revision_module()
    connection = Connection()
    monkeypatch.setattr(revision, "inspect", lambda _: inspector)
    monkeypatch.setattr(revision.op, "get_bind", lambda: connection)
    with pytest.raises(RuntimeError, match=message):
        revision.upgrade()
    assert connection.ddl == []


def test_valid_model_shaped_preflight_uses_frozen_ddl_only(monkeypatch):
    revision = revision_module()
    connection = Connection()
    monkeypatch.setattr(revision, "inspect", lambda _: Inspector())
    monkeypatch.setattr(revision.op, "get_bind", lambda: connection)
    revision.upgrade()
    assert connection.ddl == validated_module_ddl()


def test_application_database_requires_explicit_url_and_raw_path_uses_it(monkeypatch):
    monkeypatch.setattr(database, "parsed_url", None)
    with pytest.raises(RuntimeError, match="HMS_DATABASE_URL"):
        database.require_database_url()
    target = make_url("postgresql+psycopg://hms_user@localhost:5432/medinexus")
    monkeypatch.setattr(database, "parsed_url", target)
    seen = []
    monkeypatch.setattr(database.psycopg, "connect", lambda url: seen.append(url) or object())
    connection = database.get_db_connection()
    assert isinstance(connection, database.PgConnectionWrapper)
    assert make_url(seen[0]).database == "medinexus"
    assert make_url(seen[0]).username == "hms_user"
