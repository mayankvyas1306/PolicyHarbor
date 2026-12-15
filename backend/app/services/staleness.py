from datetime import datetime, timezone

from sqlalchemy import select

from app.db.models import AuditLog, Document, DocumentStatus, User
from app.db.session import AsyncSessionLocal
from app.services.documents import date_expired
from app.services.redis_version import increment_kb_version


async def expire_stale_documents() -> int:
    async with AsyncSessionLocal() as db:
        async with db.begin():
            documents = (
                    await db.execute(
                        select(Document, User.tenant_id)
                    .join(User, Document.uploaded_by == User.id)
                    .where(
                        Document.status == DocumentStatus.ACTIVE,
                        date_expired(datetime.now(timezone.utc)),
                    )
                    .with_for_update(of=Document, skip_locked=True)
                )
            ).all()
            tenant_ids = set()
            for document, tenant_id in documents:
                document.status = DocumentStatus.EXPIRED
                tenant_ids.add(tenant_id)
                db.add(
                    AuditLog(
                        user_id=None,
                        action="document.expire",
                        details={"document_id": str(document.id)},
                    )
                )
        for tenant_id in tenant_ids:
            await increment_kb_version(tenant_id)
        return len(documents)
