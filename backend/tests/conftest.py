import os
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from redis.asyncio import Redis
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.db.models import Base
from app.main import app
from app.db import session as db_session
from app.db.session import get_db
from app.services import cache, ingestion


@pytest_asyncio.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    url = os.getenv("TEST_DATABASE_URL")
    test_redis_url = os.getenv("TEST_REDIS_URL")
    if not url or not test_redis_url:
        pytest.skip("Set TEST_DATABASE_URL and TEST_REDIS_URL to run the integration tests")
    settings = get_settings()
    original_redis_url = settings.redis_url
    original_moderation = settings.moderation_enabled
    original_scope_classifier = settings.scope_classifier_enabled
    settings.moderation_enabled = False
    settings.scope_classifier_enabled = False
    settings.redis_url = test_redis_url
    cache._cache.cache_clear()
    redis = Redis.from_url(get_settings().redis_url, decode_responses=True)
    try:
        keys = [key async for key in redis.scan_iter(match="policyharbor:*")]
        if keys:
            await redis.delete(*keys)
    finally:
        await redis.aclose()
    engine = create_async_engine(url)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with engine.begin() as connection:
        await connection.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await connection.run_sync(Base.metadata.create_all)

    async def override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    original_session_factory = db_session.AsyncSessionLocal
    original_ingestion_factory = ingestion.AsyncSessionLocal
    db_session.AsyncSessionLocal = session_factory
    ingestion.AsyncSessionLocal = session_factory
    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as test_client:
        yield test_client
    app.dependency_overrides.clear()
    db_session.AsyncSessionLocal = original_session_factory
    ingestion.AsyncSessionLocal = original_ingestion_factory
    settings.moderation_enabled = original_moderation
    settings.scope_classifier_enabled = original_scope_classifier
    settings.redis_url = original_redis_url
    cache._cache.cache_clear()
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.drop_all)
    await engine.dispose()
