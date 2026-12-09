"""Google Gemini AI provider adapter using the official `google-genai` Interactions API."""

import asyncio
import base64
import json
import logging
import time
from typing import Any, Awaitable, Callable, Dict, Optional

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from google.genai._gaos.lib import compat_errors as gaos_errors

from app.providers.ai_base import (
    AIProvider,
    AIProviderAuthError,
    AIProviderError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderResult,
    AIProviderTimeoutError,
    AIProviderValidationError,
    TokenUsage,
)

logger = logging.getLogger(__name__)

InteractionsCreateCallable = Callable[..., Awaitable[Any]]


def _redact_secret(text: str, secret: str) -> str:
    """Ensure API key material never leaks into logs or error responses."""
    if not secret:
        return text
    return text.replace(secret, "[REDACTED]")


def _extract_output_text(interaction: Any) -> str:
    """Read text output from a Gemini Interaction object."""
    output_text = getattr(interaction, "output_text", None)
    if isinstance(output_text, str) and output_text.strip():
        return output_text.strip()

    steps = getattr(interaction, "steps", None)
    if isinstance(steps, list):
        for step in reversed(steps):
            content = getattr(step, "content", None)
            if isinstance(content, list):
                text_parts = [
                    getattr(part, "text", "")
                    for part in content
                    if getattr(part, "type", None) == "text"
                    and isinstance(getattr(part, "text", None), str)
                ]
                joined = "".join(text_parts).strip()
                if joined:
                    return joined
    return ""


def _extract_token_usage(interaction: Any) -> TokenUsage:
    """Extract normalized token usage counters from a Gemini Interaction."""
    usage = getattr(interaction, "usage", None)
    if usage is None:
        return TokenUsage()

    return TokenUsage(
        input_tokens=int(getattr(usage, "total_input_tokens", 0) or 0),
        output_tokens=int(getattr(usage, "total_output_tokens", 0) or 0),
        thought_tokens=int(getattr(usage, "total_thought_tokens", 0) or 0),
        cached_tokens=int(getattr(usage, "total_cached_tokens", 0) or 0),
        total_tokens=int(getattr(usage, "total_tokens", 0) or 0),
    )


class GeminiProvider(AIProvider):
    """Gemini adapter implementing structured text generation and multimodal image analysis."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-3.5-flash-lite",
        vision_model: Optional[str] = None,
        max_output_tokens: int = 8192,
        timeout_seconds: float = 120.0,
        interactions_create_fn: Optional[InteractionsCreateCallable] = None,
    ) -> None:
        cleaned_key = api_key.strip()
        if not cleaned_key:
            raise AIProviderNotConfiguredError(
                "Gemini API key is not configured. Set AI_API_KEY in backend/.env."
            )

        self._api_key = cleaned_key
        self._model = model.strip() or "gemini-3.5-flash-lite"
        self._vision_model = (vision_model or "").strip() or self._model
        self._max_output_tokens = max_output_tokens
        self._timeout_seconds = timeout_seconds
        self._interactions_create_fn = interactions_create_fn
        self._client: Optional[genai.Client] = None

    @property
    def provider_name(self) -> str:
        return "gemini"

    @property
    def default_model(self) -> str:
        return self._model

    @property
    def supports_vision(self) -> bool:
        return True

    def _get_create_fn(self) -> InteractionsCreateCallable:
        if self._interactions_create_fn is not None:
            return self._interactions_create_fn
        if self._client is None:
            timeout_ms = max(int(self._timeout_seconds * 1000), 1000)
            self._client = genai.Client(
                api_key=self._api_key,
                http_options=genai_types.HttpOptions(timeout=timeout_ms),
            )
        return self._client.aio.interactions.create

    def _map_status_error(
        self,
        *,
        status_code: Optional[int],
        raw_message: str,
        model: str,
        mode: str,
        duration_ms: int,
        exc_type: str,
    ) -> AIProviderError:
        safe_msg = _redact_secret(raw_message, self._api_key)
        logger.warning(
            "Gemini API error model=%s mode=%s duration_ms=%d status_code=%s exc_type=%s",
            model,
            mode,
            duration_ms,
            status_code,
            exc_type,
        )
        if status_code == 429:
            return AIProviderRateLimitError(
                "Gemini rate limit reached. Free-tier quotas are limited; please wait and retry."
            )
        if status_code in (401, 403):
            return AIProviderAuthError(
                "Gemini API authentication failed. Verify AI_API_KEY in backend/.env."
            )
        if status_code in (408, 504):
            return AIProviderTimeoutError(
                "Gemini API timed out while processing the request."
            )
        if status_code in (400, 422):
            return AIProviderValidationError(
                f"Gemini rejected the request parameters: {safe_msg}"
            )
        if status_code == 503:
            return AIProviderError(
                "Configured Gemini model is currently experiencing high demand (503). "
                "Please retry shortly or select gemini-3.5-flash-lite.",
                status_code=503,
            )
        return AIProviderError(
            "Gemini API request failed. Please try again shortly.",
            status_code=502,
        )

    async def _invoke_interaction(
        self,
        *,
        model: str,
        system_instruction: str,
        user_input: Any,
        response_schema: Dict[str, Any],
        options: Optional[Dict[str, Any]] = None,
    ) -> AIProviderResult:
        opts = options or {}
        max_tokens = int(opts.get("max_output_tokens") or self._max_output_tokens)
        timeout = float(opts.get("timeout_seconds") or self._timeout_seconds)
        mode = str(opts.get("generation_mode") or "unknown")

        create_fn = self._get_create_fn()
        started_at = time.perf_counter()
        wait_for_timeout = timeout + min(5.0, max(0.05, timeout * 0.1))

        try:
            interaction = await asyncio.wait_for(
                create_fn(
                    model=model,
                    system_instruction=system_instruction,
                    input=user_input,
                    response_format={
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": response_schema,
                    },
                    generation_config={"max_output_tokens": max_tokens},
                    store=False,
                    timeout=timeout,
                ),
                timeout=wait_for_timeout,
            )
        except asyncio.TimeoutError as exc:
            duration_ms = round((time.perf_counter() - started_at) * 1000)
            logger.warning(
                "Gemini API request timed out model=%s mode=%s duration_ms=%d timeout_s=%.1f exc_type=%s",
                model,
                mode,
                duration_ms,
                timeout,
                type(exc).__name__,
            )
            raise AIProviderTimeoutError(
                "AI prompt generation timed out. Please retry with a shorter brief or select gemini-3.5-flash-lite."
            ) from exc
        except (gaos_errors.APITimeoutError, httpx.TimeoutException) as exc:
            duration_ms = round((time.perf_counter() - started_at) * 1000)
            cause_type = type(exc.__cause__).__name__ if exc.__cause__ else "None"
            logger.warning(
                "Gemini HTTP/SDK timeout model=%s mode=%s duration_ms=%d timeout_s=%.1f exc_type=%s cause_type=%s",
                model,
                mode,
                duration_ms,
                timeout,
                type(exc).__name__,
                cause_type,
            )
            raise AIProviderTimeoutError(
                "AI prompt generation timed out waiting for Gemini. Please retry or select gemini-3.5-flash-lite."
            ) from exc
        except genai_errors.ContinuationInterruptedError as exc:
            duration_ms = round((time.perf_counter() - started_at) * 1000)
            cause = exc.__cause__
            cause_type = type(cause).__name__ if cause else "None"
            logger.warning(
                "Gemini continuation interrupted model=%s mode=%s duration_ms=%d timeout_s=%.1f exc_type=%s cause_type=%s",
                model,
                mode,
                duration_ms,
                timeout,
                type(exc).__name__,
                cause_type,
            )
            if isinstance(cause, (TimeoutError, asyncio.TimeoutError, gaos_errors.APITimeoutError, httpx.TimeoutException)) or "timeout" in cause_type.lower():
                raise AIProviderTimeoutError(
                    "AI prompt generation timed out before completion. Please retry or select gemini-3.5-flash-lite."
                ) from exc
            if isinstance(cause, gaos_errors.APIStatusError):
                raise self._map_status_error(
                    status_code=getattr(cause, "status_code", None),
                    raw_message=str(cause),
                    model=model,
                    mode=mode,
                    duration_ms=duration_ms,
                    exc_type=cause_type,
                ) from exc
            raise AIProviderError(
                "Gemini response was interrupted before completion. Please retry shortly.",
                status_code=502,
            ) from exc
        except gaos_errors.APIError as exc:
            duration_ms = round((time.perf_counter() - started_at) * 1000)
            status_code = getattr(exc, "status_code", None)
            if status_code is not None:
                raise self._map_status_error(
                    status_code=status_code,
                    raw_message=str(getattr(exc, "message", "") or str(exc)),
                    model=model,
                    mode=mode,
                    duration_ms=duration_ms,
                    exc_type=type(exc).__name__,
                ) from exc
            cause_type = type(exc.__cause__).__name__ if exc.__cause__ else "None"
            logger.warning(
                "Gemini connection error model=%s mode=%s duration_ms=%d exc_type=%s cause_type=%s",
                model,
                mode,
                duration_ms,
                type(exc).__name__,
                cause_type,
            )
            raise AIProviderError(
                "Network connection error communicating with Gemini API. Please retry shortly.",
                status_code=502,
            ) from exc
        except genai_errors.APIError as exc:
            duration_ms = round((time.perf_counter() - started_at) * 1000)
            raise self._map_status_error(
                status_code=getattr(exc, "code", None),
                raw_message=str(getattr(exc, "message", "") or str(exc)),
                model=model,
                mode=mode,
                duration_ms=duration_ms,
                exc_type=type(exc).__name__,
            ) from exc
        except Exception as exc:
            duration_ms = round((time.perf_counter() - started_at) * 1000)
            exc_type = type(exc).__name__
            cause_type = type(exc.__cause__).__name__ if exc.__cause__ else "None"
            if "timeout" in exc_type.lower() or "timed out" in str(exc).lower():
                logger.warning(
                    "Gemini timeout fallback model=%s mode=%s duration_ms=%d exc_type=%s cause_type=%s",
                    model,
                    mode,
                    duration_ms,
                    exc_type,
                    cause_type,
                )
                raise AIProviderTimeoutError(
                    "AI prompt generation timed out. Please retry shortly."
                ) from exc
            logger.warning(
                "Unexpected Gemini provider error model=%s mode=%s duration_ms=%d exc_type=%s cause_type=%s",
                model,
                mode,
                duration_ms,
                exc_type,
                cause_type,
            )
            raise AIProviderError(
                "Unexpected error communicating with the AI provider.",
                status_code=502,
            ) from exc

        duration_ms = round((time.perf_counter() - started_at) * 1000)
        usage = _extract_token_usage(interaction)

        status_val = getattr(interaction, "status", None)
        if status_val == "failed":
            logger.warning(
                "Gemini interaction returned failed status model=%s mode=%s duration_ms=%d",
                model,
                mode,
                duration_ms,
            )
            raise AIProviderError("Gemini failed to complete prompt generation.", status_code=502)
        if status_val == "incomplete":
            logger.warning(
                "Gemini interaction truncated model=%s mode=%s duration_ms=%d output_tokens=%d thought_tokens=%d",
                model,
                mode,
                duration_ms,
                usage.output_tokens,
                usage.thought_tokens,
            )
            raise AIProviderValidationError(
                "AI response was truncated before completion (status=incomplete). "
                "Try a more focused brief or single output mode."
            )

        logger.info(
            "Gemini interaction succeeded model=%s mode=%s duration_ms=%d input_tokens=%d output_tokens=%d thought_tokens=%d",
            model,
            mode,
            duration_ms,
            usage.input_tokens,
            usage.output_tokens,
            usage.thought_tokens,
        )

        raw_text = _extract_output_text(interaction)
        if not raw_text:
            raise AIProviderValidationError("AI provider returned an empty response.")

        try:
            parsed = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            raise AIProviderValidationError(
                "AI provider returned invalid JSON output."
            ) from exc

        if not isinstance(parsed, dict):
            raise AIProviderValidationError(
                "AI provider returned a JSON value that is not an object."
            )

        return AIProviderResult(
            data=parsed,
            usage=usage,
            provider_name=self.provider_name,
            model_name=model,
        )

    async def generate_structured_text(
        self,
        *,
        system_instruction: str,
        user_prompt: str,
        response_schema: Dict[str, Any],
        options: Optional[Dict[str, Any]] = None,
    ) -> AIProviderResult:
        opts = options or {}
        model = str(opts.get("model") or self._model).strip() or self._model
        return await self._invoke_interaction(
            model=model,
            system_instruction=system_instruction,
            user_input=user_prompt,
            response_schema=response_schema,
            options=opts,
        )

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
        opts = options or {}
        model = str(opts.get("model") or self._vision_model).strip() or self._vision_model
        encoded = base64.b64encode(image_bytes).decode("ascii")

        multimodal_input = [
            {"type": "text", "text": user_prompt},
            {"type": "image", "data": encoded, "mime_type": mime_type},
        ]
        return await self._invoke_interaction(
            model=model,
            system_instruction=system_instruction,
            user_input=multimodal_input,
            response_schema=response_schema,
            options=opts,
        )
