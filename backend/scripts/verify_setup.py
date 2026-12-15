"""Non-destructive checks. Run from backend; credentials are never printed."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text
from app.core.config import get_settings
from app.db.session import engine
from app.services.ingestion import embed_chunks
from app.services.llm import chat_json
from app.services.redis_version import get_redis


async def main() -> int:
    settings = get_settings()
    print(f"Chat: {settings.llm_provider} / {settings.llm_model}")
    print(f"Embeddings: {settings.embedding_provider}")
    print(f"Remote moderation: {'enabled' if settings.moderation_enabled else 'disabled'}")
    failed = False

    async def database():
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
            await connection.execute(text("SELECT embedding FROM chunks LIMIT 0"))

    async def redis():
        async with await get_redis() as connection:
            await connection.ping()
            await connection.execute_command("FT._LIST")

    async def embeddings():
        vectors = await embed_chunks(["Returns are accepted within 30 days."])
        assert len(vectors) == 1 and len(vectors[0]) == 1536
        assert any(vectors[0])

    async def chat():
        assert settings.chat_api_key, "Missing chat key"
        result = await chat_json('Return JSON exactly as {"ok": true}.', 'Check connection.')
        assert result.get("ok") is True

    for name, check in [("PostgreSQL and tables", database), ("Redis Stack", redis),
                        ("Embedding model", embeddings), ("Chat API and JSON output", chat)]:
        try:
            await check()
            print(f"PASS: {name}")
        except Exception as error:
            failed = True
            # Avoid provider response bodies and connection URLs containing secrets.
            status = getattr(error, "status_code", None)
            sqlstate = getattr(getattr(error, "orig", None), "sqlstate", None)
            print(f"FAIL: {name} ({type(error).__name__}, status={status}, sqlstate={sqlstate})")
    await engine.dispose()
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
