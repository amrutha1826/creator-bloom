"""Modular AI provider factory resolving configured LLM adapters."""

from app.core.config import Settings
from app.providers.ai_base import AIProvider, AIProviderNotConfiguredError
from app.providers.gemini_provider import GeminiProvider

SUPPORTED_AI_PROVIDERS = ("gemini",)


def get_ai_provider(settings: Settings) -> AIProvider:
    """Instantiate the configured AIProvider adapter without fake fallbacks."""
    provider_key = settings.AI_PROVIDER.strip().lower()
    api_key = settings.AI_API_KEY.strip()

    if not provider_key:
        raise AIProviderNotConfiguredError(
            "AI_PROVIDER is not configured. Set AI_PROVIDER=gemini in backend/.env."
        )
    if not api_key:
        raise AIProviderNotConfiguredError(
            "AI_API_KEY is not configured. Add your provider API key to backend/.env."
        )

    if provider_key == "gemini":
        return GeminiProvider(
            api_key=api_key,
            model=settings.AI_MODEL.strip() or "gemini-3.5-flash-lite",
            vision_model=settings.effective_ai_vision_model,
            max_output_tokens=settings.AI_MAX_OUTPUT_TOKENS,
            timeout_seconds=settings.AI_REQUEST_TIMEOUT_SECONDS,
        )

    raise AIProviderNotConfiguredError(
        f"Unsupported AI_PROVIDER '{provider_key}'. Supported providers: {', '.join(SUPPORTED_AI_PROVIDERS)}."
    )
