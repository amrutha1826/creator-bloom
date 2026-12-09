"""Pydantic schemas for Studio user projects and private reference image URLs."""

from datetime import datetime
from typing import Any, Dict, Optional

from pydantic import BaseModel, Field, field_validator


class ProjectCreateRequest(BaseModel):
    """Payload for creating a new product campaign project."""

    title: str = Field(min_length=1, max_length=160)
    product_name: str = Field(min_length=1, max_length=160)
    product_category: str = Field(min_length=1, max_length=80)
    brand_name: str = Field(default="", max_length=120)
    target_audience: str = Field(default="", max_length=300)
    preferred_language: str = Field(default="en", min_length=2, max_length=16)

    @field_validator(
        "title",
        "product_name",
        "product_category",
        "brand_name",
        "target_audience",
        mode="before",
    )
    @classmethod
    def strip_strings(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("preferred_language")
    @classmethod
    def normalize_language(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if len(cleaned) < 2:
            raise ValueError("Preferred language must be at least 2 characters.")
        return cleaned


class ProjectUpdateRequest(BaseModel):
    """Mutable project fields. Ownership (`user_id`) is never user-editable."""

    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    product_name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    product_category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    brand_name: Optional[str] = Field(default=None, max_length=120)
    target_audience: Optional[str] = Field(default=None, max_length=300)
    preferred_language: Optional[str] = Field(default=None, min_length=2, max_length=16)

    @field_validator(
        "title",
        "product_name",
        "product_category",
        "brand_name",
        "target_audience",
        mode="before",
    )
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
        if len(cleaned) < 2:
            raise ValueError("Preferred language must be at least 2 characters.")
        return cleaned


class ProjectResponse(BaseModel):
    """Owner-scoped project record."""

    id: str
    user_id: str
    title: str
    product_name: str
    product_category: str
    brand_name: str = ""
    target_audience: str = ""
    preferred_language: str = "en"
    reference_image_path: Optional[str] = None
    reference_analysis: Optional[Dict[str, Any]] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class SignedImageUrlResponse(BaseModel):
    """Short-lived signed URL for viewing a private reference image."""

    storage_path: str
    signed_url: str
    expires_in: int
