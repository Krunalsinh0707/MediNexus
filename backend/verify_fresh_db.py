from sqlalchemy import create_engine, text
import os

url = os.environ["HMS_FRESH_DATABASE_URL"]
engine = create_engine(url)

try:
    with engine.connect() as conn:
        with conn.begin():
            conn.execute(text("SET TRANSACTION READ ONLY"))

            db = conn.execute(
                text("SELECT current_database()")
            ).scalar()

            revision = conn.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar()

            tables = conn.execute(text("""
                SELECT count(*)
                FROM pg_tables
                WHERE schemaname = 'public'
            """)).scalar()

            sequences = conn.execute(text("""
                SELECT count(*)
                FROM pg_sequences
                WHERE schemaname = 'public'
            """)).scalar()

            print("Database:", db)
            print("Alembic revision:", revision)
            print("Public tables:", tables)
            print("Public sequences:", sequences)

            if db != "hms_fresh_validation_test":
                raise RuntimeError("Unexpected database")
            if revision != "e4f5a6b7c8d9":
                raise RuntimeError("Unexpected Alembic revision")
            if tables != 32:
                raise RuntimeError("Unexpected public table count")

            print("PASS: fresh schema checks completed.")
finally:
    engine.dispose()
