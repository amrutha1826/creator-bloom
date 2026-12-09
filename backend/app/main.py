"""FastAPI application entrypoint for Creator Bloom."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.health import health_check
from app.api.v1.router import api_router
from app.core.config import get_settings


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "Backend API for Creator Bloom – AI UGC Prompt Studio. "
            "Generates structured text prompts for external AI video tools, "
            "captions, hashtags, and reach-optimization suggestions."
        ),
        docs_url="/docs",
        redoc_url="/redoc",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(api_router, prefix=settings.API_V1_PREFIX)
    application.add_api_route(
        "/health",
        health_check,
        methods=["GET"],
        tags=["Health"],
        summary="Root health check alias",
    )

    return application


app = create_app()
