"""Protected AI UGC Prompt Studio & Reference Image Analysis endpoints."""

from typing import Optional
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.api.deps import (
    AuthenticatedUser,
    get_current_user,
    get_prompt_studio_engine,
    get_studio_rate_limiter,
    get_supabase_client,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import RateLimitExceededError, SlidingWindowRateLimiter
from app.db.supabase import SupabaseApiError, SupabaseClient, get_supabase_status
from app.providers.ai_base import AIProviderError
from app.schemas.studio import (
    AI_PRIVACY_DISCLOSURE,
    SUPPORTED_GEMINI_MODELS,
    ImageAnalysisResponse,
    PromptGenerationRecordResponse,
    PromptGenerationRequest,
    StudioStatusResponse,
)
from app.services.prompt_engine import (
    MAX_REFERENCE_IMAGE_BYTES,
    PromptStudioEngine,
    sanitize_and_resize_reference_image,
)

router = APIRouter(prefix="/studio", tags=["Prompt Studio"])

SIGNED_URL_TTL_SECONDS = 300


def _resolve_model_override(model_preference: Optional[str], settings: Settings) -> Optional[str]:
    """Validate optional model override against supported Gemini models."""
    if not model_preference or not model_preference.strip():
        return None

    requested = model_preference.strip()
    provider_key = settings.AI_PROVIDER.strip().lower()
    if provider_key == "gemini":
        allowed = {
            *SUPPORTED_GEMINI_MODELS,
            settings.AI_MODEL.strip(),
            settings.effective_ai_vision_model,
        }
        allowed.discard("")
        if requested not in allowed:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=(
                    f"Unsupported Gemini model '{requested}'. "
                    f"Allowed models: {', '.join(SUPPORTED_GEMINI_MODELS)}."
                ),
            )
    return requested


def _consume_rate_limit(
    rate_limiter: SlidingWindowRateLimiter,
    user_id: str,
) -> None:
    """Consume one Studio quota slot or raise HTTP 429 with Retry-After."""
    try:
        rate_limiter.check_and_consume(user_id)
    except RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc


def _map_ai_error(exc: AIProviderError) -> HTTPException:
    headers = {"Retry-After": "60"} if exc.status_code == 429 else None
    return HTTPException(status_code=exc.status_code, detail=exc.message, headers=headers)


async def _cleanup_storage_best_effort(
    *,
    supabase: SupabaseClient,
    current_user: AuthenticatedUser,
    bucket: str,
    object_path: str,
) -> None:
    try:
        await supabase.delete_reference_image(
            access_token=current_user.access_token,
            user_id=current_user.id,
            bucket=bucket,
            object_path=object_path,
        )
    except SupabaseApiError:
        pass


async def _verify_project_ownership(
    *,
    supabase: SupabaseClient,
    current_user: AuthenticatedUser,
    project_id: UUID,
) -> dict:
    try:
        project = await supabase.get_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Referenced project not found or not owned by the authenticated user.",
        )
    return project


@router.get(
    "/status",
    response_model=StudioStatusResponse,
    summary="Check AI Prompt Studio readiness and privacy disclosure",
)
async def studio_status(settings: Settings = Depends(get_settings)) -> StudioStatusResponse:
    """Return non-secret AI readiness, available models, and privacy disclosure."""
    provider_key = settings.AI_PROVIDER.strip().lower()
    ai_configured = bool(provider_key and settings.AI_API_KEY.strip())
    supa_status = get_supabase_status(settings)
    default_model = settings.AI_MODEL.strip() or "gemini-3.5-flash-lite"

    available_models = (
        list(SUPPORTED_GEMINI_MODELS)
        if provider_key == "gemini"
        else ([default_model] if default_model else [])
    )
    if default_model and default_model not in available_models:
        available_models.insert(0, default_model)

    return StudioStatusResponse(
        ai_configured=ai_configured,
        ai_provider=provider_key or "not_configured",
        default_model=default_model,
        available_models=available_models,
        vision_supported=provider_key == "gemini",
        storage_configured=supa_status.configured,
        rate_limit_per_minute=settings.STUDIO_RATE_LIMIT_PER_MINUTE,
        requires_explicit_consent=True,
        privacy_disclosure=AI_PRIVACY_DISCLOSURE,
    )


@router.post(
    "/analyze-image",
    response_model=ImageAnalysisResponse,
    summary="Upload a reference image to private Storage and analyze it with explicit consent",
)
async def analyze_reference_image(
    file: UploadFile = File(...),
    ai_consent_accepted: bool = Form(False),
    product_category: str = Form(default="", max_length=80),
    notes: str = Form(default="", max_length=300),
    project_id: Optional[UUID] = Form(default=None),
    model_preference: Optional[str] = Form(default=None, max_length=64),
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
    engine: PromptStudioEngine = Depends(get_prompt_studio_engine),
    rate_limiter: SlidingWindowRateLimiter = Depends(get_studio_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> ImageAnalysisResponse:
    """Validate, upload to user-scoped private Storage, and analyze a reference image."""
    # Never send images to Gemini or consume rate limit without explicit user consent
    if not ai_consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "Explicit consent is required before uploading and sending a reference "
                "image to Gemini for visual analysis."
            ),
        )

    model_override = _resolve_model_override(model_preference, settings)

    existing_project: Optional[dict] = None
    if project_id is not None:
        existing_project = await _verify_project_ownership(
            supabase=supabase,
            current_user=current_user,
            project_id=project_id,
        )

    raw_bytes = await file.read(MAX_REFERENCE_IMAGE_BYTES + 1)
    if len(raw_bytes) > MAX_REFERENCE_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Reference image must be 5 MB or smaller.",
        )

    content_type = (file.content_type or "").strip().lower()
    try:
        sanitized_bytes, normalized_mime, ext = sanitize_and_resize_reference_image(
            raw_bytes,
            content_type,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    # Consume rate-limit quota only after consent, AI readiness, project check, and file validation
    _consume_rate_limit(rate_limiter, current_user.id)

    object_path = f"{current_user.id}/{uuid4()}.{ext}"
    bucket = settings.SUPABASE_STORAGE_BUCKET

    try:
        stored_path = await supabase.upload_reference_image(
            access_token=current_user.access_token,
            user_id=current_user.id,
            bucket=bucket,
            object_path=object_path,
            data=sanitized_bytes,
            content_type=normalized_mime,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    try:
        analysis, usage, provider_name, model_name = await engine.analyze_reference_image(
            image_bytes=sanitized_bytes,
            mime_type=normalized_mime,
            product_category=product_category.strip(),
            notes=notes.strip(),
            model_override=model_override,
        )
    except AIProviderError as exc:
        await _cleanup_storage_best_effort(
            supabase=supabase,
            current_user=current_user,
            bucket=bucket,
            object_path=stored_path,
        )
        raise _map_ai_error(exc) from exc

    try:
        signed_url = await supabase.create_signed_image_url(
            access_token=current_user.access_token,
            user_id=current_user.id,
            bucket=bucket,
            object_path=stored_path,
            expires_in=SIGNED_URL_TTL_SECONDS,
        )
    except SupabaseApiError as exc:
        await _cleanup_storage_best_effort(
            supabase=supabase,
            current_user=current_user,
            bucket=bucket,
            object_path=stored_path,
        )
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    project_updated = False
    if project_id is not None and existing_project is not None:
        previous_path = existing_project.get("reference_image_path")
        try:
            updated_proj = await supabase.update_project(
                access_token=current_user.access_token,
                user_id=current_user.id,
                project_id=str(project_id),
                updates={
                    "reference_image_path": stored_path,
                    "reference_analysis": analysis.model_dump(),
                },
            )
            project_updated = updated_proj is not None
        except SupabaseApiError as exc:
            # Clean up newly uploaded image and preserve the project's original image
            await _cleanup_storage_best_effort(
                supabase=supabase,
                current_user=current_user,
                bucket=bucket,
                object_path=stored_path,
            )
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

        if (
            project_updated
            and isinstance(previous_path, str)
            and previous_path
            and previous_path != stored_path
        ):
            await _cleanup_storage_best_effort(
                supabase=supabase,
                current_user=current_user,
                bucket=bucket,
                object_path=previous_path,
            )

    return ImageAnalysisResponse(
        storage_path=stored_path,
        signed_url=signed_url,
        signed_url_expires_in=SIGNED_URL_TTL_SECONDS,
        analysis=analysis,
        provider_name=provider_name,
        model_name=model_name,
        token_usage=usage,
        project_updated=project_updated,
    )


@router.post(
    "/generate",
    response_model=PromptGenerationRecordResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate text-only UGC prompts & Caption/Reach Optimizer and save to history",
)
async def generate_studio_prompts(
    payload: PromptGenerationRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
    engine: PromptStudioEngine = Depends(get_prompt_studio_engine),
    rate_limiter: SlidingWindowRateLimiter = Depends(get_studio_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> PromptGenerationRecordResponse:
    """Validate explicit consent, generate text-only prompts via AIProvider, and persist via RLS."""
    if not payload.ai_consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "Explicit consent is required before sending your prompt brief to the AI provider."
            ),
        )

    model_override = _resolve_model_override(payload.model_preference, settings)

    if payload.project_id is not None:
        await _verify_project_ownership(
            supabase=supabase,
            current_user=current_user,
            project_id=payload.project_id,
        )

    # Consume rate-limit quota only after consent, AI readiness, model validation, and project check
    _consume_rate_limit(rate_limiter, current_user.id)

    try:
        result = await engine.generate_ugc_pack(payload, model_override=model_override)
    except AIProviderError as exc:
        raise _map_ai_error(exc) from exc

    resolved_title = (
        payload.title
        or f"{payload.product_name} ({payload.output_mode.replace('_', ' ').title()})"
    )[:180]

    brief_snapshot = payload.model_dump(mode="json", exclude={"ai_consent_accepted"})

    try:
        saved_row = await supabase.create_prompt_generation(
            access_token=current_user.access_token,
            user_id=current_user.id,
            payload={
                "project_id": str(payload.project_id) if payload.project_id else None,
                "title": resolved_title,
                "product_name": payload.product_name,
                "product_category": payload.product_category,
                "output_mode": payload.output_mode,
                "target_tool": payload.target_tool,
                "language": payload.language,
                "input_brief": brief_snapshot,
                "generated_output": result.output.model_dump(mode="json"),
                "provider_name": result.provider_name,
                "model_name": result.model_name,
                "token_usage": result.token_usage.model_dump(mode="json"),
                "is_favorite": False,
            },
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return PromptGenerationRecordResponse(**saved_row)
