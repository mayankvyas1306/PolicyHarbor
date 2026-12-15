"""CPU embeddings shared by ingestion and queries; no paid API required."""

from collections.abc import Sequence
from functools import lru_cache
from threading import Lock

from anyio import CapacityLimiter, to_thread

from app.core.config import get_settings

_lock = Lock()
embedding_workers = CapacityLimiter(1)


@lru_cache(maxsize=1)
def _model():
    from fastembed import TextEmbedding

    return TextEmbedding(model_name=get_settings().local_embedding_model, cache_dir=".model_cache")


def _embed(texts: Sequence[str]) -> list[list[float]]:
    # Zero padding preserves cosine similarity and the existing pgvector schema.
    # All stored document vectors must use the same model as query vectors.
    with _lock:
        vectors = [vector.tolist() for vector in _model().embed(list(texts))]
    for vector in vectors:
        if not vector or len(vector) > 1536:
            raise ValueError("Local embedding dimension must be between 1 and 1536")
        vector.extend([0.0] * (1536 - len(vector)))
    return vectors


async def embed_local(texts: Sequence[str]) -> list[list[float]]:
    return await to_thread.run_sync(_embed, texts, limiter=embedding_workers)
