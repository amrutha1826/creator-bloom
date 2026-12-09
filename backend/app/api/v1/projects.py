"""Protected CRUD and private reference-image URL endpoints for user projects."""

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import AuthenticatedUser, get_current_user, get_supabase_client
from app.core.config import Settings, get_settings
from app.db.supabase import SupabaseApiError, SupabaseClient
from app.schemas.auth import MessageResponse
from app.schemas.projects import (
    ProjectCreateRequest,
    ProjectResponse,
    ProjectUpdateRequest,
    SignedImageUrlResponse,
)

router = APIRouter(prefix="/projects", tags=["Projects"])

SIGNED_URL_TTL_SECONDS = 300


@router.get("", response_model=List[ProjectResponse], summary="List user's projects")
async def list_my_projects(
    category: Optional[str] = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> List[ProjectResponse]:
    """List projects owned by the authenticated user under RLS."""
    try:
        rows = await supabase.list_projects(
            access_token=current_user.access_token,
            user_id=current_user.id,
            category=category.strip() if category else None,
            limit=limit,
            offset=offset,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return [ProjectResponse(**row) for row in rows]


@router.post(
    "",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new project",
)
async def create_my_project(
    payload: ProjectCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> ProjectResponse:
    """Create a user-owned project workspace under RLS."""
    try:
        row = await supabase.create_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            payload=payload.model_dump(),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ProjectResponse(**row)


@router.get("/{project_id}", response_model=ProjectResponse, summary="Get a single owned project")
async def get_my_project(
    project_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> ProjectResponse:
    """Fetch a single project owned by the authenticated user."""
    try:
        row = await supabase.get_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found.",
        )

    return ProjectResponse(**row)


@router.patch("/{project_id}", response_model=ProjectResponse, summary="Update an owned project")
async def update_my_project(
    project_id: UUID,
    payload: ProjectUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> ProjectResponse:
    """Update mutable fields on an owned project under RLS."""
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one project field to update.",
        )

    try:
        row = await supabase.update_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
            updates=updates,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found.",
        )

    return ProjectResponse(**row)


@router.delete("/{project_id}", response_model=MessageResponse, summary="Delete an owned project")
async def delete_my_project(
    project_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Delete an owned project and clean up any linked private reference image."""
    try:
        deleted = await supabase.delete_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if deleted is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found.",
        )

    image_path = deleted.get("reference_image_path")
    if isinstance(image_path, str) and image_path:
        try:
            await supabase.delete_reference_image(
                access_token=current_user.access_token,
                user_id=current_user.id,
                bucket=settings.SUPABASE_STORAGE_BUCKET,
                object_path=image_path,
            )
        except SupabaseApiError:
            # Project deletion succeeded; best-effort cleanup on Storage object
            pass

    return MessageResponse(message="Project deleted successfully.")


@router.get(
    "/{project_id}/reference-image-url",
    response_model=SignedImageUrlResponse,
    summary="Create a short-lived signed URL for an owned project's reference image",
)
async def get_project_reference_image_url(
    project_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> SignedImageUrlResponse:
    """Generate a temporary signed URL for the authenticated owner's private image."""
    try:
        project = await supabase.get_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    image_path = project.get("reference_image_path")
    if not isinstance(image_path, str) or not image_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This project does not have a reference image.",
        )

    try:
        signed_url = await supabase.create_signed_image_url(
            access_token=current_user.access_token,
            user_id=current_user.id,
            bucket=settings.SUPABASE_STORAGE_BUCKET,
            object_path=image_path,
            expires_in=SIGNED_URL_TTL_SECONDS,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return SignedImageUrlResponse(
        storage_path=image_path,
        signed_url=signed_url,
        expires_in=SIGNED_URL_TTL_SECONDS,
    )


@router.delete(
    "/{project_id}/reference-image",
    response_model=ProjectResponse,
    summary="Remove the reference image from an owned project",
)
async def delete_project_reference_image(
    project_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> ProjectResponse:
    """Delete the private Storage image and clear reference fields on the owned project."""
    try:
        project = await supabase.get_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if project is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    image_path = project.get("reference_image_path")
    if isinstance(image_path, str) and image_path:
        try:
            await supabase.delete_reference_image(
                access_token=current_user.access_token,
                user_id=current_user.id,
                bucket=settings.SUPABASE_STORAGE_BUCKET,
                object_path=image_path,
            )
        except SupabaseApiError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    try:
        updated = await supabase.update_project(
            access_token=current_user.access_token,
            user_id=current_user.id,
            project_id=str(project_id),
            updates={"reference_image_path": None, "reference_analysis": None},
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found.")

    return ProjectResponse(**updated)
