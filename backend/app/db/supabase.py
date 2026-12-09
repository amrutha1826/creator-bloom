"""Supabase Auth, PostgREST, and Private Storage integration layer for Creator Bloom.

All user-scoped database and storage operations pass the user's own Bearer JWT
alongside the public anon key so PostgreSQL Row Level Security (RLS) and Storage
policies enforce ownership on every query and mutation. The service-role key is
never exposed to clients or used to bypass user RLS.
"""

from dataclasses import dataclass
from typing import Any, Dict, List, Optional
from urllib.parse import quote, urlencode

import httpx

from app.core.config import Settings


@dataclass(frozen=True)
class SupabaseStatus:
    """Reports whether Supabase environment variables are present."""

    configured: bool
    google_oauth_enabled: bool
    has_database_url: bool
    has_service_role_key: bool


def get_supabase_status(settings: Settings) -> SupabaseStatus:
    """Inspect whether Supabase credentials are configured without opening connections."""
    return SupabaseStatus(
        configured=bool(settings.SUPABASE_URL.strip() and settings.SUPABASE_ANON_KEY.strip()),
        google_oauth_enabled=bool(
            settings.SUPABASE_URL.strip()
            and settings.SUPABASE_ANON_KEY.strip()
            and settings.SUPABASE_GOOGLE_OAUTH_ENABLED
        ),
        has_database_url=bool(settings.DATABASE_URL.strip()),
        has_service_role_key=bool(settings.SUPABASE_SERVICE_ROLE_KEY.strip()),
    )


class SupabaseNotConfiguredError(Exception):
    """Raised when an operation requires Supabase credentials that are not configured."""


class SupabaseApiError(Exception):
    """Raised when Supabase Auth, PostgREST, or Storage returns an error response."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _extract_error_message(response: httpx.Response, fallback: str) -> str:
    try:
        data = response.json()
    except ValueError:
        return fallback

    if isinstance(data, dict):
        for key in ("msg", "message", "error_description", "error", "hint"):
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return fallback


def _validate_user_object_path(user_id: str, object_path: str) -> str:
    """Enforce that Storage object paths remain strictly inside `{user_id}/`."""
    cleaned = object_path.strip().lstrip("/")
    if not cleaned or ".." in cleaned.split("/") or not cleaned.startswith(f"{user_id}/"):
        raise SupabaseApiError(
            "Access denied: storage path must reside inside the authenticated user's folder.",
            status_code=403,
        )
    return cleaned


def build_postgrest_ilike_or_filter(search: str) -> Optional[str]:
    """Build a safe PostgREST `or` filter for `title` and `product_name` ilike search.

    Strips wildcard characters (`*`, `%`) to prevent wildcard injection, escapes
    backslashes and double quotes, and wraps the pattern in PostgREST double quotes
    so reserved characters (`(`, `)`, `,`, `:`, `.`) do not break URL grammar parsing.
    """
    cleaned = search.replace("*", "").replace("%", "").strip()
    if not cleaned:
        return None
    escaped = cleaned.replace("\\", "\\\\").replace('"', '\\"')
    pattern = f'"*{escaped}*"'
    return f"(title.ilike.{pattern},product_name.ilike.{pattern})"


class SupabaseClient:
    """Async HTTP client wrapping Supabase GoTrue Auth, PostgREST, and Storage APIs."""

    def __init__(
        self,
        *,
        supabase_url: str,
        anon_key: str,
        frontend_url: str = "http://localhost:5173",
        google_oauth_enabled: bool = False,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ) -> None:
        self.supabase_url = supabase_url.rstrip("/")
        self.anon_key = anon_key
        self.frontend_url = frontend_url.rstrip("/")
        self.google_oauth_enabled = google_oauth_enabled
        self._transport = transport

    def _base_headers(
        self,
        access_token: Optional[str] = None,
        *,
        content_type: str = "application/json",
    ) -> Dict[str, str]:
        headers = {
            "apikey": self.anon_key,
            "Accept": "application/json",
        }
        if content_type:
            headers["Content-Type"] = content_type
        if access_token:
            headers["Authorization"] = f"Bearer {access_token}"
        return headers

    async def _send_http(
        self,
        method: str,
        path: str,
        *,
        access_token: Optional[str] = None,
        json_body: Optional[Any] = None,
        content: Optional[bytes] = None,
        content_type: str = "application/json",
        params: Optional[Dict[str, str]] = None,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> httpx.Response:
        headers = self._base_headers(access_token, content_type=content_type)
        if extra_headers:
            headers.update(extra_headers)

        url = f"{self.supabase_url}{path}"
        async with httpx.AsyncClient(transport=self._transport, timeout=20.0) as client:
            try:
                response = await client.request(
                    method,
                    url,
                    headers=headers,
                    json=json_body,
                    content=content,
                    params=params,
                )
            except httpx.HTTPError as exc:
                raise SupabaseApiError(
                    "Unable to reach Supabase service. Verify SUPABASE_URL and network access.",
                    status_code=502,
                ) from exc

        if response.status_code >= 400:
            message = _extract_error_message(
                response,
                f"Supabase request failed with status {response.status_code}.",
            )
            status_code = response.status_code
            if status_code == 400 and "invalid login credentials" in message.lower():
                status_code = 401
            raise SupabaseApiError(message, status_code=status_code)

        return response

    async def _request(
        self,
        method: str,
        path: str,
        *,
        access_token: Optional[str] = None,
        json_body: Optional[Any] = None,
        params: Optional[Dict[str, str]] = None,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> Any:
        response = await self._send_http(
            method,
            path,
            access_token=access_token,
            json_body=json_body,
            params=params,
            extra_headers=extra_headers,
        )
        if response.status_code == 204 or not response.content:
            return None
        return response.json()

    # ------------------------------------------------------------------
    # Authentication (GoTrue)
    # ------------------------------------------------------------------
    async def sign_up(
        self,
        *,
        email: str,
        password: str,
        full_name: str,
        email_redirect_to: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Register a new user via Supabase Auth with email verification redirect_to."""
        target_redirect = email_redirect_to or f"{self.frontend_url}/auth/callback"
        payload = {
            "email": email,
            "password": password,
            "data": {"full_name": full_name.strip()},
        }
        return await self._request(
            "POST",
            "/auth/v1/signup",
            params={"redirect_to": target_redirect},
            json_body=payload,
        )

    async def sign_in_with_password(self, *, email: str, password: str) -> Dict[str, Any]:
        """Authenticate a user with email and password."""
        return await self._request(
            "POST",
            "/auth/v1/token",
            params={"grant_type": "password"},
            json_body={"email": email, "password": password},
        )

    async def refresh_session(self, *, refresh_token: str) -> Dict[str, Any]:
        """Exchange a refresh token for a fresh session."""
        return await self._request(
            "POST",
            "/auth/v1/token",
            params={"grant_type": "refresh_token"},
            json_body={"refresh_token": refresh_token},
        )

    async def sign_out(self, *, access_token: str) -> None:
        """Revoke the active Supabase user session."""
        await self._request("POST", "/auth/v1/logout", access_token=access_token)

    async def send_password_reset(
        self,
        *,
        email: str,
        redirect_to: Optional[str] = None,
    ) -> None:
        """Send a password recovery link redirecting to the frontend reset route."""
        target_redirect = redirect_to or f"{self.frontend_url}/reset-password"
        await self._request(
            "POST",
            "/auth/v1/recover",
            params={"redirect_to": target_redirect},
            json_body={"email": email},
        )

    async def update_password(self, *, access_token: str, new_password: str) -> Dict[str, Any]:
        """Update the authenticated or recovering user's password."""
        return await self._request(
            "PUT",
            "/auth/v1/user",
            access_token=access_token,
            json_body={"password": new_password},
        )

    async def get_user(self, *, access_token: str) -> Dict[str, Any]:
        """Verify an access token and return the Supabase auth user record."""
        return await self._request("GET", "/auth/v1/user", access_token=access_token)

    def build_google_oauth_url(self, *, redirect_to: Optional[str] = None) -> str:
        """Build the Supabase Google OAuth authorize URL when enabled."""
        if not self.google_oauth_enabled:
            raise SupabaseNotConfiguredError(
                "Google OAuth is not enabled. Configure Google client credentials in "
                "Supabase Auth Providers and set SUPABASE_GOOGLE_OAUTH_ENABLED=true."
            )
        target_redirect = redirect_to or f"{self.frontend_url}/auth/callback"
        query = urlencode({"provider": "google", "redirect_to": target_redirect})
        return f"{self.supabase_url}/auth/v1/authorize?{query}"

    # ------------------------------------------------------------------
    # Profiles (PostgREST, RLS enforced)
    # ------------------------------------------------------------------
    async def get_own_profile(self, *, access_token: str, user_id: str) -> Optional[Dict[str, Any]]:
        """Fetch the authenticated user's profile under Supabase RLS."""
        rows = await self._request(
            "GET",
            "/rest/v1/profiles",
            access_token=access_token,
            params={"id": f"eq.{user_id}", "select": "*"},
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def create_own_profile(
        self,
        *,
        access_token: str,
        user_id: str,
        email: str,
        full_name: str = "",
    ) -> Dict[str, Any]:
        """Insert an initial profile row for the authenticated user under RLS."""
        rows = await self._request(
            "POST",
            "/rest/v1/profiles",
            access_token=access_token,
            extra_headers={"Prefer": "return=representation"},
            json_body={"id": user_id, "email": email, "full_name": full_name},
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        raise SupabaseApiError("Failed to initialize profile record.", status_code=500)

    async def update_own_profile(
        self,
        *,
        access_token: str,
        user_id: str,
        updates: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Update mutable profile fields for the authenticated user under RLS."""
        rows = await self._request(
            "PATCH",
            "/rest/v1/profiles",
            access_token=access_token,
            params={"id": f"eq.{user_id}"},
            extra_headers={"Prefer": "return=representation"},
            json_body=updates,
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        raise SupabaseApiError("Profile record not found or inaccessible.", status_code=404)

    # ------------------------------------------------------------------
    # Projects CRUD (PostgREST, RLS enforced)
    # ------------------------------------------------------------------
    async def list_projects(
        self,
        *,
        access_token: str,
        user_id: str,
        category: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """List projects owned by the authenticated user under RLS."""
        params: Dict[str, str] = {
            "user_id": f"eq.{user_id}",
            "select": "*",
            "order": "updated_at.desc",
            "limit": str(limit),
            "offset": str(offset),
        }
        if category:
            params["product_category"] = f"eq.{category}"
        rows = await self._request(
            "GET",
            "/rest/v1/projects",
            access_token=access_token,
            params=params,
        )
        return rows if isinstance(rows, list) else []

    async def get_project(
        self,
        *,
        access_token: str,
        user_id: str,
        project_id: str,
    ) -> Optional[Dict[str, Any]]:
        """Fetch a single owned project or return None if missing/unauthorized."""
        rows = await self._request(
            "GET",
            "/rest/v1/projects",
            access_token=access_token,
            params={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}", "select": "*"},
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def create_project(
        self,
        *,
        access_token: str,
        user_id: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Create a new user-owned project row under RLS."""
        body = {**payload, "user_id": user_id}
        rows = await self._request(
            "POST",
            "/rest/v1/projects",
            access_token=access_token,
            extra_headers={"Prefer": "return=representation"},
            json_body=body,
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        raise SupabaseApiError("Failed to create project.", status_code=500)

    async def update_project(
        self,
        *,
        access_token: str,
        user_id: str,
        project_id: str,
        updates: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """Update an owned project under RLS."""
        rows = await self._request(
            "PATCH",
            "/rest/v1/projects",
            access_token=access_token,
            params={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
            extra_headers={"Prefer": "return=representation"},
            json_body=updates,
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def delete_project(
        self,
        *,
        access_token: str,
        user_id: str,
        project_id: str,
    ) -> Optional[Dict[str, Any]]:
        """Delete an owned project under RLS and return the deleted record if present."""
        rows = await self._request(
            "DELETE",
            "/rest/v1/projects",
            access_token=access_token,
            params={"id": f"eq.{project_id}", "user_id": f"eq.{user_id}"},
            extra_headers={"Prefer": "return=representation"},
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    # ------------------------------------------------------------------
    # Prompt Generations CRUD (PostgREST, RLS + DB owner trigger enforced)
    # ------------------------------------------------------------------
    async def list_prompt_generations(
        self,
        *,
        access_token: str,
        user_id: str,
        project_id: Optional[str] = None,
        product_category: Optional[str] = None,
        favorites_only: bool = False,
        search: Optional[str] = None,
        limit: int = 30,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """List saved prompt generations owned by the authenticated user."""
        params: Dict[str, str] = {
            "user_id": f"eq.{user_id}",
            "select": "*",
            "order": "created_at.desc",
            "limit": str(limit),
            "offset": str(offset),
        }
        if project_id:
            params["project_id"] = f"eq.{project_id}"
        if product_category:
            params["product_category"] = f"eq.{product_category}"
        if favorites_only:
            params["is_favorite"] = "eq.true"
        if search:
            or_filter = build_postgrest_ilike_or_filter(search)
            if or_filter:
                params["or"] = or_filter

        rows = await self._request(
            "GET",
            "/rest/v1/prompt_generations",
            access_token=access_token,
            params=params,
        )
        return rows if isinstance(rows, list) else []

    async def get_prompt_generation(
        self,
        *,
        access_token: str,
        user_id: str,
        generation_id: str,
    ) -> Optional[Dict[str, Any]]:
        """Fetch a single saved prompt generation owned by the user."""
        rows = await self._request(
            "GET",
            "/rest/v1/prompt_generations",
            access_token=access_token,
            params={"id": f"eq.{generation_id}", "user_id": f"eq.{user_id}", "select": "*"},
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def create_prompt_generation(
        self,
        *,
        access_token: str,
        user_id: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Persist a new prompt generation row under RLS."""
        body = {**payload, "user_id": user_id}
        rows = await self._request(
            "POST",
            "/rest/v1/prompt_generations",
            access_token=access_token,
            extra_headers={"Prefer": "return=representation"},
            json_body=body,
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        raise SupabaseApiError("Failed to save prompt generation.", status_code=500)

    async def update_prompt_generation(
        self,
        *,
        access_token: str,
        user_id: str,
        generation_id: str,
        updates: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """Update mutable fields (title, is_favorite, project_id) on an owned generation."""
        rows = await self._request(
            "PATCH",
            "/rest/v1/prompt_generations",
            access_token=access_token,
            params={"id": f"eq.{generation_id}", "user_id": f"eq.{user_id}"},
            extra_headers={"Prefer": "return=representation"},
            json_body=updates,
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    async def delete_prompt_generation(
        self,
        *,
        access_token: str,
        user_id: str,
        generation_id: str,
    ) -> Optional[Dict[str, Any]]:
        """Delete an owned prompt generation record under RLS."""
        rows = await self._request(
            "DELETE",
            "/rest/v1/prompt_generations",
            access_token=access_token,
            params={"id": f"eq.{generation_id}", "user_id": f"eq.{user_id}"},
            extra_headers={"Prefer": "return=representation"},
        )
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    # ------------------------------------------------------------------
    # Private Storage (reference-images bucket, user-folder RLS)
    # ------------------------------------------------------------------
    async def upload_reference_image(
        self,
        *,
        access_token: str,
        user_id: str,
        bucket: str,
        object_path: str,
        data: bytes,
        content_type: str,
    ) -> str:
        """Upload sanitized image bytes to `{user_id}/...` using user JWT."""
        safe_path = _validate_user_object_path(user_id, object_path)
        encoded_path = quote(safe_path, safe="/")
        await self._send_http(
            "POST",
            f"/storage/v1/object/{bucket}/{encoded_path}",
            access_token=access_token,
            content=data,
            content_type=content_type,
            extra_headers={"x-upsert": "false"},
        )
        return safe_path

    async def download_reference_image(
        self,
        *,
        access_token: str,
        user_id: str,
        bucket: str,
        object_path: str,
    ) -> bytes:
        """Download image bytes from `{user_id}/...` using user JWT."""
        safe_path = _validate_user_object_path(user_id, object_path)
        encoded_path = quote(safe_path, safe="/")
        response = await self._send_http(
            "GET",
            f"/storage/v1/object/{bucket}/{encoded_path}",
            access_token=access_token,
            content_type="",
        )
        return response.content

    async def create_signed_image_url(
        self,
        *,
        access_token: str,
        user_id: str,
        bucket: str,
        object_path: str,
        expires_in: int = 300,
    ) -> str:
        """Create a short-lived signed URL for an object in `{user_id}/...`."""
        safe_path = _validate_user_object_path(user_id, object_path)
        encoded_path = quote(safe_path, safe="/")
        payload = await self._request(
            "POST",
            f"/storage/v1/object/sign/{bucket}/{encoded_path}",
            access_token=access_token,
            json_body={"expiresIn": expires_in},
        )
        signed_rel = ""
        if isinstance(payload, dict):
            signed_rel = str(payload.get("signedURL") or payload.get("signedUrl") or "").strip()
        if not signed_rel:
            raise SupabaseApiError("Supabase Storage did not return a signed URL.", status_code=502)

        if signed_rel.startswith("http://") or signed_rel.startswith("https://"):
            return signed_rel
        if signed_rel.startswith("/storage/v1/"):
            return f"{self.supabase_url}{signed_rel}"
        if signed_rel.startswith("/"):
            return f"{self.supabase_url}/storage/v1{signed_rel}"
        return f"{self.supabase_url}/storage/v1/{signed_rel}"

    async def delete_reference_image(
        self,
        *,
        access_token: str,
        user_id: str,
        bucket: str,
        object_path: str,
    ) -> None:
        """Delete an owned object from `{user_id}/...` using user JWT."""
        safe_path = _validate_user_object_path(user_id, object_path)
        encoded_path = quote(safe_path, safe="/")
        await self._send_http(
            "DELETE",
            f"/storage/v1/object/{bucket}/{encoded_path}",
            access_token=access_token,
            content_type="",
        )
