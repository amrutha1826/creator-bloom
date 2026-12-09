"""Pydantic schemas for user profiles."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class ProfileResponse(BaseModel):
    """Private user profile record returned to the authenticated owner."""

    id: str
    email: str
    full_name: str = ""
    brand_name: str = ""
    primary_category: str = ""
    preferred_language: str = "en"
    bio: str = ""
    avatar_url: Optional[str] = None
    role: str = "user"
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ProfileUpdateRequest(BaseModel):
    """Editable profile fields. Immutable fields (id, email, role) are excluded."""

    full_name: Optional[str] = Field(default=None, max_length=120)
    brand_name: Optional[str] = Field(default=None, max_length=120)
    primary_category: Optional[str] = Field(default=None, max_length=80)
    preferred_language: Optional[str] = Field(default=None, max_length=16)
    bio: Optional[str] = Field(default=None, max_length=500)

    @field_validator("full_name", "brand_name", "primary_category", "bio", mode="before")
    @classmethod
    def strip_strings(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("preferred_language")
    @classmethod
    def normalize_language(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if not cleaned:
            raise ValueError("Preferred language cannot be blank.")
        return cleaned
