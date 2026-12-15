from uuid import UUID

from redis.asyncio import Redis
from redis.backoff import NoBackoff
from redis.asyncio.retry import Retry

from app.core.config import get_settings


def _redis() -> Redis:
    return Redis.from_url(
        get_settings().redis_url, decode_responses=True,
        socket_connect_timeout=0.5, socket_timeout=0.5, retry=Retry(NoBackoff(), 0),
    )


async def login_block_reason(ip: str, email: str) -> str | None:
    settings = get_settings()
    rate_key = f"policyharbor:rate:login-ip:{ip}"
    async with _redis() as redis:
        try:
            async with redis.pipeline() as pipe:
                pipe.incr(rate_key)
                pipe.expire(rate_key, settings.rate_limit_window_seconds, nx=True)
                pipe.exists(f"policyharbor:login-lock:{email.lower()}")
                count, _, locked = await pipe.execute()
        except Exception:
            return None
    if count > settings.login_rate_limit_per_minute:
        return "rate_limit.login"
    return "auth.login_locked" if locked else None


async def allow_request(scope: str, identifier: str, limit: int) -> bool:
    redis = _redis()
    key = f"policyharbor:rate:{scope}:{identifier}"
    try:
        async with redis.pipeline() as pipe:
            pipe.incr(key)
            pipe.expire(key, get_settings().rate_limit_window_seconds, nx=True)
            count, _ = await pipe.execute()
        return count <= limit
    except Exception:
        return True
    finally:
        await redis.aclose()


async def reserve_token_budget(user_id: UUID, estimated_tokens: int) -> bool:
    redis = _redis()
    settings = get_settings()
    key = f"policyharbor:budget:{user_id}"
    try:
        async with redis.pipeline() as pipe:
            pipe.incrby(key, max(1, estimated_tokens))
            pipe.expire(key, 86400, nx=True)
            total, _ = await pipe.execute()
        return total <= settings.daily_token_budget
    except Exception:
        return True
    finally:
        await redis.aclose()


async def record_login_failure(email: str) -> None:
    redis = _redis()
    settings = get_settings()
    key = f"policyharbor:login-fail:{email.lower()}"
    try:
        failures = await redis.incr(key)
        await redis.expire(key, settings.login_lockout_seconds)
        if failures >= settings.login_failure_limit:
            await redis.setex(
                f"policyharbor:login-lock:{email.lower()}",
                settings.login_lockout_seconds,
                "1",
            )
    except Exception:
        return
    finally:
        await redis.aclose()


async def clear_login_failures(email: str) -> None:
    redis = _redis()
    try:
        await redis.delete(f"policyharbor:login-fail:{email.lower()}", f"policyharbor:login-lock:{email.lower()}")
    except Exception:
        return
    finally:
        await redis.aclose()
