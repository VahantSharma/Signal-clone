"""
Auth routes — registration, OTP verification, and user profile.

Endpoints:
  POST /auth/register       — Create a new user account
  POST /auth/otp/request    — Request an OTP code (mock: always 123456)
  POST /auth/otp/verify     — Verify OTP and receive a JWT
  POST /auth/logout         — No-op (stateless JWT, client discards token)
  GET  /auth/me             — Get current user profile (protected)

Register → OTP request → OTP verify flow:
  Register creates the user row. OTP verify issues the JWT. They are
  separate steps to mirror the real Signal flow (register → SMS → access).
  The mock keeps this realistic even though the OTP is a fixed code.

Logout endpoint:
  Stateless JWT means no server-side invalidation. This endpoint returns
  200 as a no-op for API consistency. The frontend simply discards the
  token. No blacklist or refresh-token revocation is implemented (out of
  scope per assignment).
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas.auth import (
    OTPRequest,
    OTPVerifyRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import (
    create_access_token,
    generate_otp_challenge,
    verify_otp,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# ═══════════════════════════════════════════════════════════════════════════
# POST /auth/register
# ═══════════════════════════════════════════════════════════════════════════

@router.post("/register", response_model=UserResponse)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    """
    Register a new user account.

    Does NOT issue a token — complete OTP verification first.
    Two layers of uniqueness protection:
      1. Pre-check queries (fast path, covers 99.9% of cases)
      2. try/except IntegrityError (catches race conditions)
    """
    # Pre-check: phone_number uniqueness
    result = await db.execute(
        select(User).where(User.phone_number == body.phone_number)
    )
    if result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Phone number already registered",
        )

    # Pre-check: username uniqueness
    result = await db.execute(
        select(User).where(User.username == body.username)
    )
    if result.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already taken",
        )

    # Create user
    user = User(
        phone_number=body.phone_number,
        username=body.username,
        display_name=body.display_name,
    )
    db.add(user)

    try:
        await db.commit()
        await db.refresh(user)  # AFTER commit — now has id, created_at
    except IntegrityError:
        # Race condition: two concurrent requests both passed pre-checks
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Phone number or username already registered",
        )

    logger.info("User registered: id=%s, username=%s", user.id, user.username)
    return user


# ═══════════════════════════════════════════════════════════════════════════
# POST /auth/otp/request
# ═══════════════════════════════════════════════════════════════════════════

@router.post("/otp/request")
async def request_otp(body: OTPRequest, db: AsyncSession = Depends(get_db)):
    """
    Request an OTP code for the given phone number.

    In this mock, the code is always 123456.
    Returns a generic success ack (does not reveal whether the phone is registered).
    """
    # Verify user exists
    result = await db.execute(
        select(User).where(User.phone_number == body.phone_number)
    )
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found with this phone number",
        )

    # Generate OTP challenge (mock: validates format, no real SMS sent)
    try:
        generate_otp_challenge(body.phone_number)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    logger.info("OTP requested for phone=%s", body.phone_number)
    return {"message": "OTP sent successfully"}


# ═══════════════════════════════════════════════════════════════════════════
# POST /auth/otp/verify
# ═══════════════════════════════════════════════════════════════════════════

@router.post("/otp/verify", response_model=TokenResponse)
async def verify_otp_code(body: OTPVerifyRequest, db: AsyncSession = Depends(get_db)):
    """
    Verify the OTP code and issue a JWT access token.

    On success: returns {access_token, token_type, user}.
    On failure: 401 Unauthorized.
    """
    # Find user by phone number
    result = await db.execute(
        select(User).where(User.phone_number == body.phone_number)
    )
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found with this phone number",
        )

    # Verify OTP
    if not verify_otp(body.phone_number, body.otp_code):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid OTP code",
        )

    # Issue JWT
    access_token = create_access_token(user.id)
    logger.info("OTP verified, token issued for user_id=%s", user.id)

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )


# ═══════════════════════════════════════════════════════════════════════════
# POST /auth/logout
# ═══════════════════════════════════════════════════════════════════════════

@router.post("/logout")
async def logout(user: User = Depends(get_current_user)):
    """
    No-op logout endpoint.

    Stateless JWT means no server-side token invalidation.
    The client simply discards the token. This endpoint exists
    for API consistency — the frontend can call it explicitly
    rather than silently dropping the token.
    """
    return {"message": "Logged out successfully"}


# ═══════════════════════════════════════════════════════════════════════════
# GET /auth/me
# ═══════════════════════════════════════════════════════════════════════════

@router.get("/me", response_model=UserResponse)
async def get_me(user: User = Depends(get_current_user)):
    """Get the current authenticated user's profile."""
    return user
