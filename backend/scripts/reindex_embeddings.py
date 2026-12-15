"""Re-embed stored chunks atomically. Stop the API before running this script."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select
from app.core.config import get_settings
from app.db.models import Chunk
from app.db.session import AsyncSessionLocal, engine
from app.services.ingestion import embed_chunks


async def main():
    settings = get_settings()
    count = 0
    try:
        async with AsyncSessionLocal() as session:
            async with session.begin():
                # Lock and update in one transaction so failures roll back all vectors.
                chunks = list((await session.scalars(select(Chunk).with_for_update())).all())
                for start in range(0, len(chunks), settings.embedding_batch_size):
                    batch = chunks[start:start + settings.embedding_batch_size]
                    vectors = await embed_chunks([chunk.content for chunk in batch])
                    if len(vectors) != len(batch) or any(len(vector) != 1536 for vector in vectors):
                        raise ValueError("Unexpected embedding shape")
                    for chunk, vector in zip(batch, vectors):
                        chunk.embedding = vector
                    count += len(batch)
        print(f"Re-indexed {count} chunks using {settings.embedding_provider} embeddings.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
