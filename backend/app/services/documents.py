from datetime import datetime, timezone
from hashlib import sha256
from uuid import UUID

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLog, Document, DocumentStatus, User
from app.topics import Topic


def date_expired(now: datetime):
    return and_(Document.expires_at.is_not(None), Document.expires_at <= now)


def active_documents_filter(tenant_id: UUID | None = None, topic: Topic | None = None):
    now = datetime.now(timezone.utc)
    conditions = [
        Document.status == DocumentStatus.ACTIVE,
        Document.needs_review.is_(False),
        Document.valid_from <= now,
        ~date_expired(now),
    ]
    if tenant_id is not None:
        conditions.append(
            Document.uploaded_by.in_(select(User.id).where(User.tenant_id == tenant_id))
        )
    if topic is not None:
        conditions.append(Document.topic == topic)
    return and_(*conditions)


async def active_knowledge_key(db: AsyncSession, tenant_id: UUID, topic: Topic | None) -> str:
    """Derive the cache namespace from the policies eligible for retrieval now."""
    rows = await db.execute(
        select(Document.id, Document.topic)
        .where(active_documents_filter(tenant_id, topic))
        .order_by(Document.id)
    )
    policies = "|".join(f"{document_id}:{document_topic}" for document_id, document_topic in rows)
    return sha256(f"{topic}:{policies}".encode()).hexdigest()


async def lock_policy(db: AsyncSession, tenant_id: UUID, title: str) -> None:
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"{tenant_id}:{title}", 0))))


def version_number(document: Document) -> int:
    return int(document.version) if document.version.isdecimal() else 0


async def publish_policy(db: AsyncSession, document: Document, tenant_id: UUID) -> None:
    """Publish an eligible version while holding its policy lock."""
    if document.needs_review or (
        document.expires_at is not None and document.expires_at <= datetime.now(timezone.utc)
    ):
        return
    current = (
        await db.scalars(
            select(Document).where(
                active_documents_filter(tenant_id),
                Document.title == document.title,
                Document.id != document.id,
            )
        )
    ).all()
    latest = max([document, *current], key=lambda item: (version_number(item), item.created_at, item.id))
    for old in [document, *current]:
        if old.id != latest.id:
            old.status = DocumentStatus.SUPERSEDED
            old.superseded_by = latest.id
            db.add(AuditLog(
                user_id=document.uploaded_by,
                action="document.supersede",
                details={"document_id": str(old.id), "replacement_id": str(latest.id)},
            ))
