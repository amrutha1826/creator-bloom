"""Pydantic schemas for authentication endpoints."""

from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator


def _validate_password_strength(password: str) -> str:
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not any(ch.isalpha() for ch in password) or not any(ch.isdigit() for ch in password):
        raise ValueError("Password must contain at least one letter and one number.")
    return password


class AuthStatusResponse(BaseModel):
    """Public auth readiness status (never exposes secrets)."""

    supabase_configured: bool
    google_oauth_enabled: bool
    setup_hint: Optional[str] = None


class AuthenticatedUserResponse(BaseModel):
    """Sanitized authenticated user information."""

    id: str
    email: str
    full_name: str = ""
    avatar_url: Optional[str] = None


class SignupRequest(BaseModel):
    """Payload for email/password account registration."""

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(default="", max_length=120)
    email_redirect_to: Optional[str] = Field(default=None, max_length=500)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return _validate_password_strength(value)


class LoginRequest(BaseModel):
    """Payload for email/password sign-in."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshTokenRequest(BaseModel):
    """Payload for refreshing an expired access token."""

    refresh_token: str = Field(min_length=1)


class PasswordResetRequest(BaseModel):
    """Payload for requesting a password recovery email."""

    email: EmailStr
    redirect_to: Optional[str] = Field(default=None, max_length=500)


class PasswordUpdateRequest(BaseModel):
    """Payload for setting a new password with an active/recovery token."""

    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return _validate_password_strength(value)


class AuthSessionResponse(BaseModel):
    """Session tokens and user metadata returned on login or signup."""

    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_type: str = "bearer"
    expires_in: Optional[int] = None
    requires_email_confirmation: bool = False
    message: str
    user: Optional[AuthenticatedUserResponse] = None


class OAuthUrlResponse(BaseModel):
    """Authorize URL for configured OAuth provider."""

    provider: str
    url: str


class MessageResponse(BaseModel):
    """Simple confirmation message response."""

    message: str
