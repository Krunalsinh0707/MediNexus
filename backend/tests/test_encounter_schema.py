"""Schema contracts without importing the API or opening a database."""
import importlib.util
import json
from pathlib import Path
from unittest.mock import Mock

import pytest
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable, CreateIndex

from src.models import Base, Encounter, EncounterNote, EncounterVitals, PatientAllergy

ROOT = Path(__file__).resolve().parents[1]
PATH = ROOT / "alembic/versions/f6a7b8c9d0e1_encounter_management.py"
spec = importlib.util.spec_from_file_location("encounter_migration", PATH)
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


def test_encounter_migration_has_exact_parent_and_six_additive_tables():
    assert migration.down_revision == "e4f5a6b7c8d9"
    assert len(migration.NEW_TABLES) == 6
    assert set(migration.NEW_TABLES).issubset(Base.metadata.tables)
    assert "medical_review_revisions" in Base.metadata.tables
    for statement in migration.CREATE_STATEMENTS:
        assert statement.startswith(("CREATE TABLE ", "CREATE INDEX ", "CREATE UNIQUE INDEX "))
        assert "ALTER TABLE users" not in statement


def test_frozen_migration_matches_fresh_metadata_ddl():
    actual = []
    dialect = postgresql.dialect()
    tables = [t for t in Base.metadata.sorted_tables if t.name in migration.NEW_TABLES]
    for table in tables:
        actual.append(str(CreateTable(table).compile(dialect=dialect)).strip())
        actual.extend(str(CreateIndex(index).compile(dialect=dialect)).strip() for index in sorted(table.indexes, key=lambda item: item.name))
    assert actual == list(migration.CREATE_STATEMENTS)


def test_baseline_schema_signature_is_frozen_before_encounter_tables():
    expected = json.loads((ROOT / "alembic/baselines/e4f5a6b7c8d9.json").read_text())
    assert len(expected["tables"]) == 31
    assert not set(migration.NEW_TABLES).intersection(expected["tables"])
    assert expected["mrn_function"]
    assert expected["mrn_trigger"]


def test_failed_baseline_prevents_every_migration_ddl_statement(monkeypatch):
    execute = Mock()
    monkeypatch.setattr(migration.op, "execute", execute)
    monkeypatch.setattr(migration.op, "get_bind", lambda: object())
    monkeypatch.setattr(migration, "validate_baseline", Mock(side_effect=RuntimeError("missing baseline column")))
    with pytest.raises(RuntimeError, match="missing baseline column"):
        migration.upgrade()
    execute.assert_not_called()


def test_new_foreign_keys_preserve_patient_identity_and_clinical_attribution():
    assert next(iter(Encounter.patient_id.foreign_keys)).target_fullname == "users.id"
    assert next(iter(Encounter.appointment_id.foreign_keys)).target_fullname == "appointments.id"
    for table_name in migration.NEW_TABLES:
        for foreign_key in Base.metadata.tables[table_name].foreign_keys:
            assert foreign_key.ondelete == "RESTRICT"
    assert Encounter.appointment_id.nullable
    assert EncounterNote.author_doctor_id.nullable is False
    assert EncounterVitals.measured_at.type.timezone
    assert PatientAllergy.previous_id.unique


def test_downgrade_refuses_clinical_data_before_dropping_tables(monkeypatch):
    connection = Mock()
    connection.execute.return_value.scalar_one.return_value = True
    drop = Mock()
    monkeypatch.setattr(migration.op, "get_bind", lambda: connection)
    monkeypatch.setattr(migration.op, "execute", Mock())
    monkeypatch.setattr(migration.op, "drop_table", drop)
    with pytest.raises(RuntimeError, match="clinical data exists"):
        migration.downgrade()
    drop.assert_not_called()
