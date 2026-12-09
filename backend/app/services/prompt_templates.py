"""Universal prompt template builder and AI Caption & Reach Optimizer instructions."""

import json
from typing import Any, Dict, List, Tuple

from app.schemas.studio import PromptGenerationRequest

UNSUPPORTED_GEMINI_SCHEMA_KEYWORDS = frozenset(
    {
        "minLength",
        "maxLength",
        "minProperties",
        "maxProperties",
        "minItems",
        "maxItems",
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "pattern",
        "format",
        "uniqueItems",
        "multipleOf",
        "default",
        "title",
    }
)


def sanitize_schema_for_gemini(node: Any) -> Any:
    """Recursively strip JSON Schema constraint keywords unsupported or overly costly in Gemini.

    Gemini structured-output compilation fails with 400 ("too many states for serving")
    when large nested schemas include bounds like `minItems`/`maxItems` or numeric ranges.
    Pydantic validation still strictly enforces every field length, item count, and range
    constraint after the model response is received.
    """
    if isinstance(node, dict):
        return {
            key: sanitize_schema_for_gemini(value)
            for key, value in node.items()
            if key not in UNSUPPORTED_GEMINI_SCHEMA_KEYWORDS
        }
    if isinstance(node, list):
        return [sanitize_schema_for_gemini(item) for item in node]
    return node

TEXT_ONLY_SYSTEM_POLICY = (
    "You are Creator Bloom, a professional AI UGC Prompt Studio & Social Reach Strategist. "
    "CRITICAL PRODUCT RULES:\n"
    "1. Generate TEXT OUTPUTS ONLY (copy-ready prompts for external AI image/video tools, "
    "dialogue scripts, captions, SEO keywords, hashtags, CTAs, pinned comments, cover titles, "
    "and structural reach-optimization notes). NEVER claim to generate or return actual image, "
    "video, or audio files or binary media URLs.\n"
    "2. Support ANY product category authentically (skincare, consumer tech, home goods, "
    "wellness, food & beverage, SaaS, pet care, fashion, fitness, etc.).\n"
    "3. NEVER invent live social trends, viral sound names, real-time hashtag volume numbers, "
    "or guaranteed reach/virality claims. Provide durable, platform-appropriate creative and "
    "discoverability best practices only.\n"
    "4. Return valid JSON matching the requested schema exactly."
)

IMAGE_ANALYSIS_SYSTEM_POLICY = (
    "You are Creator Bloom's product visual analyst. Inspect the provided reference image and "
    "extract ONLY factual visual descriptors useful for writing external AI image/video prompts "
    "(product type, visible colors, materials/finish, packaging layout, and natural UGC staging "
    "ideas). Do not guess unseen ingredients, prices, or brand claims not visible in the image. "
    "Return valid JSON matching the requested schema."
)


def plan_video_scene_schedule(duration_seconds: int) -> List[Tuple[int, int, int]]:
    """Build a contiguous `(scene_number, start_sec, end_sec)` plan spanning `0..duration_seconds`.

    Scene count and per-scene duration scale dynamically with the requested total duration
    (for example: 15s -> 3 scenes of 5s; 30s -> 5 scenes of 6s; 45s -> 6 scenes up to 8s;
    60s -> 8 scenes: 0-8s, 8-16s, 16-24s, 24-32s, 32-40s, 40-48s, 48-56s, 56-60s).
    """
    total = max(5, min(60, int(duration_seconds)))
    if total <= 6:
        return [(1, 0, total)]

    if total <= 12:
        max_clip = 4
    elif total <= 18:
        max_clip = 5
    elif total <= 35:
        max_clip = 6
    else:
        max_clip = 8

    schedule: List[Tuple[int, int, int]] = []
    cursor = 0
    scene_num = 1
    while cursor < total:
        next_end = min(total, cursor + max_clip)
        schedule.append((scene_num, cursor, next_end))
        cursor = next_end
        scene_num += 1
    return schedule


def format_scene_schedule(schedule: List[Tuple[int, int, int]]) -> str:
    """Render a deterministic scene timing table for prompt instructions."""
    return " | ".join(
        f"Scene {scene_num}: {start}s-{end}s" for scene_num, start, end in schedule
    )


def _format_mode_directives(brief: PromptGenerationRequest) -> str:
    directives = []
    schedule = plan_video_scene_schedule(brief.duration_seconds)
    schedule_text = format_scene_schedule(schedule)

    if brief.output_mode in ("image_prompt", "full_ugc_bundle"):
        directives.append(
            "- `image_prompts`: Provide 2 to 3 detailed text prompts formatted for external AI "
            f"image tools (e.g. Midjourney, Flux, Imagen) at aspect ratio {brief.aspect_ratio}, "
            f"covering product hero framing, natural UGC handheld/lifestyle context, and key visual "
            f"beats consistent with a {brief.duration_seconds}-second campaign arc."
        )
    else:
        directives.append("- `image_prompts`: Return an empty list [].")

    if brief.output_mode in ("video_prompt", "full_ugc_bundle"):
        if brief.video_generation_mode == "image_to_video":
            video_guidance = (
                "Write `video_prompts` specifically for IMAGE-TO-VIDEO generation starting from an "
                "external reference keyframe/product photo. Scene 1 MUST explicitly anchor on the "
                "reference image's subject, lighting, and framing, and every subsequent scene must "
                "carry seamless visual, lighting, wardrobe/prop, and transition continuity through "
                f"{brief.duration_seconds}s."
            )
        else:
            video_guidance = (
                "Write `video_prompts` specifically for TEXT-TO-VIDEO generation from scratch, "
                "maintaining consistent creator appearance, environment, lighting, lens/shot framing, "
                "camera transitions, and product interaction across the entire timeline."
            )
        directives.append(
            f"- `video_prompts`: MUST contain EXACTLY {len(schedule)} sequential scene objects "
            f"(scene_number 1 to {len(schedule)}) tailored for `{brief.target_tool}` at {brief.aspect_ratio}, "
            f"covering the FULL requested duration from 0s to {brief.duration_seconds}s with NO missing "
            f"gaps, NO overlaps, and NO defaulting to 15s.\n"
            f"  MANDATORY SCENE TIMING SCHEDULE ({len(schedule)} scenes): {schedule_text}\n"
            f"  Set each scene's `duration_hint` to the exact `Xs-Ys` interval shown above. "
            f"{video_guidance}"
        )
        directives.append(
            f"- `dialogue_script`: Write natural, conversational spoken UGC dialogue in language "
            f"`{brief.language}` paced realistically to fill the full {brief.duration_seconds}-second "
            f"video arc across all {len(schedule)} scenes (including `on_screen_text_cues` timed across "
            f"0s-{brief.duration_seconds}s). "
            + (
                "Include `english_reference_translation` because the target language is non-English."
                if brief.language != "en" and brief.include_english_translation
                else "Set `english_reference_translation` to null if language is `en`."
            )
        )
    else:
        directives.append("- `video_prompts`: Return an empty list [].")
        directives.append("- `dialogue_script`: Set to null.")

    directives.append(
        "- `caption_reach_optimizer`: ALWAYS generate complete, distinct packs for all four "
        "platforms (`instagram_reels`, `youtube_shorts`, `tiktok`, `facebook_reels`). Each pack "
        "must include 2-3 hooks, 2 varied `caption_variations` (with distinct `style_label`s "
        "such as Storytelling, Problem-Solution, Direct Benefit), 3-6 SEO keywords, 3-6 relevant "
        "hashtags, 2-3 CTAs, 1-2 pinned comments, 2-3 cover titles, and 2-3 practical "
        "`reach_optimization_notes` tailored to that platform's viewer behavior—without inventing "
        "live trends or guaranteeing virality. Keep wording crisp and copy-ready without padding "
        "so the complete JSON bundle fits comfortably within output token limits."
    )

    return "\n".join(directives)


def build_ugc_generation_prompts(brief: PromptGenerationRequest) -> Tuple[str, str]:
    """Build (system_instruction, user_prompt) for UGC prompt & optimizer synthesis."""
    selling_points_text = (
        "\n".join(f"  - {pt}" for pt in brief.key_selling_points)
        if brief.key_selling_points
        else "  - Derive key highlights directly from the product description."
    )

    reference_block = "None provided."
    if brief.reference_analysis is not None:
        reference_block = json.dumps(brief.reference_analysis.model_dump(), indent=2)

    user_prompt = f"""Create a complete Creator Bloom text-only UGC studio package for the following brief.

PRODUCT BRIEF:
- Product Name: {brief.product_name}
- Product Category: {brief.product_category}
- Brand Name: {brief.brand_name or "Not specified"}
- Product Description: {brief.product_description}
- Target Audience: {brief.target_audience or "General category buyers"}
- Key Selling Points:
{selling_points_text}
- Call-to-Action Goal: {brief.call_to_action_goal or "Drive product discovery and profile clicks"}

CREATIVE & TECHNICAL TARGETS:
- Output Mode: {brief.output_mode}
- Video Generation Mode: {brief.video_generation_mode}
- Target External AI Tool: {brief.target_tool}
- UGC Style: {brief.ugc_style}
- Creator Tone: {brief.tone}
- Aspect Ratio: {brief.aspect_ratio}
- Target Video Duration: {brief.duration_seconds} seconds (STRICT: scenes MUST span 0s to {brief.duration_seconds}s completely)
- Dialogue & Copy Language: {brief.language}

REFERENCE IMAGE VISUAL ANALYSIS (use to ground visual accuracy if present):
{reference_block}

OUTPUT REQUIREMENTS:
- Set `text_only_notice` to clearly confirm this output contains text prompts and social copy only.
- Set `video_generation_mode` to "{brief.video_generation_mode}" and `target_tool` to "{brief.target_tool}".
{_format_mode_directives(brief)}
"""
    return TEXT_ONLY_SYSTEM_POLICY, user_prompt


def build_image_analysis_prompts(
    *,
    product_category: str = "",
    notes: str = "",
) -> Tuple[str, str]:
    """Build (system_instruction, user_prompt) for product reference image inspection."""
    category_line = product_category.strip() or "Auto-detect from image"
    notes_line = notes.strip() or "None provided"

    user_prompt = (
        f"Inspect this product reference image.\n"
        f"- Expected Product Category: {category_line}\n"
        f"- Creator Notes: {notes_line}\n\n"
        "Return factual visual details (product type, colors, materials/finishes, "
        "packaging/label cues, lighting/setting recommendations, and UGC staging ideas) "
        "to help write accurate external AI image and video prompts."
    )
    return IMAGE_ANALYSIS_SYSTEM_POLICY, user_prompt
