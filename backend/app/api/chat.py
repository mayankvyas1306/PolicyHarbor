from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from openai import OpenAIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.deps import get_current_user
from app.db.models import AuditLog, Message, MessageRole, User
from app.db.session import get_db
from app.schemas.chat import ChatRequest, ChatResponse
from app.services import cache
from app.services.abuse import allow_request, reserve_token_budget
from app.services.documents import active_knowledge_key
from app.services.guardrails import (
    BLOCKED_MESSAGE,
    OFF_TOPIC_MESSAGE,
    evaluate_input,
    inspect_input,
    redact_sensitive_data,
)
from app.services.insights import support_intent
from app.services.memory import get_or_create_conversation, recent_history, summarize_history
from app.services.rag import FALLBACK_MESSAGE, RAGResult, generate_answer
from app.services.retrieval import embed_query, search_chunks
from app.services.rewriter import rewrite_question
from app.topics import Topic

router = APIRouter(prefix="/chat", tags=["chat"])
UNAVAILABLE = RAGResult(FALLBACK_MESSAGE, [], True)


async def answer_question(
    question: str,
    original: str,
    tenant_id: UUID,
    kb_key: str,
    topic: Topic | None,
    db: AsyncSession,
) -> tuple[RAGResult, bool]:
    embedding = await embed_query(question)
    reusable = cache.is_cacheable(original, False, False) and cache.is_cacheable(question, False, False)
    if reusable:
        hit = await cache.get_cached_answer(question, embedding, tenant_id, kb_key, db)
        if hit is not None:
            return RAGResult(*hit, needs_human=False), True
    chunks = await search_chunks(embedding, tenant_id, db=db, topic=topic)
    result = await generate_answer(question, chunks)
    if reusable and result.citations and not result.needs_human:
        await cache.store_cached_answer(
            question, embedding, tenant_id, kb_key, result.answer, result.citations
        )
    return result, False


@router.post("", response_model=ChatResponse)
async def chat(
    payload: ChatRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ChatResponse:
    settings = get_settings()
    ip = request.client.host if request.client else "unknown"
    if not await allow_request("chat-ip", ip, settings.chat_rate_limit_per_minute) or not await allow_request(
        "chat-user", str(user.id), settings.chat_rate_limit_per_minute
    ):
        db.add(AuditLog(user_id=user.id, action="rate_limit.chat", ip=ip, details=None))
        await db.commit()
        raise HTTPException(status_code=429, detail="Rate limit exceeded")

    conversation = await get_or_create_conversation(db, user, payload.conversation_id)
    decision = inspect_input(payload.message)
    sanitized = redact_sensitive_data(decision.sanitized_message)
    intent = None
    cached = False
    hit = None

    if decision.allowed:
        window = settings.memory_window_messages
        history = await recent_history(db, conversation, window + 1)
        if sanitized == decision.sanitized_message:
            # An immediate repeat has the same context as the original turn.
            while (
                len(history) >= 2
                and history[-2].role == MessageRole.USER
                and history[-2].content == sanitized
                and history[-1].role == MessageRole.ASSISTANT
                and history[-1].citations
            ):
                history = history[:-2]
        kb_key = await active_knowledge_key(db, user.tenant_id, payload.topic)
        context = [(message.role.value, message.content) for message in history]
        key = cache.exact_key(sanitized, context, user.tenant_id, kb_key)
        reusable = sanitized == decision.sanitized_message and cache.is_cacheable(sanitized, False, False)
        if reusable:
            hit = await cache.get_exact_answer(key)
        if hit is None:
            decision = await evaluate_input(sanitized, has_context=bool(history))

    if not decision.allowed:
        answer = OFF_TOPIC_MESSAGE if decision.off_topic else BLOCKED_MESSAGE
        result = RAGResult(answer, [], True)
        db.add(AuditLog(user_id=user.id, action="guardrail.blocked", ip=ip, details={"reason": decision.reason}))
    elif hit is not None:
        answer, citations, intent = hit
        result = RAGResult(answer, citations, needs_human=False)
        cached = True
    else:
        if not await reserve_token_budget(
            user.id, min(settings.llm_max_tokens, settings.max_output_length // 4) + len(sanitized) // 4
        ):
            db.add(AuditLog(user_id=user.id, action="token_budget.exceeded", ip=ip, details=None))
            await db.commit()
            raise HTTPException(status_code=429, detail="Daily token budget exceeded")

        standalone = sanitized
        try:
            if history:
                standalone = redact_sensitive_data(await rewrite_question(
                    sanitized, await summarize_history(history, window)
                ))
            result, cached = await answer_question(standalone, sanitized, user.tenant_id, kb_key, payload.topic, db)
        except (OpenAIError, RuntimeError, ValueError):
            result = UNAVAILABLE
        intent = support_intent(standalone, payload.topic)

    if result.citations:
        if kb_key != await active_knowledge_key(db, user.tenant_id, payload.topic):
            result, cached = UNAVAILABLE, False
        elif hit is None and intent is not None and reusable and cache.is_cacheable(standalone, False, result.needs_human):
            await cache.store_exact_answer(key, result.answer, result.citations, intent)

    db.add_all([
        Message(
            conversation_id=conversation.id,
            role=MessageRole.USER,
            content=sanitized,
            support_intent=intent,
        ),
        Message(
            conversation_id=conversation.id,
            role=MessageRole.ASSISTANT,
            content=result.answer,
            citations=[citation.model_dump(mode="json") for citation in result.citations],
        ),
    ])
    await db.commit()
    return ChatResponse(
        answer=result.answer,
        citations=result.citations,
        conversation_id=conversation.id,
        needs_human=result.needs_human,
        cached=cached,
    )
