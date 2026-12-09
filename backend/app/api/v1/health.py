"""Health-check endpoint for Creator Bloom backend."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.db.supabase import get_supabase_status
from app.schemas.health import HealthResponse

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Check API service health",
)
async def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service health metadata and integration readiness."""
    supabase_status = get_supabase_status(settings)
    ai_configured = bool(settings.AI_PROVIDER and settings.AI_API_KEY)

    return HealthResponse(
        status="ok",
        service=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=datetime.now(timezone.utc),
        integrations={
            "supabase": "configured" if supabase_status.configured else "not_configured",
            "google_oauth": (
                "configured" if supabase_status.google_oauth_enabled else "not_configured"
            ),
            "ai_provider": settings.AI_PROVIDER if ai_configured else "not_configured",
        },
    )
