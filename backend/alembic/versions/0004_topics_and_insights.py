"""Add policy topics and customer question categories."""

import sqlalchemy as sa
from alembic import op

revision = "0004_topics_and_insights"
down_revision = "0003_document_review_flag"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("topic", sa.String(20), nullable=True))
    op.add_column("messages", sa.Column("support_intent", sa.String(40), nullable=True))


def downgrade() -> None:
    op.drop_column("messages", "support_intent")
    op.drop_column("documents", "topic")
