"""FastAPI dependencies for Supabase access, route protection, rate limiting, and AI Studio."""

from dataclasses import dataclass
from functools import lru_cache
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.supabase import (
    SupabaseApiError,
    SupabaseClient,
    get_supabase_status,
)
from app.providers.ai_base import AIProviderNotConfiguredError
from app.providers.factory import get_ai_provider
from app.services.prompt_engine import PromptStudioEngine

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified authenticated user extracted from a Supabase JWT."""

    id: str
    email: str
    full_name: str
    avatar_url: Optional[str]
    access_token: str


def get_supabase_client(settings: Settings = Depends(get_settings)) -> SupabaseClient:
    """Provide a configured SupabaseClient or raise 503 when credentials are missing."""
    supabase_status = get_supabase_status(settings)
    if not supabase_status.configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase authentication is not configured yet. "
                "Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env."
            ),
        )
    return SupabaseClient(
        supabase_url=settings.SUPABASE_URL,
        anon_key=settings.SUPABASE_ANON_KEY,
        frontend_url=settings.FRONTEND_URL,
        google_oauth_enabled=supabase_status.google_oauth_enabled,
    )


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> AuthenticatedUser:
    """Protect routes by verifying the Bearer token against Supabase Auth."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    try:
        user_data = await supabase.get_user(access_token=token)
    except SupabaseApiError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=exc.message or "Invalid or expired authentication session.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user_id = user_data.get("id")
    email = user_data.get("email") or ""
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token payload.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    metadata = user_data.get("user_metadata") or {}
    full_name = ""
    avatar_url: Optional[str] = None
    if isinstance(metadata, dict):
        full_name = str(metadata.get("full_name") or metadata.get("name") or "")
        raw_avatar = metadata.get("avatar_url")
        avatar_url = str(raw_avatar) if raw_avatar else None

    return AuthenticatedUser(
        id=user_id,
        email=email,
        full_name=full_name,
        avatar_url=avatar_url,
        access_token=token,
    )


@lru_cache
def _cached_rate_limiter(max_requests: int) -> SlidingWindowRateLimiter:
    return SlidingWindowRateLimiter(max_requests=max_requests, window_seconds=60.0)


def get_studio_rate_limiter(
    settings: Settings = Depends(get_settings),
) -> SlidingWindowRateLimiter:
    """Provide the per-user sliding-window rate limiter for AI Studio endpoints."""
    return _cached_rate_limiter(settings.STUDIO_RATE_LIMIT_PER_MINUTE)


def get_prompt_studio_engine(
    settings: Settings = Depends(get_settings),
) -> PromptStudioEngine:
    """Instantiate the PromptStudioEngine or raise 503 if AI credentials are missing."""
    try:
        provider = get_ai_provider(settings)
    except AIProviderNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=exc.message,
        ) from exc

    return PromptStudioEngine(
        provider=provider,
        max_output_tokens=settings.AI_MAX_OUTPUT_TOKENS,
        timeout_seconds=settings.AI_REQUEST_TIMEOUT_SECONDS,
    )
