"""Application settings loaded from environment variables."""

from functools import lru_cache
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration for the Creator Bloom API."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Creator Bloom API"
    APP_VERSION: str = "0.1.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    HOST: str = "127.0.0.1"
    PORT: int = 8000
    FRONTEND_URL: str = "http://localhost:5173"

    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Supabase PostgreSQL, Auth & Storage configuration (Phase 2+)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    DATABASE_URL: str = ""
    SUPABASE_GOOGLE_OAUTH_ENABLED: bool = False
    SUPABASE_STORAGE_BUCKET: str = "reference-images"

    # Modular AI Provider settings (Phase 3+: Gemini initial provider)
    AI_PROVIDER: str = "gemini"
    AI_API_KEY: str = ""
    AI_MODEL: str = "gemini-3.5-flash-lite"
    AI_VISION_MODEL: str = ""
    AI_MAX_OUTPUT_TOKENS: int = Field(default=8192, ge=256, le=16384)
    AI_REQUEST_TIMEOUT_SECONDS: float = Field(default=120.0, ge=5.0, le=180.0)
    STUDIO_RATE_LIMIT_PER_MINUTE: int = Field(default=10, ge=1, le=120)

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> List[str]:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        if isinstance(value, list):
            return [str(origin).strip() for origin in value if str(origin).strip()]
        return ["http://localhost:5173", "http://127.0.0.1:5173"]

    @property
    def effective_ai_vision_model(self) -> str:
        """Return explicit vision model override or fall back to AI_MODEL."""
        return self.AI_VISION_MODEL.strip() or self.AI_MODEL.strip()


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
