"""Prompt Studio orchestration service coordinating validation, templates, and AI providers."""

import io
import math
import re
from typing import Dict, List, Sequence, Tuple

from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import ValidationError

from app.providers.ai_base import (
    AIProvider,
    AIProviderError,
    AIProviderValidationError,
    TokenUsage,
)
from app.schemas.studio import (
    GeneratedUGCPack,
    PromptGenerationRequest,
    ReferenceImageAnalysis,
    StudioGenerationResult,
    TokenUsageSchema,
    VideoPromptScene,
)
from app.services.prompt_templates import (
    build_image_analysis_prompts,
    build_ugc_generation_prompts,
    sanitize_schema_for_gemini,
)

MAX_REFERENCE_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MiB (matches Supabase bucket limit)
MAX_IMAGE_DIMENSION_PX = 1024
ALLOWED_IMAGE_MIME_TYPES = ("image/jpeg", "image/png", "image/webp")

_MMSS_RANGE_RE = re.compile(
    r"^\s*(\d+):(\d{1,2})\s*(?:-|–|—|to)\s*(\d+):(\d{1,2})\s*$",
    re.IGNORECASE,
)
_SEC_RANGE_RE = re.compile(
    r"^\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)?\s*(?:-|–|—|to)\s*"
    r"(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)?\s*$",
    re.IGNORECASE,
)


def _format_sec(value: float) -> str:
    if abs(value - round(value)) <= 1e-6:
        return str(int(round(value)))
    return f"{value:.1f}".rstrip("0").rstrip(".")


def parse_duration_range(duration_hint: str) -> Tuple[float, float]:
    """Parse a scene's `duration_hint` (e.g. `0s-8s`, `8-16s`, `0:00-0:08`) into `(start, end)`."""
    text = (duration_hint or "").strip()
    mmss_match = _MMSS_RANGE_RE.match(text)
    if mmss_match:
        m1, s1, m2, s2 = (int(group) for group in mmss_match.groups())
        start = float(m1 * 60 + s1)
        end = float(m2 * 60 + s2)
    else:
        sec_match = _SEC_RANGE_RE.match(text)
        if not sec_match:
            raise AIProviderValidationError(
                f"Scene duration_hint '{duration_hint}' is not a valid timestamp range (expected e.g. '0s-8s')."
            )
        start = float(sec_match.group(1))
        end = float(sec_match.group(2))

    if start < 0 or end <= start:
        raise AIProviderValidationError(
            f"Scene duration_hint '{duration_hint}' has invalid bounds."
        )
    return start, end


def validate_video_scene_timings(
    scenes: Sequence[VideoPromptScene],
    expected_duration_seconds: int,
) -> List[VideoPromptScene]:
    """Enforce contiguous scene timings from `0s` to `expected_duration_seconds` without gaps or overlaps."""
    if not scenes:
        raise AIProviderValidationError("Video prompts cannot be empty for video output modes.")

    normalized_scenes: List[VideoPromptScene] = []
    expected_cursor = 0.0

    for idx, scene in enumerate(scenes, start=1):
        if scene.scene_number != idx:
            raise AIProviderValidationError(
                f"Video scenes must be sequentially numbered (expected scene {idx}, got {scene.scene_number})."
            )
        start, end = parse_duration_range(scene.duration_hint)
        if idx == 1 and abs(start) > 1e-6:
            raise AIProviderValidationError(
                f"First video scene must start at 0s (got '{scene.duration_hint}')."
            )
        if abs(start - expected_cursor) > 1e-6:
            raise AIProviderValidationError(
                f"Video scene {idx} timestamp '{scene.duration_hint}' does not continue smoothly from {expected_cursor:g}s."
            )
        if expected_duration_seconds > 12 and (end - start) > 10.0 + 1e-6:
            raise AIProviderValidationError(
                f"Video scene {idx} spans {end - start:g}s, exceeding the 10s per-clip limit for dynamic pacing."
            )
        expected_cursor = end
        normalized_scenes.append(
            scene.model_copy(
                update={"duration_hint": f"{_format_sec(start)}s-{_format_sec(end)}s"}
            )
        )

    if abs(expected_cursor - float(expected_duration_seconds)) > 1e-6:
        raise AIProviderValidationError(
            f"Video scenes end at {expected_cursor:g}s instead of the requested {expected_duration_seconds}s."
        )

    if expected_duration_seconds > 12:
        min_scenes = max(2, math.ceil(expected_duration_seconds / 10))
        if len(normalized_scenes) < min_scenes:
            raise AIProviderValidationError(
                f"Expected at least {min_scenes} scenes for a {expected_duration_seconds}s video."
            )

    return normalized_scenes


def validate_reference_image(image_bytes: bytes, mime_type: str) -> str:
    """Validate uploaded image size, MIME type, and file magic bytes."""
    normalized_mime = mime_type.strip().lower()
    if normalized_mime == "image/jpg":
        normalized_mime = "image/jpeg"

    if normalized_mime not in ALLOWED_IMAGE_MIME_TYPES:
        raise ValueError(
            "Unsupported image format. Please upload a JPEG, PNG, or WebP image."
        )

    if not image_bytes:
        raise ValueError("Uploaded image file is empty.")

    if len(image_bytes) > MAX_REFERENCE_IMAGE_BYTES:
        raise ValueError("Reference image must be 5 MB or smaller.")

    if normalized_mime == "image/jpeg" and not image_bytes.startswith(b"\xff\xd8\xff"):
        raise ValueError("File bytes do not match a valid JPEG image.")
    if normalized_mime == "image/png" and not image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("File bytes do not match a valid PNG image.")
    if normalized_mime == "image/webp" and (
        len(image_bytes) < 12 or image_bytes[:4] != b"RIFF" or image_bytes[8:12] != b"WEBP"
    ):
        raise ValueError("File bytes do not match a valid WebP image.")

    return normalized_mime


def sanitize_and_resize_reference_image(
    image_bytes: bytes,
    mime_type: str,
    *,
    max_dimension: int = MAX_IMAGE_DIMENSION_PX,
) -> Tuple[bytes, str, str]:
    """Decode, strip EXIF/metadata, and downscale oversized reference images safely.

    Returns `(sanitized_bytes, normalized_mime, file_extension)`.
    """
    normalized_mime = validate_reference_image(image_bytes, mime_type)

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.load()
            clean_img = ImageOps.exif_transpose(img)
            if max(clean_img.size) > max_dimension:
                clean_img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

            output_buffer = io.BytesIO()
            if normalized_mime == "image/jpeg":
                if clean_img.mode not in ("RGB", "L"):
                    clean_img = clean_img.convert("RGB")
                clean_img.save(output_buffer, format="JPEG", quality=88, optimize=True)
                ext = "jpg"
            elif normalized_mime == "image/png":
                if clean_img.mode not in ("RGB", "RGBA", "L", "LA"):
                    clean_img = clean_img.convert("RGBA")
                clean_img.save(output_buffer, format="PNG", optimize=True)
                ext = "png"
            else:
                if clean_img.mode not in ("RGB", "RGBA"):
                    clean_img = clean_img.convert("RGBA")
                clean_img.save(output_buffer, format="WEBP", quality=88)
                ext = "webp"
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise ValueError("Uploaded file could not be decoded as a valid image.") from exc

    sanitized_bytes = output_buffer.getvalue()
    if len(sanitized_bytes) > MAX_REFERENCE_IMAGE_BYTES:
        raise ValueError("Processed reference image exceeds the 5 MB limit.")

    return sanitized_bytes, normalized_mime, ext


def _to_usage_schema(usage: TokenUsage) -> TokenUsageSchema:
    return TokenUsageSchema(
        input_tokens=usage.input_tokens,
        output_tokens=usage.output_tokens,
        thought_tokens=usage.thought_tokens,
        cached_tokens=usage.cached_tokens,
        total_tokens=usage.total_tokens,
    )


class PromptStudioEngine:
    """Provider-agnostic service executing prompt generation and image analysis."""

    def __init__(
        self,
        *,
        provider: AIProvider,
        max_output_tokens: int = 8192,
        timeout_seconds: float = 120.0,
    ) -> None:
        self._provider = provider
        self._max_output_tokens = max_output_tokens
        self._timeout_seconds = timeout_seconds

    async def generate_ugc_pack(
        self,
        brief: PromptGenerationRequest,
        *,
        model_override: str | None = None,
    ) -> StudioGenerationResult:
        """Generate and strictly validate a text-only UGC prompt & optimizer package."""
        system_instruction, user_prompt = build_ugc_generation_prompts(brief)
        schema: Dict[str, object] = sanitize_schema_for_gemini(
            GeneratedUGCPack.model_json_schema()
        )

        options: Dict[str, object] = {
            "max_output_tokens": self._max_output_tokens,
            "timeout_seconds": self._timeout_seconds,
            "generation_mode": f"{brief.output_mode}:{brief.video_generation_mode}",
        }
        if model_override and model_override.strip():
            options["model"] = model_override.strip()

        result = await self._provider.generate_structured_text(
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            response_schema=schema,
            options=options,
        )

        try:
            validated_output = GeneratedUGCPack.model_validate(result.data)
        except ValidationError as exc:
            raise AIProviderValidationError(
                f"AI provider output failed schema validation: {exc.errors()[0].get('msg', 'invalid payload')}"
            ) from exc

        if brief.output_mode in ("image_prompt", "full_ugc_bundle") and not validated_output.image_prompts:
            raise AIProviderValidationError(
                "AI provider omitted required image prompts for the selected output mode."
            )
        if brief.output_mode in ("video_prompt", "full_ugc_bundle"):
            if not validated_output.video_prompts:
                raise AIProviderValidationError(
                    "AI provider omitted required video prompts for the selected output mode."
                )
            validated_scenes = validate_video_scene_timings(
                validated_output.video_prompts,
                brief.duration_seconds,
            )
            validated_output = validated_output.model_copy(
                update={"video_prompts": validated_scenes}
            )

        return StudioGenerationResult(
            output=validated_output,
            provider_name=result.provider_name or self._provider.provider_name,
            model_name=result.model_name or self._provider.default_model,
            token_usage=_to_usage_schema(result.usage),
        )

    async def analyze_reference_image(
        self,
        *,
        image_bytes: bytes,
        mime_type: str,
        product_category: str = "",
        notes: str = "",
        model_override: str | None = None,
    ) -> Tuple[ReferenceImageAnalysis, TokenUsageSchema, str, str]:
        """Validate a reference image and extract factual visual descriptors."""
        if not self._provider.supports_vision:
            raise AIProviderError(
                f"Configured AI provider '{self._provider.provider_name}' does not support image analysis.",
                status_code=501,
            )

        normalized_mime = validate_reference_image(image_bytes, mime_type)
        system_instruction, user_prompt = build_image_analysis_prompts(
            product_category=product_category,
            notes=notes,
        )
        schema: Dict[str, object] = sanitize_schema_for_gemini(
            ReferenceImageAnalysis.model_json_schema()
        )

        options: Dict[str, object] = {
            "max_output_tokens": min(1536, self._max_output_tokens),
            "timeout_seconds": self._timeout_seconds,
            "generation_mode": "image_analysis",
        }
        if model_override and model_override.strip():
            options["model"] = model_override.strip()

        result = await self._provider.analyze_image(
            image_bytes=image_bytes,
            mime_type=normalized_mime,
            system_instruction=system_instruction,
            user_prompt=user_prompt,
            response_schema=schema,
            options=options,
        )

        try:
            analysis = ReferenceImageAnalysis.model_validate(result.data)
        except ValidationError as exc:
            raise AIProviderValidationError(
                f"AI image analysis failed schema validation: {exc.errors()[0].get('msg', 'invalid payload')}"
            ) from exc

        return (
            analysis,
            _to_usage_schema(result.usage),
            result.provider_name or self._provider.provider_name,
            result.model_name or self._provider.default_model,
        )
