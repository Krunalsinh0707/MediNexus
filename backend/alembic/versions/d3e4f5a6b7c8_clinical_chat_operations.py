"""Store completed patient chat operations atomically with clinical writes."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "d3e4f5a6b7c8"
down_revision = "c0d1e2f3a4b5"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "clinical_chat_operations",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("actor_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("operation_type", sa.String(32), nullable=False),
        sa.Column("key", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_hmac", sa.LargeBinary(32), nullable=False),
        sa.Column("hmac_key_version", sa.SmallInteger(), nullable=False),
        sa.Column("canonicalization_version", sa.SmallInteger(), nullable=False),
        sa.Column("conversation_id", sa.Integer(), sa.ForeignKey("clinical_conversations.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("response_status", sa.SmallInteger(), nullable=False),
        sa.Column("response_schema_version", sa.SmallInteger(), nullable=False),
        sa.Column("response_json", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("actor_user_id", "operation_type", "key", name="uq_clinical_chat_operation_identity"),
        sa.CheckConstraint("length(request_hmac) = 32", name="ck_clinical_chat_operation_hmac_length"),
        sa.CheckConstraint("operation_type IN ('conversation_create', 'patient_message')", name="ck_clinical_chat_operation_type"),
        sa.CheckConstraint("hmac_key_version > 0 AND canonicalization_version > 0 AND response_schema_version > 0", name="ck_clinical_chat_operation_versions"),
        sa.CheckConstraint("response_status = 200", name="ck_clinical_chat_operation_response_status"),
    )
    op.create_index("ix_clinical_chat_operations_conversation_id", "clinical_chat_operations", ["conversation_id"])


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM clinical_chat_operations LIMIT 1")).first():
        raise RuntimeError("Clinical chat operation identities exist; downgrade needs an approved recovery plan")
    op.drop_index("ix_clinical_chat_operations_conversation_id", table_name="clinical_chat_operations")
    op.drop_table("clinical_chat_operations")
