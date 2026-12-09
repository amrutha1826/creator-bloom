"""Tests for the Creator Bloom health-check endpoint."""

import asyncio

import httpx

from app.main import app


async def _get(path: str) -> httpx.Response:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        return await client.get(path)


def test_v1_health_check_returns_ok() -> None:
    response = asyncio.run(_get("/api/v1/health"))
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "Creator Bloom API"
    assert "timestamp" in payload
    assert "integrations" in payload


def test_root_health_alias_returns_ok() -> None:
    response = asyncio.run(_get("/health"))
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
