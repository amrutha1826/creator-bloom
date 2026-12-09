"""Tests for Phase 3 Step 3: Projects, Prompt History, Private Storage, Consent, RLS, and Studio API."""

import asyncio
import io
import json
from types import SimpleNamespace
from typing import Any, Dict, List, Optional
from urllib.parse import unquote
from uuid import uuid4

import httpx
from PIL import Image
from google.genai import errors as genai_errors

from app.api.deps import (
    get_prompt_studio_engine,
    get_studio_rate_limiter,
    get_supabase_client,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.supabase import (
    SupabaseApiError,
    SupabaseClient,
    _validate_user_object_path,
    build_postgrest_ilike_or_filter,
)
from app.main import app
from app.providers.gemini_provider import GeminiProvider
from app.services.prompt_engine import PromptStudioEngine
from tests.test_prompt_engine_and_gemini import _fake_interaction, _sample_ugc_pack_payload

USER_A_ID = "11111111-1111-1111-1111-111111111111"
USER_B_ID = "22222222-2222-2222-2222-222222222222"


def _make_png_bytes(width: int = 64, height: int = 64) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(235, 190, 200))
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_jpeg_with_exif(width: int = 1200, height: int = 800) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(240, 228, 215))
    exif = img.getexif()
    exif[271] = "SecretCameraBrand"  # Make tag
    img.save(buf, format="JPEG", exif=exif)
    return buf.getvalue()


class FakePhase3Supabase:
    """In-memory mock of Supabase Auth + PostgREST + Private Storage enforcing owner RLS."""

    def __init__(self) -> None:
        self.users = {
            "token-user-a": {"id": USER_A_ID, "email": "a@example.com", "user_metadata": {"full_name": "User A"}},
            "token-user-b": {"id": USER_B_ID, "email": "b@example.com", "user_metadata": {"full_name": "User B"}},
        }
        self.projects: Dict[str, Dict[str, Any]] = {}
        self.prompts: Dict[str, Dict[str, Any]] = {}
        self.storage: Dict[str, bytes] = {}
        self.http_log: List[Dict[str, Any]] = []
        self.fail_signed_url: bool = False
        self.fail_project_update: bool = False

    def _auth_user(self, request: httpx.Request) -> Optional[Dict[str, Any]]:
        auth_header = request.headers.get("authorization", "")
        token = auth_header.removeprefix("Bearer ").strip()
        return self.users.get(token)

    def handler(self, request: httpx.Request) -> httpx.Response:
        user = self._auth_user(request)
        if not user:
            return httpx.Response(401, json={"message": "Unauthorized"})

        # Never permit service_role key
        assert request.headers.get("apikey") == "public-anon-key-test"
        uid = user["id"]
        path = request.url.path

        self.http_log.append(
            {
                "method": request.method,
                "path": path,
                "user_id": uid,
                "authorization": request.headers.get("authorization"),
            }
        )

        if path == "/auth/v1/user" and request.method == "GET":
            return httpx.Response(200, json=user)

        # PostgREST: projects
        if path == "/rest/v1/projects":
            if request.method == "GET":
                req_id = request.url.params.get("id", "").removeprefix("eq.")
                cat = request.url.params.get("product_category", "").removeprefix("eq.")
                rows = [p for p in self.projects.values() if p["user_id"] == uid]
                if req_id:
                    rows = [p for p in rows if p["id"] == req_id]
                if cat:
                    rows = [p for p in rows if p["product_category"] == cat]
                return httpx.Response(200, json=rows)

            if request.method == "POST":
                body = json.loads(request.content.decode("utf-8"))
                pid = str(uuid4())
                row = {
                    "id": pid,
                    "user_id": uid,
                    "title": body["title"],
                    "product_name": body["product_name"],
                    "product_category": body["product_category"],
                    "brand_name": body.get("brand_name", ""),
                    "target_audience": body.get("target_audience", ""),
                    "preferred_language": body.get("preferred_language", "en"),
                    "reference_image_path": body.get("reference_image_path"),
                    "reference_analysis": body.get("reference_analysis"),
                    "created_at": "2026-12-08T12:00:00Z",
                    "updated_at": "2026-12-08T12:00:00Z",
                }
                self.projects[pid] = row
                return httpx.Response(201, json=[row])

            if request.method == "PATCH":
                if self.fail_project_update:
                    return httpx.Response(500, json={"message": "Simulated DB update failure"})
                req_id = request.url.params.get("id", "").removeprefix("eq.")
                body = json.loads(request.content.decode("utf-8"))
                row = self.projects.get(req_id)
                if not row or row["user_id"] != uid:
                    return httpx.Response(200, json=[])
                row.update(body)
                return httpx.Response(200, json=[row])

            if request.method == "DELETE":
                req_id = request.url.params.get("id", "").removeprefix("eq.")
                row = self.projects.get(req_id)
                if not row or row["user_id"] != uid:
                    return httpx.Response(200, json=[])
                del self.projects[req_id]
                return httpx.Response(200, json=[row])

        # PostgREST: prompt_generations
        if path == "/rest/v1/prompt_generations":
            if request.method == "GET":
                req_id = request.url.params.get("id", "").removeprefix("eq.")
                proj_id = request.url.params.get("project_id", "").removeprefix("eq.")
                cat = request.url.params.get("product_category", "").removeprefix("eq.")
                fav = request.url.params.get("is_favorite", "")
                or_clause = request.url.params.get("or", "")
                rows = [g for g in self.prompts.values() if g["user_id"] == uid]
                if req_id:
                    rows = [g for g in rows if g["id"] == req_id]
                if proj_id:
                    rows = [g for g in rows if g["project_id"] == proj_id]
                if cat:
                    rows = [g for g in rows if g["product_category"] == cat]
                if fav == "eq.true":
                    rows = [g for g in rows if g["is_favorite"]]
                if or_clause:
                    # Simulate PostgREST requiring quoted patterns when reserved chars appear
                    prefix = '(title.ilike."'
                    if not or_clause.startswith(prefix) or not or_clause.endswith('")'):
                        return httpx.Response(400, json={"message": "failed to parse logic tree"})
                    pattern_body = or_clause[len(prefix) : or_clause.find('",product_name.ilike.')]
                    term = (
                        pattern_body.strip("*")
                        .replace('\\"', '"')
                        .replace("\\\\", "\\")
                        .lower()
                    )
                    rows = [
                        g
                        for g in rows
                        if term in g["title"].lower() or term in g["product_name"].lower()
                    ]
                return httpx.Response(200, json=rows)

            if request.method == "POST":
                body = json.loads(request.content.decode("utf-8"))
                # Enforce DB-level same-owner project check
                proj_id = body.get("project_id")
                if proj_id is not None:
                    proj = self.projects.get(proj_id)
                    if not proj or proj["user_id"] != uid:
                        return httpx.Response(409, json={"message": "project_id must belong to owner"})
                gid = str(uuid4())
                row = {
                    "id": gid,
                    "user_id": uid,
                    "project_id": proj_id,
                    "title": body["title"],
                    "product_name": body["product_name"],
                    "product_category": body["product_category"],
                    "output_mode": body["output_mode"],
                    "target_tool": body["target_tool"],
                    "language": body.get("language", "en"),
                    "input_brief": body.get("input_brief", {}),
                    "generated_output": body["generated_output"],
                    "provider_name": body["provider_name"],
                    "model_name": body["model_name"],
                    "token_usage": body.get("token_usage", {}),
                    "is_favorite": body.get("is_favorite", False),
                    "created_at": "2026-12-08T12:00:00Z",
                    "updated_at": "2026-12-08T12:00:00Z",
                }
                self.prompts[gid] = row
                return httpx.Response(201, json=[row])

            if request.method == "PATCH":
                if self.fail_project_update:
                    return httpx.Response(500, json={"message": "Simulated DB update failure"})
                req_id = request.url.params.get("id", "").removeprefix("eq.")
                body = json.loads(request.content.decode("utf-8"))
                row = self.prompts.get(req_id)
                if not row or row["user_id"] != uid:
                    return httpx.Response(200, json=[])
                if "project_id" in body and body["project_id"] is not None:
                    proj = self.projects.get(body["project_id"])
                    if not proj or proj["user_id"] != uid:
                        return httpx.Response(409, json={"message": "project_id must belong to owner"})
                row.update(body)
                return httpx.Response(200, json=[row])

            if request.method == "DELETE":
                req_id = request.url.params.get("id", "").removeprefix("eq.")
                row = self.prompts.get(req_id)
                if not row or row["user_id"] != uid:
                    return httpx.Response(200, json=[])
                del self.prompts[req_id]
                return httpx.Response(200, json=[row])

        # Storage: signed URL
        if path.startswith("/storage/v1/object/sign/reference-images/"):
            if self.fail_signed_url:
                return httpx.Response(502, json={"message": "Simulated signed URL failure"})
            obj_path = unquote(path.removeprefix("/storage/v1/object/sign/reference-images/"))
            if not obj_path.startswith(f"{uid}/") or obj_path not in self.storage:
                return httpx.Response(403, json={"message": "Storage RLS denied"})
            return httpx.Response(200, json={"signedURL": f"/object/sign/reference-images/{obj_path}?token=signed"})

        # Storage: upload / delete
        if path.startswith("/storage/v1/object/reference-images/"):
            obj_path = unquote(path.removeprefix("/storage/v1/object/reference-images/"))
            if not obj_path.startswith(f"{uid}/"):
                return httpx.Response(403, json={"message": "Storage RLS denied"})
            if request.method == "POST":
                self.storage[obj_path] = bytes(request.content)
                return httpx.Response(200, json={"Key": f"reference-images/{obj_path}"})
            if request.method == "DELETE":
                if obj_path not in self.storage:
                    return httpx.Response(404, json={"message": "Object not found"})
                del self.storage[obj_path]
                return httpx.Response(200, json={"message": "Deleted"})

        return httpx.Response(404, json={"message": "Unhandled route"})

    def make_client(self) -> SupabaseClient:
        return SupabaseClient(
            supabase_url="https://example.supabase.co",
            anon_key="public-anon-key-test",
            frontend_url="http://localhost:5173",
            transport=httpx.MockTransport(self.handler),
        )


def _test_settings(*, api_key: str = "test-gemini-key") -> Settings:
    return Settings(
        _env_file=None,
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_ANON_KEY="public-anon-key-test",
        AI_PROVIDER="gemini",
        AI_API_KEY=api_key,
        AI_MODEL="gemini-3.5-flash-lite",
        STUDIO_RATE_LIMIT_PER_MINUTE=5,
    )


async def _call(
    method: str,
    path: str,
    *,
    json_body: Any = None,
    headers: Optional[Dict[str, str]] = None,
    data: Optional[Dict[str, Any]] = None,
    files: Any = None,
) -> httpx.Response:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        return await client.request(method, path, json=json_body, headers=headers, data=data, files=files)


def test_studio_status_and_unauthenticated_access_blocked() -> None:
    app.dependency_overrides.clear()
    app.dependency_overrides[get_settings] = lambda: _test_settings(api_key="")
    try:
        status_res = asyncio.run(_call("GET", "/api/v1/studio/status"))
        assert status_res.status_code == 200
        status_data = status_res.json()
        assert status_data["ai_configured"] is False
        assert status_data["default_model"] == "gemini-3.5-flash-lite"
        assert "gemini-3.5-flash-lite" in status_data["available_models"]
        assert "gemini-3.8-flash" in status_data["available_models"]
        assert status_data["requires_explicit_consent"] is True
        assert "Gemini" in status_data["privacy_disclosure"]

        supa = FakePhase3Supabase()
        app.dependency_overrides[get_supabase_client] = supa.make_client

        random_id = str(uuid4())
        for method, path in (
            ("GET", "/api/v1/projects"),
            ("POST", "/api/v1/projects"),
            ("GET", f"/api/v1/projects/{random_id}"),
            ("GET", f"/api/v1/projects/{random_id}/reference-image-url"),
            ("GET", "/api/v1/prompts"),
            ("GET", f"/api/v1/prompts/{random_id}"),
            ("POST", "/api/v1/studio/generate"),
            ("POST", "/api/v1/studio/analyze-image"),
        ):
            res = asyncio.run(_call(method, path))
            assert res.status_code == 401, f"Expected 401 on {method} {path}, got {res.status_code}"
    finally:
        app.dependency_overrides.clear()


def test_consent_required_before_gemini_or_storage() -> None:
    supa = FakePhase3Supabase()
    called_ai = [False]

    async def should_not_run(**_kwargs: Any) -> SimpleNamespace:
        called_ai[0] = True
        return _fake_interaction({})

    provider = GeminiProvider(api_key="test-key", interactions_create_fn=should_not_run)
    engine = PromptStudioEngine(provider=provider)

    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: SlidingWindowRateLimiter(max_requests=10)

    headers = {"Authorization": "Bearer token-user-a"}
    try:
        gen_no_consent = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers,
                json_body={
                    "product_name": "Hydra Glow Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Lightweight peptide serum in frosted glass dropper bottle.",
                    "ai_consent_accepted": False,
                },
            )
        )
        assert gen_no_consent.status_code == 422
        assert called_ai[0] is False

        img_no_consent = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers,
                data={"ai_consent_accepted": "false"},
                files={"file": ("product.png", _make_png_bytes(), "image/png")},
            )
        )
        assert img_no_consent.status_code == 422
        assert called_ai[0] is False
        assert len(supa.storage) == 0
    finally:
        app.dependency_overrides.clear()


def test_cross_user_isolation_for_projects_prompts_and_storage() -> None:
    supa = FakePhase3Supabase()
    expected_pack = _sample_ugc_pack_payload()

    async def fake_create(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(expected_pack)

    provider = GeminiProvider(api_key="test-key", interactions_create_fn=fake_create)
    engine = PromptStudioEngine(provider=provider)

    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: SlidingWindowRateLimiter(max_requests=20)

    headers_a = {"Authorization": "Bearer token-user-a"}
    headers_b = {"Authorization": "Bearer token-user-b"}

    try:
        # User A creates a project
        proj_res = asyncio.run(
            _call(
                "POST",
                "/api/v1/projects",
                headers=headers_a,
                json_body={
                    "title": "Lumen Launch",
                    "product_name": "Lumen Desk Lamp",
                    "product_category": "Consumer Tech",
                },
            )
        )
        assert proj_res.status_code == 201
        project_a_id = proj_res.json()["id"]

        # User A generates a prompt linked to User A's project (using Flash-Lite override)
        gen_res = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "project_id": project_a_id,
                    "product_name": "Lumen Desk Lamp",
                    "product_category": "Consumer Tech",
                    "product_description": "Cordless warm-dimming aluminum desk lamp with glare-free optics.",
                    "model_preference": "gemini-3.5-flash-lite",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert gen_res.status_code == 201
        gen_data = gen_res.json()
        assert gen_data["model_name"] == "gemini-3.5-flash-lite"
        gen_a_id = gen_data["id"]

        # User B cannot view, update, or delete User A's project
        assert asyncio.run(_call("GET", f"/api/v1/projects/{project_a_id}", headers=headers_b)).status_code == 404
        assert (
            asyncio.run(
                _call(
                    "PATCH",
                    f"/api/v1/projects/{project_a_id}",
                    headers=headers_b,
                    json_body={"title": "Hijacked"},
                )
            ).status_code
            == 404
        )
        assert asyncio.run(_call("DELETE", f"/api/v1/projects/{project_a_id}", headers=headers_b)).status_code == 404

        # User B cannot link a prompt generation to User A's project
        cross_gen = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_b,
                json_body={
                    "project_id": project_a_id,
                    "product_name": "Test Item",
                    "product_category": "Consumer Tech",
                    "product_description": "Attempting to reference User A's private project.",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert cross_gen.status_code == 404

        # User B cannot view, favorite, or delete User A's prompt generation
        assert asyncio.run(_call("GET", f"/api/v1/prompts/{gen_a_id}", headers=headers_b)).status_code == 404
        assert (
            asyncio.run(
                _call(
                    "PATCH",
                    f"/api/v1/prompts/{gen_a_id}",
                    headers=headers_b,
                    json_body={"is_favorite": True},
                )
            ).status_code
            == 404
        )
        assert asyncio.run(_call("DELETE", f"/api/v1/prompts/{gen_a_id}", headers=headers_b)).status_code == 404

        # User B's list endpoints return empty
        assert asyncio.run(_call("GET", "/api/v1/projects", headers=headers_b)).json() == []
        assert asyncio.run(_call("GET", "/api/v1/prompts", headers=headers_b)).json() == []

        # User A can favorite & delete their own generation
        fav_res = asyncio.run(
            _call(
                "PATCH",
                f"/api/v1/prompts/{gen_a_id}",
                headers=headers_a,
                json_body={"is_favorite": True},
            )
        )
        assert fav_res.status_code == 200
        assert fav_res.json()["is_favorite"] is True

        # Storage path validation blocks cross-user paths and traversal
        for bad_path in (f"{USER_B_ID}/file.png", f"{USER_A_ID}/../{USER_B_ID}/file.png", "/root/a.png"):
            try:
                _validate_user_object_path(USER_A_ID, bad_path)
                assert False, f"Expected 403 for {bad_path}"
            except SupabaseApiError as exc:
                assert exc.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_private_image_upload_exif_strip_signed_url_and_validation() -> None:
    supa = FakePhase3Supabase()
    analysis_payload = {
        "product_type": "Aluminum Desk Lamp",
        "visual_summary": "Matte beige cordless desk lamp.",
        "dominant_colors": ["beige"],
        "materials_and_finish": ["matte aluminum"],
        "packaging_or_text_cues": [],
        "suggested_settings_and_lighting": ["warm desk light"],
        "ugc_staging_ideas": ["hand touching dimmer base"],
    }

    async def fake_vision(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(analysis_payload)

    provider = GeminiProvider(api_key="test-key", interactions_create_fn=fake_vision)
    engine = PromptStudioEngine(provider=provider)

    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: SlidingWindowRateLimiter(max_requests=20)

    headers_a = {"Authorization": "Bearer token-user-a"}
    headers_b = {"Authorization": "Bearer token-user-b"}

    try:
        proj_res = asyncio.run(
            _call(
                "POST",
                "/api/v1/projects",
                headers=headers_a,
                json_body={
                    "title": "Lamp Project",
                    "product_name": "Lumen Lamp",
                    "product_category": "Consumer Tech",
                },
            )
        )
        project_id = proj_res.json()["id"]

        # Reject invalid image bytes disguised as JPEG
        bad_bytes = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true"},
                files={"file": ("fake.jpg", b"not-a-jpeg", "image/jpeg")},
            )
        )
        assert bad_bytes.status_code == 422

        # Upload oversized/EXIF JPEG -> resized <=1024px, EXIF stripped, stored under user A folder
        jpeg_with_exif = _make_jpeg_with_exif(1200, 800)
        ok = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true", "project_id": project_id},
                files={"file": ("lamp.jpg", jpeg_with_exif, "image/jpeg")},
            )
        )
        assert ok.status_code == 200
        res_data = ok.json()
        assert res_data["storage_path"].startswith(f"{USER_A_ID}/")
        assert res_data["project_updated"] is True
        assert "token=signed" in res_data["signed_url"]

        stored_bytes = supa.storage[res_data["storage_path"]]
        assert b"SecretCameraBrand" not in stored_bytes
        with Image.open(io.BytesIO(stored_bytes)) as sanitized_img:
            assert max(sanitized_img.size) <= 1024

        # User B cannot request signed URL or delete User A's reference image
        assert (
            asyncio.run(
                _call("GET", f"/api/v1/projects/{project_id}/reference-image-url", headers=headers_b)
            ).status_code
            == 404
        )
        assert (
            asyncio.run(
                _call("DELETE", f"/api/v1/projects/{project_id}/reference-image", headers=headers_b)
            ).status_code
            == 404
        )
    finally:
        app.dependency_overrides.clear()


def test_studio_rate_limit_and_error_cleanup() -> None:
    supa = FakePhase3Supabase()
    limiter = SlidingWindowRateLimiter(max_requests=1, window_seconds=60.0)

    async def fail_429(**_kwargs: Any) -> None:
        raise genai_errors.APIError(429, {"error": {"message": "Quota exceeded"}})

    provider = GeminiProvider(api_key="test-key", interactions_create_fn=fail_429)
    engine = PromptStudioEngine(provider=provider)

    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: limiter

    headers_a = {"Authorization": "Bearer token-user-a"}
    try:
        # First call fails upstream 429 and cleans up orphaned Storage file
        up_fail = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true"},
                files={"file": ("ok.png", _make_png_bytes(), "image/png")},
            )
        )
        assert up_fail.status_code == 429
        assert len(supa.storage) == 0

        # Second call within 60s hits per-user rate limiter (429 + Retry-After)
        rate_limited = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "product_name": "Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Hydrating botanical serum for daily glow.",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert rate_limited.status_code == 429
        assert "retry-after" in rate_limited.headers
    finally:
        app.dependency_overrides.clear()


def test_postgrest_search_escaping_and_filter_queries() -> None:
    assert (
        build_postgrest_ilike_or_filter("Serum (30ml)")
        == '(title.ilike."*Serum (30ml)*",product_name.ilike."*Serum (30ml)*")'
    )
    assert (
        build_postgrest_ilike_or_filter("Skin: Care")
        == '(title.ilike."*Skin: Care*",product_name.ilike."*Skin: Care*")'
    )
    assert (
        build_postgrest_ilike_or_filter("Product, Pack")
        == '(title.ilike."*Product, Pack*",product_name.ilike."*Product, Pack*")'
    )
    assert (
        build_postgrest_ilike_or_filter('Quote "A" \\ * %')
        == '(title.ilike."*Quote \\"A\\" \\\\*",product_name.ilike."*Quote \\"A\\" \\\\*")'
    )
    assert build_postgrest_ilike_or_filter("  ***%%%  ") is None

    supa = FakePhase3Supabase()
    expected_pack = _sample_ugc_pack_payload()

    async def fake_create(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(expected_pack)

    engine = PromptStudioEngine(
        provider=GeminiProvider(api_key="test-key", interactions_create_fn=fake_create)
    )
    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: SlidingWindowRateLimiter(max_requests=20)

    headers_a = {"Authorization": "Bearer token-user-a"}
    try:
        for title in ("Hydra Serum (30ml)", "Skin: Care Kit", "Product, Pack Bundle"):
            res = asyncio.run(
                _call(
                    "POST",
                    "/api/v1/studio/generate",
                    headers=headers_a,
                    json_body={
                        "title": title,
                        "product_name": title,
                        "product_category": "Skincare & Beauty",
                        "product_description": "Hydrating botanical skincare kit for daily use.",
                        "ai_consent_accepted": True,
                    },
                )
            )
            assert res.status_code == 201

        for query in ("Serum (30ml)", "Skin: Care", "Product, Pack"):
            filtered = asyncio.run(
                _call(
                    "GET",
                    f"/api/v1/prompts?{httpx.QueryParams({'search': query})}",
                    headers=headers_a,
                )
            )
            assert filtered.status_code == 200
            assert len(filtered.json()) == 1
    finally:
        app.dependency_overrides.clear()


def test_rate_limit_not_consumed_by_invalid_requests() -> None:
    supa = FakePhase3Supabase()
    limiter = SlidingWindowRateLimiter(max_requests=1, window_seconds=60.0)
    expected_pack = _sample_ugc_pack_payload()

    async def fake_create(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(expected_pack)

    engine = PromptStudioEngine(
        provider=GeminiProvider(api_key="test-key", interactions_create_fn=fake_create)
    )
    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: limiter

    headers_a = {"Authorization": "Bearer token-user-a"}
    try:
        # 1. Missing consent (422) must NOT consume rate limit
        r1 = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "product_name": "Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Hydrating botanical serum for daily glow.",
                    "ai_consent_accepted": False,
                },
            )
        )
        assert r1.status_code == 422

        # 2. Unsupported model (422) must NOT consume rate limit
        r2 = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "product_name": "Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Hydrating botanical serum for daily glow.",
                    "model_preference": "gemini-2.5-flash",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert r2.status_code == 422

        # 3. Non-owned project (404) must NOT consume rate limit
        r3 = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "project_id": str(uuid4()),
                    "product_name": "Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Hydrating botanical serum for daily glow.",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert r3.status_code == 404

        # 4. Invalid image upload (422) must NOT consume rate limit
        r4 = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true"},
                files={"file": ("bad.jpg", b"not-jpeg", "image/jpeg")},
            )
        )
        assert r4.status_code == 422

        # 5. The first valid AI request MUST still succeed!
        ok = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "product_name": "Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Hydrating botanical serum for daily glow.",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert ok.status_code == 201

        # 6. Second valid request now hits 429
        over = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/generate",
                headers=headers_a,
                json_body={
                    "product_name": "Serum",
                    "product_category": "Skincare & Beauty",
                    "product_description": "Hydrating botanical serum for daily glow.",
                    "ai_consent_accepted": True,
                },
            )
        )
        assert over.status_code == 429
    finally:
        app.dependency_overrides.clear()


def test_orphan_storage_cleanup_on_signed_url_and_project_update_failures() -> None:
    supa = FakePhase3Supabase()
    analysis_payload = {
        "product_type": "Glass Dropper Bottle",
        "visual_summary": "Frosted glass serum bottle.",
        "dominant_colors": ["blush pink"],
        "materials_and_finish": ["frosted glass"],
        "packaging_or_text_cues": [],
        "suggested_settings_and_lighting": ["morning window light"],
        "ugc_staging_ideas": ["dropper held above hand"],
    }

    async def fake_vision(**_kwargs: Any) -> SimpleNamespace:
        return _fake_interaction(analysis_payload)

    engine = PromptStudioEngine(
        provider=GeminiProvider(api_key="test-key", interactions_create_fn=fake_vision)
    )
    app.dependency_overrides[get_settings] = _test_settings
    app.dependency_overrides[get_supabase_client] = supa.make_client
    app.dependency_overrides[get_prompt_studio_engine] = lambda: engine
    app.dependency_overrides[get_studio_rate_limiter] = lambda: SlidingWindowRateLimiter(max_requests=20)

    headers_a = {"Authorization": "Bearer token-user-a"}
    try:
        proj_res = asyncio.run(
            _call(
                "POST",
                "/api/v1/projects",
                headers=headers_a,
                json_body={
                    "title": "Serum Launch",
                    "product_name": "Glow Serum",
                    "product_category": "Skincare & Beauty",
                },
            )
        )
        project_id = proj_res.json()["id"]

        # Seed original project image successfully
        first_up = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true", "project_id": project_id},
                files={"file": ("original.png", _make_png_bytes(), "image/png")},
            )
        )
        assert first_up.status_code == 200
        original_path = first_up.json()["storage_path"]
        assert list(supa.storage.keys()) == [original_path]

        # Case 1: Signed URL creation fails -> new image cleaned up, original preserved
        supa.fail_signed_url = True
        fail_signed = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true", "project_id": project_id},
                files={"file": ("new1.png", _make_png_bytes(), "image/png")},
            )
        )
        assert fail_signed.status_code == 502
        assert list(supa.storage.keys()) == [original_path]
        assert supa.projects[project_id]["reference_image_path"] == original_path

        # Case 2: Project DB update fails -> new image cleaned up, original preserved
        supa.fail_signed_url = False
        supa.fail_project_update = True
        fail_db = asyncio.run(
            _call(
                "POST",
                "/api/v1/studio/analyze-image",
                headers=headers_a,
                data={"ai_consent_accepted": "true", "project_id": project_id},
                files={"file": ("new2.png", _make_png_bytes(), "image/png")},
            )
        )
        assert fail_db.status_code == 500
        assert list(supa.storage.keys()) == [original_path]
        assert supa.projects[project_id]["reference_image_path"] == original_path
    finally:
        app.dependency_overrides.clear()
