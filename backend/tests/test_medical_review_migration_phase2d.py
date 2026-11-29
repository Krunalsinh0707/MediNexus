"""Source-only checks for the additive review migration; no database connection."""
import importlib.util
from pathlib import Path
from types import SimpleNamespace

import pytest
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from sqlalchemy import UniqueConstraint

from src.models import Base, DoctorReview, MedicalReviewRevision
from src.medical_review_db_v1 import (
    IMMUTABLE_FUNCTION_SQL, TRIGGER_SQL, VALIDATE_INSERT_FUNCTION_SQL,
)


BACKEND = Path(__file__).resolve().parents[1]
MIGRATION = BACKEND / "alembic/versions/a8b9c0d1e2f3_medical_review_revisions.py"


def migration_module():
    spec = importlib.util.spec_from_file_location("medical_review_revision_migration", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_single_new_head_descends_from_actual_encounter_head():
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    module = migration_module()
    script = ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini")))
    assert script.get_heads() == ["b9c0d1e2f3a4"]
    assert script.get_revision("b9c0d1e2f3a4").down_revision == module.revision
    assert module.revision == "a8b9c0d1e2f3"
    assert module.down_revision == "f6a7b8c9d0e1"


def test_revision_model_preserves_original_review_table_and_adds_chain_constraints():
    table = MedicalReviewRevision.__table__
    assert table.name == "medical_review_revisions"
    assert DoctorReview.__table__.name == "doctor_reviews"
    assert "doctor_reviews" in Base.metadata.tables
    assert table.c.original_review_id.foreign_keys
    assert table.c.previous_revision_id.foreign_keys
    assert any(index.unique and set(index.columns.keys()) == {"report_id", "revision_number"}
               for index in table.indexes)
    assert any(index.unique and set(index.columns.keys()) == {"previous_revision_id"}
               for index in table.indexes)
    assert table.c.amendment_reason.nullable is False
    assert not any(isinstance(c, UniqueConstraint) and set(c.columns.keys()) == {"report_id"}
                   for c in table.constraints)


def test_database_guards_reject_mutation_and_invalid_revision_chain():
    assert all("EXECUTE PROCEDURE" in statement for statement in TRIGGER_SQL)
    assert "BEFORE UPDATE OR DELETE" in " ".join(TRIGGER_SQL)
    assert "BEFORE TRUNCATE" in " ".join(TRIGGER_SQL)
    assert "RAISE EXCEPTION" in IMMUTABLE_FUNCTION_SQL
    assert "original.report_id = NEW.report_id" in VALIDATE_INSERT_FUNCTION_SQL
    assert "prior.revision_number IS DISTINCT FROM NEW.revision_number - 1" in VALIDATE_INSERT_FUNCTION_SQL
    assert "actor.id = NEW.author_user_id" in VALIDATE_INSERT_FUNCTION_SQL


def test_preflight_refuses_wrong_revision_before_ddl(monkeypatch):
    module = migration_module()
    class Result:
        def __init__(self, value):
            self.value = value

        def scalar_one(self):
            return self.value

        def scalars(self):
            return SimpleNamespace(all=lambda: self.value)

    class Connection:
        dialect = SimpleNamespace(name="postgresql")

        def execute(self, statement, *_args):
            sql = str(statement)
            if "server_version_num" in sql:
                return Result("180006")
            if "alembic_version" in sql:
                return Result(["e4f5a6b7c8d9"])
            raise AssertionError("Preflight must stop before further inspection or DDL")

    monkeypatch.setattr(module.op, "get_bind", lambda: Connection())
    monkeypatch.setattr(module.op, "create_table", lambda *_a, **_k: pytest.fail("DDL issued"))
    with pytest.raises(RuntimeError, match="requires exactly f6a7b8c9d0e1"):
        module.upgrade()


@pytest.mark.parametrize("defect,expected", [
    ("missing_column", "columns missing"),
    ("unexpected_labels", "Unexpected public.review_status_enum labels"),
])
def test_preflight_rejects_incompatible_model_baseline_without_ddl(monkeypatch, defect, expected):
    module = migration_module()
    class Result:
        def __init__(self, value):
            self.value = value

        def scalar_one(self):
            return self.value

        def scalars(self):
            return SimpleNamespace(all=lambda: self.value)

    class Connection:
        dialect = postgresql.dialect()

        def execute(self, statement, *_args):
            sql = str(statement)
            if "server_version_num" in sql:
                return Result("180006")
            if "alembic_version" in sql:
                return Result([module.down_revision])
            if "current_schema()" in sql or "has_schema_privilege" in sql:
                return Result(True)
            raise AssertionError(f"Unexpected preflight statement: {sql}")

    class Inspector:
        def has_table(self, *_args, **_kwargs):
            return True

        def get_columns(self, table, **_kwargs):
            names = {
                "users": {"id", "role", "password_hash"},
                "doctors": {"id", "user_id", "status"},
                "medical_reports": {"id", "patient_id", "doctor_id"},
                "doctor_reviews": {"id", "report_id", "doctor_id", "review_status",
                                   "clinical_notes", "final_assessment", "reviewed_at"},
                "encounters": {"id", "patient_id", "doctor_id", "status"},
                "report_review_requests": {"id", "report_id", "patient_id", "doctor_id", "status"},
            }[table]
            if table == "doctor_reviews" and defect == "missing_column":
                names = names - {"final_assessment"}
            types = {
                ("users", "role"): sa.Enum("doctor", name="user_role_enum"),
                ("doctors", "status"): sa.Enum("Active", name="doctor_status_enum"),
                ("doctor_reviews", "review_status"): sa.Enum("APPROVED", name="review_status_enum"),
            }
            return [{"name": name, "type": types.get((table, name),
                    sa.Integer() if name in {"id", "user_id", "patient_id", "doctor_id", "report_id"}
                    else sa.Text())} for name in names]

        def get_pk_constraint(self, *_args, **_kwargs):
            return {"constrained_columns": ["id"]}

        def get_unique_constraints(self, *_args, **_kwargs):
            return [{"column_names": ["report_id"]}]

        def get_indexes(self, *_args, **_kwargs):
            return []

        def get_foreign_keys(self, *_args, **_kwargs):
            return [{"constrained_columns": ["report_id"], "referred_table": "medical_reports"}]

        def get_enums(self, **_kwargs):
            return [{"name": "review_status_enum", "labels": ["UNEXPECTED"]},
                    {"name": "doctor_status_enum", "labels": ["Active", "OnLeave", "Inactive"]},
                    {"name": "user_role_enum", "labels": ["user", "admin", "patient", "doctor",
                                                         "department_admin", "hospital_admin", "emergency_doctor"]}]

    monkeypatch.setattr(module, "inspect", lambda _connection: Inspector())
    monkeypatch.setattr(module.op, "get_bind", lambda: Connection())
    monkeypatch.setattr(module.op, "create_table", lambda *_a, **_k: pytest.fail("DDL issued"))
    with pytest.raises(RuntimeError, match=expected):
        module.upgrade()


def test_upgrade_only_creates_new_table_and_propagates_failure_for_transaction_rollback(monkeypatch):
    module = migration_module()
    created = []
    connection = SimpleNamespace()
    monkeypatch.setattr(module, "validate_baseline", lambda _connection: None)
    monkeypatch.setattr(module.op, "get_bind", lambda: connection)
    monkeypatch.setattr(module.op, "create_table", lambda name, *_a, **_k: created.append(name))
    monkeypatch.setattr(module.op, "create_index", lambda name, *_a, **_k: created.append(name))
    def fail_guard(_connection):
        raise RuntimeError("injected trigger failure")
    monkeypatch.setattr(module, "install_medical_review_revision_guards", fail_guard)
    with pytest.raises(RuntimeError, match="injected trigger failure"):
        module.upgrade()
    assert created == [module.TABLE, *module.INDEXES]
    assert all(name not in created for name in ("doctor_reviews", "medical_reports", "users"))


def test_fresh_bootstrap_installs_guards_before_stamping():
    source = (BACKEND / "scripts/bootstrap_fresh_db.py").read_text(encoding="utf-8")
    assert source.index("install_medical_review_revision_guards(connection)") < source.index(
        "MigrationContext.configure(connection).stamp")
    assert "medical_report_status_enum" not in MIGRATION.read_text(encoding="utf-8")
