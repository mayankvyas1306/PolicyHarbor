from io import BytesIO
import re
from uuid import uuid4

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from sqlalchemy import select

from app.db import session as db_session
from app.db.models import User
from app.services import ingestion
from app.services.rag import FALLBACK_MESSAGE, generate_answer
from tests.test_chat import retrieved_chunk
from tests.test_documents import make_admin
from tests.test_memory_cache import customer_token


def policy_pdf(text: str) -> bytes:
    pdf = PdfWriter()
    page = pdf.add_blank_page(width=400, height=400)
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Helvetica"),
    })
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): font}),
    })
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 20 200 Td ({text}) Tj ET".encode())
    page[NameObject("/Contents")] = stream
    output = BytesIO()
    pdf.write(output)
    return output.getvalue()


@pytest.mark.asyncio
async def test_topic_grounding_cache_invalidation_and_insights(client, monkeypatch):
    _, admin = await make_admin(client)
    _, customer = await customer_token(client)
    admin_headers = {"Authorization": f"Bearer {admin}"}
    customer_headers = {"Authorization": f"Bearer {customer}"}
    old_policy = "Unopened items can be returned within 14 days of delivery."
    new_policy = "Unopened items can be returned within 45 days of delivery."
    delivery_policy = "Standard delivery takes five business days."
    vector = [1.0] + [0.0] * 1535
    llm_calls = []

    async def embed_policy(texts):
        return [vector] * len(texts)

    async def embed_question(question):
        return vector

    async def choose_excerpt(system_prompt, user_prompt):
        excerpts = re.findall(r"<UNTRUSTED_SOURCE>(.*?)</UNTRUSTED_SOURCE>", user_prompt)
        assert len(excerpts) == 1
        llm_calls.extend(excerpts)
        return {"answer": excerpts[0], "used_sources": ["S1"], "answerable": True}

    monkeypatch.setattr(ingestion, "embed_chunks", embed_policy)
    monkeypatch.setattr("app.api.chat.embed_query", embed_question)
    monkeypatch.setattr("app.services.rag.llm.chat_json", choose_excerpt)

    returns = await client.post(
        "/admin/documents", headers=admin_headers, data={"topic": "returns"},
        files={"file": ("returns.txt", old_policy.encode(), "text/plain")},
    )
    delivery = await client.post(
        "/admin/documents", headers=admin_headers, data={"topic": "delivery"},
        files={"file": ("delivery.pdf", policy_pdf(delivery_policy), "application/pdf")},
    )
    assert returns.status_code == delivery.status_code == 202

    async def ask(message: str, topic: str, conversation_id: str | None = None):
        response = await client.post(
            "/chat", headers=customer_headers,
            json={"message": message, "topic": topic, "conversation_id": conversation_id},
        )
        assert response.status_code == 200, response.text
        return response.json()

    question = "How long do I have to return an item?"
    first = await ask(question, "returns")
    assert first["answer"] == old_policy
    assert first["citations"][0]["document_id"] == returns.json()["id"]

    async def unexpected_ai(*args, **kwargs):
        pytest.fail("An exact repeat reached an AI service")

    with monkeypatch.context() as exact:
        exact.setattr("app.api.chat.evaluate_input", unexpected_ai)
        exact.setattr("app.api.chat.embed_query", unexpected_ai)
        exact.setattr("app.api.chat.rewrite_question", unexpected_ai)
        repeated = await ask(question, "returns", first["conversation_id"])
    assert repeated["cached"] and repeated["answer"] == old_policy

    semantic = await ask("What is your return window?", "returns")
    assert semantic["cached"] and semantic["answer"] == old_policy
    assert llm_calls == [old_policy]
    conversations = await client.get("/conversations", params={"limit": 1, "offset": 1}, headers=customer_headers)
    assert conversations.status_code == 200
    assert len(conversations.json()) == 1
    assert conversations.json()[0]["id"] == first["conversation_id"]
    assert conversations.json()[0]["title"] == question

    delivery_answer = await ask("How long does shipping take?", "delivery")
    assert delivery_answer["answer"] == delivery_policy
    assert delivery_answer["citations"][0]["page"] == 1
    assert delivery_answer["citations"][0]["document_id"] == delivery.json()["id"]

    replacement = await client.put(
        f"/admin/documents/{returns.json()['id']}", headers=admin_headers,
        files={"file": ("returns.txt", new_policy.encode(), "text/plain")},
    )
    assert replacement.status_code == 202 and replacement.json()["topic"] == "returns"
    current = await ask(question, "returns")
    assert current["answer"] == new_policy and not current["cached"]
    assert current["citations"][0]["version"] == "2"

    retagged = await client.patch(
        f"/admin/documents/{replacement.json()['id']}", headers=admin_headers, json={"topic": "warranty"},
    )
    assert retagged.status_code == 200
    missing = await ask(question, "returns")
    assert missing["answer"] == FALLBACK_MESSAGE and missing["citations"] == []

    assert (await client.get("/admin/insights", headers=customer_headers)).status_code == 403
    insights = (await client.get("/admin/insights", headers=admin_headers)).json()
    assert insights["total_questions"] == 6
    assert insights["items"][0] == {"intent": "return_window", "label": "Return window", "count": 5}
    other_email, other_token = await make_admin(client)
    async with db_session.AsyncSessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == other_email))
        user.tenant_id = uuid4()
        await db.commit()
    empty = await client.get("/admin/insights", headers={"Authorization": f"Bearer {other_token}"})
    assert empty.json()["total_questions"] == 0


@pytest.mark.asyncio
async def test_valid_citation_cannot_support_invented_text(monkeypatch):
    async def invented_answer(*args):
        return {"answer": "Refunds are available for 90 days.", "used_sources": ["S1"], "answerable": True}

    monkeypatch.setattr("app.services.rag.llm.chat_json", invented_answer)
    result = await generate_answer("How long do I have to ask for a refund?", [retrieved_chunk()])
    assert result.answer == FALLBACK_MESSAGE and result.citations == []
