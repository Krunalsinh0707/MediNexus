"""Persist direct appointment operation results without modifying existing tables."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = 'f0a1b2c3d4e5'
down_revision = 'd3e4f5a6b7c8'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'appointment_operations',
        sa.Column('id', sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column('actor_user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('operation_type', sa.String(32), nullable=False),
        sa.Column('key', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('appointment_id', sa.Integer(), sa.ForeignKey('appointments.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('request_hmac', sa.LargeBinary(32), nullable=False),
        sa.Column('hmac_key_version', sa.SmallInteger(), nullable=False),
        sa.Column('canonicalization_version', sa.SmallInteger(), nullable=False),
        sa.Column('outcome', sa.String(16), nullable=False),
        sa.Column('response_status', sa.SmallInteger(), nullable=False),
        sa.Column('response_schema_version', sa.SmallInteger(), nullable=False),
        sa.Column('response_json', postgresql.JSONB(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('actor_user_id', 'operation_type', 'key', name='uq_appointment_operation_identity'),
        sa.CheckConstraint('length(request_hmac) = 32', name='ck_appointment_operation_hmac_length'),
        sa.CheckConstraint("operation_type IN ('appointment_cancel', 'appointment_reschedule')", name='ck_appointment_operation_type'),
        sa.CheckConstraint('hmac_key_version > 0 AND canonicalization_version > 0 AND response_schema_version > 0', name='ck_appointment_operation_versions'),
        sa.CheckConstraint("(outcome = 'succeeded' AND response_status = 200) OR (outcome = 'rejected' AND response_status IN (400, 409))", name='ck_appointment_operation_outcome'),
        sa.CheckConstraint('completed_at >= created_at', name='ck_appointment_operation_timestamps'),
    )
    op.create_index('ix_appointment_operations_appointment_id', 'appointment_operations', ['appointment_id'])


def downgrade():
    # Do not silently erase durable identities: unresolved clients can replay later.
    guard = """DO $$ BEGIN
        LOCK TABLE appointment_operations IN ACCESS EXCLUSIVE MODE;
        IF EXISTS (SELECT 1 FROM appointment_operations LIMIT 1) THEN
            RAISE EXCEPTION 'Appointment operation identities exist; approved recovery required';
        END IF;
    END $$"""
    op.execute(sa.text(guard))
    op.drop_index('ix_appointment_operations_appointment_id', table_name='appointment_operations')
    op.drop_table('appointment_operations')
