"""Guard canonical active appointment slots without rewriting legacy rows.

All legacy checks run before DDL. If any appointment is noncanonical or an
active slot is duplicated, the revision fails and reports record IDs only.
"""

from alembic import op
import sqlalchemy as sa


revision = "c0d1e2f3a4b5"
down_revision = "b9c0d1e2f3a4"
branch_labels = None
depends_on = None

INDEX_NAME = "uq_appointments_active_doctor_start"
CHECK_NAME = "ck_appointments_active_canonical_slot"

CANONICAL = """
    status IS NOT NULL
    AND status IN ('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'NO_SHOW')
    AND (status NOT IN ('REQUESTED', 'CONFIRMED') OR (
        time_slot IS NOT NULL
        AND appointment_date IS NOT NULL
        AND EXTRACT(HOUR FROM appointment_date) BETWEEN 9 AND 16
        AND EXTRACT(MINUTE FROM appointment_date) IN (0, 30)
        AND EXTRACT(SECOND FROM appointment_date) = 0
        AND time_slot = to_char(appointment_date, 'HH12:MI AM')
    ))
"""


def preflight(connection):
    if connection.dialect.name != "postgresql":
        raise RuntimeError("Appointment slot guard requires PostgreSQL; no DDL issued")
    if connection.execute(sa.text("SELECT current_schema()")).scalar_one() != "public":
        raise RuntimeError("Appointment slot guard requires public schema; no DDL issued")
    versions = connection.execute(sa.text("SELECT version_num FROM public.alembic_version")).scalars().all()
    if versions != [down_revision]:
        raise RuntimeError("Unexpected Alembic revision; no appointment DDL issued")
    # Stop on all legacy anomalies, including released historical slots. They
    # need operator review; this revision will not reinterpret or repair them.
    invalid = connection.execute(sa.text("""
        SELECT id FROM public.appointments
        WHERE status IS NULL
           OR status NOT IN ('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'NO_SHOW')
           OR time_slot IS NULL
           OR EXTRACT(HOUR FROM appointment_date) NOT BETWEEN 9 AND 16
           OR EXTRACT(MINUTE FROM appointment_date) NOT IN (0, 30)
           OR EXTRACT(SECOND FROM appointment_date) <> 0
           OR time_slot IS DISTINCT FROM to_char(appointment_date, 'HH12:MI AM')
        ORDER BY id LIMIT 25
    """)).scalars().all()
    if invalid:
        linked = connection.execute(sa.text(
            "SELECT appointment_id FROM public.encounters WHERE appointment_id = ANY(:ids)"
        ), {"ids": invalid}).scalars().all()
        raise RuntimeError(
            f"Noncanonical legacy appointment IDs (first 25): {invalid}; "
            f"encounter-linked IDs: {linked}; no DDL issued"
        )
    duplicates = connection.execute(sa.text("""
        SELECT doctor_id, appointment_date, array_agg(id ORDER BY id) AS ids
        FROM public.appointments WHERE status IN ('REQUESTED', 'CONFIRMED')
        GROUP BY doctor_id, appointment_date HAVING count(*) > 1
        ORDER BY doctor_id, appointment_date LIMIT 25
    """)).all()
    if duplicates:
        ids = [row.ids for row in duplicates]
        linked = connection.execute(sa.text(
            "SELECT appointment_id FROM public.encounters WHERE appointment_id = ANY(:ids)"
        ), {"ids": [item for group in ids for item in group]}).scalars().all()
        raise RuntimeError(
            f"Duplicate active appointment ID groups (first 25): {ids}; "
            f"encounter-linked IDs: {linked}; no DDL issued"
        )
    existing = connection.execute(sa.text("""
        SELECT c.relname FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = :name
    """), {"name": INDEX_NAME}).scalar_one_or_none()
    if existing is not None:
        raise RuntimeError("Appointment index name already exists; no DDL issued")
    constraint = connection.execute(sa.text("""
        SELECT conname FROM pg_catalog.pg_constraint
        WHERE conname = :name AND connamespace = 'public'::regnamespace
    """), {"name": CHECK_NAME}).scalar_one_or_none()
    if constraint is not None:
        raise RuntimeError("Appointment constraint name already exists; no DDL issued")


def upgrade():
    connection = op.get_bind()
    preflight(connection)
    op.create_check_constraint(CHECK_NAME, "appointments", CANONICAL)
    op.create_index(INDEX_NAME, "appointments", ["doctor_id", "appointment_date"],
                    unique=True, postgresql_where=sa.text("status IN ('REQUESTED', 'CONFIRMED')"))


def downgrade():
    op.drop_index(INDEX_NAME, table_name="appointments")
    op.drop_constraint(CHECK_NAME, "appointments", type_="check")
