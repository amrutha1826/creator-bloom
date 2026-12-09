"""Protected CRUD endpoints for saved prompt generation history."""

from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import AuthenticatedUser, get_current_user, get_supabase_client
from app.db.supabase import SupabaseApiError, SupabaseClient
from app.schemas.auth import MessageResponse
from app.schemas.studio import (
    PromptGenerationRecordResponse,
    PromptGenerationUpdateRequest,
)

router = APIRouter(prefix="/prompts", tags=["Prompt History"])


@router.get(
    "",
    response_model=List[PromptGenerationRecordResponse],
    summary="List user's saved prompt generations",
)
async def list_my_prompts(
    project_id: Optional[UUID] = Query(default=None),
    product_category: Optional[str] = Query(default=None, max_length=80),
    favorites_only: bool = Query(default=False),
    search: Optional[str] = Query(default=None, max_length=100),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> List[PromptGenerationRecordResponse]:
    """List saved prompt history owned by the authenticated user under RLS."""
    try:
        rows = await supabase.list_prompt_generations(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id) if project_id else None,
            product_category=product_category.strip() if product_category else None,
            favorites_only=favorites_only,
            search=search,
            limit=limit,
            offset=offset,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return [PromptGenerationRecordResponse(**row) for row in rows]


@router.get(
    "/{generation_id}",
    response_model=PromptGenerationRecordResponse,
    summary="Get a single saved prompt generation",
)
async def get_my_prompt(
    generation_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> PromptGenerationRecordResponse:
    """Fetch a single saved prompt generation owned by the authenticated user."""
    try:
        row = await supabase.get_prompt_generation(
            access_token=current_user.access_token,
            user_id=current_user.id,
            generation_id=str(generation_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prompt generation not found.",
        )

    return PromptGenerationRecordResponse(**row)


@router.patch(
    "/{generation_id}",
    response_model=PromptGenerationRecordResponse,
    summary="Update title, favorite flag, or project link on an owned generation",
)
async def update_my_prompt(
    generation_id: UUID,
    payload: PromptGenerationUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> PromptGenerationRecordResponse:
    """Update mutable metadata on an owned prompt generation under RLS."""
    updates: Dict[str, Any] = {}
    if payload.title is not None:
        updates["title"] = payload.title
    if payload.is_favorite is not None:
        updates["is_favorite"] = payload.is_favorite

    if payload.clear_project:
        updates["project_id"] = None
    elif payload.project_id is not None:
        try:
            owned_project = await supabase.get_project(
                access_token=current_user.access_token,
                user_id=current_user.id,
                project_id=str(payload.project_id),
            )
        except SupabaseApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

        if owned_project is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target project not found or not owned by the authenticated user.",
            )
        updates["project_id"] = str(payload.project_id)

    if not updates:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one field to update.",
        )

    try:
        row = await supabase.update_prompt_generation(
            access_token=current_user.access_token,
            user_id=current_user.id,
            generation_id=str(generation_id),
            updates=updates,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prompt generation not found.",
        )

    return PromptGenerationRecordResponse(**row)


@router.delete(
    "/{generation_id}",
    response_model=MessageResponse,
    summary="Delete an owned prompt generation",
)
async def delete_my_prompt(
    generation_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> MessageResponse:
    """Delete a saved prompt generation owned by the authenticated user."""
    try:
        deleted = await supabase.delete_prompt_generation(
            access_token=current_user.access_token,
            user_id=current_user.id,
            generation_id=str(generation_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prompt generation not found.",
        )

    return MessageResponse(message="Prompt generation deleted successfully.")
