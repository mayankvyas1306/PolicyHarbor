"""Index tenant-owned conversation lists and history reads."""

from alembic import op

revision = "0005_conversation_indexes"
down_revision = "0004_topics_and_insights"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_conversations_owner_created", "conversations", ["tenant_id", "user_id", "created_at", "id"])
    op.create_index("ix_messages_conversation_created", "messages", ["conversation_id", "created_at", "role", "id"])


def downgrade() -> None:
    op.drop_index("ix_messages_conversation_created", table_name="messages")
    op.drop_index("ix_conversations_owner_created", table_name="conversations")
