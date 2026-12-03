from types import SimpleNamespace

import pytest
from scripts import bootstrap_fresh_db
from src.models import ReportReviewRequest, User


class ScalarResult:
    def __init__(self, rows=(), scalar=None):
        self.rows = rows
        self.scalar = scalar

    def fetchall(self):
        return self.rows

    def scalar_one(self):
        return self.scalar


class EmptyDatabaseConnection:
    dialect = SimpleNamespace(
        identifier_preparer=SimpleNamespace(quote=lambda name: f'"{name}"')
    )

    def __init__(self, schemas=(), objects=(), version_table=None):
        self.schemas = schemas
        self.objects = objects
        self.version_table = version_table

    def execute(self, statement, params=None):
        sql = str(statement)
        if "FROM pg_catalog.pg_namespace" in sql and "nspname" in sql:
            return ScalarResult(self.schemas)
        if statement is bootstrap_fresh_db.OBJECTS_QUERY:
            return ScalarResult(self.objects)
        assert "to_regclass" in sql
        assert params == {"qualified_name": 'public."alembic_version"'}
        return ScalarResult(scalar=self.version_table)


class FakeTransaction:
    def __init__(self):
        self.committed = False
        self.rolled_back = False

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback):
        if exc_type is None:
            self.committed = True
        else:
            self.rolled_back = True
        return False


class FakeConnectionContext:
    def __init__(self, engine):
        self.transaction = FakeTransaction()
        self.connection = SimpleNamespace(
            begin=lambda: self.transaction,
            exec_driver_sql=lambda sql: engine.ddl.append(sql),
        )

    def __enter__(self):
        return self.connection

    def __exit__(self, exc_type, exc, traceback):
        return False


class FakeEngine:
    def __init__(self):
        self.ddl = []
        self.connection_context = FakeConnectionContext(self)
        self.disposed = False

    def connect(self):
        return self.connection_context

    def dispose(self):
        self.disposed = True


def test_bootstrap_requires_explicit_postgres_database_url():
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.require_fresh_postgres_url(None)
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.require_fresh_postgres_url("sqlite:///local.db")
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.require_fresh_postgres_url("postgresql+psycopg://user@host/")
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase, match="health_analyzer"):
        bootstrap_fresh_db.require_fresh_postgres_url("postgresql+psycopg://user@host/health_analyzer")


def test_empty_database_passes_guard():
    bootstrap_fresh_db.assert_database_empty(EmptyDatabaseConnection())


@pytest.mark.parametrize(
    "object_row",
    [
        ("public", "preexisting_table", "r"),
        ("public", "preexisting_standalone_composite", "type"),
        ("public", "preexisting_base_type", "type"),
        ("public", "preexisting_collation", "collation"),
        ("database", "preexisting_large_object", "large object"),
    ],
)
def test_bootstrap_aborts_for_each_existing_object_category(object_row):
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.assert_database_empty(EmptyDatabaseConnection(objects=[object_row]))


@pytest.mark.parametrize(
    "connection",
    [
        EmptyDatabaseConnection(schemas=[("tenant",)]),
        EmptyDatabaseConnection(objects=[("public", "users", "r")]),
        EmptyDatabaseConnection(version_table="alembic_version"),
    ],
)
def test_bootstrap_rejects_any_existing_database_objects(connection):
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.assert_database_empty(connection)


def test_bootstrap_checks_actual_database_identity_version_and_privileges_before_ddl():
    class TargetConnection:
        dialect = SimpleNamespace(name="postgresql")

        def __init__(self, name="medinexus", version="180000", allowed=True):
            self.name, self.version, self.allowed = name, version, allowed

        def execute(self, statement):
            sql = str(statement)
            value = (self.name if "current_database()" in sql and "has_database_privilege" not in sql
                     else self.version if "server_version_num" in sql
                     else "public" if "current_schema()" in sql else self.allowed)
            return ScalarResult(scalar=value)

    bootstrap_fresh_db.assert_target_database(TargetConnection(), "medinexus")
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase, match="does not match"):
        bootstrap_fresh_db.assert_target_database(TargetConnection(name="other"), "medinexus")
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase, match=r"10\+"):
        bootstrap_fresh_db.assert_target_database(TargetConnection(version="90600"), "medinexus")
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase, match="privileges"):
        bootstrap_fresh_db.assert_target_database(TargetConnection(allowed=False), "medinexus")


def test_model_metadata_matches_database_server_defaults_and_nullability():
    profile_data = User.__table__.c.profile_data
    assert profile_data.nullable is True
    assert str(profile_data.server_default.arg) == "'{}'::jsonb"

    request = ReportReviewRequest.__table__.c
    assert request.status.nullable is False
    assert str(request.status.server_default.arg) == "'PENDING'::report_review_request_status_enum"
    for column in (request.created_at, request.updated_at):
        assert column.nullable is False
        assert column.server_default is not None


def run_bootstrap_with_failure(monkeypatch, failure_point=None):
    engine = FakeEngine()
    created = []
    monkeypatch.setattr(bootstrap_fresh_db, "create_engine", lambda *args, **kwargs: engine)

    def assert_empty(connection):
        if failure_point == "guard":
            raise RuntimeError("simulated empty-database guard failure")

    monkeypatch.setattr(bootstrap_fresh_db, "assert_database_empty", assert_empty)
    monkeypatch.setattr(bootstrap_fresh_db, "assert_target_database", lambda connection, name: None)

    def create_all(connection):
        created.append(True)
        if failure_point == "create":
            raise RuntimeError("simulated schema creation failure")

    monkeypatch.setattr(bootstrap_fresh_db, "current_metadata",
                        lambda: SimpleNamespace(create_all=create_all))
    def install_review_guards(_connection):
        if failure_point == "review_guard":
            raise RuntimeError("simulated medical review guard installation failure")
        created.append("medical_review_guards")
    monkeypatch.setattr(bootstrap_fresh_db, "install_medical_review_revision_guards", install_review_guards)
    monkeypatch.setattr(bootstrap_fresh_db, "Config", lambda path: object())

    class Scripts:
        @staticmethod
        def get_heads():
            return ["current-head"]

    monkeypatch.setattr(bootstrap_fresh_db.ScriptDirectory, "from_config", lambda config: Scripts())

    class StampContext:
        def stamp(self, scripts, revision):
            assert revision == "current-head"
            if failure_point == "stamp":
                raise RuntimeError("simulated Alembic stamp failure")

    monkeypatch.setattr(
        bootstrap_fresh_db.MigrationContext,
        "configure",
        lambda connection: StampContext(),
    )
    engine.schema_created = created
    return engine


def test_bootstrap_commits_schema_and_stamp_together(monkeypatch):
    engine = run_bootstrap_with_failure(monkeypatch)

    assert bootstrap_fresh_db.bootstrap("postgresql+psycopg://user@host/empty_test") == "current-head"
    assert engine.connection_context.transaction.committed is True
    assert engine.connection_context.transaction.rolled_back is False
    assert engine.disposed is True
    assert engine.schema_created == [True, "medical_review_guards"]
    assert len(engine.ddl) == 3


@pytest.mark.parametrize("failure_point", ["guard", "create", "review_guard", "stamp"])
def test_bootstrap_rolls_back_and_disposes_engine_on_failure(monkeypatch, failure_point):
    engine = run_bootstrap_with_failure(monkeypatch, failure_point)

    with pytest.raises(RuntimeError, match="simulated"):
        bootstrap_fresh_db.bootstrap("postgresql+psycopg://user@host/empty_test")

    assert engine.connection_context.transaction.committed is False
    assert engine.connection_context.transaction.rolled_back is True
    assert engine.disposed is True
    assert bool(engine.schema_created) is (failure_point != "guard")
    assert len(engine.ddl) == (3 if failure_point in ("review_guard", "stamp") else 0)


def test_empty_guard_catalog_query_covers_explicit_object_gaps():
    query = str(bootstrap_fresh_db.OBJECTS_QUERY)
    for catalog in (
        "pg_type",
        "pg_collation",
        "pg_largeobject_metadata",
        "pg_publication",
        "pg_subscription",
        "pg_event_trigger",
        "pg_extension",
        "pg_foreign_data_wrapper",
        "pg_foreign_server",
    ):
        assert catalog in query
    assert "t.typrelid = 0" in query
    assert "t.typelem = 0" in query
    assert "e.extnamespace" in query
    assert "n.nspname NOT IN ('pg_catalog', 'information_schema')" in query


class DB002Connection:
    def __init__(self, role=bootstrap_fresh_db.DB002_ADMIN, **changes):
        self.role = role
        self.values = dict(
            database=bootstrap_fresh_db.DB002_DATABASE,
            address=bootstrap_fresh_db.DB002_HOST,
            port=bootstrap_fresh_db.DB002_PORT,
            system_id=bootstrap_fresh_db.DB002_SYSTEM_ID,
            started="fixed-postmaster-start",
            data_dir="D:/MediNexus-TestDB/db002/pgdata",
            schema_owner=bootstrap_fresh_db.DB002_ADMIN,
            schema_acl=[
                (bootstrap_fresh_db.DB002_ADMIN, "USAGE", bootstrap_fresh_db.DB002_ADMIN, False),
                (bootstrap_fresh_db.DB002_ADMIN, "CREATE", bootstrap_fresh_db.DB002_ADMIN, False),
                ("medinexus_db002_test", "USAGE", bootstrap_fresh_db.DB002_ADMIN, False),
            ],
            functions=[(
                42, 0, "", "text", "sql", bootstrap_fresh_db.DB002_ADMIN,
                True, bootstrap_fresh_db.DB002_HELPER_SOURCE, ["search_path=pg_catalog"],
            )],
            function_acl=[
                (bootstrap_fresh_db.DB002_ADMIN, "EXECUTE", bootstrap_fresh_db.DB002_ADMIN, False),
                ("medinexus_db002_test", "EXECUTE", bootstrap_fresh_db.DB002_ADMIN, False),
            ],
            schema_create=False,
        )
        self.values.update(changes)

    def execute(self, statement, params=None):
        sql = str(statement)
        value = self.values
        if "SELECT current_database()" in sql:
            return ScalarResult(scalar=value["database"])
        if "SELECT current_user" in sql:
            return ScalarResult(scalar=self.role)
        if "SELECT inet_server_addr()" in sql:
            return ScalarResult(scalar=value["address"])
        if "SELECT inet_server_port()" in sql:
            return ScalarResult(scalar=value["port"])
        if "system_identifier::text" in sql:
            return ScalarResult(scalar=value["system_id"])
        if "pg_postmaster_start_time()" in sql:
            return ScalarResult(scalar=value["started"])
        if "current_setting('data_directory')" in sql:
            return ScalarResult(scalar=value["data_dir"])
        if "n.oid, r.rolname" in sql:
            return ScalarResult(rows=[(41, value["schema_owner"])])
        if "aclexplode(n.nspacl)" in sql:
            return ScalarResult(rows=value["schema_acl"])
        if "p.oid, p.pronargs" in sql:
            return ScalarResult(rows=value["functions"])
        if "aclexplode(p.proacl)" in sql:
            return ScalarResult(rows=value["function_acl"])
        if "has_schema_privilege('medinexus_db002_owner'" in sql:
            return ScalarResult(scalar=value["schema_create"])
        raise AssertionError(sql)

    def exec_driver_sql(self, sql):
        assert sql == "SET TRANSACTION READ ONLY"

    def begin(self):
        return FakeTransaction()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def _db002_url(role):
    return (f"postgresql+psycopg://{role}@127.0.0.1:15432/"
            "medinexus_lab_disposable_test")


def _db002_evidence_setup(monkeypatch, admin=None, owner=None):
    admin = admin or DB002Connection()
    owner = owner or DB002Connection(role=bootstrap_fresh_db.DB002_OWNER)

    class AdminEngine:
        def connect(self):
            return admin

        def dispose(self):
            pass

    monkeypatch.setattr(bootstrap_fresh_db, "create_engine", lambda *_, **__: AdminEngine())
    monkeypatch.setenv("HMS_DB002_FRESH_BOOTSTRAP", "1")
    monkeypatch.setenv("PYTHON_DOTENV_DISABLED", "1")
    monkeypatch.setenv("HMS_DB002_APPROVED_SYSTEM_ID", bootstrap_fresh_db.DB002_SYSTEM_ID)
    monkeypatch.setenv("HMS_DB002_MAINTENANCE_URL", _db002_url(bootstrap_fresh_db.DB002_ADMIN))
    monkeypatch.delenv("HMS_DATABASE_URL", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    return owner


def test_db002_verified_helper_is_only_allowed_existing_object(monkeypatch):
    owner = _db002_evidence_setup(monkeypatch)
    assert bootstrap_fresh_db._db002_evidence(owner, _db002_url(bootstrap_fresh_db.DB002_OWNER))
    bootstrap_fresh_db.assert_database_empty(EmptyDatabaseConnection(
        schemas=[("db002_identity",)],
        objects=[("db002_identity", "data_directory", "routine")]),
        verified_db002_helper=True)
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.assert_database_empty(EmptyDatabaseConnection(
            schemas=[("db002_identity",)],
            objects=[("db002_identity", "data_directory", "routine")]))


@pytest.mark.parametrize("extra", [
    ("db002_identity", "other_function", "routine"),
    ("db002_identity", "other_table", "r"),
    ("db002_identity", "other_sequence", "S"),
    ("db002_identity", "other_type", "type"),
    ("public", "users", "r"),
])
def test_db002_rejects_extra_objects(extra):
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db.assert_database_empty(EmptyDatabaseConnection(
            schemas=[("db002_identity",)],
            objects=[bootstrap_fresh_db.DB002_HELPER_OBJECT, extra]),
            verified_db002_helper=True)


def test_db002_rejects_other_schemas_or_alembic_state():
    for connection in (
        EmptyDatabaseConnection(schemas=[("db002_identity",), ("other",)],
                                objects=[bootstrap_fresh_db.DB002_HELPER_OBJECT]),
        EmptyDatabaseConnection(schemas=[("db002_identity",)],
                                objects=[bootstrap_fresh_db.DB002_HELPER_OBJECT],
                                version_table="alembic_version"),
        EmptyDatabaseConnection(schemas=[("db002_identity",)], objects=[]),
    ):
        with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
            bootstrap_fresh_db.assert_database_empty(connection, verified_db002_helper=True)


@pytest.mark.parametrize("url", [
    _db002_url("wrong_role"),
    "postgresql+psycopg://medinexus_db002_owner@127.0.0.1:55432/medinexus_lab_disposable_test",
    "postgresql+psycopg://medinexus_db002_owner@localhost:15432/medinexus_lab_disposable_test",
    "postgresql+psycopg://medinexus_db002_owner@127.0.0.1:15432/other_database",
    "postgresql+psycopg://medinexus_db002_owner:secret@127.0.0.1:15432/medinexus_lab_disposable_test",
])
def test_db002_rejects_wrong_url(monkeypatch, url):
    owner = _db002_evidence_setup(monkeypatch)
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db._db002_evidence(owner, url)


@pytest.mark.parametrize("name,value", [
    ("HMS_DB002_FRESH_BOOTSTRAP", ""),
    ("PYTHON_DOTENV_DISABLED", ""),
    ("HMS_DB002_APPROVED_SYSTEM_ID", "wrong"),
    ("HMS_DB002_MAINTENANCE_URL", ""),
    ("HMS_DATABASE_URL", "unexpected"),
])
def test_db002_rejects_missing_isolation_or_evidence(monkeypatch, name, value):
    owner = _db002_evidence_setup(monkeypatch)
    monkeypatch.setenv(name, value)
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db._db002_evidence(owner, _db002_url(bootstrap_fresh_db.DB002_OWNER))


@pytest.mark.parametrize("change", [
    {"data_dir": "D:/other/pgdata"},
    {"system_id": "9999999999999999999"},
    {"schema_owner": "medinexus_db002_owner"},
    {"functions": []},
    {"functions": [(42, 1, "x integer", "text", "sql", bootstrap_fresh_db.DB002_ADMIN,
                    True, bootstrap_fresh_db.DB002_HELPER_SOURCE, ["search_path=pg_catalog"])]},
    {"functions": [(42, 0, "", "text", "sql", bootstrap_fresh_db.DB002_ADMIN,
                    True, "SELECT current_setting('data_directory')", ["search_path=pg_catalog"])]},
    {"functions": [(42, 0, "", "text", "sql", bootstrap_fresh_db.DB002_ADMIN,
                    False, bootstrap_fresh_db.DB002_HELPER_SOURCE, ["search_path=pg_catalog"])]},
    {"functions": [(42, 0, "", "text", "sql", bootstrap_fresh_db.DB002_ADMIN,
                    True, bootstrap_fresh_db.DB002_HELPER_SOURCE, ["search_path=public"])]},
    {"schema_acl": [("PUBLIC", "USAGE", bootstrap_fresh_db.DB002_ADMIN, False)]},
    {"function_acl": [("PUBLIC", "EXECUTE", bootstrap_fresh_db.DB002_ADMIN, False)]},
    {"schema_create": True},
])
def test_db002_rejects_bad_helper_or_identity(monkeypatch, change):
    admin = DB002Connection(**change)
    owner = _db002_evidence_setup(monkeypatch, admin=admin)
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db._db002_evidence(owner, _db002_url(bootstrap_fresh_db.DB002_OWNER))


def test_db002_rejects_owner_on_different_postmaster(monkeypatch):
    owner = _db002_evidence_setup(monkeypatch,
        owner=DB002Connection(role=bootstrap_fresh_db.DB002_OWNER,
                              started="different-postmaster-start"))
    with pytest.raises(bootstrap_fresh_db.UnsafeDatabase):
        bootstrap_fresh_db._db002_evidence(owner, _db002_url(bootstrap_fresh_db.DB002_OWNER))
