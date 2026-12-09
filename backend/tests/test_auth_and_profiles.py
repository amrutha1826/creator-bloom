"""Tests for Phase 2 authentication, protected routes, profiles, and RLS forwarding."""

import asyncio
import json
from typing import Any, Dict, List

import httpx

from app.api.deps import get_supabase_client
from app.core.config import Settings, get_settings
from app.db.supabase import SupabaseClient
from app.main import app


class FakeSupabaseRecorder:
    """In-memory mock of Supabase Auth + PostgREST enforcing owner-only RLS."""

    def __init__(self, *, google_oauth_enabled: bool = False) -> None:
        self.google_oauth_enabled = google_oauth_enabled
        self.requests: List[Dict[str, Any]] = []
        self.active_tokens: Dict[str, Dict[str, Any]] = {
            "valid-jwt-user-1": {
                "id": "11111111-1111-1111-1111-111111111111",
                "email": "creator@example.com",
                "user_metadata": {"full_name": "Maya Lin"},
            }
        }
        self.profiles: Dict[str, Dict[str, Any]] = {
            "11111111-1111-1111-1111-111111111111": {
                "id": "11111111-1111-1111-1111-111111111111",
                "email": "creator@example.com",
                "full_name": "Maya Lin",
                "brand_name": "Bloom Botanicals",
                "primary_category": "Skincare & Beauty",
                "preferred_language": "en",
                "bio": "UGC skincare storyteller",
                "avatar_url": None,
                "role": "user",
                "created_at": "2026-12-08T10:00:00Z",
                "updated_at": "2026-12-08T10:00:00Z",
            },
            "22222222-2222-2222-2222-222222222222": {
                "id": "22222222-2222-2222-2222-222222222222",
                "email": "other@example.com",
                "full_name": "Other Creator",
                "brand_name": "Other Brand",
                "primary_category": "Consumer Tech",
                "preferred_language": "en",
                "bio": "Private bio",
                "avatar_url": None,
                "role": "user",
                "created_at": "2026-12-08T10:00:00Z",
                "updated_at": "2026-12-08T10:00:00Z",
            },
        }

    def handler(self, request: httpx.Request) -> httpx.Response:
        body_raw = request.content.decode("utf-8") if request.content else ""
        body = json.loads(body_raw) if body_raw else {}
        auth_header = request.headers.get("authorization", "")
        token = auth_header.removeprefix("Bearer ").strip()

        self.requests.append(
            {
                "method": request.method,
                "path": request.url.path,
                "query": str(request.url.query),
                "apikey": request.headers.get("apikey"),
                "authorization": auth_header,
                "body": body,
            }
        )

        # Auth: signup
        if request.url.path == "/auth/v1/signup" and request.method == "POST":
            email = body.get("email", "")
            if email == "exists@example.com":
                return httpx.Response(422, json={"msg": "User already registered"})
            return httpx.Response(
                200,
                json={
                    "access_token": "valid-jwt-user-1",
                    "refresh_token": "refresh-token-1",
                    "expires_in": 3600,
                    "user": {
                        "id": "11111111-1111-1111-1111-111111111111",
                        "email": email,
                        "user_metadata": body.get("data", {}),
                    },
                },
            )

        # Auth: login / refresh
        if request.url.path == "/auth/v1/token" and request.method == "POST":
            grant_type = request.url.params.get("grant_type")
            if grant_type == "password":
                if (
                    body.get("email") == "creator@example.com"
                    and body.get("password") == "BloomPass123"
                ):
                    return httpx.Response(
                        200,
                        json={
                            "access_token": "valid-jwt-user-1",
                            "refresh_token": "refresh-token-1",
                            "expires_in": 3600,
                            "user": self.active_tokens["valid-jwt-user-1"],
                        },
                    )
                return httpx.Response(400, json={"error_description": "Invalid login credentials"})

            if grant_type == "refresh_token":
                if body.get("refresh_token") == "refresh-token-1":
                    return httpx.Response(
                        200,
                        json={
                            "access_token": "valid-jwt-user-1",
                            "refresh_token": "refresh-token-2",
                            "expires_in": 3600,
                            "user": self.active_tokens["valid-jwt-user-1"],
                        },
                    )
                return httpx.Response(401, json={"message": "Invalid refresh token"})

        # Auth: get user
        if request.url.path == "/auth/v1/user" and request.method == "GET":
            user = self.active_tokens.get(token)
            if not user:
                return httpx.Response(401, json={"message": "Invalid JWT"})
            return httpx.Response(200, json=user)

        # Auth: update password
        if request.url.path == "/auth/v1/user" and request.method == "PUT":
            user = self.active_tokens.get(token)
            if not user:
                return httpx.Response(401, json={"message": "Invalid JWT"})
            return httpx.Response(200, json=user)

        # Auth: logout
        if request.url.path == "/auth/v1/logout" and request.method == "POST":
            if token not in self.active_tokens:
                return httpx.Response(401, json={"message": "Invalid JWT"})
            self.active_tokens.pop(token, None)
            return httpx.Response(204)

        # Auth: password recovery
        if request.url.path == "/auth/v1/recover" and request.method == "POST":
            return httpx.Response(200, json={})

        # PostgREST: profiles (simulate Supabase RLS using auth.uid() == id)
        if request.url.path == "/rest/v1/profiles":
            user = self.active_tokens.get(token)
            if not user:
                return httpx.Response(401, json={"message": "JWT required for RLS"})
            # Never allow service_role key in these tests
            assert request.headers.get("apikey") == "public-anon-key-test"

            uid = user["id"]
            if request.method == "GET":
                req_id = request.url.params.get("id", "")
                if req_id != f"eq.{uid}":
                    # RLS blocks access to any other user's row
                    return httpx.Response(200, json=[])
                return httpx.Response(200, json=[self.profiles[uid]])

            if request.method == "PATCH":
                req_id = request.url.params.get("id", "")
                if req_id != f"eq.{uid}":
                    return httpx.Response(200, json=[])
                # Simulate DB guard preventing role/id/email mutation
                allowed = {
                    k: v
                    for k, v in body.items()
                    if k in {"full_name", "brand_name", "primary_category", "preferred_language", "bio"}
                }
                self.profiles[uid].update(allowed)
                return httpx.Response(200, json=[self.profiles[uid]])

        return httpx.Response(404, json={"message": "Unhandled mock route"})

    def make_client(self) -> SupabaseClient:
        return SupabaseClient(
            supabase_url="https://example.supabase.co",
            anon_key="public-anon-key-test",
            frontend_url="http://localhost:5173",
            google_oauth_enabled=self.google_oauth_enabled,
            transport=httpx.MockTransport(self.handler),
        )


async def _api_call(
    method: str,
    path: str,
    *,
    json_body: Dict[str, Any] | None = None,
    headers: Dict[str, str] | None = None,
) -> httpx.Response:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        return await client.request(method, path, json=json_body, headers=headers)


def test_unconfigured_auth_status_and_safe_503() -> None:
    app.dependency_overrides.clear()
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None,
        SUPABASE_URL="",
        SUPABASE_ANON_KEY="",
        SUPABASE_GOOGLE_OAUTH_ENABLED=False,
    )
    try:
        status_res = asyncio.run(_api_call("GET", "/api/v1/auth/status"))
        assert status_res.status_code == 200
        data = status_res.json()
        assert data["supabase_configured"] is False
        assert data["google_oauth_enabled"] is False

        login_res = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/login",
                json_body={"email": "creator@example.com", "password": "Password123"},
            )
        )
        assert login_res.status_code == 503

        oauth_res = asyncio.run(_api_call("GET", "/api/v1/auth/oauth/google"))
        assert oauth_res.status_code == 503
    finally:
        app.dependency_overrides.clear()


def test_protected_routes_require_bearer_token() -> None:
    recorder = FakeSupabaseRecorder()
    app.dependency_overrides[get_supabase_client] = recorder.make_client
    try:
        for method, path in (
            ("GET", "/api/v1/auth/me"),
            ("POST", "/api/v1/auth/logout"),
            ("GET", "/api/v1/profiles/me"),
            ("PATCH", "/api/v1/profiles/me"),
        ):
            res = asyncio.run(_api_call(method, path, json_body={"full_name": "Test"} if method == "PATCH" else None))
            assert res.status_code == 401, f"Expected 401 for {method} {path}, got {res.status_code}"
    finally:
        app.dependency_overrides.clear()


def test_signup_validation_and_success() -> None:
    recorder = FakeSupabaseRecorder()
    app.dependency_overrides[get_supabase_client] = recorder.make_client
    try:
        weak = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/signup",
                json_body={"email": "new@example.com", "password": "weak", "full_name": "New"},
            )
        )
        assert weak.status_code == 422

        ok = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/signup",
                json_body={
                    "email": "new@example.com",
                    "password": "StrongPass1",
                    "full_name": "Maya Lin",
                    "email_redirect_to": "http://localhost:5173/auth/callback",
                },
            )
        )
        assert ok.status_code == 201
        payload = ok.json()
        assert payload["access_token"] == "valid-jwt-user-1"
        assert payload["user"]["email"] == "new@example.com"

        signup_calls = [r for r in recorder.requests if r["path"] == "/auth/v1/signup"]
        assert len(signup_calls) == 1
        assert "redirect_to=http%3A%2F%2Flocalhost%3A5173%2Fauth%2Fcallback" in signup_calls[0]["query"]
        assert "options" not in signup_calls[0]["body"]

        # Untrusted redirect origin falls back safely to configured frontend origin
        untrusted = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/signup",
                json_body={
                    "email": "safe@example.com",
                    "password": "StrongPass1",
                    "full_name": "Safe User",
                    "email_redirect_to": "https://evil.example/auth/callback",
                },
            )
        )
        assert untrusted.status_code == 201
        signup_calls = [r for r in recorder.requests if r["path"] == "/auth/v1/signup"]
        assert "redirect_to=http%3A%2F%2Flocalhost%3A5173%2Fauth%2Fcallback" in signup_calls[-1]["query"]
    finally:
        app.dependency_overrides.clear()


def test_login_invalid_and_valid_session_logout() -> None:
    recorder = FakeSupabaseRecorder()
    app.dependency_overrides[get_supabase_client] = recorder.make_client
    try:
        bad = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/login",
                json_body={"email": "creator@example.com", "password": "WrongPassword9"},
            )
        )
        assert bad.status_code == 401

        good = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/login",
                json_body={"email": "creator@example.com", "password": "BloomPass123"},
            )
        )
        assert good.status_code == 200
        token = good.json()["access_token"]
        auth_headers = {"Authorization": f"Bearer {token}"}

        me_res = asyncio.run(_api_call("GET", "/api/v1/auth/me", headers=auth_headers))
        assert me_res.status_code == 200
        assert me_res.json()["email"] == "creator@example.com"

        logout_res = asyncio.run(_api_call("POST", "/api/v1/auth/logout", headers=auth_headers))
        assert logout_res.status_code == 200

        # Token is now revoked; subsequent protected request must fail with 401
        after_logout = asyncio.run(_api_call("GET", "/api/v1/auth/me", headers=auth_headers))
        assert after_logout.status_code == 401
    finally:
        app.dependency_overrides.clear()


def test_password_reset_and_google_oauth_gating() -> None:
    recorder = FakeSupabaseRecorder(google_oauth_enabled=False)
    app.dependency_overrides[get_supabase_client] = recorder.make_client
    try:
        reset_res = asyncio.run(
            _api_call(
                "POST",
                "/api/v1/auth/password-reset",
                json_body={
                    "email": "creator@example.com",
                    "redirect_to": "http://localhost:5173/reset-password",
                },
            )
        )
        assert reset_res.status_code == 200
        recover_calls = [r for r in recorder.requests if r["path"] == "/auth/v1/recover"]
        assert len(recover_calls) == 1
        assert "redirect_to=http%3A%2F%2Flocalhost%3A5173%2Freset-password" in recover_calls[0]["query"]

        oauth_disabled = asyncio.run(_api_call("GET", "/api/v1/auth/oauth/google"))
        assert oauth_disabled.status_code == 503

        recorder.google_oauth_enabled = True
        oauth_enabled = asyncio.run(_api_call("GET", "/api/v1/auth/oauth/google"))
        assert oauth_enabled.status_code == 200
        assert "provider=google" in oauth_enabled.json()["url"]
    finally:
        app.dependency_overrides.clear()


def test_profile_fetch_update_and_rls_user_jwt_enforcement() -> None:
    recorder = FakeSupabaseRecorder()
    app.dependency_overrides[get_supabase_client] = recorder.make_client
    headers = {"Authorization": "Bearer valid-jwt-user-1"}
    try:
        get_res = asyncio.run(_api_call("GET", "/api/v1/profiles/me", headers=headers))
        assert get_res.status_code == 200
        assert get_res.json()["brand_name"] == "Bloom Botanicals"

        # Empty PATCH rejected
        empty_patch = asyncio.run(_api_call("PATCH", "/api/v1/profiles/me", headers=headers, json_body={}))
        assert empty_patch.status_code == 422

        # Attempt to escalate role is ignored/excluded by schema & RLS
        patch_res = asyncio.run(
            _api_call(
                "PATCH",
                "/api/v1/profiles/me",
                headers=headers,
                json_body={
                    "brand_name": "Petal & Tech",
                    "primary_category": "Consumer Tech",
                    "role": "admin",
                },
            )
        )
        assert patch_res.status_code == 200
        updated = patch_res.json()
        assert updated["brand_name"] == "Petal & Tech"
        assert updated["primary_category"] == "Consumer Tech"
        assert updated["role"] == "user"

        # Verify PostgREST received user JWT and anon key (never service role)
        profile_calls = [r for r in recorder.requests if r["path"] == "/rest/v1/profiles"]
        assert len(profile_calls) == 2
        for call in profile_calls:
            assert call["authorization"] == "Bearer valid-jwt-user-1"
            assert call["apikey"] == "public-anon-key-test"
    finally:
        app.dependency_overrides.clear()
