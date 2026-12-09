"""Unit tests for Step 2: modular AI provider, Gemini adapter, rate limiter, and template engine."""

import asyncio
import json
import logging
from types import SimpleNamespace
from typing import Any, Dict, List

import httpx
import pytest
from google.genai import errors as genai_errors
from google.genai._gaos.lib import compat_errors as gaos_errors

from app.core.config import Settings
from app.core.rate_limit import RateLimitExceededError, SlidingWindowRateLimiter
from app.providers.ai_base import (
    AIProviderAuthError,
    AIProviderError,
    AIProviderNotConfiguredError,
    AIProviderRateLimitError,
    AIProviderTimeoutError,
    AIProviderValidationError,
)
from app.providers.factory import get_ai_provider
from app.providers.gemini_provider import GeminiProvider
from app.schemas.studio import (
    GeneratedUGCPack,
    PromptGenerationRequest,
    ReferenceImageAnalysis,
)
from app.services.prompt_engine import (
    MAX_REFERENCE_IMAGE_BYTES,
    PromptStudioEngine,
    parse_duration_range,
    validate_reference_image,
    validate_video_scene_timings,
)
from app.services.prompt_templates import (
    UNSUPPORTED_GEMINI_SCHEMA_KEYWORDS,
    build_ugc_generation_prompts,
    plan_video_scene_schedule,
    sanitize_schema_for_gemini,
)


def _sample_platform_pack(platform: str) -> Dict[str, Any]:
    return {
        "platform": platform,
        "hooks": [
            "Stop scrolling if your desk setup feels cluttered.",
            "Here is what changed my evening lighting routine.",
        ],
        "caption_variations": [
            {
                "style_label": "Storytelling",
                "caption_text": "Tested this compact desk lamp across late-night edits.",
                "cta_line": "Save this setup checklist for later.",
            },
            {
                "style_label": "Direct Benefit",
                "caption_text": "Warm glare-free light in one minimalist footprint.",
                "cta_line": "Comment LAMP for product specs.",
            },
        ],
        "seo_keywords": ["minimalist desk lamp", "creator workspace", "warm lighting"],
        "hashtags": ["#desksetup", "#ugcproduct", "#creatorsetup"],
        "ctas": ["Save for your workspace upgrade", "Comment LAMP for details"],
        "pinned_comments": ["Which color temperature do you edit in?"],
        "cover_titles": ["Glare-Free Desk Upgrade", "Late-Night Setup Fix"],
        "reach_optimization_notes": [
            "Lead with a 2-second visual contrast between dim room and warm lamp glow.",
            "Keep on-screen captions inside the center safe zone away from UI overlays.",
        ],
    }


def _sample_ugc_pack_payload(
    *,
    video_generation_mode: str = "text_to_video",
    include_images: bool = True,
    include_videos: bool = True,
    language: str = "en",
    duration_seconds: int = 15,
) -> Dict[str, Any]:
    schedule = plan_video_scene_schedule(duration_seconds)
    return {
        "text_only_notice": "Text prompts and social copy only. No media files generated.",
        "video_generation_mode": video_generation_mode,
        "target_tool": "Kling",
        "image_prompts": (
            [
                {
                    "scene_label": "Hero Desk Close-Up",
                    "prompt_text": "Warm beige studio desk, matte brushed aluminum desk lamp casting soft amber pool of light, 35mm editorial photo, realistic textures.",
                    "negative_prompt_text": "harsh neon flash, distorted text, cluttered wires",
                    "camera_and_lighting_notes": "35mm lens, soft golden-hour window key light.",
                    "aspect_ratio": "9:16",
                }
            ]
            if include_images
            else []
        ),
        "video_prompts": (
            [
                {
                    "scene_number": scene_num,
                    "duration_hint": f"{start}s-{end}s",
                    "shot_type": "Handheld close-up" if scene_num == 1 else "Medium creator shot",
                    "visual_prompt_text": (
                        f"Scene {scene_num}: Starting from the warm desk setup, creator demonstrates the matte desk lamp between {start}s and {end}s."
                    ),
                    "camera_movement": "Slow forward dolly-in" if scene_num == 1 else "Smooth subtle pan",
                    "subject_action_and_product_interaction": "Creator adjusts touch dimmer on lamp base.",
                    "motion_and_continuity_notes": "Maintain consistent lamp finish, warm glow, and desk framing.",
                }
                for scene_num, start, end in schedule
            ]
            if include_videos
            else []
        ),
        "dialogue_script": (
            {
                "language": language,
                "hook_line": "Si editas de noche, esta lampara cambia todo." if language == "es" else "If you edit late at night, look at this light shift.",
                "body_lines": [
                    "Sin reflejos en pantalla y con tono calido regulable." if language == "es" else "Zero screen glare with adjustable warm dimming."
                ],
                "cta_line": "Guarda este video para tu escritorio." if language == "es" else "Save this for your next desk refresh.",
                "on_screen_text_cues": ["0-3s: Warm glare-free light"],
                "delivery_and_pacing_notes": "Calm conversational pacing with natural pause before tap.",
                "english_reference_translation": (
                    "If you edit at night, this lamp changes everything. Zero screen glare with adjustable warm tone. Save this for your desk."
                    if language != "en"
                    else None
                ),
            }
            if include_videos
            else None
        ),
        "caption_reach_optimizer": {
            "instagram_reels": _sample_platform_pack("instagram_reels"),
            "youtube_shorts": _sample_platform_pack("youtube_shorts"),
            "tiktok": _sample_platform_pack("tiktok"),
            "facebook_reels": _sample_platform_pack("facebook_reels"),
            "disclaimer": "Suggestions reflect structural platform best practices only and do not cite live trends or guarantee reach.",
        },
    }


def _fake_interaction(payload: Dict[str, Any]) -> SimpleNamespace:
    return SimpleNamespace(
        status="completed",
        output_text=json.dumps(payload),
        usage=SimpleNamespace(
            total_input_tokens=320,
            total_output_tokens=740,
            total_thought_tokens=50,
            total_cached_tokens=0,
            total_tokens=1110,
        ),
    )


def test_factory_requires_api_key_and_selects_gemini() -> None:
    missing_key = Settings(_env_file=None, AI_PROVIDER="gemini", AI_API_KEY="")
    with pytest.raises(AIProviderNotConfiguredError):
        get_ai_provider(missing_key)

    unsupported = Settings(_env_file=None, AI_PROVIDER="unknown_llm", AI_API_KEY="abc")
    with pytest.raises(AIProviderNotConfiguredError):
        get_ai_provider(unsupported)

    valid = Settings(
        _env_file=None,
        AI_PROVIDER="gemini",
        AI_API_KEY="fake-secret-key",
        AI_MODEL="gemini-3.8-flash",
    )
    provider = get_ai_provider(valid)
    assert provider.provider_name == "gemini"
    assert provider.default_model == "gemini-3.8-flash"
    assert provider.supports_vision is True


def test_gemini_provider_structured_text_and_usage() -> None:
    recorded_calls: List[Dict[str, Any]] = []
    expected = _sample_ugc_pack_payload()

    async def fake_create(**kwargs: Any) -> SimpleNamespace:
        recorded_calls.append(kwargs)
        return _fake_interaction(expected)

    provider = GeminiProvider(
        api_key="super-secret-gemini-key",
        model="gemini-3.8-flash",
        interactions_create_fn=fake_create,
    )

    result = asyncio.run(
        provider.generate_structured_text(
            system_instruction="Text only",
            user_prompt="Generate prompts",
            response_schema={"type": "object"},
        )
    )

    assert result.provider_name == "gemini"
    assert result.model_name == "gemini-3.8-flash"
    assert result.usage.input_tokens == 320
    assert result.usage.output_tokens == 740
    assert result.usage.total_tokens == 1110
    assert len(recorded_calls) == 1
    assert recorded_calls[0]["store"] is False
    assert recorded_calls[0]["response_format"]["mime_type"] == "application/json"


def test_gemini_provider_error_mapping_and_secret_redaction() -> None:
    secret = "AIzaTestSecretNeverLeak12345"

    async def fail_429(**_kwargs: Any) -> None:
        raise genai_errors.APIError(429, {"error": {"message": f"Quota exceeded for {secret}"}})

    async def fail_401(**_kwargs: Any) -> None:
        raise genai_errors.APIError(401, {"error": {"message": f"Bad key {secret}"}})

    async def fail_timeout(**_kwargs: Any) -> None:
        raise asyncio.TimeoutError()

    async def bad_json(**_kwargs: Any) -> SimpleNamespace:
        return SimpleNamespace(status="completed", output_text="{not valid json", usage=None)

    p429 = GeminiProvider(api_key=secret, interactions_create_fn=fail_429)
    with pytest.raises(AIProviderRateLimitError) as exc_429:
        asyncio.run(p429.generate_structured_text(system_instruction="s", user_prompt="u", response_schema={}))
    assert secret not in str(exc_429.value)

    p401 = GeminiProvider(api_key=secret, interactions_create_fn=fail_401)
    with pytest.raises(AIProviderAuthError) as exc_401:
        asyncio.run(p401.generate_structured_text(system_instruction="s", user_prompt="u", response_schema={}))
    assert secret not in str(exc_401.value)

    ptimeout = GeminiProvider(api_key=secret, interactions_create_fn=fail_timeout)
    with pytest.raises(AIProviderTimeoutError):
        asyncio.run(ptimeout.generate_structured_text(system_instruction="s", user_prompt="u", response_schema={}))

    pjson = GeminiProvider(api_key=secret, interactions_create_fn=bad_json)
    with pytest.raises(AIProviderValidationError):
        asyncio.run(pjson.generate_structured_text(system_instruction="s", user_prompt="u", response_schema={}))


def test_prompt_engine_supports_image_to_video_multilingual_and_optimizer() -> None:
    recorded_inputs: List[Dict[str, Any]] = []
    expected = _sample_ugc_pack_payload(video_generation_mode="image_to_video", language="es")

    async def fake_create(**kwargs: Any) -> SimpleNamespace:
        recorded_inputs.append(kwargs)
        return _fake_interaction(expected)

    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.8-flash",
        interactions_create_fn=fake_create,
    )
    engine = PromptStudioEngine(provider=provider)

    brief = PromptGenerationRequest(
        product_name="Lumen Desk Lamp",
        product_category="Consumer Tech",
        brand_name="Atelier Mono",
        product_description="Cordless warm-dimming aluminum desk lamp with glare-free optics.",
        target_audience="Remote creatives and editors",
        output_mode="full_ugc_bundle",
        video_generation_mode="image_to_video",
        target_tool="Kling",
        aspect_ratio="9:16",
        duration_seconds=15,
        language="es",
        key_selling_points=["Stepless warm dimming", "USB-C 14-hour battery"],
        reference_analysis=ReferenceImageAnalysis(
            product_type="Desk Lamp",
            visual_summary="Matte sand-beige aluminum cylindrical lamp on wooden desk.",
            dominant_colors=["sand beige", "brushed silver"],
            materials_and_finish=["anodized aluminum"],
        ),
    )

    result = asyncio.run(engine.generate_ugc_pack(brief))
    assert result.output.video_generation_mode == "image_to_video"
    assert result.output.dialogue_script is not None
    assert result.output.dialogue_script.language == "es"
    assert result.output.dialogue_script.english_reference_translation is not None
    assert len(result.output.caption_reach_optimizer.instagram_reels.caption_variations) == 2
    assert len(result.output.caption_reach_optimizer.youtube_shorts.cover_titles) == 2
    assert len(result.output.caption_reach_optimizer.tiktok.seo_keywords) == 3
    assert len(result.output.caption_reach_optimizer.facebook_reels.pinned_comments) == 1
    assert "IMAGE-TO-VIDEO" in recorded_inputs[0]["input"]
    assert "Atelier Mono" in recorded_inputs[0]["input"]


def test_prompt_templates_reject_mode_mismatch_and_validate_images() -> None:
    # Mode mismatch: video_prompt requested, but provider returns empty video_prompts
    async def missing_videos(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(_sample_ugc_pack_payload(include_images=False, include_videos=False))

    provider = GeminiProvider(api_key="test-key", interactions_create_fn=missing_videos)
    engine = PromptStudioEngine(provider=provider)

    brief = PromptGenerationRequest(
        product_name="Matcha Whisk Set",
        product_category="Home & Kitchen",
        product_description="Handcrafted ceramic bowl and bamboo chasen whisk for ceremonial matcha.",
        output_mode="video_prompt",
        video_generation_mode="text_to_video",
        target_tool="Sora",
    )
    sys_msg, usr_msg = build_ugc_generation_prompts(brief)
    assert "TEXT OUTPUTS ONLY" in sys_msg
    assert "TEXT-TO-VIDEO" in usr_msg

    with pytest.raises(AIProviderValidationError):
        asyncio.run(engine.generate_ugc_pack(brief))

    # Image validation checks
    assert validate_reference_image(b"\xff\xd8\xff\xe0test", "image/jpg") == "image/jpeg"
    assert validate_reference_image(b"\x89PNG\r\n\x1a\nrest", "image/png") == "image/png"
    assert validate_reference_image(b"RIFF1234WEBPrest", "image/webp") == "image/webp"

    with pytest.raises(ValueError):
        validate_reference_image(b"not-a-jpeg", "image/jpeg")
    with pytest.raises(ValueError):
        validate_reference_image(b"<svg></svg>", "image/svg+xml")
    with pytest.raises(ValueError):
        validate_reference_image(b"\xff\xd8\xff" + b"a" * MAX_REFERENCE_IMAGE_BYTES, "image/jpeg")


def test_sliding_window_rate_limiter() -> None:
    now = [100.0]
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60.0, clock=lambda: now[0])

    limiter.check_and_consume("user-1")
    limiter.check_and_consume("user-1")
    limiter.check_and_consume("user-2")

    with pytest.raises(RateLimitExceededError) as exc:
        limiter.check_and_consume("user-1")
    assert exc.value.retry_after_seconds == 60

    now[0] = 161.0
    limiter.check_and_consume("user-1")


def test_gemini_schema_sanitization_and_incomplete_truncation() -> None:
    raw_schema = GeneratedUGCPack.model_json_schema()
    sanitized = sanitize_schema_for_gemini(raw_schema)

    def _collect_keys(node: Any) -> set[str]:
        keys: set[str] = set()
        if isinstance(node, dict):
            keys.update(node.keys())
            for value in node.values():
                keys.update(_collect_keys(value))
        elif isinstance(node, list):
            for item in node:
                keys.update(_collect_keys(item))
        return keys

    found_keys = _collect_keys(sanitized)
    assert not (found_keys & UNSUPPORTED_GEMINI_SCHEMA_KEYWORDS)
    # Supported structural keywords remain intact while FSM-heavy bounds are stripped
    assert "$defs" in sanitized
    assert "properties" in sanitized
    assert "minItems" not in found_keys
    assert "maxItems" not in found_keys
    assert "minimum" not in found_keys
    assert "maximum" not in found_keys

    # Pydantic validation on returned data still strictly enforces min_length
    invalid_payload = _sample_ugc_pack_payload()
    invalid_payload["image_prompts"][0]["prompt_text"] = "short"  # < 10 chars

    async def return_short(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(invalid_payload)

    engine = PromptStudioEngine(
        provider=GeminiProvider(api_key="test-key", interactions_create_fn=return_short)
    )
    brief = PromptGenerationRequest(
        product_name="Lumen Lamp",
        product_category="Consumer Tech",
        product_description="Cordless warm-dimming aluminum desk lamp with glare-free optics.",
        ai_consent_accepted=True,
    )
    with pytest.raises(AIProviderValidationError):
        asyncio.run(engine.generate_ugc_pack(brief))

    # Truncated Gemini status='incomplete' raises AIProviderValidationError
    async def return_incomplete(**_kwargs: Any) -> SimpleNamespace:
        return SimpleNamespace(status="incomplete", output_text='{"text_only_notice": "cut', usage=None)

    incomplete_provider = GeminiProvider(api_key="test-key", interactions_create_fn=return_incomplete)
    with pytest.raises(AIProviderValidationError) as exc_inc:
        asyncio.run(
            incomplete_provider.generate_structured_text(
                system_instruction="s",
                user_prompt="u",
                response_schema={},
            )
        )
    assert "truncated" in str(exc_inc.value).lower()


def test_timeout_defaults_gaos_errors_and_safe_diagnostic_logging(
    caplog: pytest.LogCaptureFixture,
) -> None:
    defaults = Settings(_env_file=None, AI_API_KEY="test-key")
    assert defaults.AI_MODEL == "gemini-3.5-flash-lite"
    assert defaults.AI_REQUEST_TIMEOUT_SECONDS == 120.0
    provider_default = get_ai_provider(defaults)
    assert isinstance(provider_default, GeminiProvider)
    assert provider_default.default_model == "gemini-3.5-flash-lite"

    secret = "AIzaTestSecretNeverLeak99999"
    sensitive_prompt = "TOP_SECRET_UNRELEASED_FORMULA_XYZ"

    # 1. SDK GAOS APITimeoutError -> 504 AIProviderTimeoutError
    async def fail_gaos_timeout(**_kwargs: Any) -> None:
        req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
        raise gaos_errors.APITimeoutError(request=req)

    p_gaos_timeout = GeminiProvider(api_key=secret, interactions_create_fn=fail_gaos_timeout)
    with caplog.at_level(logging.INFO):
        with pytest.raises(AIProviderTimeoutError) as exc_to:
            asyncio.run(
                p_gaos_timeout.generate_structured_text(
                    system_instruction="s",
                    user_prompt=sensitive_prompt,
                    response_schema={},
                    options={"generation_mode": "full_ugc_bundle:text_to_video"},
                )
            )
    assert exc_to.value.status_code == 504
    assert "model=gemini-3.5-flash-lite" in caplog.text
    assert "mode=full_ugc_bundle:text_to_video" in caplog.text
    assert "duration_ms=" in caplog.text
    assert "APITimeoutError" in caplog.text
    assert secret not in caplog.text
    assert sensitive_prompt not in caplog.text

    # 2. ContinuationInterruptedError wrapping TimeoutError -> 504 AIProviderTimeoutError
    async def fail_continuation_timeout(**_kwargs: Any) -> None:
        err = genai_errors.ContinuationInterruptedError.__new__(
            genai_errors.ContinuationInterruptedError
        )
        Exception.__init__(err, "interrupted after hop 1")
        err.__cause__ = TimeoutError("deadline exceeded")
        raise err

    p_cont = GeminiProvider(api_key=secret, interactions_create_fn=fail_continuation_timeout)
    with pytest.raises(AIProviderTimeoutError):
        asyncio.run(
            p_cont.generate_structured_text(
                system_instruction="s",
                user_prompt=sensitive_prompt,
                response_schema={},
            )
        )

    # 3. GAOS 400 BadRequestError -> AIProviderValidationError (502) with redacted key
    async def fail_gaos_400(**_kwargs: Any) -> None:
        req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
        resp = httpx.Response(400, request=req)
        raise gaos_errors.BadRequestError(
            f"Invalid schema for key {secret}",
            response=resp,
            body={"error": {"message": f"Invalid schema for key {secret}"}},
        )

    p_400 = GeminiProvider(api_key=secret, interactions_create_fn=fail_gaos_400)
    with pytest.raises(AIProviderValidationError) as exc_400:
        asyncio.run(p_400.generate_structured_text(system_instruction="s", user_prompt="u", response_schema={}))
    assert exc_400.value.status_code == 502
    assert "[REDACTED]" in str(exc_400.value)
    assert secret not in str(exc_400.value)

    # 4. GAOS 503 Service Unavailable -> 503 actionable error mentioning gemini-3.5-flash-lite
    async def fail_gaos_503(**_kwargs: Any) -> None:
        req = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
        resp = httpx.Response(503, request=req)
        raise gaos_errors.InternalServerError(
            "Model experiencing high demand",
            response=resp,
            body={"error": {"code": 503, "message": "high demand"}},
        )

    p_503 = GeminiProvider(api_key=secret, interactions_create_fn=fail_gaos_503)
    with pytest.raises(AIProviderError) as exc_503:
        asyncio.run(p_503.generate_structured_text(system_instruction="s", user_prompt="u", response_schema={}))
    assert exc_503.value.status_code == 503
    assert "gemini-3.5-flash-lite" in str(exc_503.value)

    # 5. asyncio.wait_for cancellation when coroutine stalls past timeout -> 504
    async def slow_hang(**_kwargs: Any) -> SimpleNamespace:
        await asyncio.sleep(0.3)
        return _fake_interaction(_sample_ugc_pack_payload())

    p_hang = GeminiProvider(
        api_key=secret,
        timeout_seconds=0.01,
        interactions_create_fn=slow_hang,
    )
    with pytest.raises(AIProviderTimeoutError):
        asyncio.run(
            p_hang.generate_structured_text(
                system_instruction="s",
                user_prompt=sensitive_prompt,
                response_schema={},
                options={"timeout_seconds": 0.01},
            )
        )
    assert sensitive_prompt not in caplog.text


def test_gemini_3_5_flash_lite_default_and_3_8_manual_override() -> None:
    recorded_calls: List[Dict[str, Any]] = []
    expected = _sample_ugc_pack_payload()

    async def fake_create(**kwargs: Any) -> SimpleNamespace:
        recorded_calls.append(kwargs)
        return _fake_interaction(expected)

    settings = Settings(
        _env_file=None,
        AI_PROVIDER="gemini",
        AI_API_KEY="test-key",
        AI_MODEL="gemini-3.5-flash-lite",
        AI_REQUEST_TIMEOUT_SECONDS=120.0,
    )
    configured = get_ai_provider(settings)
    assert configured.default_model == "gemini-3.5-flash-lite"

    provider = GeminiProvider(
        api_key="test-key",
        model="gemini-3.5-flash-lite",
        timeout_seconds=120.0,
        interactions_create_fn=fake_create,
    )
    engine = PromptStudioEngine(provider=provider, timeout_seconds=120.0)
    brief = PromptGenerationRequest(
        product_name="Lumen Lamp",
        product_category="Consumer Tech",
        product_description="Cordless warm-dimming aluminum desk lamp with glare-free optics.",
        ai_consent_accepted=True,
    )

    result_default = asyncio.run(engine.generate_ugc_pack(brief))
    assert result_default.model_name == "gemini-3.5-flash-lite"
    assert recorded_calls[0]["model"] == "gemini-3.5-flash-lite"
    assert recorded_calls[0]["timeout"] == 120.0

    # Manual override to gemini-3.8-flash remains preserved
    result_override = asyncio.run(engine.generate_ugc_pack(brief, model_override="gemini-3.8-flash"))
    assert result_override.model_name == "gemini-3.8-flash"
    assert recorded_calls[1]["model"] == "gemini-3.8-flash"


def test_dynamic_duration_schedules_and_continuity_validation() -> None:
    assert plan_video_scene_schedule(15) == [(1, 0, 5), (2, 5, 10), (3, 10, 15)]
    assert plan_video_scene_schedule(30) == [
        (1, 0, 6),
        (2, 6, 12),
        (3, 12, 18),
        (4, 18, 24),
        (5, 24, 30),
    ]
    assert plan_video_scene_schedule(45) == [
        (1, 0, 8),
        (2, 8, 16),
        (3, 16, 24),
        (4, 24, 32),
        (5, 32, 40),
        (6, 40, 45),
    ]
    assert plan_video_scene_schedule(60) == [
        (1, 0, 8),
        (2, 8, 16),
        (3, 16, 24),
        (4, 24, 32),
        (5, 32, 40),
        (6, 40, 48),
        (7, 48, 56),
        (8, 56, 60),
    ]

    # Verify prompt instructions explicitly pass requested 60s 8-scene plan and test 15/30/45/60 across modes
    for duration in (15, 30, 45, 60):
        for vmode in ("text_to_video", "image_to_video"):
            recorded: List[Dict[str, Any]] = []
            payload = _sample_ugc_pack_payload(video_generation_mode=vmode, duration_seconds=duration)

            async def fake_create(**kwargs: Any) -> SimpleNamespace:
                recorded.append(kwargs)
                return _fake_interaction(payload)

            provider = GeminiProvider(api_key="test-key", interactions_create_fn=fake_create)
            engine = PromptStudioEngine(provider=provider)
            brief = PromptGenerationRequest(
                product_name="Lumen Lamp",
                product_category="Consumer Tech",
                product_description="Cordless warm-dimming aluminum desk lamp with glare-free optics.",
                output_mode="full_ugc_bundle",
                video_generation_mode=vmode,
                duration_seconds=duration,
                ai_consent_accepted=True,
            )
            result = asyncio.run(engine.generate_ugc_pack(brief))
            prompt_text = recorded[0]["input"]
            assert f"Target Video Duration: {duration} seconds" in prompt_text
            assert f"0s to {duration}s" in prompt_text
            if duration == 60:
                assert "Scene 8: 56s-60s" in prompt_text

            scenes = result.output.video_prompts
            assert len(scenes) == len(plan_video_scene_schedule(duration))
            first_start, _ = parse_duration_range(scenes[0].duration_hint)
            _, last_end = parse_duration_range(scenes[-1].duration_hint)
            assert first_start == 0.0
            assert last_end == float(duration)

    # Reject a 15s scene output when 60s was requested
    truncated_15s = _sample_ugc_pack_payload(duration_seconds=15)

    async def return_15s_for_60s(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(truncated_15s)

    engine_bad = PromptStudioEngine(
        provider=GeminiProvider(api_key="test-key", interactions_create_fn=return_15s_for_60s)
    )
    req_60 = PromptGenerationRequest(
        product_name="Lumen Lamp",
        product_category="Consumer Tech",
        product_description="Cordless warm-dimming aluminum desk lamp with glare-free optics.",
        output_mode="video_prompt",
        duration_seconds=60,
        ai_consent_accepted=True,
    )
    with pytest.raises(AIProviderValidationError) as exc_mismatch:
        asyncio.run(engine_bad.generate_ugc_pack(req_60))
    assert "60s" in str(exc_mismatch.value)

    # Reject gaps, overlaps, non-zero start, and oversized 3-scene collapse for 60s
    base_scenes = GeneratedUGCPack.model_validate(_sample_ugc_pack_payload(duration_seconds=30)).video_prompts
    with pytest.raises(AIProviderValidationError):
        bad_gap = list(base_scenes)
        bad_gap[1] = bad_gap[1].model_copy(update={"duration_hint": "8s-12s"})  # gap 6s->8s
        validate_video_scene_timings(bad_gap, 30)

    with pytest.raises(AIProviderValidationError):
        bad_overlap = list(base_scenes)
        bad_overlap[1] = bad_overlap[1].model_copy(update={"duration_hint": "5s-12s"})  # overlaps 5<6
        validate_video_scene_timings(bad_overlap, 30)

    with pytest.raises(AIProviderValidationError):
        bad_start = list(base_scenes)
        bad_start[0] = bad_start[0].model_copy(update={"duration_hint": "2s-6s"})
        validate_video_scene_timings(bad_start, 30)

    with pytest.raises(AIProviderValidationError):
        collapsed_60 = [
            base_scenes[0].model_copy(update={"scene_number": 1, "duration_hint": "0s-20s"}),
            base_scenes[1].model_copy(update={"scene_number": 2, "duration_hint": "20s-40s"}),
            base_scenes[2].model_copy(update={"scene_number": 3, "duration_hint": "40s-60s"}),
        ]
        validate_video_scene_timings(collapsed_60, 60)
