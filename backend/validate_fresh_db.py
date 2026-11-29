import os
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from scripts.bootstrap_fresh_db import assert_database_empty

url = make_url(os.environ["HMS_FRESH_DATABASE_URL"])

if (
    url.drivername != "postgresql+psycopg"
    or url.database != "hms_fresh_validation_test"
    or url.username != "hms_test_user"
    or url.host != "localhost"
    or url.port != 5432
):
    raise SystemExit("STOP: unexpected database target")

engine = create_engine(url, connect_args={"connect_timeout": 5})

try:
    with engine.connect() as conn:
        with conn.begin():
            conn.execute(text("SET TRANSACTION READ ONLY"))
            print("Database:", conn.execute(
                text("SELECT current_database()")
            ).scalar())
            print("Role:", conn.execute(
                text("SELECT current_user")
            ).scalar())
            print("Public tables:", conn.execute(text(
                "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'"
            )).scalar())
            assert_database_empty(conn)

    print("PASS: database is empty and safe to bootstrap.")
except Exception as exc:
    print(f"STOP: {type(exc).__name__}: {exc}")
    raise SystemExit(1)
finally:
    engine.dispose()
