"""Abstract contract and shared types for modular text-only AI providers.

Creator Bloom strictly generates text outputs (prompts for external AI image and video
tools, dialogue scripts, captions, hashtags, and reach-optimization suggestions) and
never generates image, video, or audio binaries.
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, Optional


@dataclass(frozen=True)
class TokenUsage:
    """Normalized token accounting returned by an AI provider call."""

    input_tokens: int = 0
    output_tokens: int = 0
    thought_tokens: int = 0
    cached_tokens: int = 0
    total_tokens: int = 0

    def to_dict(self) -> Dict[str, int]:
        return {
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "thought_tokens": self.thought_tokens,
            "cached_tokens": self.cached_tokens,
            "total_tokens": self.total_tokens,
        }


@dataclass(frozen=True)
class AIProviderResult:
    """Structured JSON payload and telemetry returned by an AI provider."""

    data: Dict[str, Any]
    usage: TokenUsage = field(default_factory=TokenUsage)
    provider_name: str = ""
    model_name: str = ""


class AIProviderError(Exception):
    """Base error raised by AI provider adapters."""

    def __init__(self, message: str, *, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class AIProviderNotConfiguredError(AIProviderError):
    """Raised when AI_PROVIDER or AI_API_KEY is missing or unsupported."""

    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=503)


class AIProviderRateLimitError(AIProviderError):
    """Raised when the upstream AI provider returns a 429 rate-limit response."""

    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=429)


class AIProviderTimeoutError(AIProviderError):
    """Raised when the upstream AI provider call times out."""

    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=504)


class AIProviderAuthError(AIProviderError):
    """Raised when the upstream AI provider rejects credentials."""

    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=502)


class AIProviderValidationError(AIProviderError):
    """Raised when upstream AI output is empty, non-JSON, or violates the schema."""

    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=502)


class AIProvider(ABC):
    """Base interface that all swappable AI provider adapters must implement."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Return the identifier of the configured AI provider."""

    @property
    @abstractmethod
    def default_model(self) -> str:
        """Return the default model identifier for text generation."""

    @property
    @abstractmethod
    def supports_vision(self) -> bool:
        """Return whether this provider adapter supports image analysis."""

    @abstractmethod
    async def generate_structured_text(
        self,
        *,
        system_instruction: str,
        user_prompt: str,
        response_schema: Dict[str, Any],
        options: Optional[Dict[str, Any]] = None,
    ) -> AIProviderResult:
        """Generate structured JSON text output conforming to `response_schema`."""

    @abstractmethod
    async def analyze_image(
        self,
        *,
        image_bytes: bytes,
        mime_type: str,
        system_instruction: str,
        user_prompt: str,
        response_schema: Dict[str, Any],
        options: Optional[Dict[str, Any]] = None,
    ) -> AIProviderResult:
        """Analyze an image and return factual structured JSON text descriptors."""
