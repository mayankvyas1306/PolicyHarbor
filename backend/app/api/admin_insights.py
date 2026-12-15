from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_role
from app.db.models import Conversation, Message, MessageRole, User, UserRole
from app.db.session import get_db
from app.services.insights import INTENT_LABELS

router = APIRouter(prefix="/admin/insights", tags=["admin-insights"])


class QuestionCount(BaseModel):
    intent: str
    label: str
    count: int


class QuestionInsights(BaseModel):
    days: int
    total_questions: int
    items: list[QuestionCount]


@router.get("", response_model=QuestionInsights)
async def question_insights(
    days: int = Query(default=30, ge=1, le=90),
    user: User = Depends(require_role(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> QuestionInsights:
    totals = func.count(Message.id)
    rows = await db.execute(
        select(Message.support_intent, totals)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .join(User, User.id == Conversation.user_id)
        .where(
            Conversation.tenant_id == user.tenant_id,
            User.tenant_id == user.tenant_id,
            User.role == UserRole.CUSTOMER,
            Message.role == MessageRole.USER,
            Message.created_at >= datetime.now(timezone.utc) - timedelta(days=days),
            Message.support_intent.in_(INTENT_LABELS),
        )
        .group_by(Message.support_intent)
        .order_by(totals.desc(), Message.support_intent)
    )
    items = [QuestionCount(intent=intent, label=INTENT_LABELS[intent], count=count) for intent, count in rows]
    return QuestionInsights(days=days, total_questions=sum(item.count for item in items), items=items)
