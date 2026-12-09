"""Protected user profile endpoints enforcing Supabase Row Level Security."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import AuthenticatedUser, get_current_user, get_supabase_client
from app.db.supabase import SupabaseApiError, SupabaseClient
from app.schemas.profile import ProfileResponse, ProfileUpdateRequest

router = APIRouter(prefix="/profiles", tags=["Profiles"])


@router.get("/me", response_model=ProfileResponse, summary="Get authenticated user's profile")
async def get_my_profile(
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> ProfileResponse:
    """Fetch the current user's profile row using their own JWT (RLS enforced)."""
    try:
        profile = await supabase.get_own_profile(
            access_token=current_user.access_token,
            user_id=current_user.id,
        )
        if profile is None:
            # Backfill profile safely under owner-only RLS if user predated trigger
            profile = await supabase.create_own_profile(
                access_token=current_user.access_token,
                user_id=current_user.id,
                email=current_user.email,
                full_name=current_user.full_name,
            )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ProfileResponse(**profile)


@router.patch("/me", response_model=ProfileResponse, summary="Update authenticated user's profile")
async def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> ProfileResponse:
    """Update mutable profile fields for the authenticated owner under Supabase RLS."""
    updates = payload.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one profile field to update.",
        )

    try:
        updated = await supabase.update_own_profile(
            access_token=current_user.access_token,
            user_id=current_user.id,
            updates=updates,
        )
    except SupabaseApiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return ProfileResponse(**updated)
