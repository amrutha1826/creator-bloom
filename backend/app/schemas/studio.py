"""Strict Pydantic schemas for the Creator Bloom AI UGC Prompt Studio & Reach Optimizer.

All generated outputs are strictly text-only prompts, dialogue scripts, captions,
and reach-optimization copy. Creator Bloom never generates image, video, or audio files.
"""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

OutputMode = Literal["video_prompt", "image_prompt", "caption_pack", "full_ugc_bundle"]
VideoGenerationMode = Literal["text_to_video", "image_to_video"]
AspectRatio = Literal["9:16", "16:9", "1:1", "4:5"]
PlatformKey = Literal["instagram_reels", "youtube_shorts", "tiktok", "facebook_reels"]

SUPPORTED_GEMINI_MODELS = ("gemini-3.5-flash-lite", "gemini-3.8-flash")

AI_PRIVACY_DISCLOSURE = (
    "By continuing, you consent to sending your product brief and any uploaded reference "
    "image to the configured AI provider (Google Gemini Free Tier by default) to generate "
    "text prompts, visual descriptors, and social copy. Free-tier requests are governed by "
    "your Google AI Studio project terms and daily/minute quotas. Do not submit sensitive "
    "personal information, credentials, or confidential unreleased IP."
)


class ReferenceImageAnalysis(BaseModel):
    """Factual visual descriptors extracted from a user-uploaded reference image."""

    product_type: str = Field(
        min_length=1,
        max_length=160,
        description="Identified product type or object category.",
    )
    visual_summary: str = Field(
        min_length=1,
        max_length=600,
        description="Concise factual visual description of the product.",
    )
    dominant_colors: List[str] = Field(
        default_factory=list,
        max_length=8,
        description="Primary colors visible on the product and packaging.",
    )
    materials_and_finish: List[str] = Field(
        default_factory=list,
        max_length=8,
        description="Observed surface textures, materials, and finishes.",
    )
    packaging_or_text_cues: List[str] = Field(
        default_factory=list,
        max_length=8,
        description="Visible label layout, bottle/box shape, or structural cues.",
    )
    suggested_settings_and_lighting: List[str] = Field(
        default_factory=list,
        max_length=6,
        description="Natural UGC lighting and environment ideas suited to the product.",
    )
    ugc_staging_ideas: List[str] = Field(
        default_factory=list,
        max_length=6,
        description="Practical creator framing or product-in-hand staging ideas.",
    )


class PromptGenerationRequest(BaseModel):
    """Validated creative brief submitted to the Prompt Studio engine."""

    project_id: Optional[UUID] = None
    title: Optional[str] = Field(default=None, max_length=180)
    product_name: str = Field(min_length=1, max_length=160)
    product_category: str = Field(min_length=1, max_length=80)
    brand_name: str = Field(default="", max_length=120)
    product_description: str = Field(min_length=10, max_length=1500)
    target_audience: str = Field(default="", max_length=300)
    output_mode: OutputMode = "full_ugc_bundle"
    video_generation_mode: VideoGenerationMode = "text_to_video"
    target_tool: str = Field(default="Generic External AI Video Tool", min_length=1, max_length=80)
    ugc_style: str = Field(default="authentic_creator_review", min_length=1, max_length=80)
    tone: str = Field(default="warm_authentic", min_length=1, max_length=80)
    aspect_ratio: AspectRatio = "9:16"
    duration_seconds: int = Field(default=15, ge=5, le=60)
    language: str = Field(default="en", min_length=2, max_length=16)
    include_english_translation: bool = True
    key_selling_points: List[str] = Field(default_factory=list, max_length=6)
    call_to_action_goal: str = Field(default="", max_length=160)
    reference_analysis: Optional[ReferenceImageAnalysis] = None
    model_preference: Optional[str] = Field(default=None, max_length=64)
    ai_consent_accepted: bool = Field(
        default=False,
        description="Must be True to send prompt data to the configured external AI provider.",
    )

    @field_validator(
        "title",
        "product_name",
        "product_category",
        "brand_name",
        "product_description",
        "target_audience",
        "target_tool",
        "ugc_style",
        "tone",
        "call_to_action_goal",
        "model_preference",
        mode="before",
    )
    @classmethod
    def strip_text(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("language")
    @classmethod
    def normalize_language(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if len(cleaned) < 2:
            raise ValueError("Language code must be at least 2 characters.")
        return cleaned

    @field_validator("key_selling_points")
    @classmethod
    def clean_selling_points(cls, points: List[str]) -> List[str]:
        cleaned = [item.strip() for item in points if item and item.strip()]
        for item in cleaned:
            if len(item) > 160:
                raise ValueError("Each key selling point must be 160 characters or fewer.")
        return cleaned


class ImagePromptItem(BaseModel):
    """Text prompt formatted for external AI image-generation tools."""

    scene_label: str = Field(min_length=1, max_length=120)
    prompt_text: str = Field(
        min_length=10,
        max_length=2000,
        description="Complete copy-ready text prompt for an external AI image tool.",
    )
    negative_prompt_text: str = Field(
        default="",
        max_length=600,
        description="Optional elements to avoid (e.g. distorted labels, harsh flash).",
    )
    camera_and_lighting_notes: str = Field(min_length=1, max_length=500)
    aspect_ratio: AspectRatio


class VideoPromptScene(BaseModel):
    """Scene-level text prompt formatted for external AI video-generation tools."""

    scene_number: int = Field(ge=1, le=12)
    duration_hint: str = Field(min_length=1, max_length=40)
    shot_type: str = Field(min_length=1, max_length=80)
    visual_prompt_text: str = Field(
        min_length=10,
        max_length=2500,
        description="Complete copy-ready text prompt for text-to-video or image-to-video.",
    )
    camera_movement: str = Field(min_length=1, max_length=300)
    subject_action_and_product_interaction: str = Field(min_length=1, max_length=600)
    motion_and_continuity_notes: str = Field(min_length=1, max_length=500)


class MultilingualDialogueScript(BaseModel):
    """Spoken UGC script in the requested language with optional English reference."""

    language: str = Field(min_length=2, max_length=32)
    hook_line: str = Field(min_length=1, max_length=400)
    body_lines: List[str] = Field(min_length=1, max_length=10)
    cta_line: str = Field(min_length=1, max_length=300)
    on_screen_text_cues: List[str] = Field(default_factory=list, max_length=8)
    delivery_and_pacing_notes: str = Field(min_length=1, max_length=400)
    english_reference_translation: Optional[str] = Field(default=None, max_length=1800)


class CaptionVariation(BaseModel):
    """Individual social caption variation with angle label and CTA."""

    style_label: str = Field(min_length=1, max_length=80)
    caption_text: str = Field(min_length=1, max_length=2200)
    cta_line: str = Field(min_length=1, max_length=300)


class PlatformReachPack(BaseModel):
    """Platform-tailored social copy and organic reach optimization pack."""

    platform: PlatformKey
    hooks: List[str] = Field(min_length=2, max_length=5)
    caption_variations: List[CaptionVariation] = Field(min_length=2, max_length=4)
    seo_keywords: List[str] = Field(min_length=3, max_length=15)
    hashtags: List[str] = Field(min_length=3, max_length=20)
    ctas: List[str] = Field(min_length=2, max_length=5)
    pinned_comments: List[str] = Field(min_length=1, max_length=4)
    cover_titles: List[str] = Field(min_length=2, max_length=5)
    reach_optimization_notes: List[str] = Field(
        min_length=2,
        max_length=6,
        description="Practical formatting/retention suggestions; no fake live trends or guarantees.",
    )


class CaptionReachOptimizerOutput(BaseModel):
    """Complete multi-platform AI Caption & Reach Optimizer output."""

    instagram_reels: PlatformReachPack
    youtube_shorts: PlatformReachPack
    tiktok: PlatformReachPack
    facebook_reels: PlatformReachPack
    disclaimer: str = Field(
        min_length=10,
        max_length=400,
        description=(
            "Clarifies that optimization notes reflect structural best practices "
            "and do not cite live trend metrics or guarantee virality."
        ),
    )


class GeneratedUGCPack(BaseModel):
    """Validated text-only output bundle returned by the Prompt Studio engine."""

    text_only_notice: str = Field(min_length=5, max_length=300)
    video_generation_mode: VideoGenerationMode
    target_tool: str = Field(min_length=1, max_length=80)
    image_prompts: List[ImagePromptItem] = Field(default_factory=list, max_length=6)
    video_prompts: List[VideoPromptScene] = Field(default_factory=list, max_length=12)
    dialogue_script: Optional[MultilingualDialogueScript] = None
    caption_reach_optimizer: CaptionReachOptimizerOutput


class TokenUsageSchema(BaseModel):
    """Token accounting metadata returned by the AI provider."""

    input_tokens: int = 0
    output_tokens: int = 0
    thought_tokens: int = 0
    cached_tokens: int = 0
    total_tokens: int = 0


class StudioGenerationResult(BaseModel):
    """Full service response combining validated output with provider & usage telemetry."""

    output: GeneratedUGCPack
    provider_name: str
    model_name: str
    token_usage: TokenUsageSchema


class StudioStatusResponse(BaseModel):
    """Public Studio readiness and privacy/consent disclosure payload."""

    ai_configured: bool
    ai_provider: str
    default_model: str
    available_models: List[str]
    vision_supported: bool
    storage_configured: bool
    rate_limit_per_minute: int
    requires_explicit_consent: bool = True
    privacy_disclosure: str = AI_PRIVACY_DISCLOSURE


class ImageAnalysisResponse(BaseModel):
    """Response returned after private Storage upload and consented Gemini image analysis."""

    storage_path: str
    signed_url: str
    signed_url_expires_in: int
    analysis: ReferenceImageAnalysis
    provider_name: str
    model_name: str
    token_usage: TokenUsageSchema
    project_updated: bool = False


class PromptGenerationRecordResponse(BaseModel):
    """Persisted prompt generation history record."""

    id: str
    user_id: str
    project_id: Optional[str] = None
    title: str
    product_name: str
    product_category: str
    output_mode: OutputMode
    target_tool: str
    language: str
    input_brief: Dict[str, Any]
    generated_output: GeneratedUGCPack
    provider_name: str
    model_name: str
    token_usage: Dict[str, Any]
    is_favorite: bool = False
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class PromptGenerationUpdateRequest(BaseModel):
    """Editable fields on a saved prompt generation record."""

    title: Optional[str] = Field(default=None, min_length=1, max_length=180)
    is_favorite: Optional[bool] = None
    project_id: Optional[UUID] = None
    clear_project: bool = False

    @field_validator("title", mode="before")
    @classmethod
    def strip_title(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value
