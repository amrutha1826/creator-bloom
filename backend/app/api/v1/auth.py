"""Authentication endpoints backed by Supabase Auth."""

from typing import Any, Dict, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.deps import AuthenticatedUser, get_current_user, get_supabase_client
from app.core.config import Settings, get_settings
from app.db.supabase import (
    SupabaseApiError,
    SupabaseClient,
    SupabaseNotConfiguredError,
    get_supabase_status,
)
from app.schemas.auth import (
    AuthenticatedUserResponse,
    AuthSessionResponse,
    AuthStatusResponse,
    LoginRequest,
    MessageResponse,
    OAuthUrlResponse,
    PasswordResetRequest,
    PasswordUpdateRequest,
    RefreshTokenRequest,
    SignupRequest,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _resolve_safe_redirect_url(
    requested_url: Optional[str],
    default_path: str,
    settings: Settings,
) -> str:
    """Validate requested redirect URL against allowed frontend origins."""
    fallback = f"{settings.FRONTEND_URL.rstrip('/')}{default_path}"
    if not requested_url:
        return fallback

    parsed_requested = urlparse(requested_url.strip())
    if parsed_requested.scheme not in {"http", "https"} or not parsed_requested.netloc:
        return fallback

    allowed_origins = set()
    for origin in [settings.FRONTEND_URL, *settings.CORS_ORIGINS]:
        parsed_origin = urlparse(origin.strip())
        if parsed_origin.scheme and parsed_origin.netloc:
            allowed_origins.add((parsed_origin.scheme.lower(), parsed_origin.netloc.lower()))

    req_origin = (parsed_requested.scheme.lower(), parsed_requested.netloc.lower())
    if req_origin in allowed_origins:
        return requested_url.strip()

    return fallback


def _extract_user_summary(raw_user: Any) -> Optional[AuthenticatedUserResponse]:
    if not isinstance(raw_user, dict):
        return None
    user_id = raw_user.get("id")
    if not isinstance(user_id, str) or not user_id:
        return None
    metadata = raw_user.get("user_metadata") or {}
    full_name = ""
    avatar_url: Optional[str] = None
    if isinstance(metadata, dict):
        full_name = str(metadata.get("full_name") or metadata.get("name") or "")
        raw_avatar = metadata.get("avatar_url")
        avatar_url = str(raw_avatar) if raw_avatar else None

    return AuthenticatedUserResponse(
        id=user_id,
        email=str(raw_user.get("email") or ""),
        full_name=full_name,
        avatar_url=avatar_url,
    )


def _to_http_exception(exc: SupabaseApiError) -> HTTPException:
    status_code = exc.status_code if 400 <= exc.status_code < 600 else 400
    return HTTPException(status_code=status_code, detail=exc.message)


@router.get("/status", response_model=AuthStatusResponse, summary="Check auth readiness")
async def auth_status(settings: Settings = Depends(get_settings)) -> AuthStatusResponse:
    """Report whether Supabase Auth and Google OAuth are configured."""
    supa = get_supabase_status(settings)
    hint: Optional[str] = None
    if not supa.configured:
        hint = (
            "Supabase credentials are not configured yet. Add SUPABASE_URL and "
            "SUPABASE_ANON_KEY to backend/.env (and VITE_SUPABASE_* to frontend/.env)."
        )
    elif not supa.google_oauth_enabled:
        hint = (
            "Email authentication is configured. To enable Google OAuth, configure Google "
            "credentials in Supabase Auth Providers and set SUPABASE_GOOGLE_OAUTH_ENABLED=true."
        )
    return AuthStatusResponse(
        supabase_configured=supa.configured,
        google_oauth_enabled=supa.google_oauth_enabled,
        setup_hint=hint,
    )


@router.post(
    "/signup",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new Creator Bloom account",
)
async def signup(
    payload: SignupRequest,
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> AuthSessionResponse:
    """Register a user via Supabase Auth and return session or confirmation status."""
    safe_redirect = _resolve_safe_redirect_url(
        payload.email_redirect_to,
        "/auth/callback",
        settings,
    )
    try:
        data: Dict[str, Any] = await supabase.sign_up(
            email=payload.email,
            password=payload.password,
            full_name=payload.full_name,
            email_redirect_to=safe_redirect,
        )
    except SupabaseApiError as exc:
        raise _to_http_exception(exc) from exc

    access_token = data.get("access_token")
    refresh_token = data.get("refresh_token")
    user_summary = _extract_user_summary(data.get("user") or data)

    if isinstance(access_token, str) and access_token:
        return AuthSessionResponse(
            access_token=access_token,
            refresh_token=refresh_token if isinstance(refresh_token, str) else None,
            expires_in=data.get("expires_in"),
            requires_email_confirmation=False,
            message="Account created and signed in.",
            user=user_summary,
        )

    return AuthSessionResponse(
        requires_email_confirmation=True,
        message=(
            "Account created. Please check your inbox and confirm your email address "
            "before signing in."
        ),
        user=user_summary,
    )


@router.post("/login", response_model=AuthSessionResponse, summary="Sign in with email & password")
async def login(
    payload: LoginRequest,
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> AuthSessionResponse:
    """Authenticate an existing user against Supabase Auth."""
    try:
        data = await supabase.sign_in_with_password(
            email=payload.email,
            password=payload.password,
        )
    except SupabaseApiError as exc:
        raise _to_http_exception(exc) from exc

    access_token = data.get("access_token")
    if not isinstance(access_token, str) or not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication did not return a valid session token.",
        )

    return AuthSessionResponse(
        access_token=access_token,
        refresh_token=data.get("refresh_token"),
        expires_in=data.get("expires_in"),
        requires_email_confirmation=False,
        message="Signed in successfully.",
        user=_extract_user_summary(data.get("user")),
    )


@router.post("/refresh", response_model=AuthSessionResponse, summary="Refresh access token")
async def refresh_session(
    payload: RefreshTokenRequest,
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> AuthSessionResponse:
    """Exchange a Supabase refresh token for a renewed session."""
    try:
        data = await supabase.refresh_session(refresh_token=payload.refresh_token)
    except SupabaseApiError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=exc.message or "Session expired. Please sign in again.",
        ) from exc

    access_token = data.get("access_token")
    if not isinstance(access_token, str) or not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to refresh session. Please sign in again.",
        )

    return AuthSessionResponse(
        access_token=access_token,
        refresh_token=data.get("refresh_token"),
        expires_in=data.get("expires_in"),
        requires_email_confirmation=False,
        message="Session refreshed.",
        user=_extract_user_summary(data.get("user")),
    )


@router.post("/logout", response_model=MessageResponse, summary="Sign out active session")
async def logout(
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> MessageResponse:
    """Revoke the user's current session in Supabase Auth."""
    try:
        await supabase.sign_out(access_token=current_user.access_token)
    except SupabaseApiError as exc:
        raise _to_http_exception(exc) from exc

    return MessageResponse(message="Signed out successfully.")


@router.post(
    "/password-reset",
    response_model=MessageResponse,
    summary="Send password reset email",
)
async def request_password_reset(
    payload: PasswordResetRequest,
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Request a Supabase password recovery email."""
    safe_redirect = _resolve_safe_redirect_url(
        payload.redirect_to,
        "/reset-password",
        settings,
    )
    try:
        await supabase.send_password_reset(
            email=payload.email,
            redirect_to=safe_redirect,
        )
    except SupabaseApiError as exc:
        raise _to_http_exception(exc) from exc

    return MessageResponse(
        message="If an account matches that email, a password reset link has been sent."
    )


@router.post(
    "/password-update",
    response_model=MessageResponse,
    summary="Update password for authenticated or recovering user",
)
async def update_password(
    payload: PasswordUpdateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: SupabaseClient = Depends(get_supabase_client),
) -> MessageResponse:
    """Update password using a verified access or recovery Bearer token."""
    try:
        await supabase.update_password(
            access_token=current_user.access_token,
            new_password=payload.new_password,
        )
    except SupabaseApiError as exc:
        raise _to_http_exception(exc) from exc

    return MessageResponse(message="Password updated successfully.")


@router.get(
    "/oauth/google",
    response_model=OAuthUrlResponse,
    summary="Get Google OAuth authorize URL when configured",
)
async def google_oauth_url(
    redirect_to: Optional[str] = Query(default=None),
    supabase: SupabaseClient = Depends(get_supabase_client),
    settings: Settings = Depends(get_settings),
) -> OAuthUrlResponse:
    """Return the Supabase Google OAuth authorize URL if enabled, else 503."""
    safe_redirect = _resolve_safe_redirect_url(
        redirect_to,
        "/auth/callback",
        settings,
    )
    try:
        url = supabase.build_google_oauth_url(redirect_to=safe_redirect)
    except SupabaseNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return OAuthUrlResponse(provider="google", url=url)


@router.get(
    "/me",
    response_model=AuthenticatedUserResponse,
    summary="Get current authenticated user",
)
async def get_me(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUserResponse:
    """Protected endpoint returning the verified current user."""
    return AuthenticatedUserResponse(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        avatar_url=current_user.avatar_url,
    )
