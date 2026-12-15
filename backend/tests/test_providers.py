from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.core.config import Settings
from app.services import guardrails, ingestion, llm, local_embeddings, retrieval


@pytest.mark.asyncio
async def test_groq_routes_json_and_text_without_openai_key(monkeypatch):
    settings = Settings(_env_file=None, llm_provider="groq", groq_api_key="test-groq",
                        openai_api_key="", llm_model="test-model")
    monkeypatch.setattr(llm, "get_settings", lambda: settings)
    captured = []
    response = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content='{"ok": true}'))])
    create = AsyncMock(return_value=response)
    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)), close=AsyncMock())

    def factory(**kwargs):
        captured.append(kwargs)
        return client

    monkeypatch.setattr(llm, "AsyncOpenAI", factory)
    assert await llm.chat_json("Return JSON", "test") == {"ok": True}
    assert await llm.chat_text("test", "test", "rewrite-model", 100) == '{"ok": true}'
    assert all(call["base_url"] == "https://api.groq.com/openai/v1" for call in captured)
    assert all(call["api_key"] == "test-groq" for call in captured)
    assert create.call_args.kwargs["model"] == "rewrite-model"


@pytest.mark.asyncio
async def test_local_ingestion_and_query_share_vectors(monkeypatch):
    settings = Settings(_env_file=None, embedding_provider="local", openai_api_key="")
    monkeypatch.setattr(ingestion, "get_settings", lambda: settings)
    monkeypatch.setattr(retrieval, "get_settings", lambda: settings)
    embed = AsyncMock(return_value=[[1.0] + [0.0] * 1535])
    monkeypatch.setattr(local_embeddings, "embed_local", embed)
    assert (await ingestion.embed_chunks(["policy"]))[0] == await retrieval.embed_query("policy")


@pytest.mark.asyncio
async def test_groq_scope_does_not_require_openai_key(monkeypatch):
    settings = Settings(_env_file=None, llm_provider="groq", groq_api_key="test", openai_api_key="")
    monkeypatch.setattr(guardrails, "get_settings", lambda: settings)
    classify = AsyncMock(return_value={"in_scope": False})
    monkeypatch.setattr(guardrails, "chat_json", classify)
    assert not await guardrails._is_support_question("What is the refund policy?", False)
    classify.assert_awaited_once()


def test_groq_secret_redacted():
    assert guardrails.redact_sensitive_data("gsk_abcdefghijklmnop") == "[REDACTED_SECRET]"


def test_local_padding_preserves_vector(monkeypatch):
    vector = SimpleNamespace(tolist=lambda: [0.6, 0.8])
    model = SimpleNamespace(embed=lambda texts: [vector for _ in texts])
    monkeypatch.setattr(local_embeddings, "_model", lambda: model)
    result = local_embeddings._embed(["policy"])[0]
    assert len(result) == 1536
    assert result[:2] == [0.6, 0.8]
    assert sum(value * value for value in result) == 1.0
