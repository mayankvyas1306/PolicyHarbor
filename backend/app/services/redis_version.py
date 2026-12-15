import logging
from uuid import UUID

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings


def version_key(tenant_id: UUID) -> str:
    return f"policyharbor:kb-version:{tenant_id}"


async def get_redis() -> Redis:
    return Redis.from_url(get_settings().redis_url, decode_responses=True, socket_connect_timeout=2, socket_timeout=2)


async def increment_kb_version(tenant_id: UUID) -> None:
    redis = await get_redis()
    try:
        await redis.incr(version_key(tenant_id))
    except RedisError:
        logging.getLogger(__name__).warning("Could not update the knowledge-base activity counter")
    finally:
        await redis.aclose()


async def get_kb_version(tenant_id: UUID) -> int:
    redis = await get_redis()
    try:
        value = await redis.get(version_key(tenant_id))
        return int(value or 0)
    finally:
        await redis.aclose()
