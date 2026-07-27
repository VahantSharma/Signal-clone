"""
Pydantic schemas for auth request/response bodies.

These define the JSON contract for the auth REST API. They are NOT ORM
models — they control what the client sends and receives, separate from
the database schema.

Design notes:
  - UserResponse is a read-only representation of the User model.
    It excludes sensitive fields (none here, but in production you'd
    omit password_hash, internal flags, etc.).
  - TokenResponse includes the full user object so the client can
    populate its user store immediately after login without a
    separate /auth/me call.
"""
from datetime import datetime

from pydantic import BaseModel, Field


# ── Request Schemas ────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    """Body for POST /auth/register."""
    phone_number: str = Field(..., examples=["+1234567890"])
    username: str = Field(..., min_length=3, max_length=50, examples=["alice"])
    display_name: str = Field(..., min_length=1, max_length=100, examples=["Alice Smith"])


class OTPRequest(BaseModel):
    """Body for POST /auth/otp/request."""
    phone_number: str = Field(..., examples=["+1234567890"])


class OTPVerifyRequest(BaseModel):
    """Body for POST /auth/otp/verify."""
    phone_number: str = Field(..., examples=["+1234567890"])
    otp_code: str = Field(..., examples=["123456"])


# ── Response Schemas ───────────────────────────────────────────────────────

class UserResponse(BaseModel):
    """Read-only user profile returned by auth endpoints."""
    id: int
    phone_number: str
    username: str
    display_name: str
    avatar_url: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    """Response from POST /auth/otp/verify on successful OTP verification."""
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
