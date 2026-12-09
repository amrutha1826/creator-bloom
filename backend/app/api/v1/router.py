"""Version 1 API router aggregating domain endpoints."""

from fastapi import APIRouter

from app.api.v1 import auth, health, profiles, projects, prompts, studio

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(profiles.router)
api_router.include_router(projects.router)
api_router.include_router(prompts.router)
api_router.include_router(studio.router)
